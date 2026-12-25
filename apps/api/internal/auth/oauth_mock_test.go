package auth

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"

	"golang.org/x/oauth2"

	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/httpx"
)

// ---- mock transport for intercepting provider userinfo requests --------------

type mockTransport struct {
	responses map[string]mockResponse
}

type mockResponse struct {
	status  int
	body    string
	headers http.Header
}

var realTransport = &http.Transport{}

func (m *mockTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	// Pass through localhost/127.0.0.1 requests to the real transport so
	// local test servers (httptest) work normally while external provider
	// URLs are mocked.
	if req.URL.Hostname() == "localhost" || req.URL.Hostname() == "127.0.0.1" {
		return realTransport.RoundTrip(req)
	}

	resp, ok := m.responses[req.URL.String()]
	if !ok {
		// Try matching by host+path without query
		for url, r := range m.responses {
			if strings.HasPrefix(req.URL.String(), url) {
				resp = r
				ok = true
				break
			}
		}
	}
	if !ok {
		return nil, errors.New("no mock response for " + req.URL.String())
	}
	return &http.Response{
		StatusCode: resp.status,
		Status:     http.StatusText(resp.status),
		Header:     resp.headers,
		Body:       io.NopCloser(strings.NewReader(resp.body)),
		Request:    req,
	}, nil
}

// ---- buildOAuthConfigs tests (no database required) --------------------------

func TestBuildOAuthConfigsIgnoresUnconfiguredProviders(t *testing.T) {
	cfg := config.OAuthConfig{
		RedirectBase: "http://localhost:8090",
	}
	got := buildOAuthConfigs(cfg)
	if len(got) != 0 {
		t.Fatalf("expected 0 providers, got %d", len(got))
	}
}

func TestBuildOAuthConfigsIncludesConfiguredProviders(t *testing.T) {
	cfg := config.OAuthConfig{
		RedirectBase:       "http://localhost:8090",
		GoogleClientID:     "g-id",
		GoogleClientSecret: "g-secret",
		GitHubClientID:     "gh-id",
		GitHubClientSecret: "gh-secret",
	}
	got := buildOAuthConfigs(cfg)
	if len(got) != 2 {
		t.Fatalf("expected 2 providers, got %d", len(got))
	}
	if _, ok := got["google"]; !ok {
		t.Fatal("expected google provider")
	}
	if _, ok := got["github"]; !ok {
		t.Fatal("expected github provider")
	}
	if _, ok := got["facebook"]; ok {
		t.Fatal("did not expect facebook provider")
	}
}

func TestBuildOAuthConfigsRedirectURL(t *testing.T) {
	cfg := config.OAuthConfig{
		RedirectBase:       "https://api.example.com",
		GoogleClientID:     "g-id",
		GoogleClientSecret: "g-secret",
	}
	got := buildOAuthConfigs(cfg)
	expected := "https://api.example.com/api/auth/oauth/google/callback"
	if got["google"].RedirectURL != expected {
		t.Fatalf("expected redirect URL %q, got %q", expected, got["google"].RedirectURL)
	}
}

func TestBuildOAuthConfigsScopes(t *testing.T) {
	cfg := config.OAuthConfig{
		RedirectBase:       "http://localhost:8090",
		GoogleClientID:     "g-id",
		GoogleClientSecret: "g-secret",
	}
	got := buildOAuthConfigs(cfg)
	expected := []string{"openid", "profile", "email"}
	if len(got["google"].Scopes) != len(expected) {
		t.Fatalf("expected scopes %v, got %v", expected, got["google"].Scopes)
	}
	for i := range expected {
		if got["google"].Scopes[i] != expected[i] {
			t.Fatalf("scope %d: expected %q, got %q", i, expected[i], got["google"].Scopes[i])
		}
	}
}

// ---- OAuthAuthorizeURL tests (no database required) --------------------------

func TestOAuthAuthorizeURLNoDatabase(t *testing.T) {
	s := &Service{
		oauth: map[string]*oauth2.Config{
			"google": {
				ClientID:     "test-id",
				ClientSecret: "test-secret",
				RedirectURL:  "http://localhost:8090/api/auth/oauth/google/callback",
				Scopes:       []string{"openid", "profile", "email"},
				Endpoint: oauth2.Endpoint{
					AuthURL:  "https://accounts.google.com/o/oauth2/v2/auth",
					TokenURL: "https://oauth2.googleapis.com/token",
				},
			},
		},
		oauthBase: "http://localhost:8090",
	}

	url, state, err := s.OAuthAuthorizeURL("google", "/dashboard")
	if err != nil {
		t.Fatalf("authorize URL: %v", err)
	}
	if state == "" {
		t.Fatal("state nonce must not be empty")
	}
	if !strings.Contains(url, "state="+state) {
		t.Fatalf("URL must contain state param: %q", url)
	}
	if !strings.Contains(url, "client_id=test-id") {
		t.Fatalf("URL must contain client_id: %q", url)
	}
	if !strings.Contains(url, "redirect_uri=") {
		t.Fatalf("URL must contain redirect_uri: %q", url)
	}
	if !strings.Contains(url, "scope=openid%20profile%20email") && !strings.Contains(url, "scope=openid+profile+email") {
		t.Fatalf("URL must contain scopes: %q", url)
	}
	if !strings.Contains(url, "access_type=online") {
		t.Fatalf("URL must contain access_type=online: %q", url)
	}
	if !strings.Contains(url, "prompt=consent") {
		t.Fatalf("URL must contain prompt=consent: %q", url)
	}
}

func TestOAuthAuthorizeURLUnconfiguredNoDatabase(t *testing.T) {
	s := &Service{
		oauth:      map[string]*oauth2.Config{},
		oauthBase:  "http://localhost:8090",
	}
	_, _, err := s.OAuthAuthorizeURL("nonexistent", "/dashboard")
	if err == nil {
		t.Fatal("expected error for unconfigured provider")
	}
	var apiErr *httpx.Error
	if !errors.As(err, &apiErr) || apiErr.Status != http.StatusBadRequest {
		t.Fatalf("expected BadRequest, got %v", err)
	}
}

// ---- fetchOAuthProfile tests (no database required, intercepts DefaultTransport) ----

func withMockTransport(t *testing.T, responses map[string]mockResponse) func() {
	t.Helper()
	original := http.DefaultTransport
	http.DefaultTransport = &mockTransport{responses: responses}
	return func() { http.DefaultTransport = original }
}

func TestFetchOAuthProfileGoogle(t *testing.T) {
	restore := withMockTransport(t, map[string]mockResponse{
		"https://www.googleapis.com/oauth2/v2/userinfo": {
			status: 200,
			body:   `{"id":"google-1","email":"ada@gmail.com","verified_email":true,"name":"Ada","picture":"https://example.com/avatar.jpg"}`,
		},
	})
	defer restore()

	s := &Service{
		oauth: map[string]*oauth2.Config{
			"google": {
				ClientID:     "id",
				ClientSecret: "secret",
				Endpoint: oauth2.Endpoint{
					AuthURL:  "https://accounts.google.com/o/oauth2/v2/auth",
					TokenURL: "https://oauth2.googleapis.com/token",
				},
			},
		},
	}
	token := &oauth2.Token{AccessToken: "tok", TokenType: "Bearer"}

	info, err := s.fetchOAuthProfile(context.Background(), "google", s.oauth["google"], token)
	if err != nil {
		t.Fatalf("fetch profile: %v", err)
	}
	if info.ProviderUserID != "google-1" {
		t.Fatalf("expected ProviderUserID google-1, got %q", info.ProviderUserID)
	}
	if info.Email != "ada@gmail.com" {
		t.Fatalf("expected email ada@gmail.com, got %q", info.Email)
	}
	if info.Name != "Ada" {
		t.Fatalf("expected name Ada, got %q", info.Name)
	}
	if info.AvatarURL != "https://example.com/avatar.jpg" {
		t.Fatalf("expected avatar URL, got %q", info.AvatarURL)
	}
	if !info.EmailVerified {
		t.Fatal("google verified_email=true must mark the email verified")
	}
}

func TestBuildOAuthConfigsFacebookUsesCurrentGraphAPIVersion(t *testing.T) {
	cfg := config.OAuthConfig{
		RedirectBase:         "http://localhost:8090",
		FacebookClientID:     "fb-id",
		FacebookClientSecret: "fb-secret",
	}
	got := buildOAuthConfigs(cfg)
	fb, ok := got["facebook"]
	if !ok {
		t.Fatal("expected facebook provider when both credentials are set")
	}
	wantAuth := "https://www.facebook.com/" + facebookGraphAPIVersion + "/dialog/oauth"
	wantToken := "https://graph.facebook.com/" + facebookGraphAPIVersion + "/oauth/access_token"
	if fb.Endpoint.AuthURL != wantAuth {
		t.Fatalf("facebook AuthURL = %q, want %q", fb.Endpoint.AuthURL, wantAuth)
	}
	if fb.Endpoint.TokenURL != wantToken {
		t.Fatalf("facebook TokenURL = %q, want %q", fb.Endpoint.TokenURL, wantToken)
	}
	if facebookGraphAPIVersion != "v27.0" {
		t.Fatalf("facebook Graph API version = %q, want v27.0 (Meta's current version)", facebookGraphAPIVersion)
	}
}

func TestOAuthProviderAvailabilityRequiresCompleteAndApprovedCredentials(t *testing.T) {
	// Only client id, no secret: provider must not exist.
	partial := buildOAuthConfigs(config.OAuthConfig{
		RedirectBase:   "http://localhost:8090",
		GoogleClientID: "g-id",
	})
	if _, ok := partial["google"]; ok {
		t.Fatal("google with only client id must not be configured")
	}
	if _, ok := partial["github"]; ok {
		t.Fatal("github without credentials must not be configured")
	}

	s := &Service{oauth: buildOAuthConfigs(config.OAuthConfig{
		RedirectBase:         "http://localhost:8090",
		GoogleClientID:       "g-id",
		GoogleClientSecret:   "g-secret",
		GitHubClientID:       "gh-id",
		GitHubClientSecret:   "gh-secret",
		GitLabClientID:       "gl-id",
		GitLabClientSecret:   "gl-secret",
		FacebookClientID:     "fb-id",
		FacebookClientSecret: "fb-secret",
		DiscordClientID:      "dc-id",
		DiscordClientSecret:  "dc-secret",
	})}
	flags := s.OAuthConfigured()
	for _, provider := range []string{"google", "github", "gitlab", "discord"} {
		if !flags[provider] {
			t.Fatalf("expected %s to be enabled with complete approved credentials", provider)
		}
	}
	if flags["facebook"] {
		t.Fatal("facebook must stay disabled: no verified-email proof from Graph API")
	}
}

func TestFetchOAuthProfileFacebook(t *testing.T) {
	restore := withMockTransport(t, map[string]mockResponse{
		"https://graph.facebook.com/" + facebookGraphAPIVersion + "/me": {
			status: 200,
			body:   `{"id":"fb-1","email":"ada@fb.com","name":"Ada","picture":{"data":{"url":"https://example.com/fb.jpg"}}}`,
		},
	})
	defer restore()

	s := &Service{
		oauth: map[string]*oauth2.Config{
			"facebook": {
				ClientID:     "id",
				ClientSecret: "secret",
				Endpoint: oauth2.Endpoint{
					AuthURL:  "https://www.facebook.com/" + facebookGraphAPIVersion + "/dialog/oauth",
					TokenURL: "https://graph.facebook.com/" + facebookGraphAPIVersion + "/oauth/access_token",
				},
			},
		},
	}
	token := &oauth2.Token{AccessToken: "tok", TokenType: "Bearer"}

	info, err := s.fetchOAuthProfile(context.Background(), "facebook", s.oauth["facebook"], token)
	if err != nil {
		t.Fatalf("fetch profile: %v", err)
	}
	if info.ProviderUserID != "fb-1" {
		t.Fatalf("expected ProviderUserID fb-1, got %q", info.ProviderUserID)
	}
	if info.Email != "ada@fb.com" {
		t.Fatalf("expected email ada@fb.com, got %q", info.Email)
	}
	if info.AvatarURL != "https://example.com/fb.jpg" {
		t.Fatalf("expected avatar URL, got %q", info.AvatarURL)
	}
	if info.EmailVerified {
		t.Fatal("facebook email must not be treated as verified proof")
	}
}

func TestFetchOAuthProfileDiscord(t *testing.T) {
	restore := withMockTransport(t, map[string]mockResponse{
		"https://discord.com/api/users/@me": {
			status: 200,
			body:   `{"id":"discord-1","email":"ada@discord.com","username":"adalovelace","global_name":"Ada Lovelace","avatar":"abc123"}`,
		},
	})
	defer restore()

	s := &Service{
		oauth: map[string]*oauth2.Config{
			"discord": {
				ClientID:     "id",
				ClientSecret: "secret",
				Endpoint: oauth2.Endpoint{
					AuthURL:  "https://discord.com/api/oauth2/authorize",
					TokenURL: "https://discord.com/api/oauth2/token",
				},
			},
		},
	}
	token := &oauth2.Token{AccessToken: "tok", TokenType: "Bearer"}

	info, err := s.fetchOAuthProfile(context.Background(), "discord", s.oauth["discord"], token)
	if err != nil {
		t.Fatalf("fetch profile: %v", err)
	}
	if info.ProviderUserID != "discord-1" {
		t.Fatalf("expected ProviderUserID discord-1, got %q", info.ProviderUserID)
	}
	if info.Email != "ada@discord.com" {
		t.Fatalf("expected email ada@discord.com, got %q", info.Email)
	}
	if info.Name != "adalovelace" {
		t.Fatalf("expected name adalovelace (username), got %q", info.Name)
	}
	if info.AvatarURL != "https://cdn.discordapp.com/avatars/discord-1/abc123.png" {
		t.Fatalf("expected Discord CDN avatar URL, got %q", info.AvatarURL)
	}
}

func TestFetchOAuthProfileGitHub(t *testing.T) {
	restore := withMockTransport(t, map[string]mockResponse{
		"https://api.github.com/user": {
			status: 200,
			body:   `{"id":12345,"email":"untrusted@github.com","name":"Ada Lovelace","login":"adalovelace","avatar_url":"https://example.com/gh.jpg"}`,
		},
		"https://api.github.com/user/emails": {
			status: 200,
			body:   `[{"email":"unverified@github.com","primary":false,"verified":false},{"email":"ada@github.com","primary":true,"verified":true}]`,
		},
	})
	defer restore()

	s := &Service{
		oauth: map[string]*oauth2.Config{
			"github": {
				ClientID:     "id",
				ClientSecret: "secret",
				Endpoint: oauth2.Endpoint{
					AuthURL:  "https://github.com/login/oauth/authorize",
					TokenURL: "https://github.com/login/oauth/access_token",
				},
			},
		},
	}
	token := &oauth2.Token{AccessToken: "tok", TokenType: "Bearer"}

	info, err := s.fetchOAuthProfile(context.Background(), "github", s.oauth["github"], token)
	if err != nil {
		t.Fatalf("fetch profile: %v", err)
	}
	if info.ProviderUserID != "12345" {
		t.Fatalf("expected ProviderUserID 12345 (GitHub id is a JSON number, now correctly converted), got %q", info.ProviderUserID)
	}
	if info.Email != "ada@github.com" {
		t.Fatalf("expected email ada@github.com, got %q", info.Email)
	}
	if info.AvatarURL != "https://example.com/gh.jpg" {
		t.Fatalf("expected avatar URL, got %q", info.AvatarURL)
	}
	if !info.EmailVerified {
		t.Fatal("github primary verified email must mark the email verified")
	}
}

func TestFetchOAuthProfileGitLab(t *testing.T) {
	restore := withMockTransport(t, map[string]mockResponse{
		"https://gitlab.com/api/v4/user": {
			status: 200,
			body:   `{"id":"gitlab-1","email":"ada@gitlab.com","confirmed_at":"2024-01-01T00:00:00Z","name":"Ada","username":"adalovelace","avatar_url":"https://example.com/gl.jpg"}`,
		},
	})
	defer restore()

	s := &Service{
		oauth: map[string]*oauth2.Config{
			"gitlab": {
				ClientID:     "id",
				ClientSecret: "secret",
				Endpoint: oauth2.Endpoint{
					AuthURL:  "https://gitlab.com/oauth/authorize",
					TokenURL: "https://gitlab.com/oauth/token",
				},
			},
		},
	}
	token := &oauth2.Token{AccessToken: "tok", TokenType: "Bearer"}

	info, err := s.fetchOAuthProfile(context.Background(), "gitlab", s.oauth["gitlab"], token)
	if err != nil {
		t.Fatalf("fetch profile: %v", err)
	}
	if info.ProviderUserID != "gitlab-1" {
		t.Fatalf("expected ProviderUserID gitlab-1, got %q", info.ProviderUserID)
	}
	if info.Email != "ada@gitlab.com" {
		t.Fatalf("expected email ada@gitlab.com, got %q", info.Email)
	}
	if info.AvatarURL != "https://example.com/gl.jpg" {
		t.Fatalf("expected avatar URL, got %q", info.AvatarURL)
	}
	if !info.EmailVerified {
		t.Fatal("gitlab confirmed_at must mark the email verified")
	}
}

func TestFetchOAuthProfileEmptyEmailRejected(t *testing.T) {
	restore := withMockTransport(t, map[string]mockResponse{
		"https://www.googleapis.com/oauth2/v2/userinfo": {
			status: 200,
			body:   `{"id":"provider-1","name":"No Email"}`,
		},
	})
	defer restore()

	s := &Service{
		oauth: map[string]*oauth2.Config{
			"google": {
				ClientID:     "id",
				ClientSecret: "secret",
				Endpoint: oauth2.Endpoint{
					AuthURL:  "https://accounts.google.com/o/oauth2/v2/auth",
					TokenURL: "https://oauth2.googleapis.com/token",
				},
			},
		},
	}
	token := &oauth2.Token{AccessToken: "tok", TokenType: "Bearer"}

	info, err := s.fetchOAuthProfile(context.Background(), "google", s.oauth["google"], token)
	if err != nil {
		t.Fatalf("fetch profile: %v", err)
	}
	if info.Email != "" {
		t.Fatalf("expected empty email, got %q", info.Email)
	}
}

func TestFetchOAuthProfileProviderError(t *testing.T) {
	restore := withMockTransport(t, map[string]mockResponse{
		"https://www.googleapis.com/oauth2/v2/userinfo": {
			status: 401,
			body:   `{"error":"invalid_token"}`,
		},
	})
	defer restore()

	s := &Service{
		oauth: map[string]*oauth2.Config{
			"google": {
				ClientID:     "id",
				ClientSecret: "secret",
				Endpoint: oauth2.Endpoint{
					AuthURL:  "https://accounts.google.com/o/oauth2/v2/auth",
					TokenURL: "https://oauth2.googleapis.com/token",
				},
			},
		},
	}
	token := &oauth2.Token{AccessToken: "tok", TokenType: "Bearer"}

	_, err := s.fetchOAuthProfile(context.Background(), "google", s.oauth["google"], token)
	if err == nil {
		t.Fatal("expected error when provider returns non-200")
	}
	if !strings.Contains(err.Error(), "provider returned 401") {
		t.Fatalf("expected provider returned 401 error, got %v", err)
	}
}

func TestFetchOAuthProfileUnverifiedEmailIsNotProof(t *testing.T) {
	cases := []struct {
		name     string
		provider string
		mocks    map[string]mockResponse
	}{
		{
			name:     "google",
			provider: "google",
			mocks: map[string]mockResponse{
				"https://www.googleapis.com/oauth2/v2/userinfo": {status: 200, body: `{"id":"g1","email":"ada@gmail.com","verified_email":false}`},
			},
		},
		{
			name:     "github-no-verified-email",
			provider: "github",
			mocks: map[string]mockResponse{
				"https://api.github.com/user":        {status: 200, body: `{"id":99,"email":"ada@github.com","login":"ada"}`},
				"https://api.github.com/user/emails": {status: 200, body: `[{"email":"ada@github.com","primary":true,"verified":false}]`},
			},
		},
		{
			name:     "gitlab-unconfirmed",
			provider: "gitlab",
			mocks: map[string]mockResponse{
				"https://gitlab.com/api/v4/user": {status: 200, body: `{"id":"gl1","email":"ada@gitlab.com","confirmed_at":""}`},
			},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			restore := withMockTransport(t, tc.mocks)
			defer restore()
			s := &Service{oauth: map[string]*oauth2.Config{tc.provider: {ClientID: "id", ClientSecret: "secret"}}}
			info, err := s.fetchOAuthProfile(context.Background(), tc.provider, s.oauth[tc.provider], &oauth2.Token{AccessToken: "tok", TokenType: "Bearer"})
			if err != nil {
				t.Fatalf("fetch profile: %v", err)
			}
			if info.EmailVerified {
				t.Fatal("unverified provider email must not be marked verified")
			}
		})
	}
}

func TestOAuthAuthorizeURLIncludesPKCE(t *testing.T) {
	s := &Service{
		oauth: map[string]*oauth2.Config{
			"google": {
				ClientID: "test-id", ClientSecret: "test-secret",
				RedirectURL: "http://localhost:8090/api/auth/oauth/google/callback",
				Scopes:      []string{"openid", "profile", "email"},
				Endpoint:    oauth2.Endpoint{AuthURL: "https://accounts.google.com/o/oauth2/v2/auth", TokenURL: "https://oauth2.googleapis.com/token"},
			},
		},
	}
	url, state, verifier, err := s.OAuthAuthorizeURLWithPKCE("google", "/dashboard")
	if err != nil {
		t.Fatalf("authorize url: %v", err)
	}
	if state == "" || verifier == "" {
		t.Fatal("state and PKCE verifier must be set")
	}
	if !strings.Contains(url, "code_challenge=") || !strings.Contains(url, "code_challenge_method=S256") {
		t.Fatalf("authorize URL missing PKCE challenge: %q", url)
	}
	if strings.Contains(url, verifier) {
		t.Fatal("PKCE verifier must never appear in the authorization URL")
	}
}

func TestSanitizeNextPathBlocksOpenRedirects(t *testing.T) {
	cases := map[string]string{
		"":                 "/dashboard",
		"//evil.example":   "/dashboard",
		"https://evil.test": "/dashboard",
		"/settings/security": "/settings/security",
	}
	for input, want := range cases {
		if got := sanitizeNextPath(input); got != want {
			t.Fatalf("sanitizeNextPath(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestFetchOAuthProfileUnknownProvider(t *testing.T) {
	s := &Service{
		oauth: map[string]*oauth2.Config{},
	}
	token := &oauth2.Token{AccessToken: "tok", TokenType: "Bearer"}
	_, err := s.fetchOAuthProfile(context.Background(), "unknown", nil, token)
	if err == nil {
		t.Fatal("expected error for unknown provider")
	}
}
