package auth

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"golang.org/x/oauth2"

	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/database"
	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/session"
	"ideaven/apps/api/internal/user"
)

// ---- mock mailer -------------------------------------------------------------

type captureMailer struct {
	verificationLinks []string
	resetLinks        []string
}

func (m *captureMailer) SendEmailVerification(ctx context.Context, to, link, operationID string) error {
	m.verificationLinks = append(m.verificationLinks, link)
	return nil
}

func (m *captureMailer) SendPasswordReset(ctx context.Context, to, link, operationID string) error {
	m.resetLinks = append(m.resetLinks, link)
	return nil
}

// ---- mock OAuth provider -----------------------------------------------------

type mockOAuthProvider struct {
	token   string
	profile string
	codes   map[string]bool
}

func (m *mockOAuthProvider) tokenHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if err := r.ParseForm(); err != nil {
		http.Error(w, "bad form", http.StatusBadRequest)
		return
	}
	if !m.codes[r.FormValue("code")] {
		http.Error(w, "invalid code", http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	io.WriteString(w, `{"access_token":"`+m.token+`","token_type":"Bearer"}`)
}

func (m *mockOAuthProvider) profileHandler(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Authorization") != "Bearer "+m.token {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	io.WriteString(w, m.profile)
}

// ---- test harness ------------------------------------------------------------

func oauthTestDSN() string {
	if dsn := os.Getenv("TEST_DATABASE_URL"); dsn != "" {
		return dsn
	}
	return "postgres://ideaven:ideaven@127.0.0.1:5432/ideaven_test?sslmode=disable"
}

var oauthTestSecret = bytes.Repeat([]byte{0xa5}, 32)

type oauthHarness struct {
	db      *sql.DB
	service *Service
	mailer  *captureMailer
	mock    *mockTransport
}

func newOAuthHarness(t *testing.T) *oauthHarness {
	t.Helper()

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := database.EnsureDatabase(ctx, oauthTestDSN()); err != nil {
		t.Skipf("test database unavailable: %v", err)
	}
	db, err := database.Connect(ctx, oauthTestDSN())
	if err != nil {
		t.Skipf("test database unavailable: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	if err := database.Migrate(db); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	if _, err := db.Exec(`TRUNCATE users, sessions, provider_accounts CASCADE`); err != nil {
		t.Fatalf("truncate: %v", err)
	}

	cfg := config.Config{
		Env:            config.EnvDevelopment,
		Addr:           ":0",
		ReadTimeout:    5 * time.Second,
		WriteTimeout:   5 * time.Second,
		AllowedOrigins: []string{"http://localhost:3000"},
		DatabaseURL:    oauthTestDSN(),
		SessionSecret:  oauthTestSecret,
		AppURL:         "http://localhost:3000",
		SessionTTL:     7 * 24 * time.Hour,
		ResetTokenTTL:  time.Hour,
		VerifyTokenTTL: 24 * time.Hour,
		Cookie: config.CookieConfig{
			Name: "ideaven_session", Secure: false, HTTPOnly: true,
			SameSite: "Lax", Path: "/", MaxAge: 7 * 24 * time.Hour,
		},
	}

	originalTransport := http.DefaultTransport
	mock := &mockTransport{responses: make(map[string]mockResponse)}
	http.DefaultTransport = mock

	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	mailer := &captureMailer{}

	s := &Service{
		users:      user.NewStore(db),
		sessions:   session.NewStore(db),
		resets:     &tokenStore{db: db, table: "password_reset_tokens"},
		verifies:   &tokenStore{db: db, table: "email_verification_tokens"},
		secret:     cfg.SessionSecret,
		mailer:     mailer,
		appURL:     cfg.AppURL,
		sessionTTL: cfg.SessionTTL,
		resetTTL:   cfg.ResetTokenTTL,
		verifyTTL:  cfg.VerifyTokenTTL,
		logger:     logger,
		oauth:      map[string]*oauth2.Config{},
		oauthBase:  "http://localhost:8090",
		db:         db,
	}

	t.Cleanup(func() {
		db.Close()
		http.DefaultTransport = originalTransport
	})

	return &oauthHarness{db: db, service: s, mailer: mailer, mock: mock}
}

func (h *oauthHarness) registerProvider(name, token, profile, validCode string) *httptest.Server {
	prov := &mockOAuthProvider{
		token:   token,
		profile: profile,
		codes:   map[string]bool{validCode: true},
	}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /token", prov.tokenHandler)
	mux.HandleFunc("GET /userinfo", prov.profileHandler)
	srv := httptest.NewServer(mux)

	h.service.oauth[name] = &oauth2.Config{
		ClientID:     "test-client-id",
		ClientSecret: "test-client-secret",
		RedirectURL:  h.service.oauthBase + "/api/auth/oauth/" + name + "/callback",
		Scopes:       []string{"openid", "profile", "email"},
		Endpoint: oauth2.Endpoint{
			AuthURL:  srv.URL + "/authorize",
			TokenURL: srv.URL + "/token",
		},
	}

	// Mock the provider's userinfo URL so fetchOAuthProfile returns the
	// fixture profile instead of calling the real provider.
	var profileURL string
	switch name {
	case "google":
		profileURL = "https://www.googleapis.com/oauth2/v2/userinfo"
	case "facebook":
		profileURL = "https://graph.facebook.com/me"
	case "discord":
		profileURL = "https://discord.com/api/users/@me"
	case "github":
		profileURL = "https://api.github.com/user"
	case "gitlab":
		profileURL = "https://gitlab.com/api/v4/user"
	}
	if profileURL != "" {
		h.mock.responses[profileURL] = mockResponse{
			status: 200,
			body:   profile,
			headers: http.Header{
				"Content-Type": []string{"application/json"},
			},
		}
	}

	return srv
}

// ---- google profile fixtures -------------------------------------------------

const googleProfile = `{
  "id": "google-12345",
  "email": "ada.lovelace@gmail.com",
  "verified_email": true,
  "name": "Ada Lovelace",
  "picture": "https://example.com/avatar.jpg"
}`

const discordProfile = `{
  "id": "discord-67890",
  "email": "ada@example.com",
  "verified": true,
  "username": "adalovelace",
  "global_name": "Ada Lovelace",
  "avatar": "abc123"
}`

// ---- tests -------------------------------------------------------------------

func TestOAuthAuthorizeURLUnconfiguredProvider(t *testing.T) {
	h := newOAuthHarness(t)
	_, _, err := h.service.OAuthAuthorizeURL("nonexistent", "/dashboard")
	if err == nil {
		t.Fatal("expected error for unconfigured provider")
	}
	var apiErr *httpx.Error
	if !errors.As(err, &apiErr) || apiErr.Status != http.StatusBadRequest {
		t.Fatalf("expected BadRequest, got %v", err)
	}
}

func TestOAuthAuthorizeURLConfiguredProvider(t *testing.T) {
	h := newOAuthHarness(t)
	srv := h.registerProvider("google", "tok", googleProfile, "auth-code-1")
	defer srv.Close()

	url, state, err := h.service.OAuthAuthorizeURL("google", "/dashboard")
	if err != nil {
		t.Fatalf("authorize URL: %v", err)
	}
	if state == "" {
		t.Fatal("state nonce must not be empty")
	}
	if !strings.Contains(url, "state="+state) {
		t.Fatalf("URL must contain state param: %q", url)
	}
	if !strings.Contains(url, "redirect_uri=") {
		t.Fatalf("URL must contain redirect_uri: %q", url)
	}
	if !strings.Contains(url, "client_id=") {
		t.Fatalf("URL must contain client_id: %q", url)
	}
	if !strings.Contains(url, "code_challenge=") {
		t.Fatalf("URL must contain PKCE code_challenge: %q", url)
	}
}

func TestOAuthLoginOrCreateUnconfiguredProvider(t *testing.T) {
	h := newOAuthHarness(t)
	_, _, err := h.service.OAuthLoginOrCreate(context.Background(), "nonexistent", "any-code")
	if err == nil {
		t.Fatal("expected error for unconfigured provider")
	}
}

func TestOAuthLoginOrCreateInvalidCode(t *testing.T) {
	h := newOAuthHarness(t)
	srv := h.registerProvider("google", "tok", googleProfile, "auth-code-1")
	defer srv.Close()

	_, _, err := h.service.OAuthLoginOrCreate(context.Background(), "google", "bad-code")
	if err == nil {
		t.Fatal("expected error for invalid code")
	}
}

func TestOAuthLoginOrCreateNewAccount(t *testing.T) {
	h := newOAuthHarness(t)
	srv := h.registerProvider("google", "tok", googleProfile, "auth-code-1")
	defer srv.Close()

	u, token, err := h.service.OAuthLoginOrCreate(context.Background(), "google", "auth-code-1")
	if err != nil {
		t.Fatalf("oauth login/create: %v", err)
	}
	if u.Email != "ada.lovelace@gmail.com" {
		t.Fatalf("unexpected email: %s", u.Email)
	}
	if u.DisplayName != "Ada Lovelace" {
		t.Fatalf("unexpected display name: %s", u.DisplayName)
	}
	if u.Username != "ada-lovelace" {
		t.Fatalf("unexpected username: %s", u.Username)
	}
	if u.PasswordHash != "" {
		t.Fatal("provider-authenticated account must have no password hash")
	}
	if token == "" {
		t.Fatal("must return a session token")
	}
	pa, err := h.service.users.FindProviderAccount(context.Background(), "google", "google-12345")
	if err != nil {
		t.Fatalf("provider account not linked: %v", err)
	}
	if pa.UserID != u.ID {
		t.Fatalf("provider account linked to wrong user: %s vs %s", pa.UserID, u.ID)
	}
}

func TestOAuthLoginOrCreateExistingLinkedAccount(t *testing.T) {
	h := newOAuthHarness(t)
	srv := h.registerProvider("google", "tok", googleProfile, "auth-code-1")
	defer srv.Close()

	u1, token1, err := h.service.OAuthLoginOrCreate(context.Background(), "google", "auth-code-1")
	if err != nil {
		t.Fatalf("first login: %v", err)
	}

	u2, token2, err := h.service.OAuthLoginOrCreate(context.Background(), "google", "auth-code-1")
	if err != nil {
		t.Fatalf("second login: %v", err)
	}
	if u1.ID != u2.ID {
		t.Fatal("same provider account must resolve to the same user")
	}
	if token1 == token2 {
		t.Fatal("second login should mint a fresh session token")
	}
}

// Matching provider email must NOT auto-link: the callback returns a pending
// link token, and the provider stays unlinked until the password is proven.
func TestOAuthMatchingEmailRequiresExplicitLinking(t *testing.T) {
	h := newOAuthHarness(t)
	srv := h.registerProvider("google", "tok", googleProfile, "auth-code-1")
	defer srv.Close()

	hash, err := HashPassword("local-password-1")
	if err != nil {
		t.Fatal(err)
	}
	local, err := h.service.users.Create(context.Background(), user.NewUser{
		Email:        "ada.lovelace@gmail.com",
		Username:     "adalocal",
		PasswordHash: hash,
		DisplayName:  "Ada Local",
	})
	if err != nil {
		t.Fatalf("create local user: %v", err)
	}

	result, err := h.service.OAuthHandleCallback(context.Background(), "google", "auth-code-1", "", "", false)
	if err != nil {
		t.Fatalf("oauth callback: %v", err)
	}
	if result.Kind != OAuthKindLinkRequired || result.LinkToken == "" {
		t.Fatalf("expected pending link token, got kind=%q token=%q", result.Kind, result.LinkToken)
	}
	if _, err := h.service.users.FindProviderAccount(context.Background(), "google", "google-12345"); !errors.Is(err, user.ErrNotFound) {
		t.Fatalf("provider account must not be auto-linked, err=%v", err)
	}

	// Wrong password cannot complete the link.
	if _, _, _, err := h.service.CompleteOAuthLink(context.Background(), result.LinkToken, "wrong-password-1"); err == nil {
		t.Fatal("wrong password must not complete the link")
	}

	// The right password proves ownership, links the provider, and starts a session.
	linked, sessionToken, provider, err := h.service.CompleteOAuthLink(context.Background(), result.LinkToken, "local-password-1")
	if err != nil {
		t.Fatalf("complete link: %v", err)
	}
	if linked.ID != local.ID || provider != "google" || sessionToken == "" {
		t.Fatalf("unexpected link result: user=%v provider=%s tokenEmpty=%v", linked, provider, sessionToken == "")
	}
	pa, err := h.service.users.FindProviderAccount(context.Background(), "google", "google-12345")
	if err != nil {
		t.Fatalf("provider account not linked after password proof: %v", err)
	}
	if pa.UserID != local.ID {
		t.Fatal("provider account linked to wrong user after password proof")
	}
	// Single-use: the same token cannot be replayed.
	if _, _, _, err := h.service.CompleteOAuthLink(context.Background(), result.LinkToken, "local-password-1"); err == nil {
		t.Fatal("pending link token must be single-use")
	}
}

func TestOAuthUnverifiedProviderEmailRejected(t *testing.T) {
	h := newOAuthHarness(t)
	unverified := `{"id":"google-999","email":"ada.lovelace@gmail.com","verified_email":false,"name":"Ada"}`
	srv := h.registerProvider("google", "tok", unverified, "auth-code-1")
	defer srv.Close()

	_, _, err := h.service.OAuthLoginOrCreate(context.Background(), "google", "auth-code-1")
	if err == nil {
		t.Fatal("unverified provider email must be rejected")
	}
	var count int
	if err := h.db.QueryRow(`SELECT count(*) FROM users`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatalf("unverified provider email must not create a user, got %d", count)
	}
}

func TestLinkProviderAccountUnconfiguredProvider(t *testing.T) {
	h := newOAuthHarness(t)
	err := h.service.LinkProviderAccount(context.Background(), "some-user-id", "nonexistent", "any-code")
	if err == nil {
		t.Fatal("expected error for unconfigured provider")
	}
}

func TestLinkProviderAccountAlreadyLinkedToAnotherUser(t *testing.T) {
	h := newOAuthHarness(t)
	srv := h.registerProvider("discord", "tok", discordProfile, "auth-code-1")
	defer srv.Close()

	userA, err := h.service.users.Create(context.Background(), user.NewUser{
		Email:        "a@example.com", Username: "usera",
		PasswordHash: "hash-a", DisplayName: "User A",
	})
	if err != nil {
		t.Fatalf("create user A: %v", err)
	}
	userB, err := h.service.users.Create(context.Background(), user.NewUser{
		Email:        "b@example.com", Username: "userb",
		PasswordHash: "hash-b", DisplayName: "User B",
	})
	if err != nil {
		t.Fatalf("create user B: %v", err)
	}

	if err := h.service.LinkProviderAccount(context.Background(), userA.ID, "discord", "auth-code-1"); err != nil {
		t.Fatalf("link user A: %v", err)
	}

	err = h.service.LinkProviderAccount(context.Background(), userB.ID, "discord", "auth-code-1")
	if err == nil {
		t.Fatal("expected conflict when linking provider account to another user")
	}
	var apiErr *httpx.Error
	if !errors.As(err, &apiErr) || apiErr.Status != http.StatusConflict {
		t.Fatalf("expected Conflict, got %v", err)
	}
}

func TestLinkProviderAccountInvalidCode(t *testing.T) {
	h := newOAuthHarness(t)
	srv := h.registerProvider("discord", "tok", discordProfile, "auth-code-1")
	defer srv.Close()

	userA, err := h.service.users.Create(context.Background(), user.NewUser{
		Email:        "a@example.com", Username: "usera",
		PasswordHash: "hash-a", DisplayName: "User A",
	})
	if err != nil {
		t.Fatalf("create user A: %v", err)
	}

	err = h.service.LinkProviderAccount(context.Background(), userA.ID, "discord", "bad-code")
	if err == nil {
		t.Fatal("expected error for invalid code")
	}
}
