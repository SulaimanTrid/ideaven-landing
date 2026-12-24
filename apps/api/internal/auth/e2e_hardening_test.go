package auth_test

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"
)

// End-to-end HTTP tests against a real PostgreSQL scratch database with
// mocked external providers: email capture, SMS mock, and a mock OAuth
// transport that validates PKCE S256 and serves Google/GitHub/GitLab
// profiles. No real email, SMS, or network call to a provider is made.

type e2eProviderProfile struct {
	ID         string
	Email      string
	Name       string
	Verified   bool
	GitHubMail string // primary verified /user/emails entry
}

type e2eOAuthTransport struct {
	mu          sync.Mutex
	profiles    map[string]e2eProviderProfile // provider -> identity returned by token exchange
	codeFor     map[string]string             // provider -> accepted authorization code
	challenges  map[string]string             // provider -> expected S256 code_challenge
	real        http.RoundTripper
	lastRefresh string
}

func newE2EOAuthTransport() *e2eOAuthTransport {
	return &e2eOAuthTransport{
		profiles:   map[string]e2eProviderProfile{},
		codeFor:    map[string]string{},
		challenges: map[string]string{},
		real:       &http.Transport{},
	}
}

func (m *e2eOAuthTransport) set(provider string, profile e2eProviderProfile, code, challenge string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.profiles[provider] = profile
	m.codeFor[provider] = code
	m.challenges[provider] = challenge
}

func providerForURL(rawURL string) string {
	switch {
	case strings.Contains(rawURL, "googleapis.com") || strings.Contains(rawURL, "google.com/"):
		return "google"
	case strings.Contains(rawURL, "github.com/"):
		return "github"
	case strings.Contains(rawURL, "gitlab.com/"):
		return "gitlab"
	}
	return ""
}

func jsonResponse(req *http.Request, status int, body string) *http.Response {
	return &http.Response{
		StatusCode: status,
		Status:     fmt.Sprintf("%d %s", status, http.StatusText(status)),
		Header:     http.Header{"Content-Type": []string{"application/json"}},
		Body:       io.NopCloser(strings.NewReader(body)),
		Request:    req,
	}
}

func (m *e2eOAuthTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	if host := req.URL.Hostname(); host == "127.0.0.1" || host == "localhost" {
		return m.real.RoundTrip(req)
	}
	provider := providerForURL(req.URL.String())
	if provider == "" {
		return jsonResponse(req, http.StatusNotFound, `{"error":"unknown mock url"}`), nil
	}
	m.mu.Lock()
	defer m.mu.Unlock()

	// Token exchange: verify the authorization code and PKCE S256 verifier.
	if strings.Contains(req.URL.Path, "token") {
		if err := req.ParseForm(); err != nil {
			return jsonResponse(req, http.StatusBadRequest, `{"error":"bad_form"}`), nil
		}
		if req.Form.Get("code") != m.codeFor[provider] {
			return jsonResponse(req, http.StatusBadRequest, `{"error":"invalid_grant"}`), nil
		}
		verifier := req.Form.Get("code_verifier")
		if verifier == "" {
			return jsonResponse(req, http.StatusBadRequest, `{"error":"missing_code_verifier"}`), nil
		}
		sum := sha256.Sum256([]byte(verifier))
		if base64.RawURLEncoding.EncodeToString(sum[:]) != m.challenges[provider] {
			return jsonResponse(req, http.StatusBadRequest, `{"error":"invalid_pkce"}`), nil
		}
		if req.Form.Get("client_secret") == "" {
			return jsonResponse(req, http.StatusUnauthorized, `{"error":"missing_client_secret"}`), nil
		}
		return jsonResponse(req, http.StatusOK,
			`{"access_token":"mock-access-`+provider+`","token_type":"Bearer","refresh_token":"mock-refresh-`+provider+`","expires_in":3600}`), nil
	}

	// Userinfo endpoints require the bearer token issued above.
	if req.Header.Get("Authorization") != "Bearer mock-access-"+provider {
		return jsonResponse(req, http.StatusUnauthorized, `{"error":"invalid_token"}`), nil
	}
	profile := m.profiles[provider]
	switch provider {
	case "google":
		body, _ := json.Marshal(map[string]any{
			"id": profile.ID, "email": profile.Email, "verified_email": profile.Verified, "name": profile.Name,
		})
		return jsonResponse(req, http.StatusOK, string(body)), nil
	case "github":
		if req.URL.Path == "/user/emails" {
			body, _ := json.Marshal([]map[string]any{
				{"email": profile.GitHubMail, "primary": true, "verified": profile.Verified},
			})
			return jsonResponse(req, http.StatusOK, string(body)), nil
		}
		// Public /user email is deliberately untrusted in this mock.
		body, _ := json.Marshal(map[string]any{
			"id": profile.ID, "login": profile.Name, "name": profile.Name, "email": "public-untrusted@example.com",
		})
		return jsonResponse(req, http.StatusOK, string(body)), nil
	case "gitlab":
		confirmedAt := ""
		if profile.Verified {
			confirmedAt = "2024-01-01T00:00:00Z"
		}
		body, _ := json.Marshal(map[string]any{
			"id": profile.ID, "email": profile.Email, "name": profile.Name, "confirmed_at": confirmedAt,
		})
		return jsonResponse(req, http.StatusOK, string(body)), nil
	}
	return jsonResponse(req, http.StatusNotFound, `{"error":"unknown_provider"}`), nil
}

func useE2EOAuthTransport(t *testing.T) *e2eOAuthTransport {
	t.Helper()
	original := http.DefaultTransport
	hub := newE2EOAuthTransport()
	http.DefaultTransport = hub
	t.Cleanup(func() { http.DefaultTransport = original })
	return hub
}

func withoutRedirects(t *testing.T) *http.Client {
	t.Helper()
	return &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}

func getRaw(t *testing.T, h *harness, path string, cookie *http.Cookie, client *http.Client) *http.Response {
	t.Helper()
	if client == nil {
		client = h.server.Client()
	}
	req, err := http.NewRequest(http.MethodGet, h.server.URL+path, nil)
	if err != nil {
		t.Fatal(err)
	}
	if cookie != nil {
		req.AddCookie(cookie)
	}
	res, err := client.Do(req)
	if err != nil {
		t.Fatalf("GET %s: %v", path, err)
	}
	return res
}

func cookieByName(cookies []*http.Cookie, name string) *http.Cookie {
	for _, c := range cookies {
		if c.Name == name && c.Value != "" {
			return c
		}
	}
	return nil
}

func startOAuth(t *testing.T, h *harness, provider, query string, session *http.Cookie) (*url.URL, []*http.Cookie) {
	t.Helper()
	client := withoutRedirects(t)
	req, err := http.NewRequest(http.MethodGet, h.server.URL+"/api/auth/oauth/"+provider+"/authorize"+query, nil)
	if err != nil {
		t.Fatal(err)
	}
	if session != nil {
		req.AddCookie(session)
	}
	res, err := client.Do(req)
	if err != nil {
		t.Fatalf("authorize %s: %v", provider, err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusFound {
		raw, _ := io.ReadAll(res.Body)
		t.Fatalf("authorize %s status=%d body=%s", provider, res.StatusCode, raw)
	}
	location, err := url.Parse(res.Header.Get("Location"))
	if err != nil {
		t.Fatalf("authorize location: %v", err)
	}
	return location, res.Cookies()
}

func completeOAuth(t *testing.T, h *harness, provider, code string, authorizeURL *url.URL, cookies []*http.Cookie, session *http.Cookie) *http.Response {
	t.Helper()
	q := authorizeURL.Query()
	state := q.Get("state")
	if state == "" {
		t.Fatal("authorize URL has no state")
	}
	challenge := q.Get("code_challenge")
	if q.Get("code_challenge_method") != "S256" || challenge == "" {
		t.Fatalf("authorize URL missing PKCE S256: %s", authorizeURL.String())
	}
	if q.Get("client_id") == "" || q.Get("redirect_uri") == "" {
		t.Fatalf("authorize URL missing client_id/redirect_uri: %s", authorizeURL.String())
	}
	if q.Get("redirect_uri") != "http://localhost:8090/api/auth/oauth/"+provider+"/callback" {
		t.Fatalf("redirect_uri = %q", q.Get("redirect_uri"))
	}
	t.Helper()
	client := withoutRedirects(t)
	req, err := http.NewRequest(http.MethodGet, h.server.URL+"/api/auth/oauth/"+provider+"/callback?code="+url.QueryEscape(code)+"&state="+url.QueryEscape(state), nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range cookies {
		if c.Name != "oauth_next" && c.Name != "oauth_state" && c.Name != "oauth_verifier" && c.Name != "oauth_intent" && c.Name != "oauth_provider" {
			continue
		}
		req.AddCookie(c)
	}
	if session != nil {
		req.AddCookie(session)
	}
	res, err := client.Do(req)
	if err != nil {
		t.Fatalf("callback %s: %v", provider, err)
	}
	return res
}

// TestE2EAuthCoreFlows covers username/email/phone login, session persistence,
// logout, email verification + resend, and password reset end to end over HTTP.
func TestE2EAuthCoreFlows(t *testing.T) {
	h := newHarness(t)

	// --- register + session persistence + rotation + logout -----------------
	res, payload := call(t, h, http.MethodPost, "/api/auth/register", map[string]string{
		"email": "E2E.User@Example.com", "username": "e2euser", "password": "correct horse battery",
		"phone": "+62 812-0000-1111",
	}, nil)
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("register status=%d body=%v", res.StatusCode, payload)
	}
	session1 := sessionCookie(t, res)
	if session1 == nil || !session1.HttpOnly || session1.SameSite != http.SameSiteLaxMode {
		t.Fatalf("session cookie flags wrong: %+v", session1)
	}
	if userOf(payload)["email"] != "e2e.user@example.com" || userOf(payload)["phone"] != "+6281200001111" {
		t.Fatalf("normalization failed: %v", userOf(payload))
	}
	// Persistence across an independent request.
	res, me := call(t, h, http.MethodGet, "/api/auth/me", nil, session1)
	if res.StatusCode != http.StatusOK || userOf(me)["username"] != "e2euser" {
		t.Fatalf("me status=%d body=%v", res.StatusCode, me)
	}

	// Login by username, email, and (after verification) phone. Each login
	// rotates the session when the old cookie is presented.
	res, _ = login(t, h, "e2euser", "correct horse battery")
	if res.StatusCode != http.StatusOK {
		t.Fatalf("username login status=%d", res.StatusCode)
	}
	res, _ = login(t, h, "E2E.USER@example.com", "correct horse battery")
	if res.StatusCode != http.StatusOK {
		t.Fatalf("email login status=%d", res.StatusCode)
	}
	res, _ = login(t, h, "+6281200001111", "correct horse battery")
	if res.StatusCode != http.StatusUnauthorized {
		t.Fatalf("unverified phone login must fail: %d", res.StatusCode)
	}

	// Session fixation defense: login presenting old cookie invalidates it.
	res, _ = loginWithCookie(t, h, "e2euser", "correct horse battery", session1)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("login with existing cookie status=%d", res.StatusCode)
	}
	rotated := sessionCookie(t, res)
	if rotated == nil || rotated.Value == session1.Value {
		t.Fatal("login must issue a new session identifier")
	}
	if res, _ := call(t, h, http.MethodGet, "/api/auth/me", nil, session1); res.StatusCode != http.StatusUnauthorized {
		t.Fatal("old session survived login rotation")
	}
	if res, _ := call(t, h, http.MethodGet, "/api/auth/me", nil, rotated); res.StatusCode != http.StatusOK {
		t.Fatal("new session rejected")
	}

	// Absolute session lifetime: an active session older than 30 days dies.
	selector, _, _ := strings.Cut(rotated.Value, ".")
	if _, err := h.db.Exec(`UPDATE sessions SET created_at = now() - interval '31 days' WHERE selector = $1`, selector); err != nil {
		t.Fatalf("age session: %v", err)
	}
	if res, _ := call(t, h, http.MethodGet, "/api/auth/me", nil, rotated); res.StatusCode != http.StatusUnauthorized {
		t.Fatal("session older than absolute lifetime accepted")
	}

	// Logout invalidates the session server-side and clears the cookie.
	res, _ = call(t, h, http.MethodPost, "/api/auth/login", map[string]string{
		"identifier": "e2euser", "password": "correct horse battery",
	}, nil)
	live := sessionCookie(t, res)
	res, _ = call(t, h, http.MethodPost, "/api/auth/logout", nil, live)
	if res.StatusCode != http.StatusOK || cookieByName(res.Cookies(), "ideaven_session") != nil {
		t.Fatal("logout did not clear the session cookie")
	}
	if res, _ := call(t, h, http.MethodGet, "/api/auth/me", nil, live); res.StatusCode != http.StatusUnauthorized {
		t.Fatal("session survived logout")
	}

	// --- email verification + resend cooldown --------------------------------
	res, _ = login(t, h, "e2euser", "correct horse battery")
	live = sessionCookie(t, res)
	if _, err := h.db.Exec(`UPDATE email_verification_tokens SET created_at = now() - interval '2 minutes'`); err != nil {
		t.Fatal(err)
	}
	res, _ = call(t, h, http.MethodPost, "/api/auth/resend-verification", map[string]string{"email": "e2e.user@example.com"}, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("resend status=%d", res.StatusCode)
	}
	token := h.mailer.lastVerificationToken()
	if token == "" {
		t.Fatal("no verification token captured")
	}
	// Immediate second resend is throttled silently (uniform 200, no new mail).
	before := len(h.mailer.verificationLinks)
	res, _ = call(t, h, http.MethodPost, "/api/auth/resend-verification", map[string]string{"email": "e2e.user@example.com"}, nil)
	if res.StatusCode != http.StatusOK || len(h.mailer.verificationLinks) != before {
		t.Fatalf("resend cooldown not enforced: status=%d mails=%d", res.StatusCode, len(h.mailer.verificationLinks))
	}
	res, _ = call(t, h, http.MethodPost, "/api/auth/verify-email", map[string]string{"token": token}, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("verify email status=%d body=%v", res.StatusCode, res)
	}
	if res, payload := call(t, h, http.MethodGet, "/api/auth/me", nil, live); res.StatusCode != http.StatusOK || userOf(payload)["emailVerified"] != true {
		t.Fatalf("email not marked verified: %v", payload)
	}
	if res, _ := call(t, h, http.MethodPost, "/api/auth/verify-email", map[string]string{"token": token}, nil); res.StatusCode != http.StatusBadRequest {
		t.Fatal("verification token replay accepted")
	}

	// --- OTP verification + phone login -------------------------------------
	res, sent := call(t, h, http.MethodPost, "/api/auth/phone/send", map[string]string{"phone": "+6281200001111"}, live)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("phone send status=%d body=%v", res.StatusCode, sent)
	}
	code, ok := h.smsMock.LastCode("+6281200001111")
	if !ok {
		t.Fatal("SMS mock received no code")
	}
	if strings.Contains(fmt.Sprint(sent), code) {
		t.Fatal("OTP leaked in API response")
	}
	res, _ = call(t, h, http.MethodPost, "/api/auth/phone/verify", map[string]string{"phone": "+6281200001111", "code": code}, live)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("phone verify status=%d", res.StatusCode)
	}
	res, _ = call(t, h, http.MethodPost, "/api/auth/phone/verify", map[string]string{"phone": "+6281200001111", "code": code}, live)
	if res.StatusCode == http.StatusOK {
		t.Fatal("OTP replay accepted")
	}
	res, _ = login(t, h, "+6281200001111", "correct horse battery")
	if res.StatusCode != http.StatusOK {
		t.Fatalf("phone login status=%d", res.StatusCode)
	}

	// --- password reset -----------------------------------------------------
	res, _ = call(t, h, http.MethodPost, "/api/auth/forgot-password", map[string]string{"email": "e2e.user@example.com"}, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("forgot status=%d", res.StatusCode)
	}
	resetToken := h.mailer.lastResetToken()
	if resetToken == "" {
		t.Fatal("no reset token captured")
	}
	// Immediate second request is throttled silently.
	before = len(h.mailer.resetLinks)
	call(t, h, http.MethodPost, "/api/auth/forgot-password", map[string]string{"email": "e2e.user@example.com"}, nil)
	if len(h.mailer.resetLinks) != before {
		t.Fatal("password reset cooldown not enforced")
	}
	if res, _ := call(t, h, http.MethodPost, "/api/auth/validate-reset-token", map[string]string{"token": resetToken}, nil); res.StatusCode != http.StatusOK {
		t.Fatal("reset token rejected before use")
	}
	if res, _ := call(t, h, http.MethodPost, "/api/auth/reset-password", map[string]string{"token": resetToken, "password": "brand new password"}, nil); res.StatusCode != http.StatusOK {
		t.Fatal("reset password failed")
	}
	if res, _ := call(t, h, http.MethodPost, "/api/auth/reset-password", map[string]string{"token": resetToken, "password": "another password"}, nil); res.StatusCode == http.StatusOK {
		t.Fatal("reset token replay accepted")
	}
	if res, _ := login(t, h, "e2euser", "correct horse battery"); res.StatusCode == http.StatusOK {
		t.Fatal("old password still works after reset")
	}
	if res, _ := login(t, h, "e2euser", "brand new password"); res.StatusCode != http.StatusOK {
		t.Fatalf("new password rejected after reset: %d", res.StatusCode)
	}
}

func loginWithCookie(t *testing.T, h *harness, identifier, password string, cookie *http.Cookie) (*http.Response, map[string]any) {
	t.Helper()
	return call(t, h, http.MethodPost, "/api/auth/login", map[string]string{
		"identifier": identifier, "password": password,
	}, cookie)
}

// TestE2EOAuthProvidersMocked covers Google, GitHub, and GitLab authorization
// with a mock provider transport: PKCE S256 validation, state validation,
// account creation with verified provider email, returning-user login,
// explicit account linking with password, signed-in link intent, unlink
// protection, and no provider token persistence.
func TestE2EOAuthProvidersMocked(t *testing.T) {
	h := newHarness(t)
	hub := useE2EOAuthTransport(t)

	profiles := map[string]e2eProviderProfile{
		"google": {ID: "e2e-g-1", Email: "e2e.google@example.com", Name: "E2E Google", Verified: true},
		"github": {ID: "e2e-gh-1", Email: "e2e.github@example.com", Name: "E2E GitHub", Verified: true, GitHubMail: "e2e.github@example.com"},
		"gitlab": {ID: "e2e-gl-1", Email: "e2e.gitlab@example.com", Name: "E2E GitLab", Verified: true},
	}

	for provider, profile := range profiles {
		t.Run(provider, func(t *testing.T) {
			code := "code-" + provider
			authURL, cookies := startOAuth(t, h, provider, "?next=%2Fdashboard", nil)
			hub.set(provider, profile, code, authURL.Query().Get("code_challenge"))
			if cookieByName(cookies, "oauth_state") == nil || cookieByName(cookies, "oauth_verifier") == nil || cookieByName(cookies, "oauth_provider").Value != provider {
				t.Fatalf("authorize did not set state/verifier/provider cookies: %+v", cookies)
			}

			// Wrong state fails before touching the token endpoint.
			res := completeOAuthWithState(t, h, provider, "wrong-state", code, authURL, cookies, nil)
			if res.StatusCode != http.StatusBadRequest {
				t.Fatalf("wrong state status=%d", res.StatusCode)
			}
			res.Body.Close()

			// Correct flow creates the account and session.
			res = completeOAuth(t, h, provider, code, authURL, cookies, nil)
			body, _ := io.ReadAll(res.Body)
			res.Body.Close()
			if res.StatusCode != http.StatusFound {
				t.Fatalf("callback status=%d body=%s", res.StatusCode, body)
			}
			if loc := res.Header.Get("Location"); loc != "http://localhost:3000/dashboard" {
				t.Fatalf("callback redirect=%q", loc)
			}
			session := cookieByName(res.Cookies(), "ideaven_session")
			if session == nil {
				t.Fatal("oauth callback did not set session cookie")
			}
			// Provider tokens are never exposed in cookies or the redirect URL.
			for _, c := range res.Cookies() {
				if strings.Contains(c.Value, "mock-access") || strings.Contains(c.Value, "mock-refresh") {
					t.Fatal("provider token leaked into cookie")
				}
			}

			res, me := call(t, h, http.MethodGet, "/api/auth/me", nil, session)
			if res.StatusCode != http.StatusOK {
				t.Fatalf("me status=%d body=%v", res.StatusCode, me)
			}
			user := userOf(me)
			if user["email"] != profile.Email || user["emailVerified"] != true {
				t.Fatalf("unexpected oauth user: %v", user)
			}

			// Provider tokens are not persisted by the new flow.
			var access, refresh *string
			if err := h.db.QueryRow(`SELECT access_token, refresh_token FROM provider_accounts WHERE provider = $1 AND provider_user_id = $2`, provider, profile.ID).Scan(&access, &refresh); err != nil {
				t.Fatalf("read provider account: %v", err)
			}
			if (access != nil && *access != "") || (refresh != nil && *refresh != "") {
				t.Fatal("provider tokens must not be stored by the OAuth flow")
			}

			// Returning user logs into the same account.
			authURL2, cookies2 := startOAuth(t, h, provider, "", nil)
			hub.set(provider, profile, code, authURL2.Query().Get("code_challenge"))
			res = completeOAuth(t, h, provider, code, authURL2, cookies2, nil)
			res.Body.Close()
			if res.StatusCode != http.StatusFound {
				t.Fatalf("returning callback status=%d", res.StatusCode)
			}
			session2 := cookieByName(res.Cookies(), "ideaven_session")
			if session2 == nil {
				t.Fatal("returning oauth login did not set session")
			}
			res, me2 := call(t, h, http.MethodGet, "/api/auth/me", nil, session2)
			if res.StatusCode != http.StatusOK || userOf(me2)["id"] != user["id"] {
				t.Fatalf("returning oauth login mapped to a different account: %v", me2)
			}

			// Passwordless account with one provider cannot unlink its only method.
			res, unl := call(t, h, http.MethodDelete, "/api/auth/account/providers/"+provider, nil, session2)
			if res.StatusCode != http.StatusConflict {
				t.Fatalf("unlinking only sign-in method status=%d body=%v", res.StatusCode, unl)
			}
		})
	}

	// --- matching email requires explicit linking + password proof ----------
	res, _ := call(t, h, http.MethodPost, "/api/auth/register", map[string]string{
		"email": "e2e.link@example.com", "username": "linkuser", "password": "link password 1",
	}, nil)
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("register link user status=%d", res.StatusCode)
	}
	linkProfile := e2eProviderProfile{ID: "e2e-g-link", Email: "e2e.link@example.com", Name: "Google Link", Verified: true}
	authURL, cookies := startOAuth(t, h, "google", "", nil)
	hub.set("google", linkProfile, "code-link", authURL.Query().Get("code_challenge"))
	res = completeOAuth(t, h, "google", "code-link", authURL, cookies, nil)
	res.Body.Close()
	if res.StatusCode != http.StatusFound {
		t.Fatalf("link callback status=%d", res.StatusCode)
	}
	location, _ := url.Parse(res.Header.Get("Location"))
	if location.Path != "/link-account" || location.Query().Get("provider") != "google" {
		t.Fatalf("expected link-account redirect, got %s", location.String())
	}
	if cookieByName(res.Cookies(), "ideaven_session") != nil {
		t.Fatal("pending link callback must not start a session before proof")
	}
	linkToken := location.Query().Get("token")
	if linkToken == "" {
		t.Fatal("missing pending link token")
	}
	res, wrong := call(t, h, http.MethodPost, "/api/auth/oauth/link/complete", map[string]string{
		"token": linkToken, "password": "wrong password",
	}, nil)
	if res.StatusCode != http.StatusUnauthorized {
		t.Fatalf("wrong password link status=%d body=%v", res.StatusCode, wrong)
	}
	res, linked := call(t, h, http.MethodPost, "/api/auth/oauth/link/complete", map[string]string{
		"token": linkToken, "password": "link password 1",
	}, nil)
	if res.StatusCode != http.StatusOK || userOf(linked)["email"] != "e2e.link@example.com" {
		t.Fatalf("link complete status=%d body=%v", res.StatusCode, linked)
	}
	linkSession := sessionCookie(t, res)
	if linkSession == nil {
		t.Fatal("link complete did not set session")
	}
	res, providers := call(t, h, http.MethodGet, "/api/auth/account/providers", nil, linkSession)
	if res.StatusCode != http.StatusOK || !providerListed(providers, "google") {
		t.Fatalf("linked providers missing google: %d %v", res.StatusCode, providers)
	}
	// Link token is single-use.
	res, _ = call(t, h, http.MethodPost, "/api/auth/oauth/link/complete", map[string]string{
		"token": linkToken, "password": "link password 1",
	}, nil)
	if res.StatusCode == http.StatusOK {
		t.Fatal("pending link token replay accepted")
	}

	// --- signed-in link intent from Settings --------------------------------
	intentProfile := e2eProviderProfile{ID: "e2e-gl-intent", Email: "e2e.link@example.com", Name: "GitLab Intent", Verified: true}
	authURL, cookies = startOAuth(t, h, "gitlab", "?intent=link", linkSession)
	hub.set("gitlab", intentProfile, "code-intent", authURL.Query().Get("code_challenge"))
	res = completeOAuth(t, h, "gitlab", "code-intent", authURL, cookies, linkSession)
	res.Body.Close()
	if res.StatusCode != http.StatusFound {
		t.Fatalf("intent callback status=%d", res.StatusCode)
	}
	if loc := res.Header.Get("Location"); loc != "http://localhost:3000/settings/security" {
		t.Fatalf("intent redirect=%q", loc)
	}
	res, providers = call(t, h, http.MethodGet, "/api/auth/account/providers", nil, linkSession)
	if res.StatusCode != http.StatusOK || !providerListed(providers, "gitlab") {
		t.Fatalf("signed-in link intent did not link gitlab: %v", providers)
	}
	res, _ = call(t, h, http.MethodDelete, "/api/auth/account/providers/gitlab", nil, linkSession)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("unlink gitlab status=%d", res.StatusCode)
	}
	// Account still has password, so disconnecting Google is allowed too.
	res, _ = call(t, h, http.MethodDelete, "/api/auth/account/providers/google", nil, linkSession)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("unlink google status=%d", res.StatusCode)
	}
	res, providers = call(t, h, http.MethodGet, "/api/auth/account/providers", nil, linkSession)
	if res.StatusCode != http.StatusOK || providerListed(providers, "google") || providerListed(providers, "gitlab") {
		t.Fatalf("providers still linked after unlink: %v", providers)
	}

	// --- unverified provider email is rejected and creates no account -------
	unverified := e2eProviderProfile{ID: "e2e-gh-unverified", Email: "unverified@example.com", Name: "Unverified", Verified: false, GitHubMail: "unverified@example.com"}
	authURL, cookies = startOAuth(t, h, "github", "", nil)
	hub.set("github", unverified, "code-unverified", authURL.Query().Get("code_challenge"))
	res = completeOAuth(t, h, "github", "code-unverified", authURL, cookies, nil)
	res.Body.Close()
	if res.StatusCode != http.StatusBadRequest {
		t.Fatalf("unverified provider email status=%d", res.StatusCode)
	}
	var count int
	if err := h.db.QueryRow(`SELECT count(*) FROM users WHERE lower(email) = 'unverified@example.com'`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatalf("unverified provider email created %d users", count)
	}
}

func completeOAuthWithState(t *testing.T, h *harness, provider, state, code string, authorizeURL *url.URL, cookies []*http.Cookie, session *http.Cookie) *http.Response {
	t.Helper()
	client := withoutRedirects(t)
	req, err := http.NewRequest(http.MethodGet, h.server.URL+"/api/auth/oauth/"+provider+"/callback?code="+url.QueryEscape(code)+"&state="+url.QueryEscape(state), nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range cookies {
		req.AddCookie(c)
	}
	if session != nil {
		req.AddCookie(session)
	}
	res, err := client.Do(req)
	if err != nil {
		t.Fatalf("callback %s: %v", provider, err)
	}
	return res
}

func providerListed(payload map[string]any, provider string) bool {
	items, _ := payload["providers"].([]any)
	for _, item := range items {
		if m, ok := item.(map[string]any); ok && m["provider"] == provider {
			return true
		}
	}
	return false
}
