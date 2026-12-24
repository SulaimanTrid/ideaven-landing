package server_test

import (
	"bytes"
	"context"
	"database/sql"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/database"
	"ideaven/apps/api/internal/server"
)

func serverTestDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://ideaven:ideaven@127.0.0.1:5432/ideaven_test?sslmode=disable"
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if err := database.EnsureDatabase(ctx, dsn); err != nil {
		t.Skipf("test database unavailable: %v", err)
	}
	db, err := database.Connect(ctx, dsn)
	if err != nil {
		t.Skipf("test database unavailable: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	if err := database.Migrate(db); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	if _, err := db.Exec(`DELETE FROM rate_limit_buckets`); err != nil {
		t.Fatalf("clean rate limit buckets: %v", err)
	}
	t.Cleanup(func() { _, _ = db.Exec(`DELETE FROM rate_limit_buckets`) })
	return db
}

func serverTestConfig(dsn string) config.Config {
	return config.Config{
		Env:            config.EnvDevelopment,
		Addr:           ":0",
		ReadTimeout:    5 * time.Second,
		WriteTimeout:   5 * time.Second,
		AllowedOrigins: []string{"http://localhost:3000"},
		DatabaseURL:    dsn,
		SessionSecret:  bytes.Repeat([]byte{0x5a}, 32),
		AppURL:         "http://localhost:3000",
		SessionTTL:     7 * 24 * time.Hour,
		ResetTokenTTL:  time.Hour,
		VerifyTokenTTL: 24 * time.Hour,
		Cookie: config.CookieConfig{
			Name: "ideaven_session", Secure: false, HTTPOnly: true,
			SameSite: "Lax", Path: "/", MaxAge: 7 * 24 * time.Hour,
		},
	}
}

// Two independent server.New handler graphs sharing one PostgreSQL database
// simulate two API instances. Login attempts with different identifiers from
// the same IP must share the per-IP budget across both instances.
func TestLoginRateLimitSharedAcrossServerInstances(t *testing.T) {
	db := serverTestDB(t)
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://ideaven:ideaven@127.0.0.1:5432/ideaven_test?sslmode=disable"
	}
	cfg := serverTestConfig(dsn)
	instanceA := server.New(cfg, db)
	instanceB := server.New(cfg, db)

	postLogin := func(h http.Handler, peer, identifier string) (int, string) {
		body := fmt.Sprintf(`{"identifier":%q,"password":"wrong-password"}`, identifier)
		req := httptest.NewRequest(http.MethodPost, "/api/auth/login", strings.NewReader(body))
		req.RemoteAddr = peer
		req.Header.Set("Content-Type", "application/json")
		req.ContentLength = int64(len(body))
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		res := rec.Result()
		defer res.Body.Close()
		raw, _ := io.ReadAll(res.Body)
		return rec.Code, string(raw)
	}

	peer := "203.0.113.60:4444"
	// 10 allowed requests per minute per IP, split 5/5 across the instances.
	for i := 0; i < 10; i++ {
		h := instanceA
		if i%2 == 1 {
			h = instanceB
		}
		code, body := postLogin(h, peer, fmt.Sprintf("user%d@example.com", i))
		if code == http.StatusTooManyRequests {
			t.Fatalf("request %d hit 429 too early: %s", i+1, body)
		}
		if code != http.StatusUnauthorized {
			t.Fatalf("request %d status %d, want 401: %s", i+1, code, body)
		}
	}
	// 11th request goes to the other instance and must still see the shared IP budget.
	code, body := postLogin(instanceA, peer, "user10@example.com")
	if code != http.StatusTooManyRequests {
		t.Fatalf("11th request status %d, want 429 across instances: %s", code, body)
	}
	if !strings.Contains(body, "RATE_LIMITED") {
		t.Fatalf("11th response is not RATE_LIMITED: %s", body)
	}
}
