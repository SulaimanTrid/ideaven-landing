package middleware

import (
	"context"
	"database/sql"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"ideaven/apps/api/internal/database"
)

func postgresTestDB(t *testing.T) *sql.DB {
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
	if _, err := db.Exec(`DELETE FROM rate_limit_buckets WHERE key LIKE $1`, "test.%"); err != nil {
		t.Fatalf("clean rate limit buckets: %v", err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM rate_limit_buckets WHERE key LIKE $1`, "test.%")
	})
	return db
}

// Two separate Store/Limiter instances against the same PostgreSQL database
// simulate two API instances: the budget is shared, not per process memory.
func TestPostgresRateLimiterSharedAcrossInstances(t *testing.T) {
	db := postgresTestDB(t)
	ns := "test.shared." + t.Name()
	storeA := NewPostgresStore(db)
	storeB := NewPostgresStore(db)
	limiterA := NewRateLimiterWithStore(storeA, ns, 3, time.Minute, nil)
	limiterB := NewRateLimiterWithStore(storeB, ns, 3, time.Minute, nil)

	ok := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) })
	hA := limiterA.Middleware(ok)
	hB := limiterB.Middleware(ok)
	peer := "203.0.113.40:1234"

	if c := sendOnce(hA, peer, ""); c != http.StatusOK {
		t.Fatalf("instance A request 1: %d, want 200", c)
	}
	if c := sendOnce(hA, peer, ""); c != http.StatusOK {
		t.Fatalf("instance A request 2: %d, want 200", c)
	}
	if c := sendOnce(hB, peer, ""); c != http.StatusOK {
		t.Fatalf("instance B request 3: %d, want 200", c)
	}
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
	req.RemoteAddr = peer
	hB.ServeHTTP(rec, req)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("instance B request 4: %d, want 429 shared across instances", rec.Code)
	}
	if rec.Header().Get("Retry-After") == "" {
		t.Fatal("missing Retry-After header")
	}

	// Another namespace must stay isolated.
	other := NewRateLimiterWithStore(storeA, ns+".other", 1, time.Minute, nil).Middleware(ok)
	if c := sendOnce(other, peer, ""); c != http.StatusOK {
		t.Fatalf("other namespace: %d, want 200", c)
	}
}

// Identifier keys are shared across different IPs and instances; the request
// body must still be readable by the downstream handler.
func TestPostgresRateLimiterIdentifierAcrossIPsAndInstances(t *testing.T) {
	db := postgresTestDB(t)
	ns := "test.identifier." + t.Name()
	limiterA := NewRateLimiterWithStore(NewPostgresStore(db), ns, 2, 5*time.Minute, nil).
		WithKeyFunc(JSONField("email"))
	limiterB := NewRateLimiterWithStore(NewPostgresStore(db), ns, 2, 5*time.Minute, nil).
		WithKeyFunc(JSONField("email"))

	var seenBody string
	next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		seenBody = string(body)
		w.WriteHeader(http.StatusOK)
	})
	hA := limiterA.Middleware(next)
	hB := limiterB.Middleware(next)

	send := func(h http.Handler, peer, email string) int {
		rec := httptest.NewRecorder()
		body := strings.NewReader(`{"email":"` + email + `"}`)
		req := httptest.NewRequest(http.MethodPost, "/api/auth/forgot-password", body)
		req.RemoteAddr = peer
		req.Header.Set("Content-Type", "application/json")
		req.ContentLength = int64(len(`{"email":"` + email + `"}`))
		h.ServeHTTP(rec, req)
		return rec.Code
	}

	if c := send(hA, "198.51.100.1:1111", "User@Example.com"); c != http.StatusOK {
		t.Fatalf("first IP/instance: %d, want 200", c)
	}
	if seenBody == "" || !strings.Contains(seenBody, "User@Example.com") {
		t.Fatalf("downstream body was not restored: %q", seenBody)
	}
	if c := send(hB, "198.51.100.2:2222", "  user@example.com "); c != http.StatusOK {
		t.Fatalf("second IP/instance: %d, want 200", c)
	}
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/auth/forgot-password", strings.NewReader(`{"email":"user@example.com"}`))
	req.RemoteAddr = "198.51.100.3:3333"
	req.ContentLength = int64(len(`{"email":"user@example.com"}`))
	hA.ServeHTTP(rec, req)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("third IP/instance with same identifier: %d, want 429", rec.Code)
	}

	// A different identifier from the same IP as the exhausted one is allowed.
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/auth/forgot-password", strings.NewReader(`{"email":"other@example.com"}`))
	req.RemoteAddr = "198.51.100.1:1111"
	req.ContentLength = int64(len(`{"email":"other@example.com"}`))
	hA.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("different identifier: %d, want 200", rec.Code)
	}
}

// A store error fails closed: the request never reaches the protected handler.
func TestRateLimiterStoreErrorFailsClosed(t *testing.T) {
	store := failingStore{}
	limiter := NewRateLimiterWithStore(store, "test.fail", 5, time.Minute, nil)
	called := false
	h := limiter.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = true
		w.WriteHeader(http.StatusOK)
	}))
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
	req.RemoteAddr = "203.0.113.9:1"
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status %d, want 503 on store error", rec.Code)
	}
	if called {
		t.Fatal("protected handler ran after limiter store error")
	}
}

type failingStore struct{}

func (failingStore) Allow(context.Context, string, int, time.Duration) (Decision, error) {
	return Decision{}, context.DeadlineExceeded
}
