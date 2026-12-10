// Package ai implements Ideaven's AI command system: a provider-agnostic
// router (API keys live only in env), a structured context builder, and a
// validated operation changeset the client applies to the canonical model.
// The server never mutates models here — the client owns persistence through
// its existing validated PUT path, and the whole changeset is one undoable
// step on the client.
package ai

import (
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/user"
)

// Provider turns a system prompt + user message into model output text.
type Provider interface {
	Complete(ctx context.Context, system, user string) (string, error)
	Name() string
	Model() string
}

// AuthenticateFunc resolves a session cookie token to its user; auth.Service
// satisfies it. Kept as an interface to avoid an import cycle.
type AuthenticateFunc func(ctx context.Context, token string) (*user.User, error)

// CookieConfig mirrors config.CookieConfig without importing the config package.
type CookieConfig struct {
	Name string
}

// Handler serves the AI command endpoint.
type Handler struct {
	provider Provider
	auth     AuthenticateFunc
	usage    *usageStore
	db       *sql.DB
	cookie   CookieConfig
	dedupe   *commandDeduper
	// purchaseAvailable reports whether credit purchase is live, so the
	// insufficient-credit response can tell the client whether to offer packs.
	purchaseAvailable func() bool
	// Batch 7.5.0 routing: when hasRouter is true the command path resolves a
	// tier, selects the tier's configured model, meters tokens/cost, and
	// enforces the daily budget. switcher may be nil (provider cannot switch
	// models — the base provider's model is used).
	router    RouterConfig
	hasRouter bool
	switcher  ModelSwitcher
	sem       chan struct{}
}

// HandlerOption customizes the AI handler.
type HandlerOption func(*Handler)

// WithPurchaseAvailability reports whether credit purchase is live.
func WithPurchaseAvailability(fn func() bool) HandlerOption {
	return func(h *Handler) {
		if fn != nil {
			h.purchaseAvailable = fn
		}
	}
}

// WithRouter enables multi-model routing with the given config. The provider
// passed to NewHandler is inspected for ModelSwitcher capability.
func WithRouter(cfg RouterConfig) HandlerOption {
	return func(h *Handler) {
		h.router = cfg
		h.hasRouter = true
		if h.switcher == nil {
			if sw, ok := h.provider.(ModelSwitcher); ok {
				h.switcher = sw
			}
		}
		n := cfg.MaxConcurrent
		if n <= 0 {
			n = 4
		}
		h.sem = make(chan struct{}, n)
	}
}

// NewHandler builds the AI handler. provider may be nil (AI not configured).
func NewHandler(provider Provider, auth AuthenticateFunc, db *sql.DB, cookie CookieConfig, opts ...HandlerOption) *Handler {
	h := &Handler{provider: provider, auth: auth, usage: &usageStore{db: db}, db: db, cookie: cookie, dedupe: newCommandDeduper()}
	if sw, ok := provider.(ModelSwitcher); ok {
		h.switcher = sw
	}
	for _, opt := range opts {
		opt(h)
	}
	return h
}

// projectRules loads the caller's durable project rules (5.0 M5). The JOIN
// enforces ownership; a missing project, empty rules, or no db yield nil —
// planning proceeds without them rather than failing.
func (h *Handler) projectRules(ctx context.Context, userID, projectID string) []string {
	if projectID == "" || h.db == nil {
		return nil
	}
	rows, err := h.db.QueryContext(ctx,
		`SELECT m.content FROM project_memory m
		 JOIN projects p ON p.id = m.project_id
		 WHERE m.project_id = $1 AND p.owner_id = $2
		 ORDER BY m.created_at, m.id`, projectID, userID)
	if err != nil {
		return nil
	}
	defer rows.Close()
	rules := []string{}
	for rows.Next() {
		var content string
		if err := rows.Scan(&content); err == nil && strings.TrimSpace(content) != "" {
			rules = append(rules, content)
		}
	}
	return rules
}

// usageStore records every AI request for future credits accounting.
type usageStore struct {
	db *sql.DB
}

func (s *usageStore) record(ctx context.Context, userID, projectID, provider, model string, promptChars, outputChars int, ok bool) {
	const q = `INSERT INTO ai_usage (user_id, project_id, provider, model, prompt_chars, output_chars, ok)
	           VALUES ($1, $2, $3, $4, $5, $6, $7)`
	var pid *string
	if projectID != "" {
		pid = &projectID
	}
	if _, err := s.db.ExecContext(ctx, q, userID, pid, provider, model, promptChars, outputChars, ok); err != nil {
		// Usage logging must never break the request path. Log via slog (never
		// to stdout) and never include prompt/context contents.
		slog.Warn("ai: usage log failed", "error", err)
	}
}

// commandRequest is the wire shape of POST /api/ai/command.
type commandRequest struct {
	ProjectID string        `json:"projectId"`
	Prompt    string        `json:"prompt"`
	Context   []ContextItem `json:"context"`
	// Tier is the client's model-tier hint ("auto" | "economy" | "standard" |
	// "advanced" | "expert"). The backend validates and enforces it — a client
	// can never bypass access limits by supplying an arbitrary model ID.
	Tier string `json:"tier"`
}

// ContextItem is one compact piece of project context the client extracts.
type ContextItem struct {
	Kind string          `json:"kind"` // "project" | "screen" | "component" | "selection"
	Data json.RawMessage `json:"data,omitempty"`
}

// Operation is one validated change the AI proposes for the model. The set
// is deliberately closed; parseAndValidateOperations rejects anything else.
type Operation struct {
	Op string `json:"op"`
	// Ref lets the model chain placements: a createComponent may declare a
	// reference other operations address as "ref:<name>" in ParentID.
	Ref           string         `json:"ref,omitempty"`
	Name          string         `json:"name,omitempty"`
	ScreenID      string         `json:"screenId,omitempty"`
	ComponentID   string         `json:"componentId,omitempty"`
	ParentID      string         `json:"parentId,omitempty"`
	ComponentType string         `json:"componentType,omitempty"`
	Index         *int           `json:"index,omitempty"`
	Props         map[string]any `json:"props,omitempty"`
	Styles        map[string]any `json:"styles,omitempty"`
	Code          string         `json:"code,omitempty"`
	VariableName  string         `json:"variableName,omitempty"`
	VariableType  string         `json:"variableType,omitempty"`
	// Block-level edits: deleteHandler removes a screen handler; updateBlockInput
	// retargets one literal input (a screen/component reference or variable name).
	HandlerID string `json:"handlerId,omitempty"`
	BlockID   string `json:"blockId,omitempty"`
	Input     string `json:"input,omitempty"`
	Value     any    `json:"value,omitempty"`
}

// maxAIBody bounds AI command payloads (context documents can be sizable).
const maxAIBody = 512 << 10

type commandResponse struct {
	Explanation string      `json:"explanation"`
	Operations  []Operation `json:"operations"`
	// Meta is the safe routing/usage summary (tier, actual model, tokens, cost).
	Meta routeMeta `json:"meta,omitempty"`
}

// Command handles POST /api/ai/command.
func (h *Handler) Command(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie(h.cookie.Name)
	if err != nil || cookie.Value == "" {
		httpx.WriteError(w, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Sign in to continue."))
		return
	}
	current, err := h.auth(r.Context(), cookie.Value)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	if h.provider == nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusServiceUnavailable, "AI_NOT_CONFIGURED",
			"AI is not configured on this server. Set AI_PROVIDER, AI_API_KEY and AI_MODEL to enable Ask AI."))
		return
	}

	// Credit gate (roadmap: usage & cost control): the derived daily
	// allowance and pack balance are checked before the provider is ever
	// touched. Blocking answers are a structured 402 carrying safe credit
	// metadata so the client can open the contextual purchase modal.
	if blocked := h.creditGate(r.Context(), current.ID); blocked != nil {
		httpx.WriteError(w, blocked)
		return
	}

	body, err := decodeCommand(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	prompt := strings.TrimSpace(body.Prompt)
	if prompt == "" {
		httpx.WriteError(w, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Write a request for the AI first.").
			WithDetails(httpx.FieldError{Field: "prompt", Message: "A prompt is required."}))
		return
	}

	rules := h.projectRules(r.Context(), current.ID, body.ProjectID)
	var intent []string
	if body.ProjectID != "" && h.db != nil {
		rows, err := h.db.QueryContext(r.Context(),
			`SELECT i.goal, i.audience, i.platforms, i."constraints", i.success
			 FROM project_intent i JOIN projects p ON p.id = i.project_id
			 WHERE i.project_id = $1 AND p.owner_id = $2`, body.ProjectID, current.ID)
		if err == nil {
			var goal, audience, platforms, constraint, success string
			if rows.Next() {
				if rows.Scan(&goal, &audience, &platforms, &constraint, &success) == nil {
					pairs := []struct{ label, value string }{
						{"Goal", goal}, {"Target users", audience}, {"Platforms", platforms},
						{"Constraints", constraint}, {"Success criteria", success},
					}
					for _, pair := range pairs {
						if pair.value != "" {
							intent = append(intent, pair.label+": "+pair.value)
						}
					}
				}
			}
			rows.Close()
		}
	}
	// 5B Context Engine: ranked, budgeted, sanitized, deterministic assembly.
	userMessage := assembleContext(prompt, body.Context, rules, intent, DefaultContextBudget)

	// 5L duplicate prevention: an identical command (same user, project,
	// prompt, and context payload) inside the dedupe window replays the
	// original validated response — no second provider call, no double
	// credit burn, no divergent plans for one intent.
	fingerprint := commandDeduperKey(current.ID, body.ProjectID, body.Tier, prompt, string(jsonEncodeItems(body.Context)))
	if cached, ok := h.dedupe.lookup(fingerprint); ok {
		httpx.WriteJSON(w, http.StatusOK, cached)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), h.requestTimeout())
	defer cancel()

	output, meta, completeErr := h.complete(ctx, current.ID, body, userMessage)
	if completeErr != nil {
		httpx.WriteError(w, completeErr)
		return
	}

	response, err := parseAndValidateOperations(output)
	if err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusBadGateway, "AI_PROVIDER_ERROR",
			"The AI returned a response Ideaven could not use. Try rephrasing the request."))
		return
	}

	// Attach safe routing/usage metadata (never the key, never prompt contents).
	responseOut := commandResponse{
		Explanation: response.Explanation,
		Operations:  response.Operations,
		Meta:        meta,
	}

	h.dedupe.remember(fingerprint, responseOut)
	httpx.WriteJSON(w, http.StatusOK, responseOut)
}

// routeMeta is the SAFE per-request routing + usage summary returned to the
// client. It carries no secrets and no prompt/context contents.
type routeMeta struct {
	Tier         string  `json:"tier"`
	Model        string  `json:"model"`
	Provider     string  `json:"provider"`
	InputTokens  int     `json:"inputTokens"`
	OutputTokens int     `json:"outputTokens"`
	ReasoningTokens int  `json:"reasoningTokens"`
	CostUSD      float64 `json:"costUsd"`
	CostKnown    bool    `json:"costKnown"`
}

// requestTimeout returns the configured provider timeout (default 90s).
func (h *Handler) requestTimeout() time.Duration {
	if h.hasRouter && h.router.RequestTimeout > 0 {
		return h.router.RequestTimeout
	}
	return 90 * time.Second
}

// complete runs the provider (routed when configured), records detailed usage,
// and returns the output text plus safe metadata. Provider failures become
// structured httpx errors; permanent (auth/validation) errors are never
// retried and never trigger a fallback.
func (h *Handler) complete(ctx context.Context, userID string, body *commandRequest, userMessage string) (string, routeMeta, *httpx.Error) {
	if !h.hasRouter {
		output, err := h.provider.Complete(ctx, systemPrompt, userMessage)
		h.usage.record(ctx, userID, body.ProjectID, h.provider.Name(), h.provider.Model(),
			len(userMessage), len(output), err == nil)
		if err != nil {
			return "", routeMeta{}, httpx.Errorf(http.StatusBadGateway, "AI_PROVIDER_ERROR",
				"The AI provider could not complete the request. Try again shortly.")
		}
		return output, routeMeta{Tier: string(TierStandard), Model: h.provider.Model(), Provider: h.provider.Name()}, nil
	}

	// Resolve + enforce the tier (Auto → classified; Expert gated).
	tier, tierErr := h.router.ResolveTier(Tier(body.Tier), body.Prompt, len(body.Context), len(userMessage))
	if tierErr != nil {
		return "", routeMeta{}, httpx.Errorf(tierErr.Status, "AI_TIER_REJECTED", tierErr.Message)
	}

	// Budget guard (global + per-user daily USD).
	if decision := h.usage.checkBudget(ctx, userID, h.router); !decision.Allowed {
		return "", routeMeta{}, httpx.Errorf(http.StatusTooManyRequests, "AI_BUDGET_EXHAUSTED", decision.Reason)
	}

	// Concurrency cap.
	if h.sem != nil {
		select {
		case h.sem <- struct{}{}:
			defer func() { <-h.sem }()
		case <-ctx.Done():
			return "", routeMeta{}, httpx.Errorf(http.StatusRequestTimeout, "AI_TIMEOUT", "The AI request timed out.")
		}
	}

	model := h.router.ModelFor(tier)
	if model == "" {
		model = h.provider.Model()
	}
	dp := h.detailedFor(model)

	result, err := dp.CompleteDetailed(ctx, systemPrompt, userMessage, h.router.MaxOutputTokens)

	// Availability fallback: ONLY on a model-unavailable error, ONLY to an
	// explicitly-configured same-tier fallback, and only once. Never escalates
	// to a pricier tier and never retries auth/validation errors.
	if err != nil {
		if fb := h.fallbackModel(tier, err); fb != "" {
			model = fb
			dp = h.detailedFor(fb)
			result, err = dp.CompleteDetailed(ctx, systemPrompt, userMessage, h.router.MaxOutputTokens)
		}
	}

	status := "ok"
	if err != nil {
		status = "error"
	}
	h.usage.recordDetailed(ctx, userID, body.ProjectID, dp.Name(), model, string(tier), result.RequestID, status,
		len(userMessage), len(result.Text), result.Usage.PromptTokens, result.Usage.CompletionTokens,
		result.Usage.ReasoningTokens, result.Usage.CostUSD, result.Usage.CostKnown, err == nil)
	if err != nil {
		msg := "The AI provider could not complete the request. Try again shortly."
		if pe, ok := err.(*ProviderError); ok && pe.Kind == "auth" {
			msg = "The AI provider rejected its credentials. The server operator must check the API key."
		}
		return "", routeMeta{}, httpx.Errorf(http.StatusBadGateway, "AI_PROVIDER_ERROR", msg)
	}

	meta := routeMeta{
		Tier:            string(tier),
		Model:           result.Model,
		Provider:        dp.Name(),
		InputTokens:     result.Usage.PromptTokens,
		OutputTokens:    result.Usage.CompletionTokens,
		ReasoningTokens: result.Usage.ReasoningTokens,
		CostUSD:         result.Usage.CostUSD,
		CostKnown:       result.Usage.CostKnown,
	}
	if meta.Model == "" {
		meta.Model = model
	}
	return result.Text, meta, nil
}

// detailedFor returns a DetailedProvider bound to a model ID when the provider
// can switch models; otherwise the base provider (if it is detailed); or a
// thin adapter that degrades to Complete.
func (h *Handler) detailedFor(model string) DetailedProvider {
	if h.switcher != nil {
		return h.switcher.ForModel(model)
	}
	if dp, ok := h.provider.(DetailedProvider); ok {
		return dp
	}
	return &simpleDetailed{Provider: h.provider}
}

// fallbackModel returns the first configured same-tier fallback model to try
// after a model-unavailable error, or "" when none applies.
func (h *Handler) fallbackModel(tier Tier, err error) string {
	pe, ok := err.(*ProviderError)
	if !ok || pe.Kind != "model_unavailable" {
		return ""
	}
	for _, id := range h.router.FallbacksFor(tier) {
		if id != "" {
			return id
		}
	}
	return ""
}

// simpleDetailed adapts a plain Provider to DetailedProvider (no usage/cost).
type simpleDetailed struct{ Provider }

func (s *simpleDetailed) CompleteDetailed(ctx context.Context, system, user string, _ int) (Result, error) {
	text, err := s.Provider.Complete(ctx, system, user)
	return Result{Text: text, Model: s.Provider.Model()}, err
}

// jsonEncodeItems serializes context items deterministically for the
// dedupe fingerprint (never hashed raw client bytes order-sensitively).
func jsonEncodeItems(items []ContextItem) string {
	encoded, err := json.Marshal(items)
	if err != nil {
		return ""
	}
	return string(encoded)
}

func decodeCommand(r *http.Request) (*commandRequest, error) {
	if ct := r.Header.Get("Content-Type"); !strings.HasPrefix(strings.ToLower(ct), "application/json") {
		return nil, httpx.Errorf(http.StatusUnsupportedMediaType, httpx.CodeInvalidBody, "Requests must be JSON (Content-Type: application/json).")
	}
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxAIBody+1))
	if err != nil {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidBody, "Could not read the request body.")
	}
	if int64(len(raw)) > maxAIBody {
		return nil, httpx.Errorf(http.StatusRequestEntityTooLarge, httpx.CodeInvalidBody, "Request body is too large.")
	}
	dec := json.NewDecoder(strings.NewReader(string(raw)))
	dec.DisallowUnknownFields()
	var body commandRequest
	if err := dec.Decode(&body); err != nil {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeInvalidBody, "The request body is not valid JSON.")
	}
	return &body, nil
}
