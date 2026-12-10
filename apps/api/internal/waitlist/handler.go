package waitlist

import (
	"net/http"
	"strings"

	"ideaven/apps/api/internal/httpx"
)

// Handler adapts the waitlist store to HTTP.
type Handler struct {
	store *Store
}

// NewHandler wires a Handler.
func NewHandler(store *Store) *Handler { return &Handler{store: store} }

// emailValid mirrors the auth validator's shape (apps/api/internal/auth/validate.go)
// so the waitlist accepts exactly the addresses the rest of the product does.
func emailValid(email string) bool {
	if email == "" || len(email) > EmailMaxLen {
		return false
	}
	if strings.ContainsAny(email, " \t\r\n") {
		return false
	}
	at := strings.IndexByte(email, '@')
	if at <= 0 || at != strings.LastIndexByte(email, '@') {
		return false
	}
	domain := email[at+1:]
	dot := strings.IndexByte(domain, '.')
	return dot > 0 && dot < len(domain)-1
}

// Create handles POST /api/waitlist — the ONE canonical early-access route.
// A new signup returns 201; a duplicate returns 200 (idempotent success). A
// filled honeypot field is silently accepted without storing anything, so a
// naive bot cannot tell it was dropped.
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email   string `json:"email"`
		Source  string `json:"source"`
		Website string `json:"website"`
	}
	if err := httpx.DecodeJSON(w, r, &body, 4<<10); err != nil {
		httpx.WriteError(w, err)
		return
	}

	// Honeypot: a real visitor never sees or fills this field. A non-empty
	// value marks an automated submission — acknowledge it without persisting.
	if strings.TrimSpace(body.Website) != "" {
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{
			"ok":     true,
			"status": "accepted",
		})
		return
	}

	email := strings.ToLower(strings.TrimSpace(body.Email))
	if email == "" {
		httpx.WriteError(w, httpx.Errorf(http.StatusUnprocessableEntity, httpx.CodeValidation,
			"Email address is required.").
			WithDetails(httpx.FieldError{Field: "email", Message: "Email address is required."}))
		return
	}
	if !emailValid(email) {
		httpx.WriteError(w, httpx.Errorf(http.StatusUnprocessableEntity, httpx.CodeValidation,
			"Please enter a valid email address.").
			WithDetails(httpx.FieldError{Field: "email", Message: "Please enter a valid email address."}))
		return
	}

	source := strings.TrimSpace(body.Source)
	if source == "" || len(source) > 64 {
		source = "landing"
	}

	created, err := h.store.Create(r.Context(), email, source)
	if err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal,
			"Your registration could not be saved right now. Please try again shortly."))
		return
	}

	if created {
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{
			"ok":     true,
			"status": "new",
			"email":  email,
		})
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"ok":     true,
		"status": "duplicate",
		"email":  email,
	})
}