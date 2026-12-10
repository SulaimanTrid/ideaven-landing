package config

import (
	"net"
	"strings"
	"testing"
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

func TestLoadRejectsInvalidDevelopmentAdminSetting(t *testing.T) {
	setLoadTestEnv(t, EnvDevelopment, "sometimes")

	if _, err := Load(); err == nil {
		t.Fatal("expected invalid API_DEV_ADMIN value to be rejected")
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
