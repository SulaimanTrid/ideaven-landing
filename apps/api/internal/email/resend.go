// Package email provides transactional email delivery for IDEAVEN.
//
// It wraps the Resend API behind the auth.Mailer interface used by the
// authentication service, so the auth layer never knows which transport is
// active. The package is deliberately framework-free: it accepts a Config and
// returns a Mailer; the caller wires it into the server.
//
// The Resend SDK reads RESEND_BASE_URL from the environment at package init,
// so no per-client base URL override is supported. Set that env var for
// testing against a local mock.
package email

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/resend/resend-go/v4"
)

// Config holds the Resend email delivery settings.
type Config struct {
	Enabled     bool
	APIKey      string
	FromEmail   string
	FromName    string
	ReplyTo     string
	AppURL      string
	Environment string
	HTTPTimeout time.Duration
	Logger      *slog.Logger
}

// DefaultConfig returns a zero-value-safe config. Enabled is false by default.
// Only local development may fall back to the auth.LogMailer; staging and
// production require a real provider (enforced in server.resolveAuthMailer).
func DefaultConfig() Config {
	return Config{
		Enabled:     false,
		FromName:    "IDEAVEN",
		FromEmail:   "no-reply@auth.ideaven.biz.id",
		AppURL:      "http://localhost:3000",
		Environment: "development",
		HTTPTimeout: 30 * time.Second,
		Logger:      slog.New(slog.NewTextHandler(io.Discard, nil)),
	}
}

// FromEnv builds a Config from environment variables. Delivery turns on when
// RESEND_API_KEY is present, unless RESEND_ENABLED explicitly turns it off.
// RESEND_FROM_EMAIL overrides the default sender
// "IDEAVEN <no-reply@auth.ideaven.biz.id>". In staging and production a valid
// Resend configuration is mandatory; the server refuses to start without it.
func FromEnv() Config {
	cfg := DefaultConfig()
	cfg.APIKey = strings.TrimSpace(os.Getenv("RESEND_API_KEY"))
	if enabled, ok := envBoolExplicit("RESEND_ENABLED"); ok {
		cfg.Enabled = enabled
	} else {
		cfg.Enabled = cfg.APIKey != ""
	}
	if from := strings.TrimSpace(os.Getenv("RESEND_FROM_EMAIL")); from != "" {
		cfg.FromEmail = from
	}
	if reply := strings.TrimSpace(os.Getenv("RESEND_REPLY_TO")); reply != "" {
		cfg.ReplyTo = reply
	}
	if appURL := strings.TrimSpace(os.Getenv("APP_URL")); appURL != "" {
		cfg.AppURL = appURL
	}
	env := strings.TrimSpace(os.Getenv("API_ENV"))
	if env == "" {
		env = strings.TrimSpace(os.Getenv("APP_ENV"))
	}
	if env != "" {
		cfg.Environment = env
	}
	return cfg
}

func envBoolExplicit(key string) (value, set bool) {
	switch strings.ToLower(strings.TrimSpace(os.Getenv(key))) {
	case "1", "true", "yes", "on":
		return true, true
	case "0", "false", "no", "off":
		return false, true
	default:
		return false, false
	}
}

// validate ensures required fields are present when enabled.
func (c Config) validate() error {
	if !c.Enabled {
		return nil
	}
	if strings.TrimSpace(c.APIKey) == "" {
		return errors.New("email: RESEND_API_KEY is required when RESEND_ENABLED=true")
	}
	if strings.TrimSpace(c.FromEmail) == "" {
		return errors.New("email: RESEND_FROM_EMAIL is required when RESEND_ENABLED=true")
	}
	if !strings.Contains(c.FromEmail, "@") {
		return errors.New("email: RESEND_FROM_EMAIL must contain an email address")
	}
	if strings.ContainsAny(c.FromEmail, "\r\n") {
		return errors.New("email: RESEND_FROM_EMAIL must not contain line breaks")
	}
	if strings.TrimSpace(c.AppURL) == "" {
		return errors.New("email: APP_URL is required when RESEND_ENABLED=true")
	}
	return nil
}

// Provider sends transactional email through Resend.
type Provider struct {
	client *resend.Client
	cfg    Config
	logger *slog.Logger
}

// NewProvider builds a Resend email provider. When disabled it returns a nil
// provider and a nil error; callers should treat nil as "no email transport".
func NewProvider(cfg Config) (*Provider, error) {
	if err := cfg.validate(); err != nil {
		return nil, err
	}
	if !cfg.Enabled {
		return nil, nil
	}

	httpClient := &http.Client{Timeout: cfg.HTTPTimeout}
	client := resend.NewCustomClient(httpClient, cfg.APIKey)

	return &Provider{
		client: client,
		cfg:    cfg,
		logger: cfg.Logger,
	}, nil
}

// IdempotencyKey generates a base64url key for duplicate-request detection.
func idempotencyKey() string {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return ""
	}
	return base64.RawURLEncoding.EncodeToString(buf)
}

// SendEmailVerification sends an email verification message.
func (p *Provider) SendEmailVerification(ctx context.Context, to, link, operationID string) error {
	if p == nil {
		return errors.New("email: provider is not configured")
	}
	tmpl, err := verificationTemplate(p.cfg.AppURL, link)
	if err != nil {
		p.logger.Error("email: verification template", "error", err)
		return err
	}
	return p.send(ctx, to, tmpl.Subject, tmpl.HTML, tmpl.Text, "verification", operationID)
}

// SendPasswordReset sends a password reset message.
func (p *Provider) SendPasswordReset(ctx context.Context, to, link, operationID string) error {
	if p == nil {
		return errors.New("email: provider is not configured")
	}
	tmpl, err := passwordResetTemplate(p.cfg.AppURL, link)
	if err != nil {
		p.logger.Error("email: reset template", "error", err)
		return err
	}
	return p.send(ctx, to, tmpl.Subject, tmpl.HTML, tmpl.Text, "password-reset", operationID)
}

// send performs the Resend API call with idempotency and error handling.
// The link is never logged. operationID (selector) provides a stable
// idempotency key for the logical email operation.
func (p *Provider) send(ctx context.Context, to, subject, htmlBody, textBody, category, operationID string) error {
	idemKey := operationID
	if idemKey == "" {
		idemKey = idempotencyKey()
	}

	opts := &resend.SendEmailOptions{
		IdempotencyKey: idemKey,
	}

	from := p.cfg.FromEmail
	if !strings.Contains(from, "<") {
		from = p.cfg.FromName + " <" + from + ">"
	}

	req := &resend.SendEmailRequest{
		From:    from,
		To:      []string{to},
		Subject: subject,
		Html:    htmlBody,
		Text:    textBody,
		ReplyTo: p.cfg.ReplyTo,
		Tags: []resend.Tag{
			{Name: "category", Value: category},
			{Name: "env", Value: p.cfg.Environment},
		},
	}

	resp, err := p.client.Emails.SendWithOptions(ctx, req, opts)
	if err != nil {
		var rateLimitErr *resend.RateLimitError
		if errors.As(err, &rateLimitErr) {
			p.logger.Error("email: rate limited",
				"category", category,
				"retry_after", rateLimitErr.RetryAfter,
				"limit", rateLimitErr.Limit,
				"remaining", rateLimitErr.Remaining,
			)
			return errors.New("email: rate limited, retry after " + rateLimitErr.RetryAfter)
		}
		var resendErr *resend.ResendError
		if errors.As(err, &resendErr) {
			p.logger.Error("email: resend error",
				"category", category,
				"status_code", resendErr.StatusCode,
				"message", resendErr.Message,
			)
			return errors.New("email: provider error (status " + itoa(resendErr.StatusCode) + "): " + resendErr.Message)
		}
		p.logger.Error("email: send failed", "category", category, "error", err)
		return errors.New("email: send failed: " + err.Error())
	}
	if resp == nil || strings.TrimSpace(resp.Id) == "" {
		p.logger.Error("email: provider returned no message id", "category", category)
		return errors.New("email: provider returned no message id")
	}

	p.logger.Info("email: sent",
		"category", category,
		"email_id", resp.Id,
		"to", redactEmail(to),
	)
	return nil
}

// redactEmail returns only the domain of an email address for logging.
func redactEmail(email string) string {
	at := strings.LastIndex(email, "@")
	if at < 0 {
		return "unknown"
	}
	return email[at:]
}

func itoa(i int) string {
	// Avoid importing strconv for a single conversion.
	if i == 0 {
		return "0"
	}
	neg := i < 0
	if neg {
		i = -i
	}
	var buf []byte
	for i > 0 {
		buf = append([]byte{byte('0' + i%10)}, buf...)
		i /= 10
	}
	if neg {
		buf = append([]byte{'-'}, buf...)
	}
	return string(buf)
}

// Compile-time interface check.
var _ interface {
	SendEmailVerification(context.Context, string, string, string) error
	SendPasswordReset(context.Context, string, string, string) error
} = (*Provider)(nil)
