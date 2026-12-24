package database_test

import (
	"context"
	"database/sql"
	"io/fs"
	"net/url"
	"os"
	"sort"
	"strings"
	"testing"
	"time"

	"ideaven/apps/api/internal/auth"
	"ideaven/apps/api/internal/database"
	"ideaven/apps/api/migrations"
)

// rehearsalDSN derives a dedicated scratch database from TEST_DATABASE_URL,
// never the configured database itself.
func rehearsalDSN(t *testing.T) string {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://ideaven:ideaven@127.0.0.1:5432/ideaven_test?sslmode=disable"
	}
	parsed, err := url.Parse(dsn)
	if err != nil || parsed.Scheme == "" {
		t.Skipf("TEST_DATABASE_URL is not URL-form; skip rehearsal")
	}
	name := strings.Trim(parsed.Path, "/")
	if name == "" {
		t.Skip("TEST_DATABASE_URL has no database name")
	}
	rehearsal := name + "_rehearsal"
	if !strings.Contains(rehearsal, "test") && !strings.Contains(rehearsal, "rehearsal") {
		t.Fatalf("refusing rehearsal against database %q: name must contain test or rehearsal", name)
	}
	parsed.Path = "/" + rehearsal
	return parsed.String()
}

// TestMigration066Rehearsal builds a pre-066 (old) database from migrations
// 001-065, seeds legacy auth data, upgrades with the real embedded runner, and
// checks that existing accounts, hashes, OAuth identities, and sessions survive.
func TestMigration066Rehearsal(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	dsn := rehearsalDSN(t)
	if err := database.EnsureDatabase(ctx, dsn); err != nil {
		t.Skipf("test database unavailable: %v", err)
	}
	db, err := database.Connect(ctx, dsn)
	if err != nil {
		t.Skipf("test database unavailable: %v", err)
	}
	defer db.Close()

	// Only ever reset the dedicated rehearsal database.
	if _, err := db.ExecContext(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public`); err != nil {
		t.Fatalf("reset rehearsal schema: %v", err)
	}

	entries, err := fs.Glob(migrations.FS, "*.sql")
	if err != nil {
		t.Fatalf("glob migrations: %v", err)
	}
	sort.Strings(entries)

	if _, err := db.ExecContext(ctx, `CREATE TABLE schema_migrations (
		id TEXT PRIMARY KEY,
		applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
	)`); err != nil {
		t.Fatalf("create schema_migrations: %v", err)
	}

	pre066 := 0
	for _, id := range entries {
		if id >= "066_auth_hardening.sql" {
			continue
		}
		raw, err := migrations.FS.ReadFile(id)
		if err != nil {
			t.Fatalf("read %s: %v", id, err)
		}
		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			t.Fatalf("begin %s: %v", id, err)
		}
		if _, err := tx.ExecContext(ctx, string(raw)); err != nil {
			_ = tx.Rollback()
			t.Fatalf("apply legacy migration %s: %v", id, err)
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO schema_migrations (id) VALUES ($1)`, id); err != nil {
			_ = tx.Rollback()
			t.Fatalf("record legacy migration %s: %v", id, err)
		}
		if err := tx.Commit(); err != nil {
			t.Fatalf("commit legacy migration %s: %v", id, err)
		}
		pre066++
	}
	if pre066 == 0 {
		t.Fatal("no pre-066 migrations found")
	}

	legacyHash, err := auth.HashPassword("legacy-pass-123")
	if err != nil {
		t.Fatalf("hash legacy password: %v", err)
	}
	var userID string
	if err := db.QueryRowContext(ctx, `
		INSERT INTO users (email, username, password_hash, display_name, email_verified)
		VALUES ('legacy@example.com', 'legacyuser', $1, 'Legacy User', TRUE)
		RETURNING id`, legacyHash).Scan(&userID); err != nil {
		t.Fatalf("seed legacy user: %v", err)
	}
	var providerID string
	if err := db.QueryRowContext(ctx, `
		INSERT INTO provider_accounts (user_id, provider, provider_user_id, provider_email, access_token)
		VALUES ($1, 'google', 'legacy-google-1', 'legacy@example.com', 'legacy-token-value')
		RETURNING id`, userID).Scan(&providerID); err != nil {
		t.Fatalf("seed legacy provider account: %v", err)
	}
	var sessionID string
	sessionExpiry := time.Now().UTC().Add(7 * 24 * time.Hour).Truncate(time.Second)
	if err := db.QueryRowContext(ctx, `
		INSERT INTO sessions (user_id, selector, verifier_hash, expires_at)
		VALUES ($1, 'legacy-session-selector', 'legacy-session-verifier-hash', $2)
		RETURNING id`, userID, sessionExpiry).Scan(&sessionID); err != nil {
		t.Fatalf("seed legacy session: %v", err)
	}
	if _, err := db.ExecContext(ctx, `
		INSERT INTO email_verification_tokens (user_id, selector, verifier_hash, expires_at)
		VALUES ($1, 'legacy-email-selector', 'legacy-email-verifier-hash', now() + interval '1 day')`, userID); err != nil {
		t.Fatalf("seed legacy verification token: %v", err)
	}

	// Upgrade with the real embedded runner.
	if err := database.Migrate(db); err != nil {
		t.Fatalf("upgrade via runner: %v", err)
	}

	for _, want := range []string{"066_auth_hardening.sql", "067_distributed_rate_limits.sql"} {
		var exists bool
		if err := db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE id = $1)`, want).Scan(&exists); err != nil {
			t.Fatalf("check migration record %s: %v", want, err)
		}
		if !exists {
			t.Fatalf("migration %s was not recorded", want)
		}
	}

	// Legacy account and Argon2id hash survive unchanged.
	var email, username, storedHash, displayName, phone string
	var emailVerified, phoneVerified bool
	if err := db.QueryRowContext(ctx, `
		SELECT email, username, password_hash, display_name, email_verified, phone, phone_verified
		FROM users WHERE id = $1`, userID).Scan(&email, &username, &storedHash, &displayName, &emailVerified, &phone, &phoneVerified); err != nil {
		t.Fatalf("read legacy user after upgrade: %v", err)
	}
	if email != "legacy@example.com" || username != "legacyuser" || displayName != "Legacy User" || !emailVerified {
		t.Fatalf("legacy user fields changed: email=%q username=%q display=%q verified=%v", email, username, displayName, emailVerified)
	}
	if storedHash != legacyHash {
		t.Fatal("legacy password hash changed during migration")
	}
	if phone != "" || phoneVerified {
		t.Fatalf("new phone columns must default empty/false, got phone=%q verified=%v", phone, phoneVerified)
	}
	if ok, err := auth.VerifyPassword("legacy-pass-123", storedHash); err != nil || !ok {
		t.Fatalf("legacy Argon2id hash no longer verifies: ok=%v err=%v", ok, err)
	}

	// Existing OAuth identity survives unchanged.
	var pUserID, pProvider, pProviderUserID, pEmail, pToken string
	if err := db.QueryRowContext(ctx, `
		SELECT user_id, provider, provider_user_id, provider_email, access_token
		FROM provider_accounts WHERE id = $1`, providerID).Scan(&pUserID, &pProvider, &pProviderUserID, &pEmail, &pToken); err != nil {
		t.Fatalf("read legacy provider account after upgrade: %v", err)
	}
	if pUserID != userID || pProvider != "google" || pProviderUserID != "legacy-google-1" || pEmail != "legacy@example.com" || pToken != "legacy-token-value" {
		t.Fatalf("legacy provider account changed: %v %v %v %v %v", pUserID, pProvider, pProviderUserID, pEmail, pToken)
	}

	// Existing session survives unchanged and stays usable.
	var sUserID, sSelector, sVerifier string
	var sExpiry time.Time
	if err := db.QueryRowContext(ctx, `
		SELECT user_id, selector, verifier_hash, expires_at
		FROM sessions WHERE id = $1`, sessionID).Scan(&sUserID, &sSelector, &sVerifier, &sExpiry); err != nil {
		t.Fatalf("read legacy session after upgrade: %v", err)
	}
	if sUserID != userID || sSelector != "legacy-session-selector" || sVerifier != "legacy-session-verifier-hash" || !sExpiry.UTC().Equal(sessionExpiry) {
		t.Fatalf("legacy session changed: user=%s selector=%s verifier=%s expiry=%s", sUserID, sSelector, sVerifier, sExpiry)
	}

	// Existing email verification token gets the safe empty pending_email default.
	var pendingEmail string
	if err := db.QueryRowContext(ctx, `
		SELECT pending_email FROM email_verification_tokens WHERE selector = 'legacy-email-selector'`).Scan(&pendingEmail); err != nil {
		t.Fatalf("read legacy verification token after upgrade: %v", err)
	}
	if pendingEmail != "" {
		t.Fatalf("legacy token pending_email = %q, want empty", pendingEmail)
	}

	// New tables and the partial unique phone index exist and behave.
	for _, table := range []string{"phone_verification_otps", "oauth_pending_links", "rate_limit_buckets"} {
		var reg sql.NullString
		if err := db.QueryRowContext(ctx, `SELECT to_regclass($1)`, "public."+table).Scan(&reg); err != nil || !reg.Valid {
			t.Fatalf("new table %s missing after upgrade: valid=%v err=%v", table, reg.Valid, err)
		}
	}
	if _, err := db.ExecContext(ctx, `UPDATE users SET phone = '+62811111111' WHERE id = $1`, userID); err != nil {
		t.Fatalf("set legacy user phone: %v", err)
	}
	if _, err := db.ExecContext(ctx, `
		INSERT INTO users (email, username, password_hash, display_name, phone)
		VALUES ('duplicate@example.com', 'dupphone', 'x', 'Dup', '+62811111111')`); err == nil {
		t.Fatal("duplicate non-empty phone was accepted; partial unique index is missing")
	}
	if _, err := db.ExecContext(ctx, `
		INSERT INTO users (email, username, password_hash, display_name, phone)
		VALUES ('emptyphone@example.com', 'emptyphone', 'x', 'Empty Phone', '')`); err != nil {
		t.Fatalf("empty phone should be allowed for multiple users: %v", err)
	}

	// Re-running the runner is idempotent and leaves data untouched.
	var appliedBefore int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM schema_migrations`).Scan(&appliedBefore); err != nil {
		t.Fatalf("count migrations: %v", err)
	}
	if err := database.Migrate(db); err != nil {
		t.Fatalf("re-run runner: %v", err)
	}
	var appliedAfter int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM schema_migrations`).Scan(&appliedAfter); err != nil {
		t.Fatalf("count migrations after rerun: %v", err)
	}
	if appliedAfter != appliedBefore {
		t.Fatalf("runner applied migrations on second run: before=%d after=%d", appliedBefore, appliedAfter)
	}
	if ok, err := auth.VerifyPassword("legacy-pass-123", storedHash); err != nil || !ok {
		t.Fatalf("legacy hash invalid after rerun: ok=%v err=%v", ok, err)
	}
}
