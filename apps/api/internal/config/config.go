// Package config loads runtime configuration from the environment.
package config

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Environment names for Env.
const (
	EnvDevelopment = "development"
	EnvStaging     = "staging"
	EnvProduction  = "production"
)

// CookieConfig describes how the session cookie is written.
type CookieConfig struct {
	Name     string
	Secure   bool
	HTTPOnly bool
	SameSite string
	Path     string
	MaxAge   time.Duration
}

// Config holds the API's runtime settings. Every value has a safe default so
// the service runs with zero configuration in development; production refuses
// to start without the secrets it genuinely needs.
type Config struct {
	// Env is "development" or "production".
	Env string
	// Addr is the listen address, e.g. ":8080".
	Addr string
	// ReadTimeout and WriteTimeout bound request handling.
	ReadTimeout  time.Duration
	WriteTimeout time.Duration
	// AllowedOrigins lists browser origins permitted to call the API via
	// credentialed CORS. Empty in production is a startup error.
	AllowedOrigins []string
	// DatabaseURL is the PostgreSQL DSN.
	DatabaseURL string
	// DevAdminEnabled provisions the local admin/admin test account.
	DevAdminEnabled bool
	// TrustedProxies lists the CIDRs (or bare IPs) whose forwarded-for
	// headers may be honored. Empty means no proxy is trusted and the direct
	// socket peer is always used — the safe default. Configured via
	// API_TRUSTED_PROXIES (comma-separated).
	TrustedProxies []*net.IPNet
	// SessionSecret is the HMAC key applied to session and email-token
	// verifiers before hashing. Dev-only fallback: a random key persisted to
	// DataDir with 0600 permissions, so sessions survive restarts without a
	// secret ever living in source code.
	SessionSecret []byte
	// AppURL is the frontend origin used to build links inside emails.
	AppURL string
	// SessionTTL is how long a session lives, refreshed by activity.
	SessionTTL time.Duration
	// ResetTokenTTL limits password-reset tokens.
	ResetTokenTTL time.Duration
	// VerifyTokenTTL limits email-verification tokens.
	VerifyTokenTTL time.Duration
	// Cookie configures the session cookie.
	Cookie CookieConfig
	// YandexTranslateAPIKey and YandexTranslateFolderID are the server-side
	// credentials for the Yandex Cloud Translate v2 API. They never leave the
	// server: the frontend calls the /api/translate proxy instead.
	YandexTranslateAPIKey   string
	YandexTranslateFolderID string
	// OAuthProvider holds client credentials and redirect settings for each
	// supported third-party identity provider. Empty fields mean the provider
	// is not configured and its sign-in button is hidden.
	OAuth OAuthConfig
	// PhoneVerificationEnabled controls whether users can register a phone
	// number and verify it by SMS. SMS verification is deferred for launch;
	// keep the OTP/SMS foundation intact and re-enable via this flag.
	PhoneVerificationEnabled bool
	// Feature3DEnabled is the developer-only opt-in for the 3D Game Engine.
	// The default is false in every environment: new 3D projects are refused
	// until IDEAVEN_3D_ENABLED=true is set explicitly for internal testing.
	Feature3DEnabled bool
}

// OAuthConfig holds per-provider OAuth2 client credentials. The redirect base
// is the API's public origin; the callback path is appended per provider.
type OAuthConfig struct {
	RedirectBase string // e.g. https://api.ideaven.example (no trailing slash)

	GoogleClientID       string
	GoogleClientSecret   string
	FacebookClientID     string
	FacebookClientSecret string
	DiscordClientID      string
	DiscordClientSecret  string
	GitHubClientID       string
	GitHubClientSecret   string
	GitLabClientID       string
	GitLabClientSecret   string
}

// IsProduction reports whether the service runs with production strictness.
func (c Config) IsProduction() bool { return c.Env == EnvProduction }

// IsStaging reports whether the service runs in staging.
func (c Config) IsStaging() bool { return c.Env == EnvStaging }

// IsStrict reports whether the environment must behave like a deployed
// environment (staging or production): real email provider, explicit HTTPS
// origins, explicit session secret, and Secure cookies.
func (c Config) IsStrict() bool { return c.IsProduction() || c.IsStaging() }

// Load reads configuration from the environment and .env files:
//
//	API_ENV               development | staging | production (default development;
//	                      APP_ENV is used when API_ENV is unset)
//	API_ADDR              listen address             (default PORT, then ":8080")
//	API_ALLOWED_ORIGINS   comma-separated CORS origins (dev default localhost:3000)
//	DATABASE_URL          PostgreSQL DSN             (dev default local podman DB)
//	SESSION_SECRET        hex-encoded HMAC key       (dev: auto-generated)
//	API_DEV_ADMIN         true enables the development-only admin/admin account
//	APP_URL               frontend origin for links (default http://localhost:3000)
//	GOOGLE_CLIENT_ID      Google OAuth client id
//	GOOGLE_CLIENT_SECRET  Google OAuth client secret
//	FACEBOOK_CLIENT_ID    Facebook OAuth client id
//	FACEBOOK_CLIENT_SECRET Facebook OAuth client secret
//	DISCORD_CLIENT_ID     Discord OAuth client id
//	DISCORD_CLIENT_SECRET Discord OAuth client secret
//	GITHUB_CLIENT_ID      GitHub OAuth client id
//	GITHUB_CLIENT_SECRET  GitHub OAuth client secret
//	GITLAB_CLIENT_ID      GitLab OAuth client id
//	GITLAB_CLIENT_SECRET  GitLab OAuth client secret
//	API_OAUTH_REDIRECT_BASE public origin for OAuth callbacks
func Load() (Config, error) {
	// apps/api/.env and apps/api/.env.local keep local secrets out of source;
	// real environment variables always win over file values.
	for _, name := range []string{".env", ".env.local"} {
		if err := loadDotEnv(filepath.Join(".", name)); err != nil {
			return Config{}, fmt.Errorf("config: load %s: %w", name, err)
		}
	}

	env := strings.ToLower(envOr("API_ENV", envOr("APP_ENV", EnvDevelopment)))
	if env != EnvDevelopment && env != EnvStaging && env != EnvProduction {
		return Config{}, fmt.Errorf("config: API_ENV/APP_ENV must be %q, %q, or %q, got %q", EnvDevelopment, EnvStaging, EnvProduction, env)
	}
	strict := env != EnvDevelopment

	devAdminEnabled, err := strconv.ParseBool(envOr("API_DEV_ADMIN", "false"))
	if err != nil {
		return Config{}, fmt.Errorf("config: API_DEV_ADMIN must be true or false: %w", err)
	}

	phoneVerificationEnabled, err := strconv.ParseBool(envOr("PHONE_VERIFICATION_ENABLED", "false"))
	if err != nil {
		return Config{}, fmt.Errorf("config: PHONE_VERIFICATION_ENABLED must be true or false: %w", err)
	}
	if devAdminEnabled && strict {
		return Config{}, errors.New("config: API_DEV_ADMIN cannot be enabled in staging or production")
	}

	feature3DEnabled, err := strconv.ParseBool(envOr("IDEAVEN_3D_ENABLED", "false"))
	if err != nil {
		return Config{}, fmt.Errorf("config: IDEAVEN_3D_ENABLED must be true or false: %w", err)
	}

	trustedProxies, err := parseTrustedProxies(envOr("API_TRUSTED_PROXIES", ""))
	if err != nil {
		return Config{}, err
	}

	originDefault := "http://localhost:3000"
	if strict {
		// Staging and production must set an explicit allow-list; a localhost
		// fallback must never satisfy the requirement.
		originDefault = ""
	}
	allowed := splitOrigins(envOr("API_ALLOWED_ORIGINS", originDefault))
	if strict && len(allowed) == 0 {
		return Config{}, fmt.Errorf("config: API_ALLOWED_ORIGINS is required in %s", env)
	}
	for _, origin := range allowed {
		if err := validateOrigin(origin); err != nil {
			return Config{}, fmt.Errorf("config: API_ALLOWED_ORIGINS: %w", err)
		}
		if strict {
			if err := validatePublicHTTPSOrigin(origin); err != nil {
				return Config{}, fmt.Errorf("config: API_ALLOWED_ORIGINS: %w", err)
			}
		}
	}
	if !strict {
		// Local development convenience: http://localhost:3000 and
		// http://127.0.0.1:3000 are the same local app, and browsers send
		// whichever host the user opened. Accept both loopback spellings so a
		// dev server bound to 127.0.0.1 does not fail every write with 403.
		allowed = expandLoopbackOrigins(allowed)
	}

	databaseURL := envOr("DATABASE_URL", "postgres://ideaven:ideaven@127.0.0.1:5432/ideaven?sslmode=disable")
	if databaseURL == "" {
		return Config{}, errors.New("config: DATABASE_URL is required")
	}

	appDefault := "http://localhost:3000"
	if strict {
		appDefault = ""
	}
	appURL := strings.TrimRight(envOr("APP_URL", appDefault), "/")
	if appURL == "" {
		return Config{}, fmt.Errorf("config: APP_URL is required in %s", env)
	}
	if err := validateOrigin(appURL); err != nil {
		return Config{}, fmt.Errorf("config: APP_URL: %w", err)
	}
	if strict {
		if err := validatePublicHTTPSOrigin(appURL); err != nil {
			return Config{}, fmt.Errorf("config: APP_URL: %w", err)
		}
	}

	secret, generated, err := loadSessionSecret(env)
	if err != nil {
		return Config{}, err
	}
	if generated {
		slog.Warn("SESSION_SECRET not set — generated a dev-only secret; set SESSION_SECRET explicitly for anything shared")
	}

	return Config{
		Env: env,
		// Managed platforms (Vercel, Render) dictate the port via PORT.
		// PORT is the primary source; API_ADDR is only a local-dev fallback.
		// Vercel provides PORT as a number (e.g., "8080"); normalize to ":8080".
		Addr:        listenAddr(),
		ReadTimeout: 10 * time.Second,
		// WriteTimeout is 0 (disabled) at the server level. SSE handlers manage
		// their own per-request write deadline via ResponseController.SetWriteDeadline.
		// This prevents SSE connections from being killed by an absolute server
		// WriteTimeout while still protecting non-streaming requests.
		WriteTimeout:    0,
		AllowedOrigins:  allowed,
		DatabaseURL:     databaseURL,
		DevAdminEnabled: devAdminEnabled,
		TrustedProxies:  trustedProxies,
		SessionSecret:   secret,
		AppURL:          appURL,
		SessionTTL:      7 * 24 * time.Hour,
		ResetTokenTTL:   time.Hour,
		VerifyTokenTTL:  24 * time.Hour,
		OAuth: OAuthConfig{
			RedirectBase:         strings.TrimRight(envOr("API_OAUTH_REDIRECT_BASE", ""), "/"),
			GoogleClientID:       envOr("GOOGLE_CLIENT_ID", ""),
			GoogleClientSecret:   envOr("GOOGLE_CLIENT_SECRET", ""),
			FacebookClientID:     envOr("FACEBOOK_CLIENT_ID", ""),
			FacebookClientSecret: envOr("FACEBOOK_CLIENT_SECRET", ""),
			DiscordClientID:      envOr("DISCORD_CLIENT_ID", ""),
			DiscordClientSecret:  envOr("DISCORD_CLIENT_SECRET", ""),
			GitHubClientID:       envOr("GITHUB_CLIENT_ID", ""),
			GitHubClientSecret:   envOr("GITHUB_CLIENT_SECRET", ""),
			GitLabClientID:       envOr("GITLAB_CLIENT_ID", ""),
			GitLabClientSecret:   envOr("GITLAB_CLIENT_SECRET", ""),
		},
		Cookie: CookieConfig{
			Name:     "ideaven_session",
			Secure:   strict,
			HTTPOnly: true,
			SameSite: "Lax",
			Path:     "/",
			MaxAge:   7 * 24 * time.Hour,
		},
		YandexTranslateAPIKey:    strings.TrimSpace(os.Getenv("YANDEX_TRANSLATE_API_KEY")),
		YandexTranslateFolderID:  strings.TrimSpace(os.Getenv("YANDEX_TRANSLATE_FOLDER_ID")),
		PhoneVerificationEnabled: phoneVerificationEnabled,
		Feature3DEnabled:         feature3DEnabled,
	}, nil
}

// expandLoopbackOrigins returns origins plus the loopback alias of each local
// http(s) origin (localhost <-> 127.0.0.1), keeping order and dropping
// duplicates. Non-loopback origins pass through unchanged.
func expandLoopbackOrigins(origins []string) []string {
	seen := make(map[string]bool, len(origins)*2)
	expanded := make([]string, 0, len(origins)*2)
	add := func(origin string) {
		if origin == "" || seen[origin] {
			return
		}
		seen[origin] = true
		expanded = append(expanded, origin)
	}
	for _, origin := range origins {
		add(origin)
		parsed, err := url.Parse(origin)
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
			continue
		}
		host := strings.ToLower(parsed.Hostname())
		port := parsed.Port()
		switch host {
		case "localhost":
			alias := "http://127.0.0.1"
			if parsed.Scheme == "https" {
				alias = "https://127.0.0.1"
			}
			if port != "" {
				alias += ":" + port
			}
			add(alias)
		case "127.0.0.1":
			alias := "http://localhost"
			if parsed.Scheme == "https" {
				alias = "https://localhost"
			}
			if port != "" {
				alias += ":" + port
			}
			add(alias)
		}
	}
	return expanded
}

// loadSessionSecret resolves SESSION_SECRET (hex). In development a missing
// secret is generated once and persisted under .data/ (gitignored) so sessions
// survive restarts; in production a missing secret is fatal.
func loadSessionSecret(env string) (secret []byte, generated bool, err error) {
	if encoded := os.Getenv("SESSION_SECRET"); encoded != "" {
		decoded, decodeErr := hex.DecodeString(strings.TrimSpace(encoded))
		if decodeErr != nil || len(decoded) < 32 {
			return nil, false, errors.New("config: SESSION_SECRET must be hex encoding at least 32 bytes (generate: openssl rand -hex 32)")
		}
		return decoded, false, nil
	}
	if env != EnvDevelopment {
		return nil, false, fmt.Errorf("config: SESSION_SECRET is required in %s (generate: openssl rand -hex 32)", env)
	}

	path := filepath.Join(".data", "session_secret")
	if existing, readErr := os.ReadFile(path); readErr == nil {
		if decoded, decodeErr := hex.DecodeString(strings.TrimSpace(string(existing))); decodeErr == nil && len(decoded) >= 32 {
			return decoded, false, nil
		}
	}
	fresh := make([]byte, 32)
	if _, randErr := rand.Read(fresh); randErr != nil {
		return nil, false, fmt.Errorf("config: generate session secret: %w", randErr)
	}
	if writeErr := os.MkdirAll(filepath.Dir(path), 0o700); writeErr != nil {
		return nil, false, fmt.Errorf("config: create data dir: %w", writeErr)
	}
	if writeErr := os.WriteFile(path, []byte(hex.EncodeToString(fresh)), 0o600); writeErr != nil {
		return nil, false, fmt.Errorf("config: persist session secret: %w", writeErr)
	}
	return fresh, true, nil
}

func envOr(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}

// listenAddr resolves the listen address from PORT first (managed platforms),
// then API_ADDR, then ":8080". PORT=0 is treated as unset: Go binds a random
// port for it, and a leaked shell PORT=0 must not override API_ADDR.
func listenAddr() string {
	port := envOr("PORT", "")
	if port == "0" || port == ":0" {
		port = ""
	}
	if port != "" {
		return normalizeAddr(port)
	}
	return normalizeAddr(envOr("API_ADDR", ":8080"))
}

// normalizeAddr ensures the listen address has a leading colon.
// Vercel Container Runtime provides PORT as a bare number (e.g., "8080").
// Go's ListenAndServe requires the address form (e.g., ":8080").
// If the value already contains a colon or starts with a colon, return as-is.
func normalizeAddr(addr string) string {
	addr = strings.TrimSpace(addr)
	if addr == "" {
		return ":8080"
	}
	if strings.Contains(addr, ":") {
		return addr
	}
	return ":" + addr
}

// writeTimeoutFromEnv reads API_WRITE_TIMEOUT (seconds).
// Default 300s (5 min) to support SSE/BuildStream/Android builds.
// Vercel Container Runtime max: 800s (Pro) / 60s (Hobby).
func writeTimeoutFromEnv() time.Duration {
	raw := strings.TrimSpace(os.Getenv("API_WRITE_TIMEOUT"))
	if raw == "" {
		return 300 * time.Second
	}
	sec, err := strconv.Atoi(raw)
	if err != nil || sec <= 0 {
		return 300 * time.Second
	}
	return time.Duration(sec) * time.Second
}

func splitOrigins(raw string) []string {
	parts := strings.Split(raw, ",")
	origins := make([]string, 0, len(parts))
	for _, part := range parts {
		if origin := strings.TrimSpace(part); origin != "" {
			origins = append(origins, origin)
		}
	}
	return origins
}

// parseTrustedProxies parses a comma-separated list of CIDRs or bare IPs into
// networks. A bare IP is treated as a /32 (IPv4) or /128 (IPv6). Empty input
// yields a nil slice (trust nothing). Any malformed entry is a hard error so a
// typo cannot silently widen or drop trust.
func parseTrustedProxies(raw string) ([]*net.IPNet, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, nil
	}
	var nets []*net.IPNet
	for _, entry := range strings.Split(raw, ",") {
		entry = strings.TrimSpace(entry)
		if entry == "" {
			continue
		}
		if _, network, err := net.ParseCIDR(entry); err == nil {
			nets = append(nets, network)
			continue
		}
		ip := net.ParseIP(entry)
		if ip == nil {
			return nil, fmt.Errorf("config: API_TRUSTED_PROXIES: %q is not a valid IP or CIDR", entry)
		}
		bits := 32
		if ip.To4() == nil {
			bits = 128
		}
		nets = append(nets, &net.IPNet{IP: ip, Mask: net.CIDRMask(bits, bits)})
	}
	return nets, nil
}

func validateOrigin(origin string) error {
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" || parsed.Path != "" {
		return fmt.Errorf("origin %q must be scheme://host without a path", origin)
	}
	return nil
}

// validatePublicHTTPSOrigin rejects localhost and http:// origins in staging
// and production. Browsers only send Secure cookies over HTTPS, so a plain
// HTTP or localhost value is always a configuration mistake there.
func validatePublicHTTPSOrigin(origin string) error {
	parsed, err := url.Parse(origin)
	if err != nil {
		return fmt.Errorf("origin %q is not a valid URL", origin)
	}
	if !strings.EqualFold(parsed.Scheme, "https") {
		return fmt.Errorf("origin %q must use https in staging/production", origin)
	}
	host := strings.ToLower(parsed.Hostname())
	if host == "localhost" || host == "127.0.0.1" || host == "::1" || strings.HasSuffix(host, ".localhost") {
		return fmt.Errorf("origin %q must not use localhost in staging/production", origin)
	}
	return nil
}

// loadDotEnv reads simple KEY=VALUE lines from path into the environment when
// the key is not already set. Missing files are fine.
func loadDotEnv(path string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	for line := range strings.SplitSeq(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, found := strings.Cut(line, "=")
		if !found {
			continue
		}
		key = strings.TrimSpace(key)
		value = strings.TrimSpace(value)
		if len(value) >= 2 && (value[0] == '"' && value[len(value)-1] == '"' || value[0] == '\'' && value[len(value)-1] == '\'') {
			value = value[1 : len(value)-1]
		}
		if key != "" && os.Getenv(key) == "" {
			_ = os.Setenv(key, value)
		}
	}
	return nil
}
