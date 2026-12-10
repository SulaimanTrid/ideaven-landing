package project

import (
	"encoding/json"
	"net/http"

	"ideaven/apps/api/internal/httpx"
)

// IRDiffRequest represents a request to compute the diff between two model revisions.
type IRDiffRequest struct {
	BaseRevision   int             `json:"baseRevision"`
	TargetRevision int             `json:"targetRevision"`
	TargetModel    json.RawMessage `json:"targetModel,omitempty"` // optional: if omitted, use stored model at targetRevision
}

// IRDiffResponse represents the computed diff between two model revisions.
type IRDiffResponse = IRDiffResult

// IRValidateRequest represents a request to validate a model document.
type IRValidateRequest struct {
	Model json.RawMessage `json:"model"`
}

// IRValidateResponse represents the validation result.
type IRValidateResponse = IRValidateResult

// IRConvertRequest represents a request to convert between formats.
type IRConvertRequest struct {
	FromFormat string          `json:"fromFormat"` // "blockly" | "canonical" | "code"
	ToFormat   string          `json:"toFormat"`   // "blockly" | "canonical" | "code"
	Source     json.RawMessage `json:"source"`
	ScreenID   string          `json:"screenId,omitempty"`
}

// IRConvertResponse represents the conversion result.
type IRConvertResponse = IRConvertResult

// IRGraphRequest represents a request for graph queries.
type IRGraphRequest struct {
	Query  string            `json:"query"` // "refs:component:<id>" | "refs:variable:<id>" | "handlers:component:<id>" | "screen:components:<id>" | "validate"
	Params map[string]string `json:"params,omitempty"`
}

// IRGraphResponse represents the graph query result.
type IRGraphResponse = IRGraphResult

// IRMigrateRequest represents a request to migrate a model to the latest schema.
type IRMigrateRequest struct {
	Model            json.RawMessage `json:"model"`
	TargetVersion    int             `json:"targetVersion,omitempty"`  // defaults to current
	BlocklyWorkspace json.RawMessage `json:"blocklyWorkspace,omitempty"`
}

// IRMigrateResponse represents the migration result.
type IRMigrateResponse = IRMigrateResult

// Handler for IR endpoints.

// Diff handles POST /api/projects/{id}/ir/diff — computes diff between revisions.
func (h *Handler) Diff(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	var body IRDiffRequest
	if err := httpx.DecodeJSON(w, r, &body, maxModelBody); err != nil {
		httpx.WriteError(w, err)
		return
	}

	diff, err := h.service.ComputeIRDiff(r.Context(), current.ID, r.PathValue("id"), body.BaseRevision, body.TargetRevision, body.TargetModel)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, diff)
}

// ValidateIR handles POST /api/projects/{id}/ir/validate — validates a model document.
func (h *Handler) ValidateIR(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	var body IRValidateRequest
	if err := httpx.DecodeJSON(w, r, &body, maxModelBody); err != nil {
		httpx.WriteError(w, err)
		return
	}

	result, err := h.service.ValidateIRModel(r.Context(), current.ID, r.PathValue("id"), body.Model)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, result)
}

// ConvertIR handles POST /api/projects/{id}/ir/convert — converts between formats.
func (h *Handler) ConvertIR(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	var body IRConvertRequest
	if err := httpx.DecodeJSON(w, r, &body, maxModelBody); err != nil {
		httpx.WriteError(w, err)
		return
	}

	result, err := h.service.ConvertIRFormat(r.Context(), current.ID, r.PathValue("id"), body.FromFormat, body.ToFormat, body.Source, body.ScreenID)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, result)
}

// GraphIR handles POST /api/projects/{id}/ir/graph — queries the project graph.
func (h *Handler) GraphIR(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	var body IRGraphRequest
	if err := httpx.DecodeJSON(w, r, &body, maxModelBody); err != nil {
		httpx.WriteError(w, err)
		return
	}

	result, err := h.service.QueryIRGraph(r.Context(), current.ID, r.PathValue("id"), body.Query, body.Params)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, result)
}

// MigrateIR handles POST /api/projects/{id}/ir/migrate — migrates model to latest schema.
func (h *Handler) MigrateIR(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	var body IRMigrateRequest
	if err := httpx.DecodeJSON(w, r, &body, maxModelBody); err != nil {
		httpx.WriteError(w, err)
		return
	}

	result, err := h.service.MigrateIRModel(r.Context(), current.ID, r.PathValue("id"), body.Model, body.TargetVersion, body.BlocklyWorkspace)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, result)
}