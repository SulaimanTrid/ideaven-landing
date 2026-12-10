// Package clouddb implements the CloudDB component's real backend: a
// project- and owner-scoped key/value store on PostgreSQL with a realtime
// change feed (Server-Sent Events). Every operation re-verifies project
// ownership through an injected authorizer, so a project id alone never grants
// access and data can never leak between users or projects.
package clouddb

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"ideaven/apps/api/internal/httpx"
)

const (
	maxKeyLen      = 64
	maxValueBytes  = 64 << 10 // 64 KB per value
	maxKeysPerProj = 2000
	maxProjectByte = 8 << 20 // 8 MB total per project
	defaultLimit   = 100
	maxLimit       = 500
)

var keyRe = regexp.MustCompile(`^[A-Za-z0-9_.-]{1,64}$`)

// Authorizer verifies the project belongs to the caller. The server wires this
// to the project service's owner-scoped Get; the indirection keeps this package
// free of a project import (no cycle).
type Authorizer interface {
	AuthorizeProject(ctx context.Context, ownerID, projectID string) error
}

// Entry is one stored value.
type Entry struct {
	Namespace string          `json:"namespace"`
	Key       string          `json:"key"`
	Value     json.RawMessage `json:"value"`
	UpdatedAt time.Time       `json:"updatedAt"`
}

// Event is one realtime change pushed to subscribers.
type Event struct {
	Type      string `json:"type"` // put | delete
	Namespace string `json:"namespace"`
	Key       string `json:"key"`
	Value     json.RawMessage `json:"value,omitempty"`
}

// Service is the CloudDB business logic.
type Service struct {
	db      *sql.DB
	auth    Authorizer
	hub     *hub
	nowFunc func() time.Time
}

// NewService wires a Service.
func NewService(db *sql.DB, auth Authorizer) *Service {
	return &Service{db: db, auth: auth, hub: newHub(), nowFunc: time.Now}
}

// ---- validation --------------------------------------------------------------

func validateKey(key string) error {
	if !keyRe.MatchString(key) {
		return field("key", errors.New("Keys may use letters, numbers, dot, dash, underscore (max 64)."))
	}
	return nil
}

func validateValue(raw json.RawMessage) error {
	if len(raw) == 0 {
		return field("value", errors.New("A value is required."))
	}
	if len(raw) > maxValueBytes {
		return field("value", errors.New("Value is too large (max 64 KB)."))
	}
	if !json.Valid(raw) {
		return field("value", errors.New("Value must be valid JSON."))
	}
	return nil
}

// ---- operations --------------------------------------------------------------

// Store inserts or replaces one value (single upsert), enforcing quotas.
func (s *Service) Store(ctx context.Context, ownerID, projectID, namespace, key string, raw json.RawMessage) (*Entry, error) {
	if err := s.auth.AuthorizeProject(ctx, ownerID, projectID); err != nil {
		return nil, err
	}
	namespace = normalizeNS(namespace)
	if err := validateKey(key); err != nil {
		return nil, err
	}
	if err := validateValue(raw); err != nil {
		return nil, err
	}
	// Quota: key count and total bytes (excluding the row being replaced).
	var count int
	var total int
	if err := s.db.QueryRowContext(ctx,
		`SELECT count(*), coalesce(sum(pg_column_size(value)),0)
		   FROM clouddb_entries
		  WHERE project_id = $1 AND NOT (namespace = $2 AND key = $3)`,
		projectID, namespace, key).Scan(&count, &total); err != nil {
		return nil, fmt.Errorf("clouddb: quota: %w", err)
	}
	if count >= maxKeysPerProj {
		return nil, field("key", fmt.Errorf("This project already stores %d keys — delete one first.", maxKeysPerProj))
	}
	if total+len(raw) > maxProjectByte {
		return nil, field("value", errors.New("This project's CloudDB storage is full (8 MB)."))
	}

	now := s.nowFunc().UTC()
	entry := &Entry{Namespace: namespace, Key: key, Value: raw, UpdatedAt: now}
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO clouddb_entries (owner_id, project_id, namespace, key, value, updated_at)
		 VALUES ($1, $2, $3, $4, $5, $6)
		 ON CONFLICT (project_id, namespace, key) DO UPDATE
		   SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, owner_id = EXCLUDED.owner_id`,
		ownerID, projectID, namespace, key, raw, now)
	if err != nil {
		return nil, fmt.Errorf("clouddb: store: %w", err)
	}
	s.hub.publish(projectID, Event{Type: "put", Namespace: namespace, Key: key, Value: raw})
	return entry, nil
}

// Get returns one value; a missing key is a 404.
func (s *Service) Get(ctx context.Context, ownerID, projectID, namespace, key string) (*Entry, error) {
	if err := s.auth.AuthorizeProject(ctx, ownerID, projectID); err != nil {
		return nil, err
	}
	namespace = normalizeNS(namespace)
	if err := validateKey(key); err != nil {
		return nil, err
	}
	var e Entry
	err := s.db.QueryRowContext(ctx,
		`SELECT namespace, key, value, updated_at FROM clouddb_entries
		  WHERE project_id = $1 AND namespace = $2 AND key = $3`,
		projectID, namespace, key).Scan(&e.Namespace, &e.Key, &e.Value, &e.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, notFound()
	}
	if err != nil {
		return nil, fmt.Errorf("clouddb: get: %w", err)
	}
	return &e, nil
}

// Has reports whether a key exists.
func (s *Service) Has(ctx context.Context, ownerID, projectID, namespace, key string) (bool, error) {
	if err := s.auth.AuthorizeProject(ctx, ownerID, projectID); err != nil {
		return false, err
	}
	namespace = normalizeNS(namespace)
	if err := validateKey(key); err != nil {
		return false, err
	}
	var exists bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM clouddb_entries WHERE project_id = $1 AND namespace = $2 AND key = $3)`,
		projectID, namespace, key).Scan(&exists)
	if err != nil {
		return false, fmt.Errorf("clouddb: has: %w", err)
	}
	return exists, nil
}

// Delete removes one key; a missing key is a 404.
func (s *Service) Delete(ctx context.Context, ownerID, projectID, namespace, key string) error {
	if err := s.auth.AuthorizeProject(ctx, ownerID, projectID); err != nil {
		return err
	}
	namespace = normalizeNS(namespace)
	if err := validateKey(key); err != nil {
		return err
	}
	res, err := s.db.ExecContext(ctx,
		`DELETE FROM clouddb_entries WHERE project_id = $1 AND namespace = $2 AND key = $3`,
		projectID, namespace, key)
	if err != nil {
		return fmt.Errorf("clouddb: delete: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return notFound()
	}
	s.hub.publish(projectID, Event{Type: "delete", Namespace: namespace, Key: key})
	return nil
}

// List returns up to `limit` entries in a namespace (query support).
func (s *Service) List(ctx context.Context, ownerID, projectID, namespace string, limit int) ([]Entry, error) {
	if err := s.auth.AuthorizeProject(ctx, ownerID, projectID); err != nil {
		return nil, err
	}
	namespace = normalizeNS(namespace)
	if limit <= 0 || limit > maxLimit {
		limit = defaultLimit
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT namespace, key, value, updated_at FROM clouddb_entries
		  WHERE project_id = $1 AND namespace = $2 ORDER BY key LIMIT $3`,
		projectID, namespace, limit)
	if err != nil {
		return nil, fmt.Errorf("clouddb: list: %w", err)
	}
	defer rows.Close()
	out := []Entry{}
	for rows.Next() {
		var e Entry
		if err := rows.Scan(&e.Namespace, &e.Key, &e.Value, &e.UpdatedAt); err != nil {
			return nil, fmt.Errorf("clouddb: scan: %w", err)
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// ---- realtime ----------------------------------------------------------------

// Subscribe registers a subscriber for a project's change feed. The caller must
// have already authorized the project.
func (s *Service) Subscribe(projectID, subID string) (<-chan Event, func()) {
	return s.hub.subscribe(projectID, subID)
}

func normalizeNS(ns string) string {
	ns = strings.TrimSpace(ns)
	if ns == "" {
		return "default"
	}
	return ns
}

// ---- errors ------------------------------------------------------------------

func notFound() *httpx.Error {
	return httpx.Errorf(http.StatusNotFound, httpx.CodeNotFound, "That CloudDB key does not exist or is not yours.")
}

func field(name string, err error) *httpx.Error {
	return httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, err.Error()).
		WithDetails(httpx.FieldError{Field: name, Message: err.Error()})
}

// ---- hub ---------------------------------------------------------------------

type hub struct {
	mu   sync.Mutex
	subs map[string]map[string]chan Event
}

func newHub() *hub {
	return &hub{subs: make(map[string]map[string]chan Event)}
}

func (h *hub) subscribe(projectID, subID string) (<-chan Event, func()) {
	ch := make(chan Event, 16)
	h.mu.Lock()
	if h.subs[projectID] == nil {
		h.subs[projectID] = make(map[string]chan Event)
	}
	h.subs[projectID][subID] = ch
	h.mu.Unlock()

	var once sync.Once
	cancel := func() {
		once.Do(func() {
			h.mu.Lock()
			if m := h.subs[projectID]; m != nil {
				if cur, ok := m[subID]; ok && cur == ch {
					delete(m, subID)
				}
				if len(m) == 0 {
					delete(h.subs, projectID)
				}
			}
			h.mu.Unlock()
			close(ch)
		})
	}
	return ch, cancel
}

// publish delivers an event to a project's subscribers without blocking; a slow
// subscriber's channel overflows and is dropped (backpressure protection).
func (h *hub) publish(projectID string, ev Event) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, ch := range h.subs[projectID] {
		select {
		case ch <- ev:
		default:
		}
	}
}