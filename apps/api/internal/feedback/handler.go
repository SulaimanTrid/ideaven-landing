package feedback

import (
	"context"
	"net/http"
	"strings"
	"unicode/utf8"

	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/user"
)

// Authenticator mirrors the other domains' interface so this package stays
// free of auth imports.
type Authenticator interface {
	Authenticate(ctx context.Context, token string) (*user.User, error)
}

// Handler adapts the feedback store to HTTP.
type Handler struct {
	store *Store
	auth  Authenticator
	cookie config.CookieConfig
}

// NewHandler wires a Handler.
func NewHandler(store *Store, auth Authenticator, cookie config.CookieConfig) *Handler {
	return &Handler{store: store, auth: auth, cookie: cookie}
}

// currentUser resolves the session user, or nil for anonymous senders
// (feedback accepts both — attribution happens when a session exists).
func (h *Handler) currentUser(r *http.Request) *user.User {
	cookie, err := r.Cookie(h.cookie.Name)
	if err != nil || cookie.Value == "" {
		return nil
	}
	current, err := h.auth.Authenticate(r.Context(), cookie.Value)
	if err != nil || current == nil {
		return nil
	}
	return current
}

// Create handles POST /api/feedback — the ONE canonical submission route.
// Anonymous submissions are accepted (with optional contact email);
// signed-in users are attributed automatically.
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	// Bounded decode: the payload is small by contract; anything larger is
	// an abuse signal and rejected before parsing.
	var body struct {
		Type         string `json:"type"`
		Subject      string `json:"subject"`
		Message      string `json:"message"`
		ContactEmail string `json:"contactEmail"`
		PageContext  string `json:"pageContext"`
	}
	if err := httpx.DecodeJSON(w, r, &body, 16<<10); err != nil {
		httpx.WriteError(w, err)
		return
	}

	in := NewInput{
		Type:         strings.TrimSpace(body.Type),
		Subject:      strings.TrimSpace(body.Subject),
		Message:      strings.TrimSpace(body.Message),
		ContactEmail: strings.TrimSpace(body.ContactEmail),
		PageContext:  strings.TrimSpace(body.PageContext),
	}
	// Page context is metadata, not user prose: cap it defensively even
	// before validate() so a spoofed header-like value can't balloon.
	if utf8.RuneCountInString(in.PageContext) > PageCtxMaxLen {
		in.PageContext = in.PageContext[:0]
	}
	if err := validate(in); err != nil {
		httpx.WriteError(w, err)
		return
	}

	// Attribution is SERVER-derived only (never a client-sent user id).
	if current := h.currentUser(r); current != nil {
		in.UserID = current.ID
		// A signed-in sender's account email is the honest default contact.
		if in.ContactEmail == "" && current.Email != "" {
			in.ContactEmail = current.Email
		}
	}

	stored, err := h.store.Create(r.Context(), in)
	if err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal,
			"Your feedback could not be saved right now. Try again shortly."))
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"feedback": map[string]any{
			"id":        stored.ID,
			"type":      stored.Type,
			"subject":   stored.Subject,
			"status":    stored.Status,
			"createdAt": stored.CreatedAt.UTC().Format(http.TimeFormat),
		},
	})
}
