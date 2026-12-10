package project

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"ideaven/apps/api/internal/build"
	"ideaven/apps/api/internal/httpx"
)

// buildEvent is the SSE wire shape for a project build: a state transition or
// a structured log line, plus one terminal result.
type buildEvent struct {
	Type      string `json:"type"` // state | log | result
	State     string `json:"state,omitempty"`
	Entry     *build.Entry `json:"entry,omitempty"`
	OK        bool   `json:"ok,omitempty"`
	BuildID   string `json:"buildId,omitempty"`
	Checksum  string `json:"checksum,omitempty"`
	Size      int    `json:"size,omitempty"`
	Error     string `json:"error,omitempty"`
	FailedStep string `json:"failedStep,omitempty"`
}

// sseEmitter adapts the build.Emitter to an SSE writer.
type sseEmitter struct {
	emit func(buildEvent) error
}

func (e sseEmitter) Log(entry build.Entry) {
	_ = e.emit(buildEvent{Type: "log", Entry: &entry})
}
func (e sseEmitter) State(s build.State) {
	_ = e.emit(buildEvent{Type: "state", State: string(s)})
}

// BuildStream handles POST /api/projects/{id}/build/stream — runs the real
// build pipeline and streams structured state + log events as SSE. The source
// (Blockly-generated or conventional files) is supplied by the client, which
// is the source of truth for the visual workspace; the origin is preserved.
func (h *Handler) BuildStream(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	var body struct {
		Origin           string          `json:"origin"`
		Files            []build.File    `json:"files"`
		BlocklyWorkspace json.RawMessage `json:"blocklyWorkspace,omitempty"`
	}
	if err := httpx.DecodeJSON(w, r, &body, maxModelBody); err != nil {
		httpx.WriteError(w, err)
		return
	}
	origin := body.Origin
	if origin != "blockly" && origin != "manual" && origin != "ai" {
		origin = "manual"
	}

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")
	controller := http.NewResponseController(w)
	if err := controller.Flush(); err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal,
			"Streaming is not supported on this connection."))
		return
	}

	emit := func(ev buildEvent) error {
		data, err := json.Marshal(ev)
		if err != nil {
			return err
		}
		if _, err := fmt.Fprintf(w, "data: %s\n\n", data); err != nil {
			return err
		}
		return controller.Flush()
	}

	projectID := r.PathValue("id")
	req := build.Request{
		ProjectID:        projectID,
		Origin:           origin,
		Files:            body.Files,
		BlocklyWorkspace: body.BlocklyWorkspace,
	}

	started := time.Now().UTC()
	res := build.NewPipeline().Run(r.Context(), req, sseEmitter{emit: emit})

	// Persist the run (best effort — a history write failure must not fail the
	// build the user already saw stream).
	failedStep := ""
	if !res.OK && res.State == build.StateFailed {
		for _, l := range res.Issues {
			if l.Severity == build.SeverityError {
				failedStep = string(l.Stage)
				break
			}
		}
	}
	_ = h.service.AddBuild(r.Context(), current.ID, projectID, BuildRecord{
		BuildID:    res.BuildID,
		Origin:     origin,
		Status:     string(res.State),
		Checksum:   res.Checksum,
		Size:       res.Size,
		Error:      firstError(res.Issues),
		FailedStep: failedStep,
		CreatedAt:  started,
		FinishedAt: time.Now().UTC(),
	})

	_ = emit(buildEvent{
		Type: "result", OK: res.OK, BuildID: res.BuildID,
		Checksum: res.Checksum, Size: res.Size,
		Error: firstError(res.Issues), FailedStep: failedStep,
	})
}

func firstError(issues []build.Issue) string {
	for _, i := range issues {
		if i.Severity == build.SeverityError {
			if i.Path != "" {
				return fmt.Sprintf("%s: %s", i.Path, i.Message)
			}
			return i.Message
		}
	}
	return ""
}

// ListBuilds handles GET /api/projects/{id}/builds — the real build history.
func (h *Handler) ListBuilds(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	records, err := h.service.ListBuilds(r.Context(), current.ID, r.PathValue("id"))
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"builds": records})
}