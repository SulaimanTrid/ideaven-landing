package auth_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"ideaven/apps/api/internal/auth"
	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/database"
)

// toggleMailer captures links and can be switched to simulate a provider
// failure (Resend error, timeout, or unavailable transport).
type toggleMailer struct {
	verificationLinks []string
	resetLinks        []string
	fail              bool
}

func (m *toggleMailer) SendEmailVerification(ctx context.Context, to, link, operationID string) error {
	m.verificationLinks = append(m.verificationLinks, link)
	if m.fail {
		return errors.New("provider unavailable")
	}
	return nil
}

func (m *toggleMailer) SendPasswordReset(ctx context.Context, to, link, operationID string) error {
	m.resetLinks = append(m.resetLinks, link)
	if m.fail {
		return errors.New("provider unavailable")
	}
	return nil
}

func (m *toggleMailer) lastVerificationToken() string {
	if len(m.verificationLinks) == 0 {
		return ""
	}
	_, token, _ := strings.Cut(m.verificationLinks[len(m.verificationLinks)-1], "token=")
	return token
}

func (m *toggleMailer) lastResetToken() string {
	if len(m.resetLinks) == 0 {
		return ""
	}
	_, token, _ := strings.Cut(m.resetLinks[len(m.resetLinks)-1], "token=")
	return token
}

func newDeliveryHarness(t *testing.T, mailer auth.Mailer) (*httptest.Server, *sql.DB, *bytes.Buffer) {
	t.Helper()
	dsn := testDSN()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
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
	if _, err := db.Exec(`TRUNCATE users CASCADE`); err != nil {
		t.Fatalf("truncate: %v", err)
	}

	cfg := config.Config{
		Env:            config.EnvDevelopment,
		AllowedOrigins: []string{"http://localhost:3000"},
		DatabaseURL:    dsn,
		SessionSecret:  testSecret,
		AppURL:         "http://localhost:3000",
		SessionTTL:     7 * 24 * time.Hour,
		ResetTokenTTL:  time.Hour,
		VerifyTokenTTL: 24 * time.Hour,
		Cookie: config.CookieConfig{
			Name: "ideaven_session", Secure: false, HTTPOnly: true,
			SameSite: "Lax", Path: "/", MaxAge: 7 * 24 * time.Hour,
		},
	}
	var logs bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logs, nil))
	service := auth.NewService(db, cfg, mailer, logger)
	handler := auth.NewHandler(service, cfg.Cookie, cfg.AppURL)

	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/auth/register", handler.Register)
	mux.HandleFunc("POST /api/auth/verify-email", handler.VerifyEmail)
	mux.HandleFunc("POST /api/auth/resend-verification", handler.ResendVerification)
	mux.HandleFunc("POST /api/auth/forgot-password", handler.ForgotPassword)
	mux.HandleFunc("POST /api/auth/validate-reset-token", handler.ValidateResetToken)
	mux.HandleFunc("POST /api/auth/reset-password", handler.ResetPassword)
	mux.HandleFunc("POST /api/auth/change-email", handler.ChangeEmail)
	mux.HandleFunc("POST /api/auth/login", handler.Login)
	mux.HandleFunc("GET /api/auth/me", handler.Me)

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	return server, db, &logs
}

func deliveryCall(t *testing.T, server *httptest.Server, method, path, body string, cookie *http.Cookie) (*http.Response, map[string]any) {
	t.Helper()
	req, err := http.NewRequest(method, server.URL+path, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if cookie != nil {
		req.AddCookie(cookie)
	}
	res, err := server.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	payload := map[string]any{}
	raw, _ := io.ReadAll(res.Body)
	if len(raw) > 0 {
		_ = decodeJSONBytes(raw, &payload)
	}
	return res, payload
}

func decodeJSONBytes(raw []byte, target any) error {
	return json.Unmarshal(raw, target)
}

func TestRegisterEmailFailureReturns503AndRevokesToken(t *testing.T) {
	mailer := &toggleMailer{fail: true}
	server, _, logs := newDeliveryHarness(t, mailer)

	res, payload := deliveryCall(t, server, http.MethodPost, "/api/auth/register",
		`{"email":"ada@example.com","username":"ada","password":"correct horse"}`, nil)
	if res.StatusCode != http.StatusServiceUnavailable || errorCode(payload) != "EMAIL_DELIVERY_UNAVAILABLE" {
		t.Fatalf("register with failed email: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
	if cookie := sessionCookie(t, res); cookie != nil {
		t.Fatal("failed registration must not start a session")
	}

	token := mailer.lastVerificationToken()
	if token == "" {
		t.Fatal("failing mailer should still capture the attempted link for this test")
	}
	// The token that was never delivered must not be usable.
	res, payload = deliveryCall(t, server, http.MethodPost, "/api/auth/verify-email",
		`{"token":"`+token+`"}`, nil)
	if res.StatusCode != http.StatusBadRequest || errorCode(payload) != "TOKEN_INVALID" {
		t.Fatalf("undelivered verification token still usable: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
	if strings.Contains(logs.String(), token) {
		t.Fatal("verification token leaked into logs")
	}
}

func TestForgotPasswordFailureReturns503AndRevokesToken(t *testing.T) {
	mailer := &toggleMailer{}
	server, _, logs := newDeliveryHarness(t, mailer)

	res, payload := deliveryCall(t, server, http.MethodPost, "/api/auth/register",
		`{"email":"ada@example.com","username":"ada","password":"correct horse"}`, nil)
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("register setup failed: status=%d payload=%v", res.StatusCode, payload)
	}

	mailer.fail = true
	res, payload = deliveryCall(t, server, http.MethodPost, "/api/auth/forgot-password",
		`{"email":"ada@example.com"}`, nil)
	if res.StatusCode != http.StatusServiceUnavailable || errorCode(payload) != "EMAIL_DELIVERY_UNAVAILABLE" {
		t.Fatalf("forgot password with failed email must not report success: status=%d code=%s", res.StatusCode, errorCode(payload))
	}

	token := mailer.lastResetToken()
	if token == "" {
		t.Fatal("failing mailer should capture attempted reset link")
	}
	res, payload = deliveryCall(t, server, http.MethodPost, "/api/auth/reset-password",
		`{"token":"`+token+`","password":"brand new password"}`, nil)
	if res.StatusCode != http.StatusBadRequest || errorCode(payload) != "TOKEN_INVALID" {
		t.Fatalf("undelivered reset token still usable: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
	if strings.Contains(logs.String(), token) {
		t.Fatal("reset token leaked into logs")
	}

	// The account password was not changed by the failed reset attempt.
	res, _ = deliveryCall(t, server, http.MethodPost, "/api/auth/login",
		`{"identifier":"ada@example.com","password":"correct horse"}`, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("original password should still work after revoked reset, status=%d", res.StatusCode)
	}
}

func TestResendVerificationFailureReturns503AndRevokesToken(t *testing.T) {
	mailer := &toggleMailer{}
	server, db, _ := newDeliveryHarness(t, mailer)

	res, _ := deliveryCall(t, server, http.MethodPost, "/api/auth/register",
		`{"email":"ada@example.com","username":"ada","password":"correct horse"}`, nil)
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("register setup failed: status=%d", res.StatusCode)
	}
	// Age the token past the per-account resend cooldown.
	if _, err := db.Exec(`UPDATE email_verification_tokens SET created_at = now() - interval '2 minutes'`); err != nil {
		t.Fatalf("age verification token: %v", err)
	}

	mailer.fail = true
	res, payload := deliveryCall(t, server, http.MethodPost, "/api/auth/resend-verification",
		`{"email":"ada@example.com"}`, nil)
	if res.StatusCode != http.StatusServiceUnavailable || errorCode(payload) != "EMAIL_DELIVERY_UNAVAILABLE" {
		t.Fatalf("resend verification with failed email: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
	token := mailer.lastVerificationToken()
	res, payload = deliveryCall(t, server, http.MethodPost, "/api/auth/verify-email",
		`{"token":"`+token+`"}`, nil)
	if res.StatusCode != http.StatusBadRequest || errorCode(payload) != "TOKEN_INVALID" {
		t.Fatalf("undelivered resend token still usable: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
}

func TestUnavailableMailerFailsClosedWith503(t *testing.T) {
	server, _, _ := newDeliveryHarness(t, auth.UnavailableMailer{})

	res, payload := deliveryCall(t, server, http.MethodPost, "/api/auth/register",
		`{"email":"ada@example.com","username":"ada","password":"correct horse"}`, nil)
	if res.StatusCode != http.StatusServiceUnavailable || errorCode(payload) != "EMAIL_DELIVERY_UNAVAILABLE" {
		t.Fatalf("unavailable mailer register: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
	if cookie := sessionCookie(t, res); cookie != nil {
		t.Fatal("unavailable mailer must not start a session on register")
	}

	res, payload = deliveryCall(t, server, http.MethodPost, "/api/auth/forgot-password",
		`{"email":"nobody@example.com"}`, nil)
	// Unknown address stays opaque (200) and no email is claimed for a real user.
	if res.StatusCode != http.StatusOK {
		t.Fatalf("unknown address forgot-password: status=%d payload=%v", res.StatusCode, payload)
	}
}

func TestChangeEmailFailureReturns503AndRevokesToken(t *testing.T) {
	mailer := &toggleMailer{}
	server, _, _ := newDeliveryHarness(t, mailer)

	res, _ := deliveryCall(t, server, http.MethodPost, "/api/auth/register",
		`{"email":"old@example.com","username":"ada","password":"correct horse"}`, nil)
	cookie := sessionCookie(t, res)
	if cookie == nil {
		t.Fatal("register did not set session cookie")
	}

	mailer.fail = true
	res, payload := deliveryCall(t, server, http.MethodPost, "/api/auth/change-email",
		`{"email":"new@example.com","password":"correct horse"}`, cookie)
	if res.StatusCode != http.StatusServiceUnavailable || errorCode(payload) != "EMAIL_DELIVERY_UNAVAILABLE" {
		t.Fatalf("change email with failed email: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
	token := mailer.lastVerificationToken()
	res, payload = deliveryCall(t, server, http.MethodPost, "/api/auth/verify-email",
		`{"token":"`+token+`"}`, nil)
	if res.StatusCode != http.StatusBadRequest || errorCode(payload) != "TOKEN_INVALID" {
		t.Fatalf("undelivered change-email token still usable: status=%d code=%s", res.StatusCode, errorCode(payload))
	}
}
