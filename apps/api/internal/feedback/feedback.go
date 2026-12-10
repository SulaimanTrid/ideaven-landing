// Package feedback: the Feedback Center ("Kritik & Saran", TASK 69). ONE
// canonical feedback model — signed-in users are attributed, anonymous
// visitors may send feedback with an optional contact email. Submission and
// storage are the product surface; review/moderation tooling arrives with a
// later directive (the status column is already part of the model).
package feedback

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"ideaven/apps/api/internal/httpx"
)

// FeedbackType is the closed vocabulary of feedback kinds.
type FeedbackType string

const (
	TypeCritique  FeedbackType = "kritik"
	TypeSuggestion FeedbackType = "saran"
	TypeBug        FeedbackType = "bug"
	TypeFeature    FeedbackType = "fitur"
	TypeOther      FeedbackType = "lainnya"
)

// FeedbackStatus is the review lifecycle. NEW is the only state this task
// writes; the rest exist so the model does not need a migration later.
type FeedbackStatus string

const (
	StatusNew      FeedbackStatus = "NEW"
	StatusInReview FeedbackStatus = "IN_REVIEW"
	StatusResolved FeedbackStatus = "RESOLVED"
	StatusArchived FeedbackStatus = "ARCHIVED"
)

// Bounds (TASK 69 §11): reasonable lengths, enforced server-side — the
// client mirror exists only for nicer messages.
const (
	SubjectMinLen = 4
	SubjectMaxLen = 140
	MessageMinLen = 10
	MessageMaxLen = 4000
	EmailMaxLen   = 254
	PageCtxMaxLen = 300
)

// Feedback is one stored submission.
type Feedback struct {
	ID           string
	UserID       string // empty for anonymous
	Type         FeedbackType
	Subject      string
	Message      string
	ContactEmail string
	PageContext  string
	Status       FeedbackStatus
	CreatedAt    time.Time
}

// NewInput is the accepted submission payload (already trimmed).
type NewInput struct {
	UserID       string
	Type         string
	Subject      string
	Message      string
	ContactEmail string
	PageContext  string
}

// validate enforces the closed vocabulary and bounds. The returned *httpx
// error carries field details so the client can point at the input.
func validate(in NewInput) *httpx.Error {
	field := func(f, m string) *httpx.Error {
		return httpx.Errorf(http.StatusUnprocessableEntity, httpx.CodeValidation, m).
			WithDetails(httpx.FieldError{Field: f, Message: m})
	}
	switch FeedbackType(in.Type) {
	case TypeCritique, TypeSuggestion, TypeBug, TypeFeature, TypeOther:
	default:
		return field("type", "Choose a feedback type: kritik, saran, bug, fitur, or lainnya.")
	}
	if l := len([]rune(in.Subject)); l < SubjectMinLen {
		return field("subject", fmt.Sprintf("The subject needs at least %d characters.", SubjectMinLen))
	} else if l > SubjectMaxLen {
		return field("subject", fmt.Sprintf("The subject can be at most %d characters.", SubjectMaxLen))
	}
	if l := len([]rune(in.Message)); l < MessageMinLen {
		return field("message", fmt.Sprintf("The message needs at least %d characters.", MessageMinLen))
	} else if l > MessageMaxLen {
		return field("message", fmt.Sprintf("The message can be at most %d characters.", MessageMaxLen))
	}
	if in.ContactEmail != "" {
		if len(in.ContactEmail) > EmailMaxLen || !strings.Contains(in.ContactEmail, "@") || strings.ContainsAny(in.ContactEmail, " \t\r\n") {
			return field("contactEmail", "The contact email does not look valid.")
		}
	}
	if len(in.PageContext) > PageCtxMaxLen {
		return field("pageContext", "The page context is too long.")
	}
	return nil
}

// Store is the PostgreSQL-backed feedback repository.
type Store struct {
	db *sql.DB
}

// NewStore wires a Store.
func NewStore(db *sql.DB) *Store { return &Store{db: db} }

// Create persists one submission and returns the stored row.
func (s *Store) Create(ctx context.Context, in NewInput) (*Feedback, error) {
	const q = `INSERT INTO feedback (user_id, type, subject, message, contact_email, page_context)
	           VALUES (NULLIF($1, ''), $2, $3, $4, NULLIF($5, ''), NULLIF($6, ''))
	           RETURNING id, user_id, type, subject, message, contact_email, page_context, status, created_at`
	var out Feedback
	var userID, contact, pageCtx sql.NullString
	err := s.db.QueryRowContext(ctx, q, in.UserID, in.Type, in.Subject, in.Message, in.ContactEmail, in.PageContext).
		Scan(&out.ID, &userID, &out.Type, &out.Subject, &out.Message, &contact, &pageCtx, &out.Status, &out.CreatedAt)
	if err != nil {
		return nil, fmt.Errorf("feedback: create: %w", err)
	}
	out.UserID = userID.String
	out.ContactEmail = contact.String
	out.PageContext = pageCtx.String
	return &out, nil
}

// ErrNotFound is returned when a lookup finds no row.
var ErrNotFound = errors.New("feedback: not found")
