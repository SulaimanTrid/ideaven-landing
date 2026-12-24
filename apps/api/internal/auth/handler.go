package auth

import (
	"crypto/subtle"
	"net/http"
	"net/url"
	"time"

	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/user"
)

// Handler translates HTTP requests into Service calls.
type Handler struct {
	service *Service
	cookie  config.CookieConfig
	appURL  string
}

// NewHandler builds the auth handler.
func NewHandler(service *Service, cookie config.CookieConfig, appURL string) *Handler {
	return &Handler{service: service, cookie: cookie, appURL: appURL}
}

// maxRequestBody bounds JSON payloads (requests are tiny by design).
const maxRequestBody = 4 << 10

// SafeUser is the wire shape of a user. The password hash and internal
// timestamps that clients never need are excluded by construction.
type SafeUser struct {
	ID            string     `json:"id"`
	Email         string     `json:"email"`
	Phone         string     `json:"phone"`
	PhoneVerified bool       `json:"phoneVerified"`
	Username      string     `json:"username"`
	DisplayName   string     `json:"displayName"`
	Bio           string     `json:"bio"`
	AvatarURL     string     `json:"avatarUrl"`
	Locale        string     `json:"locale"`
	EmailVerified bool       `json:"emailVerified"`
	CreatedAt     time.Time  `json:"createdAt"`
	UpdatedAt     time.Time  `json:"updatedAt"`
	LastLoginAt   *time.Time `json:"lastLoginAt"`
}

func toSafeUser(u *user.User) SafeUser {
	return SafeUser{
		ID:            u.ID,
		Email:         u.Email,
		Phone:         u.Phone,
		PhoneVerified: u.PhoneVerified,
		Username:      u.Username,
		DisplayName:   u.DisplayName,
		Bio:           u.Bio,
		AvatarURL:     u.AvatarURL,
		Locale:        u.Locale,
		EmailVerified: u.EmailVerified,
		CreatedAt:     u.CreatedAt,
		UpdatedAt:     u.UpdatedAt,
		LastLoginAt:   u.LastLoginAt,
	}
}

// Register handles POST /api/auth/register.
func (h *Handler) Register(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email       string `json:"email"`
		Phone       string `json:"phone"`
		Username    string `json:"username"`
		Password    string `json:"password"`
		DisplayName string `json:"displayName"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}

	created, token, err := h.service.Register(r.Context(), RegisterInput{
		Email: body.Email, Phone: body.Phone, Username: body.Username, Password: body.Password, DisplayName: body.DisplayName,
	})
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	if !h.startSession(w, r, token) {
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]SafeUser{"user": toSafeUser(created)})
}

// Login handles POST /api/auth/login.
func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Identifier string `json:"identifier"`
		Password   string `json:"password"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}

	found, token, err := h.service.Login(r.Context(), body.Identifier, body.Password)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	if !h.startSession(w, r, token) {
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]SafeUser{"user": toSafeUser(found)})
}

// Logout handles POST /api/auth/logout. Always 200 — logout is idempotent.
func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	if cookie, err := r.Cookie(h.cookie.Name); err == nil {
		if err := h.service.Logout(r.Context(), cookie.Value); err != nil {
			httpx.WriteError(w, err)
			return
		}
	}
	h.clearSessionCookie(w)
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// Me handles GET /api/auth/me.
func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie(h.cookie.Name)
	if err != nil || cookie.Value == "" {
		httpx.WriteError(w, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Sign in to continue."))
		return
	}
	found, err := h.service.Authenticate(r.Context(), cookie.Value)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]SafeUser{"user": toSafeUser(found)})
}

// ForgotPassword handles POST /api/auth/forgot-password. The response is
// identical whether or not the address has an account.
func (h *Handler) ForgotPassword(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email string `json:"email"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}
	if err := h.service.ForgotPassword(r.Context(), body.Email); err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{
		"message": "If an account exists for that address, a reset link is on its way.",
	})
}

// ValidateResetToken handles POST /api/auth/validate-reset-token — lets the
// reset page reject a dead link before asking for a new password. It does not
// consume the token.
func (h *Handler) ValidateResetToken(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Token string `json:"token"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}
	if err := h.service.ValidateResetToken(r.Context(), body.Token); err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"valid": true})
}

// ResetPassword handles POST /api/auth/reset-password.
func (h *Handler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Token    string `json:"token"`
		Password string `json:"password"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}
	if err := h.service.ResetPassword(r.Context(), body.Token, body.Password); err != nil {
		httpx.WriteError(w, err)
		return
	}
	h.clearSessionCookie(w)
	httpx.WriteJSON(w, http.StatusOK, map[string]string{
		"message": "Your password has been updated. Sign in with your new password.",
	})
}

// VerifyEmail handles POST /api/auth/verify-email.
func (h *Handler) VerifyEmail(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Token string `json:"token"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}
	if err := h.service.VerifyEmail(r.Context(), body.Token); err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"message": "Your email is verified. Welcome to Ideaven!"})
}

// ResendVerification handles POST /api/auth/resend-verification.
func (h *Handler) ResendVerification(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email string `json:"email"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}
	if err := h.service.ResendVerification(r.Context(), body.Email); err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{
		"message": "If that address needs verification, a new link is on its way.",
	})
}

// UpdateProfile handles PATCH /api/profile. Authorization is implicit: the
// target user is always the one behind the session cookie, and the request
// body carries no user ID at all.
func (h *Handler) UpdateProfile(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie(h.cookie.Name)
	if err != nil || cookie.Value == "" {
		httpx.WriteError(w, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Sign in to continue."))
		return
	}
	current, err := h.service.Authenticate(r.Context(), cookie.Value)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	var body struct {
		Username    string `json:"username"`
		DisplayName string `json:"displayName"`
		Bio         string `json:"bio"`
		AvatarURL   string `json:"avatarUrl"`
		Locale      string `json:"locale"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}

	updated, err := h.service.UpdateProfile(r.Context(), current.ID, UpdateProfileInput{
		Username: body.Username, DisplayName: body.DisplayName, Bio: body.Bio, AvatarURL: body.AvatarURL,
		Locale: body.Locale,
	})
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]SafeUser{"user": toSafeUser(updated)})
}

// ChangePassword handles POST /api/auth/change-password. Verifies the current
// password, stores the new one, and signs every other device out.
func (h *Handler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie(h.cookie.Name)
	if err != nil || cookie.Value == "" {
		httpx.WriteError(w, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Sign in to continue."))
		return
	}

	var body struct {
		CurrentPassword string `json:"currentPassword"`
		NewPassword     string `json:"newPassword"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}

	if err := h.service.ChangePassword(r.Context(), cookie.Value, body.CurrentPassword, body.NewPassword); err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{
		"message": "Password updated. Other devices have been signed out.",
	})
}

// currentUser resolves the session cookie to the signed-in user.
func (h *Handler) currentUser(r *http.Request) (*user.User, error) {
	cookie, err := r.Cookie(h.cookie.Name)
	if err != nil || cookie.Value == "" {
		return nil, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Sign in to continue.")
	}
	return h.service.Authenticate(r.Context(), cookie.Value)
}

func oauthCookieValue(r *http.Request, name string) string {
	if c, err := r.Cookie(name); err == nil {
		return c.Value
	}
	return ""
}

func (h *Handler) setOAuthCookie(w http.ResponseWriter, name, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name:     name,
		Value:    value,
		Path:     "/api/auth/oauth",
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   h.cookie.Secure,
		SameSite: http.SameSiteLaxMode,
	})
}

// OAuthAuthorize handles GET /api/auth/oauth/{provider}/authorize. It builds
// the provider's authorization URL (state + PKCE S256) and redirects the
// browser there. `next` is validated as a same-site path. intent=link starts a
// logged-in linking flow from account settings.
func (h *Handler) OAuthAuthorize(w http.ResponseWriter, r *http.Request) {
	provider := r.PathValue("provider")
	next := sanitizeNextPath(r.URL.Query().Get("next"))
	intent := "login"
	if r.URL.Query().Get("intent") == "link" {
		if _, err := h.currentUser(r); err != nil {
			httpx.WriteError(w, err)
			return
		}
		intent = "link"
		next = "/settings/security"
	}

	url, state, verifier, err := h.service.OAuthAuthorizeURLWithPKCE(provider, next)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	h.setOAuthCookie(w, "oauth_next", next, 300)
	h.setOAuthCookie(w, "oauth_state", state, 300)
	h.setOAuthCookie(w, "oauth_verifier", verifier, 300)
	h.setOAuthCookie(w, "oauth_intent", intent, 300)
	h.setOAuthCookie(w, "oauth_provider", provider, 300)
	http.Redirect(w, r, url, http.StatusFound)
}

// OAuthCallback handles GET /api/auth/oauth/{provider}/callback. It validates
// state and PKCE from the HttpOnly cookies, exchanges the code, then logs in,
// links, creates, or starts the explicit account-linking flow.
func (h *Handler) OAuthCallback(w http.ResponseWriter, r *http.Request) {
	provider := r.PathValue("provider")
	next := sanitizeNextPath(oauthCookieValue(r, "oauth_next"))
	intent := oauthCookieValue(r, "oauth_intent")
	cookieState := oauthCookieValue(r, "oauth_state")
	verifier := oauthCookieValue(r, "oauth_verifier")
	// Every OAuth cookie is single-use: expire immediately after reading.
	for _, name := range []string{"oauth_next", "oauth_state", "oauth_verifier", "oauth_intent", "oauth_provider"} {
		h.setOAuthCookie(w, name, "", -1)
	}

	// Bind the flow to one provider: cookies from a Google authorize request
	// cannot be replayed against the GitLab callback (prevents provider
	// mix-up attacks even if two providers share a code shape).
	cookieProvider := oauthCookieValue(r, "oauth_provider")
	if cookieProvider == "" || subtle.ConstantTimeCompare([]byte(cookieProvider), []byte(provider)) != 1 {
		httpx.WriteError(w, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "Invalid OAuth state parameter."))
		return
	}

	if r.URL.Query().Get("error") != "" {
		httpx.WriteError(w, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "Sign-in was cancelled or denied."))
		return
	}
	code := r.URL.Query().Get("code")
	if code == "" {
		httpx.WriteError(w, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidBody, "Missing authorization code."))
		return
	}
	queryState := r.URL.Query().Get("state")
	if queryState == "" || cookieState == "" || subtle.ConstantTimeCompare([]byte(queryState), []byte(cookieState)) != 1 {
		httpx.WriteError(w, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "Invalid OAuth state parameter."))
		return
	}
	if verifier == "" {
		httpx.WriteError(w, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidCreds, "Missing OAuth PKCE verifier."))
		return
	}

	linkIntent := intent == "link"
	sessionUserID := ""
	if linkIntent {
		current, err := h.currentUser(r)
		if err != nil {
			httpx.WriteError(w, err)
			return
		}
		sessionUserID = current.ID
	}

	result, err := h.service.OAuthHandleCallback(r.Context(), provider, code, verifier, sessionUserID, linkIntent)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	if result.Kind == OAuthKindLinkRequired {
		http.Redirect(w, r, h.appURL+"/link-account?token="+url.QueryEscape(result.LinkToken)+"&provider="+url.QueryEscape(result.Provider), http.StatusFound)
		return
	}
	if result.SessionToken != "" {
		if !h.startSession(w, r, result.SessionToken) {
			return
		}
	}
	if result.Kind == OAuthKindLinked || linkIntent {
		next = "/settings/security"
	}
	http.Redirect(w, r, h.appURL+next, http.StatusFound)
}

// OAuthProviders handles GET /api/auth/oauth/providers — public configuration
// flags used by the login buttons.
func (h *Handler) OAuthProviders(w http.ResponseWriter, r *http.Request) {
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"providers": h.service.OAuthConfigured()})
}

// OAuthLinkComplete handles POST /api/auth/oauth/link/complete. The user proves
// ownership of an existing local account with its password, then the provider
// identity is linked and the session starts.
func (h *Handler) OAuthLinkComplete(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Token    string `json:"token"`
		Password string `json:"password"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}
	linked, token, provider, err := h.service.CompleteOAuthLink(r.Context(), body.Token, body.Password)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	if !h.startSession(w, r, token) {
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"user":     toSafeUser(linked),
		"provider": provider,
	})
}

// LinkedProviders handles GET /api/auth/account/providers for the session user.
func (h *Handler) LinkedProviders(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	providers, err := h.service.LinkedProviders(r.Context(), current.ID)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"providers": providers})
}

// UnlinkProvider handles DELETE /api/auth/account/providers/{provider}.
func (h *Handler) UnlinkProvider(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	if err := h.service.UnlinkProvider(r.Context(), current.ID, r.PathValue("provider")); err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// ChangeEmail handles POST /api/auth/change-email. The new address is applied
// only after the verification link sent to it is consumed.
func (h *Handler) ChangeEmail(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	var body struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}
	if err := h.service.ChangeEmail(r.Context(), current.ID, body.Email, body.Password); err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{
		"message": "Check the new address for a verification link. Your email changes after you confirm it.",
	})
}

// SendPhoneOTP handles POST /api/auth/phone/send for the session user.
func (h *Handler) SendPhoneOTP(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	var body struct {
		Phone string `json:"phone"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}
	if err := h.service.SendPhoneOTP(r.Context(), current.ID, body.Phone); err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{
		"message": "If SMS delivery is configured, a 6-digit code is on its way.",
	})
}

// VerifyPhoneOTP handles POST /api/auth/phone/verify for the session user.
func (h *Handler) VerifyPhoneOTP(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	var body struct {
		Phone string `json:"phone"`
		Code  string `json:"code"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, err)
		return
	}
	if err := h.service.VerifyPhoneOTP(r.Context(), current.ID, body.Phone, body.Code); err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{
		"message": "Your phone number is verified. You can now sign in with it and your password.",
	})
}

// AppURL exposes the app URL for redirect targets.
func (h *Handler) AppURL() string {
	return h.appURL
}

// startSession revokes any session cookie the request already carried before
// issuing a new one. Login/register/OAuth therefore always rotate the session
// identifier and never reuse a pre-existing session (session fixation defense).
func (h *Handler) startSession(w http.ResponseWriter, r *http.Request, token string) bool {
	if existing, err := r.Cookie(h.cookie.Name); err == nil && existing.Value != "" {
		if err := h.service.Logout(r.Context(), existing.Value); err != nil {
			httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal, "Could not start your session. Try again shortly."))
			return false
		}
	}
	h.setSessionCookie(w, token, int(h.cookie.MaxAge.Seconds()))
	return true
}

// setSessionCookie writes the hardened session cookie.
func (h *Handler) setSessionCookie(w http.ResponseWriter, token string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name:     h.cookie.Name,
		Value:    token,
		Path:     h.cookie.Path,
		MaxAge:   maxAge,
		HttpOnly: h.cookie.HTTPOnly,
		Secure:   h.cookie.Secure,
		SameSite: http.SameSiteLaxMode,
	})
}

// clearSessionCookie expires the session cookie immediately.
func (h *Handler) clearSessionCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     h.cookie.Name,
		Value:    "",
		Path:     h.cookie.Path,
		MaxAge:   -1,
		HttpOnly: h.cookie.HTTPOnly,
		Secure:   h.cookie.Secure,
		SameSite: http.SameSiteLaxMode,
	})
}

// decodeJSON enforces a bounded, strictly-typed JSON body via the shared
// helper. Every auth POST requires an explicit application/json Content-Type:
// HTML forms cannot set it without a CORS preflight, which complements the
// SameSite cookie and origin checks as CSRF defense.
func decodeJSON(w http.ResponseWriter, r *http.Request, target any) error {
	return httpx.DecodeJSON(w, r, target, maxRequestBody)
}
