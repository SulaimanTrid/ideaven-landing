package auth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"golang.org/x/oauth2"

	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/user"
)

// OAuthResultKind describes what an OAuth callback should do next.
type OAuthResultKind string

// OAuth callback outcomes.
const (
	OAuthKindLogin        OAuthResultKind = "login"
	OAuthKindLinked       OAuthResultKind = "linked"
	OAuthKindLinkRequired OAuthResultKind = "link_required"
)

// OAuthResult is the safe outcome of an OAuth callback. LinkToken is an opaque
// single-use token (stored hashed server-side) for the account-linking page;
// it is never a provider access token.
type OAuthResult struct {
	Kind          OAuthResultKind
	User          *user.User
	SessionToken  string
	LinkToken     string
	Provider      string
	ProviderEmail string
	DisplayName   string
	AvatarURL     string
}

const pendingLinkTTL = 15 * time.Minute

// sanitizeNextPath allows only same-site absolute paths; anything else falls
// back to the dashboard. This closes the open-redirect gap on OAuth callbacks.
func sanitizeNextPath(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" || !strings.HasPrefix(raw, "/") || strings.HasPrefix(raw, "//") {
		return "/dashboard"
	}
	if strings.ContainsAny(raw, "\\\r\n") {
		return "/dashboard"
	}
	return raw
}

// OAuthHandleCallback exchanges the code (with PKCE verifier when provided),
// reads a verified identity from the provider, then either logs in a linked
// account, creates a new account, links to an already-authenticated user, or
// returns a pending link token when the verified provider email matches an
// existing local account. Accounts are never auto-merged by email.
func (s *Service) OAuthHandleCallback(ctx context.Context, provider, code, verifier, sessionUserID string, linkIntent bool) (*OAuthResult, error) {
	cfg := s.oauthProviderFor(provider)
	if cfg == nil {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "That provider is not configured.")
	}
	if strings.TrimSpace(code) == "" {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "Missing authorization code.")
	}

	opts := []oauth2.AuthCodeOption{}
	if verifier != "" {
		opts = append(opts, oauth2.VerifierOption(verifier))
	}
	token, err := cfg.Exchange(ctx, code, opts...)
	if err != nil {
		return nil, fmt.Errorf("auth: oauth: exchange code: %w", err)
	}

	info, err := s.fetchOAuthProfile(ctx, provider, cfg, token)
	if err != nil {
		return nil, fmt.Errorf("auth: oauth: fetch profile: %w", err)
	}
	if info.ProviderUserID == "" {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "That provider did not return a user id.")
	}
	normalizedEmail := NormalizeEmail(info.Email)

	// Linking flow for a user who is already signed in: the session proves
	// ownership of the local account, and the provider proves the identity.
	if linkIntent && sessionUserID != "" {
		if normalizedEmail == "" || !info.EmailVerified {
			return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "That provider did not return a verified email.")
		}
		existing, err := s.users.FindProviderAccount(ctx, provider, info.ProviderUserID)
		if err != nil && !errors.Is(err, user.ErrNotFound) {
			return nil, fmt.Errorf("auth: oauth: find provider account: %w", err)
		}
		if existing != nil && existing.UserID != sessionUserID {
			return nil, httpx.Errorf(http.StatusConflict, httpx.CodeConflict, "That provider account is already linked to another IDEAVEN account.")
		}
		if existing == nil {
			if _, err := s.users.CreateProviderAccount(ctx, sessionUserID, provider, info.ProviderUserID, normalizedEmail); err != nil && !errors.Is(err, user.ErrDuplicateProviderAccount) {
				return nil, fmt.Errorf("auth: oauth: link provider account: %w", err)
			}
		}
		linkedUser, err := s.users.FindByID(ctx, sessionUserID)
		if err != nil {
			return nil, fmt.Errorf("auth: oauth: find linked user: %w", err)
		}
		s.logger.Info("oauth provider linked", "user_id", linkedUser.ID, "provider", provider)
		return &OAuthResult{
			Kind:          OAuthKindLinked,
			User:          linkedUser,
			Provider:      provider,
			ProviderEmail: normalizedEmail,
			DisplayName:   info.Name,
			AvatarURL:     info.AvatarURL,
		}, nil
	}

	// 1. An existing provider link is the strongest signal: log that user in.
	pa, err := s.users.FindProviderAccount(ctx, provider, info.ProviderUserID)
	if err != nil && !errors.Is(err, user.ErrNotFound) {
		return nil, fmt.Errorf("auth: oauth: find provider account: %w", err)
	}
	if pa != nil {
		u, err := s.users.FindByID(ctx, pa.UserID)
		if err != nil {
			return nil, fmt.Errorf("auth: oauth: find linked user: %w", err)
		}
		sessionToken, err := s.createSession(ctx, u.ID)
		if err != nil {
			return nil, err
		}
		s.logger.Info("oauth login via linked account", "user_id", u.ID, "provider", provider)
		return &OAuthResult{
			Kind:          OAuthKindLogin,
			User:          u,
			SessionToken:  sessionToken,
			Provider:      provider,
			ProviderEmail: normalizedEmail,
			DisplayName:   info.Name,
			AvatarURL:     info.AvatarURL,
		}, nil
	}

	// 2. New or unlinked identity: a verified provider email is mandatory.
	if normalizedEmail == "" || !info.EmailVerified {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "That provider did not return a verified email.")
	}

	existing, err := s.users.FindByEmail(ctx, normalizedEmail)
	if err != nil && !errors.Is(err, user.ErrNotFound) {
		return nil, fmt.Errorf("auth: oauth: find existing by email: %w", err)
	}
	if existing != nil {
		// Never auto-merge accounts by email. Return a single-use pending link
		// token; the user must prove ownership of the local account before the
		// provider is attached.
		linkToken, err := s.issuePendingLink(ctx, existing.ID, provider, info)
		if err != nil {
			return nil, err
		}
		s.logger.Info("oauth link confirmation required", "user_id", existing.ID, "provider", provider)
		return &OAuthResult{
			Kind:          OAuthKindLinkRequired,
			LinkToken:     linkToken,
			Provider:      provider,
			ProviderEmail: normalizedEmail,
			DisplayName:   info.Name,
			AvatarURL:     info.AvatarURL,
		}, nil
	}

	// 3. Brand-new account. The provider proved the email, so it starts
	// verified; the password hash stays empty (provider-authenticated only).
	var created *user.User
	for attempt := 0; attempt < 5; attempt++ {
		username := s.deriveUniqueUsername(ctx, normalizedEmail, info.Name)
		displayName := strings.TrimSpace(info.Name)
		if displayName == "" {
			displayName = username
		}
		created, err = s.users.Create(ctx, user.NewUser{
			Email:        normalizedEmail,
			Username:     username,
			PasswordHash: "",
			DisplayName:  displayName,
		})
		if err == nil {
			break
		}
		if errors.Is(err, user.ErrDuplicateUsername) {
			continue
		}
		if errors.Is(err, user.ErrDuplicateEmail) {
			// Race: another request created the account. Require explicit
			// linking instead of silently attaching the provider.
			existing, err2 := s.users.FindByEmail(ctx, normalizedEmail)
			if err2 != nil {
				return nil, fmt.Errorf("auth: oauth: re-find after race: %w", err2)
			}
			linkToken, linkErr := s.issuePendingLink(ctx, existing.ID, provider, info)
			if linkErr != nil {
				return nil, linkErr
			}
			return &OAuthResult{
				Kind:          OAuthKindLinkRequired,
				LinkToken:     linkToken,
				Provider:      provider,
				ProviderEmail: normalizedEmail,
				DisplayName:   info.Name,
				AvatarURL:     info.AvatarURL,
			}, nil
		}
		return nil, fmt.Errorf("auth: oauth: create user: %w", err)
	}
	if created == nil {
		return nil, httpx.Errorf(http.StatusConflict, httpx.CodeUsernameTaken, "Could not allocate a username. Try again shortly.")
	}
	if err := s.users.MarkEmailVerified(ctx, created.ID); err != nil {
		return nil, fmt.Errorf("auth: oauth: mark provider email verified: %w", err)
	}
	created.EmailVerified = true
	if _, err := s.users.CreateProviderAccount(ctx, created.ID, provider, info.ProviderUserID, normalizedEmail); err != nil {
		return nil, fmt.Errorf("auth: oauth: link new account: %w", err)
	}
	sessionToken, err := s.createSession(ctx, created.ID)
	if err != nil {
		return nil, err
	}
	s.logger.Info("oauth login via new account", "user_id", created.ID, "provider", provider)
	return &OAuthResult{
		Kind:          OAuthKindLogin,
		User:          created,
		SessionToken:  sessionToken,
		Provider:      provider,
		ProviderEmail: normalizedEmail,
		DisplayName:   info.Name,
		AvatarURL:     info.AvatarURL,
	}, nil
}

// issuePendingLink stores a hashed, single-use token bound to one local user
// and one provider identity, and returns the raw token for the redirect URL.
func (s *Service) issuePendingLink(ctx context.Context, userID, provider string, info *OAuthProviderInfo) (string, error) {
	token, selector, verifierHash, err := NewToken(s.secret)
	if err != nil {
		return "", err
	}
	if _, err := s.db.ExecContext(ctx,
		`DELETE FROM oauth_pending_links WHERE user_id = $1 AND provider = $2 AND provider_user_id = $3`,
		userID, provider, info.ProviderUserID); err != nil {
		return "", fmt.Errorf("auth: oauth: clear pending links: %w", err)
	}
	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO oauth_pending_links
			(user_id, provider, provider_user_id, provider_email, display_name, avatar_url, selector, verifier_hash, expires_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		userID, provider, info.ProviderUserID, NormalizeEmail(info.Email), info.Name, info.AvatarURL,
		selector, verifierHash, time.Now().Add(pendingLinkTTL)); err != nil {
		return "", fmt.Errorf("auth: oauth: insert pending link: %w", err)
	}
	return token, nil
}

// CompleteOAuthLink finishes a pending account link after the user proves
// ownership of the existing local account with its password (or is already
// signed in through Settings → link provider, which uses OAuthHandleCallback).
func (s *Service) CompleteOAuthLink(ctx context.Context, rawToken, password string) (*user.User, string, string, error) {
	selector, verifier, err := ParseToken(rawToken)
	if err != nil {
		return nil, "", "", invalidToken()
	}
	verifierHash := HashVerifier(s.secret, verifier)

	var (
		id, userID, provider, providerUserID, providerEmail, displayName, avatarURL string
		expiresAt                                                                  time.Time
		usedAt                                                                     sql.NullTime
	)
	err = s.db.QueryRowContext(ctx,
		`SELECT id, user_id, provider, provider_user_id, provider_email, display_name, avatar_url, expires_at, used_at
		 FROM oauth_pending_links WHERE selector = $1 AND verifier_hash = $2`,
		selector, verifierHash).Scan(&id, &userID, &provider, &providerUserID, &providerEmail, &displayName, &avatarURL, &expiresAt, &usedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, "", "", invalidToken()
		}
		return nil, "", "", fmt.Errorf("auth: oauth: find pending link: %w", err)
	}
	if usedAt.Valid {
		return nil, "", "", httpx.Errorf(http.StatusBadRequest, httpx.CodeTokenInvalid, "This link was already used. Request a new one.")
	}
	if expiresAt.Before(time.Now()) {
		return nil, "", "", httpx.Errorf(http.StatusBadRequest, httpx.CodeTokenExpired, "This link has expired. Start sign-in again.")
	}

	u, err := s.users.FindByID(ctx, userID)
	if err != nil {
		return nil, "", "", fmt.Errorf("auth: oauth: find pending link user: %w", err)
	}
	if u.PasswordHash == "" {
		return nil, "", "", httpx.Errorf(http.StatusBadRequest, httpx.CodeLinkNeedsSignIn,
			"Sign in with your existing sign-in method, then link this provider from Settings → Security.")
	}
	if strings.TrimSpace(password) == "" {
		return nil, "", "", field("password", errors.New("Enter your account password to link this provider."))
	}
	ok, verifyErr := VerifyPassword(password, u.PasswordHash)
	if verifyErr != nil {
		s.logger.Error("auth: oauth: verify link password", "user_id", u.ID, "error", verifyErr)
		return nil, "", "", httpx.Errorf(http.StatusUnauthorized, httpx.CodeInvalidCreds, "Your password is incorrect.")
	}
	if !ok {
		return nil, "", "", httpx.Errorf(http.StatusUnauthorized, httpx.CodeInvalidCreds, "Your password is incorrect.")
	}

	existing, err := s.users.FindProviderAccount(ctx, provider, providerUserID)
	if err != nil && !errors.Is(err, user.ErrNotFound) {
		return nil, "", "", fmt.Errorf("auth: oauth: find provider account: %w", err)
	}
	if existing != nil && existing.UserID != u.ID {
		return nil, "", "", httpx.Errorf(http.StatusConflict, httpx.CodeConflict, "That provider account is already linked to another IDEAVEN account.")
	}
	if existing == nil {
		if _, err := s.users.CreateProviderAccount(ctx, u.ID, provider, providerUserID, providerEmail); err != nil {
			if errors.Is(err, user.ErrDuplicateProviderAccount) {
				return nil, "", "", httpx.Errorf(http.StatusConflict, httpx.CodeConflict, "That provider account is already linked to another IDEAVEN account.")
			}
			return nil, "", "", fmt.Errorf("auth: oauth: link provider account: %w", err)
		}
	}

	if _, err := s.db.ExecContext(ctx,
		`UPDATE oauth_pending_links SET used_at = now() WHERE id = $1 AND used_at IS NULL`, id); err != nil {
		return nil, "", "", fmt.Errorf("auth: oauth: consume pending link: %w", err)
	}
	sessionToken, err := s.createSession(ctx, u.ID)
	if err != nil {
		return nil, "", "", err
	}
	s.logger.Info("oauth linked after password confirmation", "user_id", u.ID, "provider", provider)
	return u, sessionToken, provider, nil
}

// LinkedProvider is the safe public shape of a connected identity provider.
type LinkedProvider struct {
	Provider      string    `json:"provider"`
	ProviderEmail string    `json:"providerEmail"`
	LinkedAt      time.Time `json:"linkedAt"`
}

// LinkedProviders lists the providers connected to one account.
func (s *Service) LinkedProviders(ctx context.Context, userID string) ([]LinkedProvider, error) {
	accounts, err := s.users.ListProviderAccountsByUser(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]LinkedProvider, 0, len(accounts))
	for _, account := range accounts {
		out = append(out, LinkedProvider{
			Provider:      account.Provider,
			ProviderEmail: account.ProviderEmail,
			LinkedAt:      account.CreatedAt,
		})
	}
	return out, nil
}

// UnlinkProvider disconnects one provider. A user without a password cannot
// unlink their last provider because that would lock them out.
func (s *Service) UnlinkProvider(ctx context.Context, userID, provider string) error {
	current, err := s.users.FindByID(ctx, userID)
	if err != nil {
		return fmt.Errorf("auth: unlink provider: find user: %w", err)
	}
	accounts, err := s.users.ListProviderAccountsByUser(ctx, userID)
	if err != nil {
		return err
	}
	found := false
	for _, account := range accounts {
		if account.Provider == provider {
			found = true
			break
		}
	}
	if !found {
		return httpx.Errorf(http.StatusNotFound, httpx.CodeNotFound, "That provider is not linked to your account.")
	}
	if current.PasswordHash == "" && len(accounts) <= 1 {
		return httpx.Errorf(http.StatusConflict, httpx.CodeConflict,
			"Cannot unlink your only sign-in method. Set a password or link another provider first.")
	}
	if err := s.users.DeleteProviderAccountForUser(ctx, userID, provider); err != nil {
		return err
	}
	s.logger.Info("oauth provider unlinked", "user_id", userID, "provider", provider)
	return nil
}

// deriveUniqueUsername turns a display name or email local part into a valid,
// unused username (3-32 chars, letters/digits/_/-), adding random suffixes on
// collision.
func (s *Service) deriveUniqueUsername(ctx context.Context, email, name string) string {
	base := sanitizeUsernameBase(name, 26)
	if base == "" {
		if at := strings.Index(email, "@"); at > 0 {
			base = sanitizeUsernameBase(email[:at], 26)
		}
	}
	if base == "" {
		base = "user"
	}
	candidate := base
	for attempt := 0; attempt < 20; attempt++ {
		if _, err := s.users.FindByUsername(ctx, candidate); errors.Is(err, user.ErrNotFound) {
			return candidate
		}
		suffix, err := randomState()
		if err != nil || len(suffix) < 4 {
			suffix = fmt.Sprintf("%04x", time.Now().UnixNano()&0xffff)
		}
		suffix = suffix[:4]
		trimmed := base
		if len(trimmed) > 26 {
			trimmed = trimmed[:26]
		}
		candidate = trimmed + "-" + suffix
	}
	return candidate
}

func sanitizeUsernameBase(raw string, maxLen int) string {
	lowered := strings.ToLower(strings.TrimSpace(raw))
	var b strings.Builder
	lastHyphen := false
	for _, r := range lowered {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '_':
			b.WriteRune(r)
			lastHyphen = false
		case r == '-' || r == ' ' || r == '.' || r == '@':
			if !lastHyphen && b.Len() > 0 {
				b.WriteByte('-')
				lastHyphen = true
			}
		}
	}
	out := strings.Trim(b.String(), "-_")
	if len(out) > maxLen {
		out = strings.TrimRight(out[:maxLen], "-_")
	}
	if len(out) < 3 {
		if out == "" {
			return ""
		}
		out = out + "user"[:max(0, 3-len(out))]
	}
	return out
}
