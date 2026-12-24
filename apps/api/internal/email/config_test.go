package email

import (
	"strings"
	"testing"
)

func TestFromEnvDefaultsToNoReplySenderAndDisabledWithoutKey(t *testing.T) {
	t.Setenv("RESEND_ENABLED", "")
	t.Setenv("RESEND_API_KEY", "")
	t.Setenv("RESEND_FROM_EMAIL", "")
	t.Setenv("APP_URL", "")
	t.Setenv("API_ENV", "")

	cfg := FromEnv()
	if cfg.Enabled {
		t.Fatal("email must stay disabled without RESEND_API_KEY")
	}
	if cfg.FromEmail != "no-reply@auth.ideaven.biz.id" {
		t.Fatalf("default sender = %q", cfg.FromEmail)
	}
	if cfg.FromName != "IDEAVEN" {
		t.Fatalf("default sender name = %q", cfg.FromName)
	}
}

func TestFromEnvEnablesWhenKeyPresent(t *testing.T) {
	t.Setenv("RESEND_ENABLED", "")
	t.Setenv("RESEND_API_KEY", "re_test_key")
	t.Setenv("RESEND_FROM_EMAIL", "IDEAVEN <no-reply@auth.ideaven.biz.id>")
	t.Setenv("APP_URL", "https://ideaven.biz.id")
	t.Setenv("API_ENV", "production")

	cfg := FromEnv()
	if !cfg.Enabled {
		t.Fatal("email should enable when an API key is present")
	}
	if cfg.FromEmail != "IDEAVEN <no-reply@auth.ideaven.biz.id>" {
		t.Fatalf("configured sender = %q", cfg.FromEmail)
	}
	if cfg.Environment != "production" {
		t.Fatalf("environment = %q", cfg.Environment)
	}
	if _, err := NewProvider(cfg); err != nil {
		t.Fatalf("provider with key should build: %v", err)
	}
}

func TestFromEnvExplicitDisableWins(t *testing.T) {
	t.Setenv("RESEND_ENABLED", "false")
	t.Setenv("RESEND_API_KEY", "re_test_key")
	cfg := FromEnv()
	if cfg.Enabled {
		t.Fatal("RESEND_ENABLED=false must keep email disabled even with a key")
	}
}

func TestTemplatesHaveHTMLAndPlaintext(t *testing.T) {
	tmpl, err := verificationTemplate("https://ideaven.biz.id", "https://ideaven.biz.id/verify-email?token=a.b")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(tmpl.HTML, "<!DOCTYPE html>") || !strings.Contains(tmpl.HTML, "Verify Email") {
		t.Fatal("verification HTML missing")
	}
	if !strings.Contains(tmpl.Text, "https://ideaven.biz.id/verify-email?token=a.b") {
		t.Fatal("verification plaintext missing link")
	}
	reset, err := passwordResetTemplate("https://ideaven.biz.id", "https://ideaven.biz.id/reset-password?token=a.b")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(reset.HTML, "<!DOCTYPE html>") || !strings.Contains(reset.Text, "Reset your IDEAVEN password") {
		t.Fatal("reset template missing HTML or plaintext")
	}
}
