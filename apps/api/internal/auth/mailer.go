package auth

import (
	"context"
	"errors"
	"log/slog"
)

// Mailer sends transactional authentication email. Staging and production wire
// a real provider (Resend) behind this interface; no caller knows which
// transport is active.
//
// The operationID parameter (when non-empty) is a stable identifier for the
// logical email operation — typically the token selector. It enables
// idempotent delivery across retries and process restarts.
type Mailer interface {
	SendEmailVerification(ctx context.Context, to, link, operationID string) error
	SendPasswordReset(ctx context.Context, to, link, operationID string) error
}

// ErrEmailUnavailable is returned by UnavailableMailer when no real email
// provider is configured in an environment that requires one.
var ErrEmailUnavailable = errors.New("auth: email delivery unavailable")

// UnavailableMailer is the fail-closed transport used when staging or
// production cannot build a real email provider. Every send fails, so email
// dependent endpoints answer 503 and never claim a message was sent.
type UnavailableMailer struct{}

// SendEmailVerification always reports that email delivery is unavailable.
func (UnavailableMailer) SendEmailVerification(context.Context, string, string, string) error {
	return ErrEmailUnavailable
}

// SendPasswordReset always reports that email delivery is unavailable.
func (UnavailableMailer) SendPasswordReset(context.Context, string, string, string) error {
	return ErrEmailUnavailable
}

// LogMailer is the development-only transport: it never pretends to deliver.
// It records that a message would have been sent without writing the action
// link or token to the log — raw tokens must never appear in logs. It must
// never be wired in staging or production; resolveAuthMailer enforces that.
type LogMailer struct {
	Logger *slog.Logger
}

// NewLogMailer builds a logging mailer.
func NewLogMailer(logger *slog.Logger) *LogMailer {
	return &LogMailer{Logger: logger}
}

// SendEmailVerification logs that no provider delivered the verification email.
func (m *LogMailer) SendEmailVerification(ctx context.Context, to, link, operationID string) error {
	m.Logger.Info("dev mailer: email verification not delivered",
		"transport", "log",
		"subject", "Verify your Ideaven email",
		"note", "no email provider configured; configure Resend to deliver verification email")
	return nil
}

// SendPasswordReset logs that no provider delivered the password-reset email.
func (m *LogMailer) SendPasswordReset(ctx context.Context, to, link, operationID string) error {
	m.Logger.Info("dev mailer: password reset not delivered",
		"transport", "log",
		"subject", "Reset your Ideaven password",
		"note", "no email provider configured; configure Resend to deliver reset email")
	return nil
}
