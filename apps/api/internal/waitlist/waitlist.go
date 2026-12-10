// Package waitlist: the Early Access waitlist (BATCH 3). ONE canonical signup
// model behind the landing page's "Get Early Access" CTA. The email is the
// natural key, stored lowercased, so a repeat signup is idempotent — a
// duplicate is a successful no-op, never a second row and never an error the
// visitor has to interpret.
package waitlist

import (
	"context"
	"database/sql"
	"fmt"
)

// Bounds: a single sane email ceiling, enforced server-side (the client mirror
// exists only for a nicer inline message).
const EmailMaxLen = 254

// Store is the PostgreSQL-backed waitlist repository.
type Store struct {
	db *sql.DB
}

// NewStore wires a Store.
func NewStore(db *sql.DB) *Store { return &Store{db: db} }

// Create records one signup. It returns created=true only when a new row was
// inserted; a duplicate email returns created=false with no error (idempotent).
// The email is expected to be already trimmed and lowercased by the caller.
func (s *Store) Create(ctx context.Context, email, source string) (created bool, err error) {
	const q = `INSERT INTO waitlist_signups (email, source)
	           VALUES ($1, $2)
	           ON CONFLICT (email) DO NOTHING`
	tag, err := s.db.ExecContext(ctx, q, email, source)
	if err != nil {
		return false, fmt.Errorf("waitlist: create: %w", err)
	}
	n, err := tag.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("waitlist: rows affected: %w", err)
	}
	return n > 0, nil
}