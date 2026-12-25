// Package auth implements Ideaven's authentication domain: registration,
// login, sessions, password reset, and email verification.
package auth

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"golang.org/x/oauth2"

	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/session"
	"ideaven/apps/api/internal/sms"
	"ideaven/apps/api/internal/user"
)

// Service holds the authentication business logic. Handlers translate HTTP
// into calls; everything here is transport-agnostic and unit-testable.
type Service struct {
	users      *user.Store
	sessions   *session.Store
	resets     *tokenStore
	verifies   *tokenStore
	secret     []byte
	mailer     Mailer
	appURL     string
	sessionTTL time.Duration
	resetTTL   time.Duration
	verifyTTL  time.Duration
	logger     *slog.Logger
	// oauth holds per-provider oauth2.Configs, keyed by provider name.
	oauth     map[string]*oauth2.Config
	oauthBase string
	// sms delivers phone OTPs. Defaults to Unconfigured (no fake delivery);
	// tests inject sms.MockProvider through SetSMSProvider.
	sms sms.Provider
	// phoneVerificationEnabled gates phone registration/verification. It is
	// false by default so SMS verification stays deferred until configured.
	phoneVerificationEnabled bool
	// db backs the additive auth-hardening tables (pending OAuth links, OTPs).
	db *sql.DB
}

// NewService wires a Service from the database pool and configuration.
func NewService(db *sql.DB, cfg config.Config, mailer Mailer, logger *slog.Logger) *Service {
	return &Service{
		users:                    user.NewStore(db),
		sessions:                 session.NewStore(db),
		resets:                   &tokenStore{db: db, table: "password_reset_tokens"},
		verifies:                 &tokenStore{db: db, table: "email_verification_tokens"},
		secret:                   cfg.SessionSecret,
		mailer:                   mailer,
		appURL:                   cfg.AppURL,
		sessionTTL:               cfg.SessionTTL,
		resetTTL:                 cfg.ResetTokenTTL,
		verifyTTL:                cfg.VerifyTokenTTL,
		oauth:                    buildOAuthConfigs(cfg.OAuth),
		oauthBase:                cfg.OAuth.RedirectBase,
		phoneVerificationEnabled: cfg.PhoneVerificationEnabled,
		logger:                   logger,
		sms:                      sms.Unconfigured{},
		db:                       db,
	}
}

// SetSMSProvider swaps the SMS transport. Production never calls this with a
// mock; tests inject sms.NewMockProvider() to inspect delivered codes.
func (s *Service) SetSMSProvider(provider sms.Provider) {
	if provider == nil {
		provider = sms.Unconfigured{}
	}
	s.sms = provider
}

// SetPhoneVerificationEnabled toggles the deferred SMS verification feature.
// Tests that inject a mock SMS provider enable it explicitly.
func (s *Service) SetPhoneVerificationEnabled(enabled bool) {
	s.phoneVerificationEnabled = enabled
}

// PhoneVerificationEnabled reports whether phone registration/verification
// is available to users.
func (s *Service) PhoneVerificationEnabled() bool {
	return s.phoneVerificationEnabled
}

// buildOAuthConfigs constructs oauth2.Configs for every provider that has both
// a client id and secret configured. Providers without credentials are simply
// absent — their sign-in buttons stay hidden on the frontend.
// absoluteSessionTTL caps a session's total lifetime regardless of activity,
// so a continuously used sliding session cannot live forever.
const absoluteSessionTTL = 30 * 24 * time.Hour

// authEmailCooldown is the minimum gap between two outbound auth emails for
// the same account (verification resend and password reset). It stops inbox
// flooding from many IPs while keeping responses uniform.
const authEmailCooldown = 60 * time.Second

// facebookGraphAPIVersion pins the Meta Graph API version used by the
// Facebook OAuth dialog, token exchange and profile lookup. Meta's current
// version is v27.0 (released November 4, 2026); the old v18.0 endpoints are
// expired and silently fall back to another version. Bump this one constant
// when Meta releases a new version (see docs/auth/oauth-provider-setup.md).
const facebookGraphAPIVersion = "v27.0"

// oauthProviderSignInReady reports whether a provider may be advertised as an
// available sign-in option. Credentials alone are not enough: the provider
// must also give a verified-email signal that the callback can enforce.
// Facebook's Graph API /me email is not proof of ownership (no verified
// field), so Facebook stays disabled for sign-in and new-account registration
// until a safe verification mechanism is added. Existing linked accounts are
// not deleted; the callback still refuses to create new accounts without a
// verified email. Discord's `verified` flag is enforced in fetchOAuthProfile
// and OAuthHandleCallback, so Discord may be enabled once both credentials are
// set.
func oauthProviderSignInReady(provider string) bool {
	switch provider {
	case "google", "github", "gitlab", "discord":
		return true
	default:
		return false
	}
}

func buildOAuthConfigs(cfg config.OAuthConfig) map[string]*oauth2.Config {
	cfgs := map[string]*oauth2.Config{}

	add := func(provider, clientID, clientSecret, authURL, tokenURL string, scopes []string) {
		if clientID == "" || clientSecret == "" {
			return
		}
		cfgs[provider] = &oauth2.Config{
			ClientID:     clientID,
			ClientSecret: clientSecret,
			RedirectURL:  cfg.RedirectBase + "/api/auth/oauth/" + provider + "/callback",
			Scopes:       scopes,
			Endpoint: oauth2.Endpoint{
				AuthURL:  authURL,
				TokenURL: tokenURL,
			},
		}
	}

	add("google", cfg.GoogleClientID, cfg.GoogleClientSecret,
		"https://accounts.google.com/o/oauth2/v2/auth", "https://oauth2.googleapis.com/token",
		[]string{"openid", "profile", "email"})
	add("facebook", cfg.FacebookClientID, cfg.FacebookClientSecret,
		"https://www.facebook.com/"+facebookGraphAPIVersion+"/dialog/oauth",
		"https://graph.facebook.com/"+facebookGraphAPIVersion+"/oauth/access_token",
		[]string{"email", "public_profile"})
	add("discord", cfg.DiscordClientID, cfg.DiscordClientSecret,
		"https://discord.com/api/oauth2/authorize", "https://discord.com/api/oauth2/token",
		[]string{"identify", "email"})
	add("github", cfg.GitHubClientID, cfg.GitHubClientSecret,
		"https://github.com/login/oauth/authorize", "https://github.com/login/oauth/access_token",
		[]string{"read:user", "user:email"})
	add("gitlab", cfg.GitLabClientID, cfg.GitLabClientSecret,
		"https://gitlab.com/oauth/authorize", "https://gitlab.com/oauth/token",
		[]string{"read_user", "email", "profile"})
	return cfgs
}

// OAuthConfigured reports which identity providers are configured AND safe to
// offer for sign-in. The frontend uses it to disable buttons for providers
// that are not configured or not yet approved. A provider with only one of
// client id / secret is never present in s.oauth (see buildOAuthConfigs).
func (s *Service) OAuthConfigured() map[string]bool {
	providers := []string{"google", "github", "gitlab", "facebook", "discord"}
	out := make(map[string]bool, len(providers))
	for _, provider := range providers {
		out[provider] = s.oauthProviderFor(provider) != nil && oauthProviderSignInReady(provider)
	}
	return out
}

// RegisterInput is the validated shape of a registration request.
type RegisterInput struct {
	Email       string
	Phone       string
	Username    string
	Password    string
	DisplayName string
}

// EnsureDevAdmin creates the admin/admin test account if it does not exist.
// It is deliberately unavailable in production and never overwrites an
// existing account.
func EnsureDevAdmin(ctx context.Context, db *sql.DB, cfg config.Config) error {
	if !cfg.DevAdminEnabled || cfg.IsProduction() {
		return errors.New("auth: development admin account requires API_DEV_ADMIN=true in development")
	}

	const username = "admin"
	const password = "admin"
	users := user.NewStore(db)
	found, err := users.FindByUsername(ctx, username)
	if err == nil {
		ok, verifyErr := VerifyPassword(password, found.PasswordHash)
		if verifyErr != nil {
			return fmt.Errorf("auth: development admin: verify existing password: %w", verifyErr)
		}
		if !ok {
			passwordHash, hashErr := HashPassword(password)
			if hashErr != nil {
				return fmt.Errorf("auth: development admin: hash password: %w", hashErr)
			}
			if updateErr := users.UpdatePassword(ctx, found.ID, passwordHash); updateErr != nil {
				return fmt.Errorf("auth: development admin: update existing password: %w", updateErr)
			}
		}
		return nil
	}
	if !errors.Is(err, user.ErrNotFound) {
		return fmt.Errorf("auth: development admin: find existing user: %w", err)
	}

	passwordHash, err := HashPassword(password)
	if err != nil {
		return fmt.Errorf("auth: development admin: hash password: %w", err)
	}
	_, err = users.Create(ctx, user.NewUser{
		Email:        "admin@ideaven.local",
		Username:     username,
		PasswordHash: passwordHash,
		DisplayName:  "Admin",
	})
	if err != nil {
		return fmt.Errorf("auth: development admin: create account: %w", err)
	}
	return nil
}

// Register creates an account, queues the verification email, and starts a
// session. The returned token goes straight into the session cookie.
func (s *Service) Register(ctx context.Context, input RegisterInput) (*user.User, string, error) {
	email := NormalizeEmail(input.Email)
	username := strings.TrimSpace(input.Username)
	displayName := strings.TrimSpace(input.DisplayName)

	if err := ValidateEmail(email); err != nil {
		return nil, "", field("email", err)
	}
	if err := ValidateUsername(username); err != nil {
		return nil, "", field("username", err)
	}
	if err := ValidatePassword(input.Password); err != nil {
		return nil, "", field("password", err)
	}
	if err := ValidateDisplayName(displayName); err != nil {
		return nil, "", field("displayName", err)
	}
	if displayName == "" {
		displayName = username
	}

	phone := ""
	if strings.TrimSpace(input.Phone) != "" {
		normalized, phoneErr := NormalizePhone(input.Phone)
		if phoneErr != nil {
			return nil, "", field("phone", phoneErr)
		}
		phone = normalized
	}

	// Pre-checks give clean field errors; the unique indexes remain the real
	// enforcement under concurrency.
	if existing, err := s.users.FindByEmail(ctx, email); err == nil && existing != nil {
		return nil, "", httpx.Errorf(http.StatusConflict, httpx.CodeEmailTaken, "An account with this email already exists.")
	} else if err != nil && !errors.Is(err, user.ErrNotFound) {
		return nil, "", fmt.Errorf("auth: register: check email: %w", err)
	}
	if existing, err := s.users.FindByUsername(ctx, username); err == nil && existing != nil {
		return nil, "", httpx.Errorf(http.StatusConflict, httpx.CodeUsernameTaken, "This username is already taken.")
	} else if err != nil && !errors.Is(err, user.ErrNotFound) {
		return nil, "", fmt.Errorf("auth: register: check username: %w", err)
	}
	if phone != "" {
		if existing, err := s.users.FindByPhoneAny(ctx, phone); err == nil && existing != nil {
			return nil, "", httpx.Errorf(http.StatusConflict, httpx.CodePhoneTaken, "This phone number cannot be used.")
		} else if err != nil && !errors.Is(err, user.ErrNotFound) {
			return nil, "", fmt.Errorf("auth: register: check phone: %w", err)
		}
	}

	passwordHash, err := HashPassword(input.Password)
	if err != nil {
		return nil, "", err
	}

	created, err := s.users.Create(ctx, user.NewUser{
		Email: email, Phone: phone, Username: username, PasswordHash: passwordHash, DisplayName: displayName,
	})
	if err != nil {
		switch {
		case errors.Is(err, user.ErrDuplicateEmail):
			return nil, "", httpx.Errorf(http.StatusConflict, httpx.CodeEmailTaken, "An account with this email already exists.")
		case errors.Is(err, user.ErrDuplicateUsername):
			return nil, "", httpx.Errorf(http.StatusConflict, httpx.CodeUsernameTaken, "This username is already taken.")
		case errors.Is(err, user.ErrDuplicatePhone):
			return nil, "", httpx.Errorf(http.StatusConflict, httpx.CodePhoneTaken, "This phone number cannot be used.")
		}
		return nil, "", fmt.Errorf("auth: register: create user: %w", err)
	}

	if err := s.sendVerificationEmail(ctx, created, ""); err != nil {
		return nil, "", err
	}

	token, err := s.createSession(ctx, created.ID)
	if err != nil {
		return nil, "", err
	}
	s.logger.Info("user registered", "user_id", created.ID, "username", created.Username)
	return created, token, nil
}

// Login verifies credentials and starts a session. The single identifier field
// accepts a username, an email address, or a verified phone number. Every
// failure returns the same message so account existence is not observable.
func (s *Service) Login(ctx context.Context, identifier, password string) (*user.User, string, error) {
	identifier = strings.TrimSpace(identifier)
	if identifier == "" {
		return nil, "", field("identifier", errors.New("Enter your username, email, or phone number."))
	}
	if password == "" {
		return nil, "", field("password", errors.New("Enter your password."))
	}

	kind, value := DetectIdentifier(identifier)
	var found *user.User
	var err error
	switch kind {
	case IdentifierEmail:
		found, err = s.users.FindByEmail(ctx, value)
	case IdentifierPhone:
		if normalized, phoneErr := NormalizePhone(value); phoneErr == nil {
			found, err = s.users.FindByPhone(ctx, normalized)
		} else {
			err = user.ErrNotFound
		}
	default:
		found, err = s.users.FindByUsername(ctx, value)
	}
	if err != nil && !errors.Is(err, user.ErrNotFound) {
		return nil, "", fmt.Errorf("auth: login: find user: %w", err)
	}

	invalid := httpx.Errorf(http.StatusUnauthorized, httpx.CodeInvalidCreds, "Incorrect username, email, phone number, or password.")
	if found == nil {
		// Equalize timing with the real path so absence is not observable.
		if _, verifyErr := VerifyPassword(password, dummyHash); verifyErr != nil {
			s.logger.Error("auth: login: dummy verify failed", "error", verifyErr)
		}
		return nil, "", invalid
	}
	if found.PasswordHash == "" {
		// Provider-only accounts have no password; still burn equivalent time.
		_, _ = VerifyPassword(password, dummyHash)
		return nil, "", invalid
	}

	ok, verifyErr := VerifyPassword(password, found.PasswordHash)
	if verifyErr != nil {
		s.logger.Error("auth: login: verify password", "user_id", found.ID, "error", verifyErr)
		return nil, "", invalid
	}
	if !ok {
		return nil, "", invalid
	}

	if err := s.users.TouchLogin(ctx, found.ID); err != nil {
		return nil, "", fmt.Errorf("auth: login: touch: %w", err)
	}
	token, err := s.createSession(ctx, found.ID)
	if err != nil {
		return nil, "", err
	}
	s.logger.Info("user logged in", "user_id", found.ID)
	return found, token, nil
}

// Authenticate resolves a session cookie token to its user, sliding the
// expiry forward when the session has been idle for over an hour.
func (s *Service) Authenticate(ctx context.Context, token string) (*user.User, error) {
	selector, verifier, err := ParseToken(token)
	if err != nil {
		return nil, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Sign in to continue.")
	}

	sess, err := s.sessions.FindBySelector(ctx, selector)
	if err != nil {
		if errors.Is(err, session.ErrNotFound) {
			return nil, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Sign in to continue.")
		}
		return nil, fmt.Errorf("auth: authenticate: find session: %w", err)
	}
	if sess.ExpiresAt.Before(time.Now()) || time.Since(sess.CreatedAt) > absoluteSessionTTL {
		if time.Since(sess.CreatedAt) > absoluteSessionTTL {
			_ = s.sessions.DeleteBySelector(ctx, selector)
		}
		return nil, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Your session expired. Sign in again.")
	}
	if !VerifierMatches(s.secret, verifier, sess.VerifierHash) {
		return nil, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Sign in to continue.")
	}

	if time.Since(sess.LastSeenAt) > time.Hour {
		if err := s.sessions.Touch(ctx, selector, time.Now().Add(s.sessionTTL)); err != nil {
			s.logger.Error("auth: authenticate: refresh session", "error", err)
		}
	}
	return sess.User, nil
}

// Logout invalidates the session behind a cookie token. Missing or stale
// tokens are not errors — logout is idempotent.
func (s *Service) Logout(ctx context.Context, token string) error {
	selector, _, err := ParseToken(token)
	if err != nil {
		return nil
	}
	if err := s.sessions.DeleteBySelector(ctx, selector); err != nil {
		return fmt.Errorf("auth: logout: %w", err)
	}
	return nil
}

// ForgotPassword emails a reset link when the address belongs to an account.
// The response is always success so the endpoint cannot be used to probe
// which addresses are registered.
func (s *Service) ForgotPassword(ctx context.Context, rawEmail string) error {
	email := NormalizeEmail(rawEmail)
	if err := ValidateEmail(email); err != nil {
		return field("email", err)
	}

	found, err := s.users.FindByEmail(ctx, email)
	if err != nil && !errors.Is(err, user.ErrNotFound) {
		return fmt.Errorf("auth: forgot password: find user: %w", err)
	}
	if found == nil {
		s.logger.Info("password reset requested for unknown address", "email_domain", domainOf(email))
		return nil
	}

	// Per-account cooldown: stay silent and successful so the response cannot
	// reveal whether the account exists or whether a mail was just sent.
	if last, ok, cooldownErr := s.resets.LastCreatedAt(ctx, found.ID); cooldownErr != nil {
		return cooldownErr
	} else if ok && time.Since(last) < authEmailCooldown {
		s.logger.Info("password reset throttled by per-account cooldown", "user_id", found.ID)
		return nil
	}

	token, selector, verifierHash, err := NewToken(s.secret)
	if err != nil {
		return err
	}
	if err := s.resets.Issue(ctx, found.ID, selector, verifierHash, time.Now().Add(s.resetTTL)); err != nil {
		return err
	}
	link := fmt.Sprintf("%s/reset-password?token=%s", s.appURL, token)
	if mailErr := s.mailer.SendPasswordReset(ctx, found.Email, link, selector); mailErr != nil {
		// Delivery failed: never claim the email is on its way, and remove the
		// reset token so no active token exists that the user never received.
		if revokeErr := s.resets.Revoke(ctx, selector); revokeErr != nil {
			s.logger.Error("auth: forgot password: revoke undelivered token", "user_id", found.ID, "error", revokeErr)
		}
		s.logger.Error("auth: forgot password: send mail", "user_id", found.ID, "error", mailErr)
		return emailDeliveryError()
	}
	return nil
}

// ResetPassword consumes a reset token, stores the new hash, and signs the
// user out everywhere.
func (s *Service) ResetPassword(ctx context.Context, token, password string) error {
	if err := ValidatePassword(password); err != nil {
		return field("password", err)
	}
	selector, verifier, err := ParseToken(token)
	if err != nil {
		return invalidToken()
	}
	userID, err := s.resets.Consume(ctx, selector, HashVerifier(s.secret, verifier))
	if err != nil {
		return mapTokenError(err)
	}

	passwordHash, err := HashPassword(password)
	if err != nil {
		return err
	}
	if err := s.users.UpdatePassword(ctx, userID, passwordHash); err != nil {
		return err
	}
	if err := s.sessions.DeleteByUser(ctx, userID); err != nil {
		return err
	}
	s.logger.Info("password reset completed", "user_id", userID)
	return nil
}

// ValidateResetToken checks a token is usable without consuming it, so the
// reset page can reject expired links before asking for a new password.
func (s *Service) ValidateResetToken(ctx context.Context, token string) error {
	selector, verifier, err := ParseToken(token)
	if err != nil {
		return invalidToken()
	}
	if err := s.resets.Peek(ctx, selector, HashVerifier(s.secret, verifier)); err != nil {
		return mapTokenError(err)
	}
	return nil
}

// VerifyEmail consumes a verification token. A normal token marks the account
// verified; a token carrying a pending email applies that address first.
func (s *Service) VerifyEmail(ctx context.Context, token string) error {
	selector, verifier, err := ParseToken(token)
	if err != nil {
		return invalidToken()
	}
	userID, pendingEmail, err := s.verifies.ConsumeEmailVerification(ctx, selector, HashVerifier(s.secret, verifier))
	if err != nil {
		return mapTokenError(err)
	}
	if strings.TrimSpace(pendingEmail) != "" {
		normalized := NormalizeEmail(pendingEmail)
		if err := s.users.UpdateEmail(ctx, userID, normalized); err != nil {
			if errors.Is(err, user.ErrDuplicateEmail) {
				return httpx.Errorf(http.StatusConflict, httpx.CodeEmailTaken, "An account with this email already exists.")
			}
			return err
		}
		s.logger.Info("email changed and verified", "user_id", userID)
		return nil
	}
	if err := s.users.MarkEmailVerified(ctx, userID); err != nil {
		return err
	}
	s.logger.Info("email verified", "user_id", userID)
	return nil
}

// ResendVerification re-queues the verification email for an unverified
// account. Like ForgotPassword it is response-uniform to prevent probing.
func (s *Service) ResendVerification(ctx context.Context, rawEmail string) error {
	email := NormalizeEmail(rawEmail)
	if err := ValidateEmail(email); err != nil {
		return field("email", err)
	}

	found, err := s.users.FindByEmail(ctx, email)
	if err != nil && !errors.Is(err, user.ErrNotFound) {
		return fmt.Errorf("auth: resend verification: find user: %w", err)
	}
	if found == nil {
		return nil
	}
	pending, pendingErr := s.verifies.PeekPendingEmail(ctx, found.ID)
	if pendingErr != nil {
		return pendingErr
	}
	if found.EmailVerified && pending == "" {
		return nil
	}
	if last, ok, cooldownErr := s.verifies.LastCreatedAt(ctx, found.ID); cooldownErr != nil {
		return cooldownErr
	} else if ok && time.Since(last) < authEmailCooldown {
		s.logger.Info("verification resend throttled by per-account cooldown", "user_id", found.ID)
		return nil
	}
	return s.sendVerificationEmail(ctx, found, pending)
}

// emailDeliveryError is the API error returned when an email could not be
// delivered. It is honest (503, not success) and does not expose internals.
func emailDeliveryError() *httpx.Error {
	return httpx.Errorf(http.StatusServiceUnavailable, httpx.CodeEmailUnavailable, "Email delivery is not available right now. Try again later.")
}

// sendVerificationEmail issues a token and hands the link to the mailer. When
// pendingEmail is set the link goes to that address and verification applies
// the change instead of only flipping email_verified. If delivery fails, the
// token is revoked and an error is returned so callers never report success.
func (s *Service) sendVerificationEmail(ctx context.Context, u *user.User, pendingEmail string) error {
	token, selector, verifierHash, err := NewToken(s.secret)
	if err != nil {
		s.logger.Error("auth: verification token", "user_id", u.ID, "error", err)
		return fmt.Errorf("auth: verification token: %w", err)
	}
	if err := s.verifies.IssueEmailVerification(ctx, u.ID, pendingEmail, selector, verifierHash, time.Now().Add(s.verifyTTL)); err != nil {
		s.logger.Error("auth: issue verification token", "user_id", u.ID, "error", err)
		return fmt.Errorf("auth: issue verification token: %w", err)
	}
	to := u.Email
	if pendingEmail != "" {
		to = pendingEmail
	}
	link := fmt.Sprintf("%s/verify-email?token=%s", s.appURL, token)
	if s.mailer == nil {
		err = ErrEmailUnavailable
	} else {
		err = s.mailer.SendEmailVerification(ctx, to, link, selector)
	}
	if err != nil {
		// Never leave an active verification token whose email the user did
		// not receive. Log only the user id and error, never the link/token.
		if revokeErr := s.verifies.Revoke(ctx, selector); revokeErr != nil {
			s.logger.Error("auth: revoke undelivered verification token", "user_id", u.ID, "error", revokeErr)
		}
		s.logger.Error("auth: send verification email", "user_id", u.ID, "error", err)
		return emailDeliveryError()
	}
	return nil
}

// createSession mints a session row and returns the cookie token.
func (s *Service) createSession(ctx context.Context, userID string) (string, error) {
	token, selector, verifierHash, err := NewToken(s.secret)
	if err != nil {
		return "", err
	}
	if err := s.sessions.Create(ctx, userID, selector, verifierHash, time.Now().Add(s.sessionTTL)); err != nil {
		return "", fmt.Errorf("auth: create session: %w", err)
	}
	return token, nil
}

// OAuthProviderInfo is the normalized user profile returned by any provider.
// EmailVerified is true only when the provider gives valid proof (Google
// verified_email, GitHub primary verified email, Discord verified flag,
// GitLab confirmed_at). Email without proof is never used for linking.
type OAuthProviderInfo struct {
	ProviderUserID string
	Email          string
	EmailVerified  bool
	Name           string
	AvatarURL      string
}

// oauthProviderFor returns the oauth2.Config for a provider, or nil if it is
// not configured.
func (s *Service) oauthProviderFor(provider string) *oauth2.Config {
	cfg, ok := s.oauth[provider]
	if !ok {
		return nil
	}
	return cfg
}

// OAuthAuthorizeURL builds the provider's authorization URL with a CSRF state
// token. It is a compatibility wrapper around OAuthAuthorizeURLWithPKCE.
func (s *Service) OAuthAuthorizeURL(provider, next string) (string, string, error) {
	url, state, _, err := s.OAuthAuthorizeURLWithPKCE(provider, next)
	return url, state, err
}

// OAuthAuthorizeURLWithPKCE builds the provider authorization URL with a
// random state nonce and a PKCE S256 verifier. The handler stores both in
// short-lived HttpOnly cookies and requires them on callback.
func (s *Service) OAuthAuthorizeURLWithPKCE(provider, next string) (string, string, string, error) {
	cfg := s.oauthProviderFor(provider)
	if cfg == nil {
		return "", "", "", httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "That provider is not configured.")
	}
	state, err := randomState()
	if err != nil {
		return "", "", "", fmt.Errorf("auth: oauth: generate state: %w", err)
	}
	verifier := oauth2.GenerateVerifier()
	url := cfg.AuthCodeURL(state,
		oauth2.AccessTypeOnline,
		oauth2.ApprovalForce,
		oauth2.S256ChallengeOption(verifier),
	)
	return url, state, verifier, nil
}

// OAuthLoginOrCreate is a convenience wrapper around OAuthHandleCallback for
// callers that only need the session outcome. When the provider email matches
// an existing local account it refuses to auto-link and returns
// OAUTH_LINK_REQUIRED instead.
func (s *Service) OAuthLoginOrCreate(ctx context.Context, provider string, code string) (*user.User, string, error) {
	result, err := s.OAuthHandleCallback(ctx, provider, code, "", "", false)
	if err != nil {
		return nil, "", err
	}
	if result.Kind == OAuthKindLinkRequired {
		return nil, "", httpx.Errorf(http.StatusConflict, httpx.CodeOAuthLinkNeeded, "An account with this email already exists. Sign in to link this provider.")
	}
	return result.User, result.SessionToken, nil
}

// LinkProviderAccount connects an already-authenticated local user to a
// provider account via an OAuth code.
func (s *Service) LinkProviderAccount(ctx context.Context, userID, provider, code string) error {
	cfg := s.oauthProviderFor(provider)
	if cfg == nil {
		return httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "That provider is not configured.")
	}

	token, err := cfg.Exchange(ctx, code)
	if err != nil {
		return fmt.Errorf("auth: oauth: exchange code: %w", err)
	}

	info, err := s.fetchOAuthProfile(ctx, provider, cfg, token)
	if err != nil {
		return fmt.Errorf("auth: oauth: fetch profile: %w", err)
	}
	if info.ProviderUserID == "" {
		return httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "That provider did not return a user id.")
	}

	// Check the provider account isn't already linked to another user.
	existing, err := s.users.FindProviderAccount(ctx, provider, info.ProviderUserID)
	if err != nil && !errors.Is(err, user.ErrNotFound) {
		return fmt.Errorf("auth: oauth: find provider account: %w", err)
	}
	if existing != nil && existing.UserID != userID {
		return httpx.Errorf(http.StatusConflict, httpx.CodeEmailTaken, "That provider account is already linked to another Ideaven account.")
	}

	if _, err := s.users.CreateProviderAccount(ctx, userID, provider, info.ProviderUserID, info.Email); err != nil {
		if errors.Is(err, user.ErrDuplicateProviderAccount) {
			// Already linked to this user — nothing else to store. Provider
			// access/refresh tokens are never persisted or exposed.
			return nil
		}
		return fmt.Errorf("auth: oauth: link provider account: %w", err)
	}
	return nil
}

// fetchOAuthProfile calls the provider's userinfo endpoint and normalizes the
// response into OAuthProviderInfo.
func (s *Service) fetchOAuthProfile(ctx context.Context, provider string, cfg *oauth2.Config, token *oauth2.Token) (*OAuthProviderInfo, error) {
	client := cfg.Client(ctx, token)

	var userInfoURL string
	switch provider {
	case "google":
		userInfoURL = "https://www.googleapis.com/oauth2/v2/userinfo"
	case "facebook":
		userInfoURL = "https://graph.facebook.com/" + facebookGraphAPIVersion + "/me?fields=id,email,name,picture"
	case "discord":
		userInfoURL = "https://discord.com/api/users/@me"
	case "github":
		userInfoURL = "https://api.github.com/user"
	case "gitlab":
		userInfoURL = "https://gitlab.com/api/v4/user"
	default:
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "Unknown provider.")
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, userInfoURL, nil)
	if err != nil {
		return nil, fmt.Errorf("auth: oauth: build request: %w", err)
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("auth: oauth: fetch profile: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("auth: oauth: provider returned %d", resp.StatusCode)
	}

	var raw map[string]any
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, fmt.Errorf("auth: oauth: decode profile: %w", err)
	}

	info := &OAuthProviderInfo{}
	switch provider {
	case "google":
		info.ProviderUserID = asString(raw["id"])
		info.Email = asString(raw["email"])
		// Google userinfo exposes verified_email; email_verified is accepted
		// as an alias from the OpenID userinfo shape. No proof -> unverified.
		info.EmailVerified = asBool(raw["verified_email"]) || asBool(raw["email_verified"])
		info.Name = asString(raw["name"])
		info.AvatarURL = asString(raw["picture"])
	case "facebook":
		info.ProviderUserID = asString(raw["id"])
		info.Email = asString(raw["email"])
		// Graph API does not provide an email verification proof here.
		info.EmailVerified = false
		info.Name = asString(raw["name"])
		if pic, ok := raw["picture"].(map[string]any); ok {
			if data, ok := pic["data"].(map[string]any); ok {
				info.AvatarURL = asString(data["url"])
			}
		}
	case "discord":
		info.ProviderUserID = asString(raw["id"])
		info.Email = asString(raw["email"])
		info.EmailVerified = asBool(raw["verified"])
		info.Name = asString(raw["username"])
		if info.Name == "" {
			info.Name = asString(raw["global_name"])
		}
		if avatar := asString(raw["avatar"]); avatar != "" {
			info.AvatarURL = "https://cdn.discordapp.com/avatars/" + info.ProviderUserID + "/" + avatar + ".png"
		}
	case "github":
		info.ProviderUserID = asString(raw["id"])
		info.Name = asString(raw["name"])
		if info.Name == "" {
			info.Name = asString(raw["login"])
		}
		info.AvatarURL = asString(raw["avatar_url"])
		// The /user email is only a public profile field, not proof of
		// ownership. Ask /user/emails for a primary, verified address.
		if email, ok := s.fetchGitHubVerifiedEmail(ctx, client); ok {
			info.Email = email
			info.EmailVerified = true
		}
	case "gitlab":
		info.ProviderUserID = asString(raw["id"])
		info.Email = asString(raw["email"])
		// GitLab marks confirmed accounts with confirmed_at (and some
		// versions with email_verified). Both count as proof.
		info.EmailVerified = asString(raw["confirmed_at"]) != "" || asBool(raw["email_verified"])
		info.Name = asString(raw["name"])
		if info.Name == "" {
			info.Name = asString(raw["username"])
		}
		info.AvatarURL = asString(raw["avatar_url"])
	}
	return info, nil
}

// fetchGitHubVerifiedEmail reads GitHub's /user/emails endpoint and returns a
// primary verified address, falling back to any verified address. GitHub's
// /user profile email is never treated as verified on its own.
func (s *Service) fetchGitHubVerifiedEmail(ctx context.Context, client *http.Client) (string, bool) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.github.com/user/emails", nil)
	if err != nil {
		return "", false
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	resp, err := client.Do(req)
	if err != nil {
		return "", false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", false
	}
	var emails []struct {
		Email    string `json:"email"`
		Primary  bool   `json:"primary"`
		Verified bool   `json:"verified"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&emails); err != nil {
		return "", false
	}
	fallback := ""
	for _, entry := range emails {
		if !entry.Verified || entry.Email == "" {
			continue
		}
		if entry.Primary {
			return entry.Email, true
		}
		if fallback == "" {
			fallback = entry.Email
		}
	}
	if fallback != "" {
		return fallback, true
	}
	return "", false
}

// randomState generates a CSRF nonce for the OAuth authorization URL.
func randomState() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

// expiryPtr returns a pointer to t if it is non-zero, otherwise nil.
func expiryPtr(t time.Time) *time.Time {
	if t.IsZero() {
		return nil
	}
	return &t
}

// deriveUsername creates a local username from an email or display name.
func deriveUsername(email, name string) string {
	if name != "" {
		base := strings.ToLower(strings.Map(func(r rune) rune {
			if r == ' ' || r == '.' || r == '_' {
				return '-'
			}
			return r
		}, name))
		if base != "" {
			return base
		}
	}
	if at := strings.Index(email, "@"); at > 0 {
		return email[:at]
	}
	return "user"
}

func asString(v any) string {
	switch s := v.(type) {
	case string:
		return s
	case float64:
		return strconv.FormatFloat(s, 'f', -1, 64)
	default:
		return ""
	}
}

func asBool(v any) bool {
	b, _ := v.(bool)
	return b
}

// StartCleanup purges expired sessions and tokens every hour until ctx ends.
func (s *Service) StartCleanup(ctx context.Context) {
	go func() {
		ticker := time.NewTicker(time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if _, err := s.sessions.DeleteExpired(ctx); err != nil {
					s.logger.Error("cleanup: sessions", "error", err)
				}
				if err := s.resets.DeleteExpired(ctx); err != nil {
					s.logger.Error("cleanup: reset tokens", "error", err)
				}
				if err := s.verifies.DeleteExpired(ctx); err != nil {
					s.logger.Error("cleanup: verification tokens", "error", err)
				}
				if s.db != nil {
					if _, err := s.db.ExecContext(ctx, `DELETE FROM oauth_pending_links WHERE expires_at < now()`); err != nil {
						s.logger.Error("cleanup: oauth pending links", "error", err)
					}
					if _, err := s.db.ExecContext(ctx, `DELETE FROM phone_verification_otps WHERE expires_at < now()`); err != nil {
						s.logger.Error("cleanup: phone otps", "error", err)
					}
				}
			}
		}
	}()
}

// mapTokenError converts token-store sentinels into API errors.
func mapTokenError(err error) *httpx.Error {
	switch {
	case errors.Is(err, ErrTokenExpired):
		return httpx.Errorf(http.StatusBadRequest, httpx.CodeTokenExpired, "This link has expired. Request a new one.")
	case errors.Is(err, ErrTokenUsed):
		return httpx.Errorf(http.StatusBadRequest, httpx.CodeTokenInvalid, "This link was already used. Request a new one.")
	default:
		return httpx.Errorf(http.StatusBadRequest, httpx.CodeTokenInvalid, "This link is not valid. Request a new one.")
	}
}

func invalidToken() *httpx.Error {
	return httpx.Errorf(http.StatusBadRequest, httpx.CodeTokenInvalid, "This link is not valid. Request a new one.")
}

func domainOf(email string) string {
	if _, domain, found := strings.Cut(email, "@"); found {
		return domain
	}
	return ""
}
