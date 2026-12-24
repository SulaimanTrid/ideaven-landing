package clouddb

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/user"
)

// Authenticator resolves a session cookie token to its user.
type Authenticator interface {
	Authenticate(ctx context.Context, token string) (*user.User, error)
}

// Handler translates HTTP requests into Service calls.
type Handler struct {
	service *Service
	auth    Authenticator
	cookie  config.CookieConfig
}

// NewHandler builds the CloudDB handler.
func NewHandler(service *Service, auth Authenticator, cookie config.CookieConfig) *Handler {
	return &Handler{service: service, auth: auth, cookie: cookie}
}

func (h *Handler) currentUser(r *http.Request) (*user.User, error) {
	cookie, err := r.Cookie(h.cookie.Name)
	if err != nil || cookie.Value == "" {
		return nil, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Sign in to continue.")
	}
	u, err := h.auth.Authenticate(r.Context(), cookie.Value)
	if err != nil || u == nil {
		return nil, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Sign in to continue.")
	}
	return u, nil
}

// namespaceOr prefers the body namespace, falling back to the ?namespace= query.
func namespaceOr(body string, r *http.Request) string {
	if body != "" {
		return body
	}
	return r.URL.Query().Get("namespace")
}

// List handles GET /api/projects/{id}/clouddb.
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	limit := 0
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			limit = n
		}
	}
	entries, err := h.service.List(r.Context(), current.ID, r.PathValue("id"), r.URL.Query().Get("namespace"), limit)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"entries": entries})
}

// Store handles POST /api/projects/{id}/clouddb.
func (h *Handler) Store(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	var body struct {
		Namespace string          `json:"namespace"`
		Key       string          `json:"key"`
		Value     json.RawMessage `json:"value"`
	}
	if err := httpx.DecodeJSON(w, r, &body, maxValueBytes+4<<10); err != nil {
		httpx.WriteError(w, err)
		return
	}
	entry, err := h.service.Store(r.Context(), current.ID, r.PathValue("id"), namespaceOr(body.Namespace, r), body.Key, body.Value)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"entry": entry})
}

// Get handles GET /api/projects/{id}/clouddb/{key}.
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	entry, err := h.service.Get(r.Context(), current.ID, r.PathValue("id"), r.URL.Query().Get("namespace"), r.PathValue("key"))
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"entry": entry})
}

// Put handles PUT /api/projects/{id}/clouddb/{key}.
func (h *Handler) Put(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	var body struct {
		Namespace string          `json:"namespace"`
		Value     json.RawMessage `json:"value"`
	}
	if err := httpx.DecodeJSON(w, r, &body, maxValueBytes+4<<10); err != nil {
		httpx.WriteError(w, err)
		return
	}
	entry, err := h.service.Store(r.Context(), current.ID, r.PathValue("id"), namespaceOr(body.Namespace, r), r.PathValue("key"), body.Value)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"entry": entry})
}

// Delete handles DELETE /api/projects/{id}/clouddb/{key}.
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	if err := h.service.Delete(r.Context(), current.ID, r.PathValue("id"), r.URL.Query().Get("namespace"), r.PathValue("key")); err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// Exists handles GET /api/projects/{id}/clouddb/{key}/exists.
func (h *Handler) Exists(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	exists, err := h.service.Has(r.Context(), current.ID, r.PathValue("id"), r.URL.Query().Get("namespace"), r.PathValue("key"))
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"exists": exists})
}

// Events handles GET /api/projects/{id}/clouddb-events — an authenticated SSE
// change feed. The project is authorized before subscribing; the stream ends
// when the client disconnects.
func (h *Handler) Events(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	projectID := r.PathValue("id")
	// Authorize before subscribing (Store/Get already do, but the stream must too).
	if err := h.service.auth.AuthorizeProject(r.Context(), current.ID, projectID); err != nil {
		httpx.WriteError(w, err)
		return
	}
	subID := current.ID + ":" + r.URL.Query().Get("namespace")
	events, cancel := h.service.Subscribe(projectID, subID)
	defer cancel()

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	controller := http.NewResponseController(w)
	if err := controller.Flush(); err != nil {
		return
	}

	// Heartbeat so idle proxies do not drop the connection.
	ping := time.NewTicker(25 * time.Second)
	defer ping.Stop()

	// writeDeadline extends the per-response write deadline on every flush.
	writeTimeout := 300 * time.Second
	extendDeadline := func() {
		controller.SetWriteDeadline(time.Now().Add(writeTimeout))
	}
	extendDeadline()

	for {
		select {
		case <-r.Context().Done():
			return
		case ev, open := <-events:
			if !open {
				return
			}
			payload, _ := json.Marshal(ev)
			_, _ = w.Write([]byte("data: "))
			_, _ = w.Write(payload)
			_, _ = w.Write([]byte("\n\n"))
			extendDeadline()
			_ = controller.Flush()
		case <-ping.C:
			_, _ = w.Write([]byte(": ping\n\n"))
			extendDeadline()
			_ = controller.Flush()
		}
	}
}