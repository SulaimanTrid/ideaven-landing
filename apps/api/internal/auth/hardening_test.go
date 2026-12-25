package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"golang.org/x/oauth2"

	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/sms"
)

func TestNormalizeEmail(t *testing.T) {
	cases := map[string]string{
		"  Ada@Example.COM ": "ada@example.com",
		"ada@example.com":    "ada@example.com",
	}
	for input, want := range cases {
		if got := NormalizeEmail(input); got != want {
			t.Fatalf("NormalizeEmail(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestNormalizePhoneE164(t *testing.T) {
	valid := map[string]string{
		"+6281234567890":      "+6281234567890",
		"+62 812-3456-7890":   "+6281234567890",
		"(+62) 812.3456.7890": "+6281234567890",
		"006281234567890":     "+6281234567890",
		"+14155550123":        "+14155550123",
	}
	for input, want := range valid {
		got, err := NormalizePhone(input)
		if err != nil {
			t.Fatalf("NormalizePhone(%q) error: %v", input, err)
		}
		if got != want {
			t.Fatalf("NormalizePhone(%q) = %q, want %q", input, got, want)
		}
	}
	invalid := []string{"", "08123456789", "+0123456789", "+123", "abc", "+62abc1234567", "++6281234567890"}
	for _, input := range invalid {
		if _, err := NormalizePhone(input); err == nil {
			t.Fatalf("NormalizePhone(%q) should fail", input)
		}
	}
}

func TestDetectIdentifier(t *testing.T) {
	cases := []struct {
		input string
		kind  IdentifierKind
		value string
	}{
		{"ada", IdentifierUsername, "ada"},
		{"ada_123", IdentifierUsername, "ada_123"},
		{"  Ada@Example.com ", IdentifierEmail, "ada@example.com"},
		{"+62 812-3456-7890", IdentifierPhone, "+6281234567890"},
		{"006281234567890", IdentifierPhone, "+6281234567890"},
		{"+invalid", IdentifierPhone, "+invalid"},
	}
	for _, tc := range cases {
		kind, value := DetectIdentifier(tc.input)
		if kind != tc.kind || value != tc.value {
			t.Fatalf("DetectIdentifier(%q) = (%q, %q), want (%q, %q)", tc.input, kind, value, tc.kind, tc.value)
		}
	}
}

func TestGenerateOTPIsSixDigits(t *testing.T) {
	pattern := regexp.MustCompile(`^[0-9]{6}$`)
	seen := map[string]bool{}
	for i := 0; i < 200; i++ {
		code, err := generateOTP()
		if err != nil {
			t.Fatalf("generateOTP: %v", err)
		}
		if !pattern.MatchString(code) {
			t.Fatalf("OTP %q is not six digits", code)
		}
		seen[code] = true
	}
	if len(seen) < 50 {
		t.Fatalf("OTP generator looks non-random: only %d unique codes in 200 tries", len(seen))
	}
}

func TestOTPHashIsBoundToSecretAndPhone(t *testing.T) {
	s1 := &Service{secret: []byte("secret-one-secret-one-secret-one!")}
	s2 := &Service{secret: []byte("secret-two-secret-two-secret-two!")}
	h1 := s1.otpHash("+6281234567890", "123456")
	h2 := s1.otpHash("+6281234567891", "123456")
	h3 := s2.otpHash("+6281234567890", "123456")
	if h1 == h2 || h1 == h3 {
		t.Fatal("OTP hash must depend on both phone and server secret")
	}
	if strings.Contains(h1, "123456") {
		t.Fatal("OTP hash must not contain the raw code")
	}
}

func TestPhoneOTPUnavailableWithoutProvider(t *testing.T) {
	s := &Service{secret: []byte("secret"), logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	s.SetPhoneVerificationEnabled(true)
	err := s.SendPhoneOTP(context.Background(), "user-1", "+6281234567890")
	var apiErr *httpx.Error
	if !errors.As(err, &apiErr) || apiErr.Status != http.StatusServiceUnavailable || apiErr.Code != httpx.CodeSMSNotConfigured {
		t.Fatalf("expected 503 SMS_NOT_CONFIGURED, got %v", err)
	}
	err = s.VerifyPhoneOTP(context.Background(), "user-1", "+6281234567890", "123456")
	if !errors.As(err, &apiErr) || apiErr.Code != httpx.CodeSMSNotConfigured {
		t.Fatalf("verify must also report SMS_NOT_CONFIGURED, got %v", err)
	}
}

func TestSMSUnconfiguredNeverPretendsToSend(t *testing.T) {
	var p sms.Provider = sms.Unconfigured{}
	if err := p.SendVerificationCode(context.Background(), "+6281234567890", "123456"); !errors.Is(err, sms.ErrNotConfigured) {
		t.Fatalf("expected ErrNotConfigured, got %v", err)
	}
}

func TestMockSMSProviderRecordsOnlyInTests(t *testing.T) {
	mock := sms.NewMockProvider()
	if err := mock.SendVerificationCode(context.Background(), "+6281234567890", "654321"); err != nil {
		t.Fatal(err)
	}
	code, ok := mock.LastCode("+6281234567890")
	if !ok || code != "654321" {
		t.Fatalf("mock did not capture code: %q %v", code, ok)
	}
}

func TestLogMailerNeverLogsTokenOrLink(t *testing.T) {
	var buf bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&buf, nil))
	mailer := NewLogMailer(logger)
	token := "selector.super-secret-verifier"
	link := "http://localhost:3000/verify-email?token=" + token
	if err := mailer.SendEmailVerification(context.Background(), "ada@example.com", link, "selector"); err != nil {
		t.Fatal(err)
	}
	if err := mailer.SendPasswordReset(context.Background(), "ada@example.com", link, "selector"); err != nil {
		t.Fatal(err)
	}
	logged := buf.String()
	if strings.Contains(logged, token) || strings.Contains(logged, "super-secret-verifier") || strings.Contains(logged, "token=") {
		t.Fatalf("log mailer leaked token or link: %s", logged)
	}
}

func TestOAuthConfiguredFlags(t *testing.T) {
	s := &Service{oauth: map[string]*oauth2.Config{
		"google": {}, "github": {}, "gitlab": {},
	}}
	got := s.OAuthConfigured()
	for _, provider := range []string{"google", "github", "gitlab"} {
		if !got[provider] {
			t.Fatalf("expected %s configured", provider)
		}
	}
	if got["facebook"] {
		t.Fatal("unexpected facebook configured")
	}
	if got["discord"] {
		t.Fatal("unexpected discord configured without credentials")
	}
}

// Discord is only advertised when its verified-email proof is enforced; a
// profile with verified=false must never create an account.
func TestOAuthConfiguredDoesNotEnableFacebookWithCredentials(t *testing.T) {
	s := &Service{oauth: map[string]*oauth2.Config{
		"facebook": {ClientID: "id", ClientSecret: "secret"},
		"discord":  {ClientID: "id", ClientSecret: "secret"},
	}}
	got := s.OAuthConfigured()
	if got["facebook"] {
		t.Fatal("facebook must stay disabled even with credentials")
	}
	if !got["discord"] {
		t.Fatal("discord should be enabled when verified-email check is enforced and credentials are complete")
	}
}

func TestOAuthAuthorizeURLIncludesPKCEChallenge(t *testing.T) {
	s := &Service{oauth: map[string]*oauth2.Config{
		"google": {
			ClientID:     "id",
			ClientSecret: "secret",
			RedirectURL:  "http://localhost:8090/api/auth/oauth/google/callback",
			Scopes:       []string{"openid", "email"},
			Endpoint: oauth2.Endpoint{
				AuthURL:  "https://accounts.google.com/o/oauth2/v2/auth",
				TokenURL: "https://oauth2.googleapis.com/token",
			},
		},
	}}
	u, state, verifier, err := s.OAuthAuthorizeURLWithPKCE("google", "/dashboard")
	if err != nil {
		t.Fatalf("authorize url: %v", err)
	}
	if state == "" || verifier == "" {
		t.Fatalf("state and verifier must be non-empty: %q %q", state, verifier)
	}
	if !strings.Contains(u, "code_challenge=") || !strings.Contains(u, "code_challenge_method=S256") {
		t.Fatalf("authorize URL missing PKCE S256 challenge: %s", u)
	}
}

func TestOAuthProviderScopes(t *testing.T) {
	cfgs := buildOAuthConfigs(config.OAuthConfig{
		RedirectBase:   "http://localhost:8090",
		GoogleClientID: "id", GoogleClientSecret: "secret",
		GitHubClientID: "id", GitHubClientSecret: "secret",
		GitLabClientID: "id", GitLabClientSecret: "secret",
	})
	if strings.Join(cfgs["github"].Scopes, " ") != "read:user user:email" {
		t.Fatalf("github scopes = %v", cfgs["github"].Scopes)
	}
	if strings.Join(cfgs["gitlab"].Scopes, " ") != "read_user email profile" {
		t.Fatalf("gitlab scopes = %v", cfgs["gitlab"].Scopes)
	}
	if strings.Join(cfgs["google"].Scopes, " ") != "openid profile email" {
		t.Fatalf("google scopes = %v", cfgs["google"].Scopes)
	}
}

func TestCompleteOAuthLinkRejectsMalformedTokenWithoutDatabase(t *testing.T) {
	s := &Service{secret: []byte("secret")}
	_, _, _, err := s.CompleteOAuthLink(context.Background(), "garbage", "password")
	var apiErr *httpx.Error
	if !errors.As(err, &apiErr) || apiErr.Status != http.StatusBadRequest || apiErr.Code != httpx.CodeTokenInvalid {
		t.Fatalf("expected TOKEN_INVALID, got %v", err)
	}
}

func TestOAuthCallbackRejectsStateMismatch(t *testing.T) {
	s := &Service{oauth: map[string]*oauth2.Config{"google": {ClientID: "id", ClientSecret: "secret"}}}
	handler := NewHandler(s, config.CookieConfig{Name: "ideaven_session"}, "http://localhost:3000")

	req := httptest.NewRequest(http.MethodGet, "/api/auth/oauth/google/callback?code=abc&state=evil", nil)
	req.SetPathValue("provider", "google")
	req.AddCookie(&http.Cookie{Name: "oauth_provider", Value: "google"})
	req.AddCookie(&http.Cookie{Name: "oauth_state", Value: "expected"})
	req.AddCookie(&http.Cookie{Name: "oauth_verifier", Value: "verifier"})
	rec := httptest.NewRecorder()
	handler.OAuthCallback(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("state mismatch status = %d, want 400", rec.Code)
	}
	var payload map[string]map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("invalid json: %v", err)
	}
	if payload["error"]["code"] != httpx.CodeInvalidCreds {
		t.Fatalf("unexpected error code: %v", payload)
	}
}

func TestOAuthCallbackRequiresPKCEVerifier(t *testing.T) {
	s := &Service{oauth: map[string]*oauth2.Config{"google": {ClientID: "id", ClientSecret: "secret"}}}
	handler := NewHandler(s, config.CookieConfig{Name: "ideaven_session"}, "http://localhost:3000")

	req := httptest.NewRequest(http.MethodGet, "/api/auth/oauth/google/callback?code=abc&state=ok", nil)
	req.SetPathValue("provider", "google")
	req.AddCookie(&http.Cookie{Name: "oauth_provider", Value: "google"})
	req.AddCookie(&http.Cookie{Name: "oauth_state", Value: "ok"})
	rec := httptest.NewRecorder()
	handler.OAuthCallback(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("missing verifier status = %d, want 400", rec.Code)
	}
}

func TestOAuthCallbackRejectsProviderMismatch(t *testing.T) {
	s := &Service{oauth: map[string]*oauth2.Config{"google": {ClientID: "id", ClientSecret: "secret"}}}
	handler := NewHandler(s, config.CookieConfig{Name: "ideaven_session"}, "http://localhost:3000")

	req := httptest.NewRequest(http.MethodGet, "/api/auth/oauth/google/callback?code=abc&state=ok", nil)
	req.SetPathValue("provider", "google")
	req.AddCookie(&http.Cookie{Name: "oauth_provider", Value: "gitlab"})
	req.AddCookie(&http.Cookie{Name: "oauth_state", Value: "ok"})
	req.AddCookie(&http.Cookie{Name: "oauth_verifier", Value: "verifier"})
	rec := httptest.NewRecorder()
	handler.OAuthCallback(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("provider mismatch status = %d, want 400", rec.Code)
	}
}

func TestFacebookScopesAreSeparateValues(t *testing.T) {
	cfg := config.OAuthConfig{RedirectBase: "http://localhost:8090", FacebookClientID: "fb-id", FacebookClientSecret: "fb-secret"}
	got := buildOAuthConfigs(cfg)
	if len(got["facebook"].Scopes) != 2 || got["facebook"].Scopes[0] != "email" || got["facebook"].Scopes[1] != "public_profile" {
		t.Fatalf("facebook scopes = %v", got["facebook"].Scopes)
	}
}
