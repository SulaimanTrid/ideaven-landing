package project

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"ideaven/apps/api/internal/build"
	"ideaven/apps/api/internal/httpx"
)

// buildEvent is the SSE wire shape for a project build: a state transition or
// a structured log line, plus one terminal result.
type buildEvent struct {
	Type       string       `json:"type"` // state | log | result
	State      string       `json:"state,omitempty"`
	Entry      *build.Entry `json:"entry,omitempty"`
	OK         bool         `json:"ok,omitempty"`
	BuildID    string       `json:"buildId,omitempty"`
	Checksum   string       `json:"checksum,omitempty"`
	Size       int          `json:"size,omitempty"`
	Error      string       `json:"error,omitempty"`
	FailedStep string       `json:"failedStep,omitempty"`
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

	// Ownership is verified before the body is parsed, before the stream
	// opens, and before the pipeline runs: a non-owner (or a malformed or
	// missing project ID) gets the same plain 404 as every other project
	// route and can trigger no build computation or side effect at all.
	// Service.Get is owner-scoped and collapses missing/foreign/malformed
	// IDs to that uniform not-found.
	projectID := r.PathValue("id")
	if _, err := h.service.Get(r.Context(), current.ID, projectID); err != nil {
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
	w.Header().Set("Connection", "keep-alive")
	controller := http.NewResponseController(w)
	if err := controller.Flush(); err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal,
			"Streaming is not supported on this connection."))
		return
	}

	// writeDeadline extends the per-response write deadline on every flush so
	// an actively streaming SSE connection is not killed by an absolute
	// server WriteTimeout. The deadline is always set to the future; if it
	// has already passed, the next write fails and the stream ends.
	writeTimeout := 300 * time.Second
	extendDeadline := func() {
		controller.SetWriteDeadline(time.Now().Add(writeTimeout))
	}
	extendDeadline()

	emit := func(ev buildEvent) error {
		data, err := json.Marshal(ev)
		if err != nil {
			return err
		}
		if _, err := fmt.Fprintf(w, "data: %s\n\n", data); err != nil {
			return err
		}
		extendDeadline()
		return controller.Flush()
	}

	req := build.Request{
		ProjectID:        projectID,
		Origin:           origin,
		Files:            body.Files,
		BlocklyWorkspace: body.BlocklyWorkspace,
	}

	started := time.Now().UTC()
	res := build.NewPipeline().Run(r.Context(), req, sseEmitter{emit: emit})

	// Persist the run. Build history is the record of truth for builds, so
	// a recording failure must never be reported as a successful build: log
	// it server-side (IDs and the error only, never request content) and
	// flip the terminal result to a failure the client can see. The insert
	// itself is a single atomic statement, so a failure leaves no partial
	// or phantom build row behind.
	failedStep := ""
	if !res.OK && res.State == build.StateFailed {
		for _, l := range res.Issues {
			if l.Severity == build.SeverityError {
				failedStep = string(l.Stage)
				break
			}
		}
	}
	recordErr := h.service.AddBuild(r.Context(), current.ID, projectID, BuildRecord{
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
	ok := res.OK
	errText := firstError(res.Issues)
	if recordErr != nil {
		slog.Error("project build: could not record build history",
			"project_id", projectID, "build_id", res.BuildID, "user_id", current.ID, "error", recordErr)
		ok = false
		if errText == "" {
			errText = "The build ran but could not be saved to build history. Please try again."
		}
	}

	_ = emit(buildEvent{
		Type: "result", OK: ok, BuildID: res.BuildID,
		Checksum: res.Checksum, Size: res.Size,
		Error: errText, FailedStep: failedStep,
	})

	// The terminal event is flushed before returning. Ending the response here
	// lets EOF-reading clients and proxy chains finish; keeping the stream open
	// after the terminal result deadlocked tests and clients that read to EOF.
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
