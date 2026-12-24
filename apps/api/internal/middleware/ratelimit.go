package middleware

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Decision is the result of one rate-limit reservation.
type Decision struct {
	Allowed    bool
	RetryAfter time.Duration
}

// Store is the pluggable backend for RateLimiter. Implementations must be safe
// for concurrent use and shared across API instances when persistence is
// required (PostgresStore), or per-instance for tests/dev (memoryStore).
type Store interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration) (Decision, error)
}

// rateBucket counts hits inside one fixed window.
type rateBucket struct {
	windowStart time.Time
	count       int
}

// memoryStore is the single-instance fallback used by unit tests and dev-only
// callers. Production wires PostgresStore so several API instances share one
// budget.
type memoryStore struct {
	mu      sync.Mutex
	buckets map[string]*rateBucket
	now     func() time.Time
}

func newMemoryStore() *memoryStore {
	s := &memoryStore{buckets: make(map[string]*rateBucket), now: time.Now}
	go s.sweep()
	return s
}

func (s *memoryStore) Allow(_ context.Context, key string, limit int, window time.Duration) (Decision, error) {
	now := s.now()
	s.mu.Lock()
	defer s.mu.Unlock()

	bucket, ok := s.buckets[key]
	if !ok || now.Sub(bucket.windowStart) >= window {
		s.buckets[key] = &rateBucket{windowStart: now, count: 1}
		return Decision{Allowed: true}, nil
	}
	if bucket.count >= limit {
		retry := window - now.Sub(bucket.windowStart)
		if retry < 0 {
			retry = 0
		}
		return Decision{Allowed: false, RetryAfter: retry}, nil
	}
	bucket.count++
	return Decision{Allowed: true}, nil
}

// sweep empties stale buckets so the map cannot grow without bound.
func (s *memoryStore) sweep() {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for range ticker.C {
		now := s.now()
		s.mu.Lock()
		for key, bucket := range s.buckets {
			if now.Sub(bucket.windowStart) >= 2*time.Minute {
				delete(s.buckets, key)
			}
		}
		s.mu.Unlock()
	}
}

// PostgresStore is a shared fixed-window counter backed by PostgreSQL. One
// atomic INSERT ... ON CONFLICT statement reserves a slot, so concurrent API
// instances cannot bypass each other's budget. Keys are hashed by callers
// before they reach the table.
type PostgresStore struct {
	db *sql.DB
}

// NewPostgresStore creates a shared store and starts a periodic cleanup of
// expired buckets. The table is created by migration 067_distributed_rate_limits.
func NewPostgresStore(db *sql.DB) *PostgresStore {
	s := &PostgresStore{db: db}
	go s.cleanupLoop()
	return s
}

func (s *PostgresStore) cleanupLoop() {
	ticker := time.NewTicker(5 * time.Minute)
	defer ticker.Stop()
	for range ticker.C {
		_, err := s.db.Exec(`DELETE FROM rate_limit_buckets WHERE expires_at < now() - interval '1 minute'`)
		if err != nil {
			slog.Warn("rate limit: cleanup failed", "error", err)
		}
	}
}

const postgresAllowSQL = `
INSERT INTO rate_limit_buckets AS b (key, window_start, count, expires_at)
VALUES ($1, now(), 1, now() + ($2::bigint * interval '1 millisecond'))
ON CONFLICT (key) DO UPDATE SET
    window_start = CASE WHEN b.expires_at <= now() THEN now() ELSE b.window_start END,
    count        = CASE WHEN b.expires_at <= now() THEN 1 ELSE b.count + 1 END,
    expires_at   = CASE WHEN b.expires_at <= now()
                        THEN now() + ($2::bigint * interval '1 millisecond')
                        ELSE b.expires_at END
RETURNING count <= $3 AS allowed,
          GREATEST(EXTRACT(EPOCH FROM (expires_at - now())), 0)::float8 AS retry_after`

func (s *PostgresStore) Allow(ctx context.Context, key string, limit int, window time.Duration) (Decision, error) {
	if s.db == nil {
		return Decision{}, fmt.Errorf("ratelimit: postgres store has nil db")
	}
	ms := window.Milliseconds()
	if ms < 1 {
		ms = 1
	}
	var allowed bool
	var retrySeconds float64
	if err := s.db.QueryRowContext(ctx, postgresAllowSQL, key, ms, limit).Scan(&allowed, &retrySeconds); err != nil {
		return Decision{}, fmt.Errorf("ratelimit: postgres: %w", err)
	}
	if allowed {
		return Decision{Allowed: true}, nil
	}
	if retrySeconds < 0 {
		retrySeconds = 0
	}
	return Decision{Allowed: false, RetryAfter: time.Duration(retrySeconds * float64(time.Second))}, nil
}

// RateLimiter enforces a fixed-window limit with a pluggable Store and key
// strategy. The default key is the client IP resolved with trusted-proxy rules.
type RateLimiter struct {
	store     Store
	namespace string
	max       int
	window    time.Duration
	trusted   []*net.IPNet
	// keyFn returns a per-request identity (already hashed by JSONField).
	// Empty means fall back to the client IP.
	keyFn func(*http.Request) string
}

// NewRateLimiter allows max requests per window per client IP using an
// in-memory store. It trusts no proxy: forwarded-for headers are ignored and
// the socket peer is used. Use NewRateLimiterWithStore in production.
func NewRateLimiter(max int, window time.Duration) *RateLimiter {
	return NewRateLimiterWithTrustedProxies(max, window, nil)
}

// NewRateLimiterWithTrustedProxies is NewRateLimiter with trusted proxy
// networks for X-Forwarded-For handling.
func NewRateLimiterWithTrustedProxies(max int, window time.Duration, trusted []*net.IPNet) *RateLimiter {
	return NewRateLimiterWithStore(newMemoryStore(), "", max, window, trusted)
}

// NewRateLimiterWithStore builds a limiter on a shared or in-memory store.
// namespace isolates buckets that share one store (for example auth.login.ip
// and auth.register.ip). trusted lists proxy networks whose X-Forwarded-For
// may be honored.
func NewRateLimiterWithStore(store Store, namespace string, max int, window time.Duration, trusted []*net.IPNet) *RateLimiter {
	if store == nil {
		store = newMemoryStore()
	}
	return &RateLimiter{
		store:     store,
		namespace: namespace,
		max:       max,
		window:    window,
		trusted:   trusted,
	}
}

// WithKeyFunc returns a copy of the limiter that keys by the returned identity
// instead of the client IP. An empty identity falls back to the client IP so a
// missing field cannot bypass the limiter.
func (l *RateLimiter) WithKeyFunc(fn func(*http.Request) string) *RateLimiter {
	copy := *l
	copy.keyFn = fn
	return &copy
}

// Middleware enforces the limit, answering 429 with Retry-After. A store error
// fails closed with 503 so a database outage cannot silently disable auth
// rate limiting.
func (l *RateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		decision, err := l.store.Allow(r.Context(), l.key(r), l.max, l.window)
		if err != nil {
			slog.Error("rate limit: store unavailable", "namespace", l.namespace, "error", err)
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"error":{"code":"SERVICE_UNAVAILABLE","message":"Rate limiting is temporarily unavailable. Try again later."}}`))
			return
		}
		if !decision.Allowed {
			retry := int(math.Ceil(decision.RetryAfter.Seconds()))
			if retry < 1 {
				retry = 1
			}
			w.Header().Set("Retry-After", strconv.Itoa(retry))
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"error":{"code":"RATE_LIMITED","message":"Too many requests. Try again in a moment."}}`))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (l *RateLimiter) key(r *http.Request) string {
	if l.keyFn != nil {
		if id := l.keyFn(r); id != "" {
			return l.namespace + ":id:" + id
		}
	}
	return l.namespace + ":ip:" + l.clientIP(r)
}

// JSONField returns a key function that reads one string field from a small
// JSON body, normalizes it (trim + lower-case), and hashes it with SHA-256. The
// request body is restored for the downstream handler. Bodies above 16 KiB,
// non-JSON bodies, or missing fields fall back to the client IP key.
func JSONField(field string) func(*http.Request) string {
	return func(r *http.Request) string {
		if r.Body == nil {
			return ""
		}
		const maxKeyBody = 16 << 10
		if r.ContentLength < 0 || r.ContentLength > maxKeyBody {
			return ""
		}
		body, err := io.ReadAll(io.LimitReader(r.Body, maxKeyBody+1))
		if err != nil {
			r.Body = io.NopCloser(bytes.NewReader(body))
			return ""
		}
		r.Body = io.NopCloser(bytes.NewReader(body))
		if len(body) > maxKeyBody {
			return ""
		}
		var payload map[string]json.RawMessage
		if err := json.Unmarshal(body, &payload); err != nil {
			return ""
		}
		raw, ok := payload[field]
		if !ok {
			return ""
		}
		var value string
		if err := json.Unmarshal(raw, &value); err != nil {
			return ""
		}
		value = strings.ToLower(strings.TrimSpace(value))
		if value == "" {
			return ""
		}
		sum := sha256.Sum256([]byte(value))
		return hex.EncodeToString(sum[:])
	}
}

// clientIP resolves the rate-limit key for a request. The direct socket peer
// is authoritative unless it is a configured trusted proxy, in which case the
// X-Forwarded-For chain is walked right-to-left and the first address that is
// NOT itself a trusted proxy is taken as the client. This defeats header
// spoofing: an untrusted peer's X-Forwarded-For is ignored entirely, and a
// trusted proxy's own appended entries are skipped.
func (l *RateLimiter) clientIP(r *http.Request) string {
	peer := hostOnly(r.RemoteAddr)
	if peer == "" || !l.trusts(peer) {
		if peer == "" {
			return r.RemoteAddr
		}
		return peer
	}

	forwarded := r.Header.Get("X-Forwarded-For")
	if forwarded == "" {
		return peer
	}
	parts := strings.Split(forwarded, ",")
	for i := len(parts) - 1; i >= 0; i-- {
		candidate := strings.TrimSpace(parts[i])
		if candidate == "" {
			continue
		}
		if ip := net.ParseIP(candidate); ip != nil && l.trusts(candidate) {
			// Skip addresses that belong to the trusted proxy chain.
			continue
		}
		// First non-trusted address from the right is the real client.
		return candidate
	}
	return peer
}

// trusts reports whether host (an IP literal) is inside a trusted network.
func (l *RateLimiter) trusts(host string) bool {
	ip := net.ParseIP(host)
	if ip == nil {
		return false
	}
	for _, n := range l.trusted {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}

// hostOnly strips a port from a socket address, tolerating bare IPs.
func hostOnly(addr string) string {
	if host, _, err := net.SplitHostPort(addr); err == nil {
		return host
	}
	return addr
}
