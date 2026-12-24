package server

import (
	"testing"

	"ideaven/apps/api/internal/auth"
	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/email"
)

func clearMailEnv(t *testing.T) {
	t.Helper()
	for _, key := range []string{"RESEND_ENABLED", "RESEND_API_KEY", "RESEND_FROM_EMAIL", "RESEND_REPLY_TO", "APP_URL", "API_ENV", "APP_ENV"} {
		t.Setenv(key, "")
	}
}

func setValidResendEnv(t *testing.T) {
	t.Helper()
	t.Setenv("RESEND_API_KEY", "re_test_key")
	t.Setenv("RESEND_FROM_EMAIL", "IDEAVEN <no-reply@auth.ideaven.biz.id>")
	t.Setenv("APP_URL", "https://ideaven.biz.id")
}

func TestResolveAuthMailerProductionNeverUsesLogMailer(t *testing.T) {
	clearMailEnv(t)
	cfg := config.Config{Env: config.EnvProduction}
	if _, err := resolveAuthMailer(cfg); err == nil {
		t.Fatal("production without Resend must fail, not use LogMailer")
	}

	// Explicitly disabling Resend in production is also an error.
	t.Setenv("RESEND_ENABLED", "false")
	setValidResendEnv(t)
	if _, err := resolveAuthMailer(cfg); err == nil {
		t.Fatal("production with RESEND_ENABLED=false must fail")
	}

	// Explicitly enabled but missing key is an error.
	clearMailEnv(t)
	t.Setenv("RESEND_ENABLED", "true")
	if _, err := resolveAuthMailer(cfg); err == nil {
		t.Fatal("production with RESEND_ENABLED=true and no key must fail")
	}
}

func TestResolveAuthMailerProductionUsesResendWhenValid(t *testing.T) {
	clearMailEnv(t)
	setValidResendEnv(t)
	mailer, err := resolveAuthMailer(config.Config{Env: config.EnvProduction})
	if err != nil {
		t.Fatalf("valid production Resend config failed: %v", err)
	}
	if _, ok := mailer.(*email.Provider); !ok {
		t.Fatalf("production must use Resend provider, got %T", mailer)
	}
	if _, isLog := mailer.(*auth.LogMailer); isLog {
		t.Fatal("production must never use LogMailer")
	}
}

func TestResolveAuthMailerStagingNeverSilentlyUsesLogMailer(t *testing.T) {
	clearMailEnv(t)
	cfg := config.Config{Env: config.EnvStaging}
	if _, err := resolveAuthMailer(cfg); err == nil {
		t.Fatal("staging without Resend must fail, not silently use LogMailer")
	}

	setValidResendEnv(t)
	mailer, err := resolveAuthMailer(cfg)
	if err != nil {
		t.Fatalf("valid staging Resend config failed: %v", err)
	}
	if _, ok := mailer.(*email.Provider); !ok {
		t.Fatalf("staging must use Resend provider, got %T", mailer)
	}
}

func TestResolveAuthMailerDevelopmentUsesLogMailerWithoutResend(t *testing.T) {
	clearMailEnv(t)
	mailer, err := resolveAuthMailer(config.Config{Env: config.EnvDevelopment})
	if err != nil {
		t.Fatalf("development without Resend should use LogMailer: %v", err)
	}
	if _, ok := mailer.(*auth.LogMailer); !ok {
		t.Fatalf("development should use LogMailer, got %T", mailer)
	}
}

func TestResolveAuthMailerDevelopmentRejectsExplicitInvalidResend(t *testing.T) {
	clearMailEnv(t)
	t.Setenv("RESEND_ENABLED", "true")
	if _, err := resolveAuthMailer(config.Config{Env: config.EnvDevelopment}); err == nil {
		t.Fatal("explicitly enabling Resend without a key in development must fail")
	}
}

func TestResolveAuthMailerDevelopmentUsesResendWhenConfigured(t *testing.T) {
	clearMailEnv(t)
	setValidResendEnv(t)
	mailer, err := resolveAuthMailer(config.Config{Env: config.EnvDevelopment})
	if err != nil {
		t.Fatalf("development with valid Resend failed: %v", err)
	}
	if _, ok := mailer.(*email.Provider); !ok {
		t.Fatalf("development with key should use Resend, got %T", mailer)
	}
}
