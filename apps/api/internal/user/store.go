// Package user persists user accounts.
package user

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

// User is a stored account. PasswordHash must never leave the API.
type User struct {
	ID            string
	Email         string
	Phone         string
	PhoneVerified bool
	Username      string
	PasswordHash  string
	DisplayName   string
	Bio           string
	AvatarURL     string
	// Locale is the account-level UI language (TASK 10): "" (unset), "en",
	// or "id". Empty means the client falls back to its own preference.
	Locale        string
	EmailVerified bool
	CreatedAt     time.Time
	UpdatedAt     time.Time
	LastLoginAt   *time.Time
}

// ProfileUpdate is the editable subset of a user's profile. ID and email are
// intentionally absent: identity is immutable and derived from the session.
type ProfileUpdate struct {
	Username    string
	DisplayName string
	Bio         string
	AvatarURL   string
	// Locale is the account-level UI language: "" (unset), "en", or "id".
	Locale string
}

// NewUser is the input for creating an account.
type NewUser struct {
	Email        string
	Phone        string
	Username     string
	PasswordHash string
	DisplayName  string
}

// Store is the PostgreSQL-backed user repository.
type Store struct {
	db *sql.DB
}

// NewStore builds a Store.
func NewStore(db *sql.DB) *Store { return &Store{db: db} }

const columns = `id, email, phone, phone_verified, username, password_hash, display_name, bio, avatar_url, locale,
	email_verified, created_at, updated_at, last_login_at`

func scanUser(scanner interface{ Scan(...any) error }) (*User, error) {
	var u User
	err := scanner.Scan(&u.ID, &u.Email, &u.Phone, &u.PhoneVerified, &u.Username, &u.PasswordHash, &u.DisplayName,
		&u.Bio, &u.AvatarURL, &u.Locale, &u.EmailVerified, &u.CreatedAt, &u.UpdatedAt, &u.LastLoginAt)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

// ErrNotFound reports that no user matched the query.
var ErrNotFound = errors.New("user: not found")

// ErrDuplicateEmail and ErrDuplicateUsername report unique-constraint hits.
var (
	ErrDuplicateEmail    = errors.New("user: email already registered")
	ErrDuplicateUsername = errors.New("user: username already taken")
	ErrDuplicatePhone    = errors.New("user: phone already in use")
)

// Create inserts a user; uniqueness is enforced by the lower(email) and
// lower(username) indexes, with pre-checks in the service layer for clean
// error codes. Constraint races map to the same errors.
func (s *Store) Create(ctx context.Context, input NewUser) (*User, error) {
	row := s.db.QueryRowContext(ctx, `
		INSERT INTO users (email, phone, username, password_hash, display_name)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING `+columns,
		input.Email, input.Phone, input.Username, input.PasswordHash, input.DisplayName)

	user, err := scanUser(row)
	if err != nil {
		if isUniqueViolation(err, "users_email_key") {
			return nil, ErrDuplicateEmail
		}
		if isUniqueViolation(err, "users_username_key") {
			return nil, ErrDuplicateUsername
		}
		if isUniqueViolation(err, "users_phone_key") {
			return nil, ErrDuplicatePhone
		}
		return nil, fmt.Errorf("user: create: %w", err)
	}
	return user, nil
}

// FindByEmail matches case-insensitively.
func (s *Store) FindByEmail(ctx context.Context, email string) (*User, error) {
	return s.findOne(ctx, `SELECT `+columns+` FROM users WHERE lower(email) = lower($1)`, email)
}

// FindByUsername matches case-insensitively.
func (s *Store) FindByUsername(ctx context.Context, username string) (*User, error) {
	return s.findOne(ctx, `SELECT `+columns+` FROM users WHERE lower(username) = lower($1)`, username)
}

// FindByPhone returns a user only when the phone number exists AND is verified.
// Unverified numbers can never be used as a login identifier.
func (s *Store) FindByPhone(ctx context.Context, phone string) (*User, error) {
	return s.findOne(ctx, `SELECT `+columns+` FROM users WHERE phone = $1 AND phone_verified = TRUE`, phone)
}

// FindByPhoneAny finds any account holding the number, verified or not, so
// registration and phone changes can reject duplicates.
func (s *Store) FindByPhoneAny(ctx context.Context, phone string) (*User, error) {
	return s.findOne(ctx, `SELECT `+columns+` FROM users WHERE phone = $1`, phone)
}

// MarkPhoneVerified attaches a verified phone number to the user.
func (s *Store) MarkPhoneVerified(ctx context.Context, id, phone string) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE users SET phone = $2, phone_verified = TRUE, updated_at = now() WHERE id = $1`, id, phone)
	if err != nil {
		if isUniqueViolation(err, "users_phone_key") {
			return ErrDuplicatePhone
		}
		return fmt.Errorf("user: mark phone verified: %w", err)
	}
	return nil
}

// UpdateEmail replaces the account email and marks it verified (used after an
// email-change token is consumed).
func (s *Store) UpdateEmail(ctx context.Context, id, email string) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE users SET email = $2, email_verified = TRUE, updated_at = now() WHERE id = $1`, id, email)
	if err != nil {
		if isUniqueViolation(err, "users_email_key") {
			return ErrDuplicateEmail
		}
		return fmt.Errorf("user: update email: %w", err)
	}
	return nil
}

// FindByID looks a user up by primary key.
func (s *Store) FindByID(ctx context.Context, id string) (*User, error) {
	return s.findOne(ctx, `SELECT `+columns+` FROM users WHERE id = $1`, id)
}

// UpdateProfile rewrites the editable profile fields of one user. Callers
// pass the session-derived ID only; username uniqueness is enforced here by
// the lower(username) index and surfaced as ErrDuplicateUsername.
func (s *Store) UpdateProfile(ctx context.Context, id string, in ProfileUpdate) (*User, error) {
	row := s.db.QueryRowContext(ctx, `
		UPDATE users SET username = $2, display_name = $3, bio = $4, avatar_url = $5, locale = $6, updated_at = now()
		WHERE id = $1
		RETURNING `+columns,
		id, in.Username, in.DisplayName, in.Bio, in.AvatarURL, in.Locale)

	user, err := scanUser(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		if isUniqueViolation(err, "users_username_key") {
			return nil, ErrDuplicateUsername
		}
		return nil, fmt.Errorf("user: update profile: %w", err)
	}
	return user, nil
}

func (s *Store) findOne(ctx context.Context, query string, arg any) (*User, error) {
	user, err := scanUser(s.db.QueryRowContext(ctx, query, arg))
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("user: find: %w", err)
	}
	return user, nil
}

// UpdatePassword replaces the stored password hash.
func (s *Store) UpdatePassword(ctx context.Context, id, passwordHash string) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1`, id, passwordHash)
	if err != nil {
		return fmt.Errorf("user: update password: %w", err)
	}
	return nil
}

// MarkEmailVerified flips email_verified and clears stale verification tokens.
func (s *Store) MarkEmailVerified(ctx context.Context, id string) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE users SET email_verified = TRUE, updated_at = now() WHERE id = $1`, id)
	if err != nil {
		return fmt.Errorf("user: mark verified: %w", err)
	}
	return nil
}

// TouchLogin records a successful login.
func (s *Store) TouchLogin(ctx context.Context, id string) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE users SET last_login_at = now() WHERE id = $1`, id)
	if err != nil {
		return fmt.Errorf("user: touch login: %w", err)
	}
	return nil
}

// isUniqueViolation reports whether err is a 23505 on the named index.
func isUniqueViolation(err error, constraint string) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) &&
		pgErr.Code == "23505" &&
		pgErr.ConstraintName == constraint
}

// ProviderAccount links a local user to a third-party identity provider.
type ProviderAccount struct {
	ID               string
	UserID           string
	Provider         string // google, facebook, discord, github, gitlab
	ProviderUserID   string
	ProviderEmail    string
	AccessToken      string
	RefreshToken     string
	TokenExpiresAt   *time.Time
	CreatedAt        time.Time
	UpdatedAt        time.Time
}

// CreateProviderAccount links a local user to a provider account. The unique
// index on (provider, provider_user_id) enforces one mapping per provider.
func (s *Store) CreateProviderAccount(ctx context.Context, userID, provider, providerUserID, providerEmail string) (*ProviderAccount, error) {
	row := s.db.QueryRowContext(ctx, `
		INSERT INTO provider_accounts (user_id, provider, provider_user_id, provider_email)
		VALUES ($1, $2, $3, $4)
		RETURNING id, user_id, provider, provider_user_id, provider_email, access_token, refresh_token, token_expires_at, created_at, updated_at`,
		userID, provider, providerUserID, providerEmail)

	var pa ProviderAccount
	var expires sql.NullTime
	var accessToken, refreshToken sql.NullString
	err := row.Scan(&pa.ID, &pa.UserID, &pa.Provider, &pa.ProviderUserID, &pa.ProviderEmail,
		&accessToken, &refreshToken, &expires, &pa.CreatedAt, &pa.UpdatedAt)
	if err != nil {
		if isUniqueViolation(err, "provider_accounts_provider_user_idx") {
			return nil, ErrDuplicateProviderAccount
		}
		return nil, fmt.Errorf("user: create provider account: %w", err)
	}
	if accessToken.Valid {
		pa.AccessToken = accessToken.String
	}
	if refreshToken.Valid {
		pa.RefreshToken = refreshToken.String
	}
	if expires.Valid {
		t := expires.Time
		pa.TokenExpiresAt = &t
	}
	return &pa, nil
}

// FindProviderAccount looks up a provider account by provider and provider user id.
func (s *Store) FindProviderAccount(ctx context.Context, provider, providerUserID string) (*ProviderAccount, error) {
	return s.findProviderAccount(ctx, `SELECT id, user_id, provider, provider_user_id, provider_email, access_token, refresh_token, token_expires_at, created_at, updated_at FROM provider_accounts WHERE provider = $1 AND provider_user_id = $2`, provider, providerUserID)
}

// FindProviderAccountByUserID finds a provider account for a user by provider.
func (s *Store) FindProviderAccountByUserID(ctx context.Context, userID, provider string) (*ProviderAccount, error) {
	return s.findProviderAccount(ctx, `SELECT id, user_id, provider, provider_user_id, provider_email, access_token, refresh_token, token_expires_at, created_at, updated_at FROM provider_accounts WHERE user_id = $1 AND provider = $2`, userID, provider)
}

// UpdateProviderTokens updates the access/refresh tokens and expiry for a provider account.
func (s *Store) UpdateProviderTokens(ctx context.Context, id, accessToken, refreshToken string, expiresAt *time.Time) error {
	var expires any
	if expiresAt != nil {
		expires = *expiresAt
	}
	_, err := s.db.ExecContext(ctx,
		`UPDATE provider_accounts SET access_token = $2, refresh_token = $3, token_expires_at = $4, updated_at = now() WHERE id = $1`,
		id, accessToken, refreshToken, expires)
	if err != nil {
		return fmt.Errorf("user: update provider tokens: %w", err)
	}
	return nil
}

func (s *Store) findProviderAccount(ctx context.Context, query string, args ...any) (*ProviderAccount, error) {
	var pa ProviderAccount
	var expires sql.NullTime
	var accessToken, refreshToken sql.NullString
	err := s.db.QueryRowContext(ctx, query, args...).Scan(
		&pa.ID, &pa.UserID, &pa.Provider, &pa.ProviderUserID, &pa.ProviderEmail,
		&accessToken, &refreshToken, &expires, &pa.CreatedAt, &pa.UpdatedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("user: find provider account: %w", err)
	}
	if accessToken.Valid {
		pa.AccessToken = accessToken.String
	}
	if refreshToken.Valid {
		pa.RefreshToken = refreshToken.String
	}
	if expires.Valid {
		t := expires.Time
		pa.TokenExpiresAt = &t
	}
	return &pa, nil
}

// ErrDuplicateProviderAccount is returned when a provider+user pair already exists.
var ErrDuplicateProviderAccount = errors.New("user: provider account already linked")

// ListProviderAccountsByUser returns every provider linked to one account.
func (s *Store) ListProviderAccountsByUser(ctx context.Context, userID string) ([]ProviderAccount, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, user_id, provider, provider_user_id, provider_email, access_token, refresh_token, token_expires_at, created_at, updated_at
		 FROM provider_accounts WHERE user_id = $1 ORDER BY created_at ASC`, userID)
	if err != nil {
		return nil, fmt.Errorf("user: list provider accounts: %w", err)
	}
	defer rows.Close()
	var accounts []ProviderAccount
	for rows.Next() {
		var pa ProviderAccount
		var expires sql.NullTime
		var accessToken, refreshToken sql.NullString
		if err := rows.Scan(&pa.ID, &pa.UserID, &pa.Provider, &pa.ProviderUserID, &pa.ProviderEmail,
			&accessToken, &refreshToken, &expires, &pa.CreatedAt, &pa.UpdatedAt); err != nil {
			return nil, fmt.Errorf("user: scan provider account: %w", err)
		}
		if accessToken.Valid {
			pa.AccessToken = accessToken.String
		}
		if refreshToken.Valid {
			pa.RefreshToken = refreshToken.String
		}
		if expires.Valid {
			t := expires.Time
			pa.TokenExpiresAt = &t
		}
		accounts = append(accounts, pa)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("user: list provider accounts: %w", err)
	}
	return accounts, nil
}

// DeleteProviderAccountForUser unlinks one provider from an account.
func (s *Store) DeleteProviderAccountForUser(ctx context.Context, userID, provider string) error {
	_, err := s.db.ExecContext(ctx,
		`DELETE FROM provider_accounts WHERE user_id = $1 AND provider = $2`, userID, provider)
	if err != nil {
		return fmt.Errorf("user: delete provider account: %w", err)
	}
	return nil
}
