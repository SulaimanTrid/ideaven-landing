package config

import (
	"net"
	"strconv"
	"strings"
	"testing"
	"time"
)

func setLoadTestEnv(t *testing.T, environment, devAdmin string) {
	t.Helper()
	t.Setenv("API_ENV", environment)
	t.Setenv("API_ALLOWED_ORIGINS", "http://localhost:3000")
	t.Setenv("DATABASE_URL", "postgres://localhost/ideaven")
	t.Setenv("SESSION_SECRET", strings.Repeat("5a", 32))
	t.Setenv("APP_URL", "http://localhost:3000")
	t.Setenv("API_DEV_ADMIN", devAdmin)
}

func TestLoad3DFeatureFlagDisabledByDefault(t *testing.T) {
	setLoadTestEnv(t, EnvDevelopment, "false")
	t.Setenv("IDEAVEN_3D_ENABLED", "")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Feature3DEnabled {
		t.Fatal("3D engine must be disabled by default in development")
	}
}

func TestLoad3DFeatureFlagExplicitOptIn(t *testing.T) {
	setLoadTestEnv(t, EnvProduction, "false")
	t.Setenv("API_ALLOWED_ORIGINS", "https://ideaven.example")
	t.Setenv("APP_URL", "https://ideaven.example")
	t.Setenv("IDEAVEN_3D_ENABLED", "true")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if !cfg.Feature3DEnabled {
		t.Fatal("explicit IDEAVEN_3D_ENABLED=true must enable the developer-only flag")
	}
}

func TestLoad3DFeatureFlagRejectsInvalidValue(t *testing.T) {
	setLoadTestEnv(t, EnvDevelopment, "false")
	t.Setenv("IDEAVEN_3D_ENABLED", "maybe")
	if _, err := Load(); err == nil {
		t.Fatal("expected invalid IDEAVEN_3D_ENABLED to fail configuration loading")
	}
}

func TestLoadDevelopmentExpandsLoopbackOrigins(t *testing.T) {
	setLoadTestEnv(t, EnvDevelopment, "false")
	t.Setenv("API_ALLOWED_ORIGINS", "http://localhost:3000")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	var hasLoopback bool
	for _, origin := range cfg.AllowedOrigins {
		if origin == "http://127.0.0.1:3000" {
			hasLoopback = true
		}
	}
	if !hasLoopback {
		t.Fatalf("development allowed origins should include the 127.0.0.1 alias, got %v", cfg.AllowedOrigins)
	}
}

func TestLoadProductionDoesNotAddLoopbackAlias(t *testing.T) {
	setLoadTestEnv(t, EnvProduction, "false")
	t.Setenv("API_ALLOWED_ORIGINS", "https://ideaven.example")
	t.Setenv("APP_URL", "https://ideaven.example")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	for _, origin := range cfg.AllowedOrigins {
		if strings.Contains(origin, "127.0.0.1") || strings.Contains(origin, "localhost") {
			t.Fatalf("production allowed origins must not gain loopback aliases: %v", cfg.AllowedOrigins)
		}
	}
}

func TestLoadDevelopmentAdminOptIn(t *testing.T) {
	setLoadTestEnv(t, EnvDevelopment, "true")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if !cfg.DevAdminEnabled {
		t.Fatal("expected development admin to be enabled")
	}
}

func TestLoadRejectsDevelopmentAdminInProduction(t *testing.T) {
	setLoadTestEnv(t, EnvProduction, "true")

	if _, err := Load(); err == nil {
		t.Fatal("expected production configuration to reject development admin")
	}
}

func TestLoadProductionRequiresAllowedOrigins(t *testing.T) {
	setLoadTestEnv(t, EnvProduction, "false")
	t.Setenv("API_ALLOWED_ORIGINS", "")

	if _, err := Load(); err == nil {
		t.Fatal("expected production configuration to require API_ALLOWED_ORIGINS")
	}
}

func TestLoadStagingRequiresStrictConfiguration(t *testing.T) {
	setLoadTestEnv(t, EnvStaging, "false")
	t.Setenv("API_ALLOWED_ORIGINS", "https://staging.ideaven.example")
	t.Setenv("APP_URL", "https://staging.ideaven.example")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if !cfg.IsStaging() || !cfg.IsStrict() {
		t.Fatal("expected staging to be a strict environment")
	}
	if !cfg.Cookie.Secure {
		t.Fatal("staging cookies must be Secure")
	}

	// Staging rejects development admin, localhost/http origins, and missing secret.
	setLoadTestEnv(t, EnvStaging, "true")
	t.Setenv("API_ALLOWED_ORIGINS", "https://staging.ideaven.example")
	t.Setenv("APP_URL", "https://staging.ideaven.example")
	if _, err := Load(); err == nil {
		t.Fatal("expected staging to reject development admin")
	}

	setLoadTestEnv(t, EnvStaging, "false")
	t.Setenv("API_ALLOWED_ORIGINS", "http://localhost:3000")
	t.Setenv("APP_URL", "https://staging.ideaven.example")
	if _, err := Load(); err == nil {
		t.Fatal("expected staging to reject localhost origin")
	}

	setLoadTestEnv(t, EnvStaging, "false")
	t.Setenv("API_ALLOWED_ORIGINS", "https://staging.ideaven.example")
	t.Setenv("APP_URL", "https://staging.ideaven.example")
	t.Setenv("SESSION_SECRET", "")
	if _, err := Load(); err == nil {
		t.Fatal("expected staging to require SESSION_SECRET")
	}
}

func TestLoadProductionRejectsLocalhostAndHTTPOrigins(t *testing.T) {
	setLoadTestEnv(t, EnvProduction, "false")
	t.Setenv("API_ALLOWED_ORIGINS", "http://localhost:3000")
	t.Setenv("APP_URL", "https://ideaven.biz.id")
	if _, err := Load(); err == nil {
		t.Fatal("expected production to reject http/localhost origin")
	}

	setLoadTestEnv(t, EnvProduction, "false")
	t.Setenv("API_ALLOWED_ORIGINS", "https://ideaven.biz.id")
	t.Setenv("APP_URL", "http://ideaven.biz.id")
	if _, err := Load(); err == nil {
		t.Fatal("expected production to reject http APP_URL")
	}
}

func TestLoadUsesAppEnvAlias(t *testing.T) {
	setLoadTestEnv(t, EnvStaging, "false")
	t.Setenv("API_ENV", "")
	t.Setenv("APP_ENV", "staging")
	t.Setenv("API_ALLOWED_ORIGINS", "https://staging.ideaven.example")
	t.Setenv("APP_URL", "https://staging.ideaven.example")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("APP_ENV alias should select staging: %v", err)
	}
	if cfg.Env != EnvStaging || !cfg.Cookie.Secure {
		t.Fatalf("env=%q secure=%v", cfg.Env, cfg.Cookie.Secure)
	}
}

func TestLoadRejectsInvalidDevelopmentAdminSetting(t *testing.T) {
	setLoadTestEnv(t, EnvDevelopment, "sometimes")

	if _, err := Load(); err == nil {
		t.Fatal("expected invalid API_DEV_ADMIN value to be rejected")
	}
}

func TestLoadIgnoresZeroPort(t *testing.T) {
	setLoadTestEnv(t, EnvDevelopment, "false")
	t.Setenv("PORT", "0")
	t.Setenv("API_ADDR", ":8090")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Addr != ":8090" {
		t.Fatalf("expected PORT=0 to fall back to API_ADDR :8090, got %q", cfg.Addr)
	}
}

func TestLoadPortWinsOverAPIAddr(t *testing.T) {
	setLoadTestEnv(t, EnvDevelopment, "false")
	t.Setenv("PORT", "8080")
	t.Setenv("API_ADDR", ":8090")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Addr != ":8080" {
		t.Fatalf("expected PORT :8080 to win over API_ADDR, got %q", cfg.Addr)
	}
}

func TestLoadTrustedProxies(t *testing.T) {
	setLoadTestEnv(t, EnvDevelopment, "false")
	t.Setenv("API_TRUSTED_PROXIES", "10.0.0.0/8, 192.168.1.5")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if len(cfg.TrustedProxies) != 2 {
		t.Fatalf("expected 2 trusted networks, got %d", len(cfg.TrustedProxies))
	}
	if !cfg.TrustedProxies[0].Contains(net.ParseIP("10.9.9.9")) {
		t.Fatal("10.0.0.0/8 should contain 10.9.9.9")
	}
	if !cfg.TrustedProxies[1].Contains(net.ParseIP("192.168.1.5")) {
		t.Fatal("bare IP should be a single-host network")
	}
}

func TestLoadRejectsInvalidTrustedProxy(t *testing.T) {
	setLoadTestEnv(t, EnvDevelopment, "false")
	t.Setenv("API_TRUSTED_PROXIES", "10.0.0.0/8,not-an-ip")

	if _, err := Load(); err == nil {
		t.Fatal("expected invalid API_TRUSTED_PROXIES value to be rejected")
	}
}

func TestLoadTrustedProxiesEmptyByDefault(t *testing.T) {
	setLoadTestEnv(t, EnvDevelopment, "false")
	t.Setenv("API_TRUSTED_PROXIES", "")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if len(cfg.TrustedProxies) != 0 {
		t.Fatalf("expected no trusted proxies by default, got %d", len(cfg.TrustedProxies))
	}
}

func TestNormalizeAddr(t *testing.T) {
	tests := []struct {
		name     string
		input    string
		expected string
	}{
		{"bare number", "8080", ":8080"},
		{"with colon prefix", ":8080", ":8080"},
		{"full address", "0.0.0.0:8080", "0.0.0.0:8080"},
		{"empty string", "", ":8080"},
		{"whitespace", "  3000  ", ":3000"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			result := normalizeAddr(tc.input)
			if result != tc.expected {
				t.Fatalf("normalizeAddr(%q) = %q, want %q", tc.input, result, tc.expected)
			}
		})
	}
}

func TestNormalizeAddrWithVercelPort(t *testing.T) {
	tests := []struct {
		name     string
		port     string
		apiAddr  string
		expected string
	}{
		{"PORT 80 wins", "80", "", ":80"},
		{"PORT 8080 wins", "8080", "", ":8080"},
		{"PORT wins over API_ADDR", "3000", ":8080", ":3000"},
		{"API_ADDR fallback when PORT empty", "", ":8080", ":8080"},
		{"default when both empty", "", "", ":8080"},
		{"bare number PORT", "8080", "", ":8080"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("PORT", tc.port)
			t.Setenv("API_ADDR", tc.apiAddr)
			// Simulate the Load() logic: PORT first, then API_ADDR
			raw := envOr("PORT", envOr("API_ADDR", ":8080"))
			result := normalizeAddr(raw)
			if result != tc.expected {
				t.Fatalf("normalizeAddr(envOr(PORT=%q, API_ADDR=%q)) = %q, want %q",
					tc.port, tc.apiAddr, result, tc.expected)
			}
		})
	}
}

func TestWriteTimeoutFromEnv(t *testing.T) {
	t.Setenv("API_WRITE_TIMEOUT", "")
	if d := writeTimeoutFromEnv(); d != 300*time.Second {
		t.Fatalf("default write timeout = %v, want 300s", d)
	}

	t.Setenv("API_WRITE_TIMEOUT", "60")
	if d := writeTimeoutFromEnv(); d != 60*time.Second {
		t.Fatalf("write timeout = %v, want 60s", d)
	}

	t.Setenv("API_WRITE_TIMEOUT", "invalid")
	if d := writeTimeoutFromEnv(); d != 300*time.Second {
		t.Fatalf("invalid write timeout = %v, want 300s fallback", d)
	}

	t.Setenv("API_WRITE_TIMEOUT", "0")
	if d := writeTimeoutFromEnv(); d != 300*time.Second {
		t.Fatalf("zero write timeout = %v, want 300s fallback", d)
	}

	t.Setenv("API_WRITE_TIMEOUT", "-5")
	if d := writeTimeoutFromEnv(); d != 300*time.Second {
		t.Fatalf("negative write timeout = %v, want 300s fallback", d)
	}

	// Verify strconv.Atoi works for valid values
	val, _ := strconv.Atoi("300")
	if val != 300 {
		t.Fatalf("strconv.Atoi(300) = %d, want 300", val)
	}
}
