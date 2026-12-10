package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"time"
)

// Usage is the provider-reported token/cost metadata for one completion.
// Provider tokens and USD cost are kept SEPARATE from IDEAVEN credits — a
// token is never treated as a credit. Cost is populated only when the
// provider returns it (OpenRouter returns usage.cost in USD); a missing cost
// is left at 0 and reported as unknown rather than invented.
type Usage struct {
	PromptTokens    int     `json:"prompt_tokens"`
	CompletionTokens int    `json:"completion_tokens"`
	TotalTokens     int     `json:"total_tokens"`
	ReasoningTokens int     `json:"reasoning_tokens"`
	CostUSD         float64 `json:"cost_usd"`
	CostKnown       bool    `json:"cost_known"`
}

// Result is one provider completion with its metadata.
type Result struct {
	Text         string
	Model        string // the model that ACTUALLY served the request
	RequestID    string
	FinishReason string
	Usage        Usage
}

// DetailedProvider is implemented by providers that can return usage/cost
// metadata and honor a strict output-token cap. The router uses this when
// available and falls back to Provider otherwise.
type DetailedProvider interface {
	Provider
	CompleteDetailed(ctx context.Context, system, user string, maxTokens int) (Result, error)
}

// ModelSwitcher is implemented by providers that can serve an arbitrary model
// ID on the same wire format/credentials (OpenRouter). The router uses it to
// select a tier's model per request without a second adapter per model.
type ModelSwitcher interface {
	ForModel(model string) DetailedProvider
}

// ProviderError is a structured provider failure. Permanent (non-retryable)
// errors — bad key, validation, model-not-found — must NOT be retried or
// trigger a fallback storm; transient errors may be retried/fallback once.
type ProviderError struct {
	Status     int
	Kind       string // "auth" | "validation" | "rate_limit" | "model_unavailable" | "upstream" | "network"
	Message    string
	Retryable  bool
	Provider   string
}

func (e *ProviderError) Error() string { return e.Message }

func newProviderError(provider string, status int, kind, msg string) *ProviderError {
	retryable := status == http.StatusTooManyRequests || status >= 500
	return &ProviderError{Status: status, Kind: kind, Message: msg, Retryable: retryable, Provider: provider}
}

// openAIProvider speaks the OpenAI chat-completions wire format, which is
// also understood by most compatible gateways (AI_BASE_URL override) and by
// OpenRouter (OPENROUTER_BASE_URL). name distinguishes the configured
// provider in usage logs and the Ask AI status surface.
type openAIProvider struct {
	name   string
	key    string
	base   string
	model  string
	client *http.Client
}

func (p *openAIProvider) Name() string {
	if p.name != "" {
		return p.name
	}
	return "openai"
}
func (p *openAIProvider) Model() string { return p.model }

// ForModel returns a copy of this provider bound to a different model ID. The
// wire format and credentials are identical — switching models is just a
// different "model" field, which is exactly how OpenRouter routes.
func (p *openAIProvider) ForModel(model string) DetailedProvider {
	if model == "" {
		return p
	}
	clone := *p
	clone.model = model
	return &clone
}

func (p *openAIProvider) Complete(ctx context.Context, system, user string) (string, error) {
	res, err := p.CompleteDetailed(ctx, system, user, 0)
	return res.Text, err
}

func (p *openAIProvider) CompleteDetailed(ctx context.Context, system, user string, maxTokens int) (Result, error) {
	payload := map[string]any{
		"model": p.model,
		"messages": []map[string]string{
			{"role": "system", "content": system},
			{"role": "user", "content": user},
		},
		"temperature": 0,
	}
	// A strict output cap protects the development budget. 0 means "provider
	// default" (used by the full Ask AI path, which sets its own cap upstream).
	if maxTokens > 0 {
		payload["max_tokens"] = maxTokens
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return Result{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.base+"/chat/completions", bytes.NewReader(raw))
	if err != nil {
		return Result{}, err
	}
	req.Header.Set("Authorization", "Bearer "+p.key)
	req.Header.Set("Content-Type", "application/json")

	return p.decode(req)
}

func (p *openAIProvider) decode(req *http.Request) (Result, error) {
	res, err := p.client.Do(req)
	if err != nil {
		return Result{}, &ProviderError{Kind: "network", Message: "ai: request failed", Retryable: true, Provider: p.Name()}
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return Result{}, err
	}
	if res.StatusCode != http.StatusOK {
		kind := "upstream"
		switch res.StatusCode {
		case http.StatusUnauthorized, http.StatusForbidden:
			kind = "auth"
		case http.StatusBadRequest, http.StatusUnprocessableEntity:
			kind = "validation"
		case http.StatusNotFound:
			kind = "model_unavailable"
		case http.StatusTooManyRequests:
			kind = "rate_limit"
		}
		// Never include the key; the body is provider output, not our secret.
		return Result{}, newProviderError(p.Name(), res.StatusCode, kind,
			fmt.Sprintf("ai: %s status %d", p.Name(), res.StatusCode))
	}
	var parsed struct {
		ID      string `json:"id"`
		Model   string `json:"model"`
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
			FinishReason string `json:"finish_reason"`
		} `json:"choices"`
		Usage struct {
			PromptTokens     int `json:"prompt_tokens"`
			CompletionTokens int `json:"completion_tokens"`
			TotalTokens      int `json:"total_tokens"`
			// OpenRouter returns reasoning tokens under completion_tokens_details.
			CompletionTokensDetails struct {
				ReasoningTokens int `json:"reasoning_tokens"`
			} `json:"completion_tokens_details"`
			// OpenRouter returns actual USD cost as a JSON number.
			Cost json.RawMessage `json:"cost"`
		} `json:"usage"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return Result{}, err
	}
	if len(parsed.Choices) == 0 {
		return Result{}, &ProviderError{Kind: "upstream", Message: "ai: provider returned no choices", Provider: p.Name()}
	}
	usage := Usage{
		PromptTokens:     parsed.Usage.PromptTokens,
		CompletionTokens: parsed.Usage.CompletionTokens,
		TotalTokens:      parsed.Usage.TotalTokens,
		ReasoningTokens:  parsed.Usage.CompletionTokensDetails.ReasoningTokens,
	}
	if len(parsed.Usage.Cost) > 0 && string(parsed.Usage.Cost) != "null" {
		if cost, err := strconv.ParseFloat(string(parsed.Usage.Cost), 64); err == nil {
			usage.CostUSD = cost
			usage.CostKnown = true
		}
	}
	if usage.TotalTokens == 0 {
		usage.TotalTokens = usage.PromptTokens + usage.CompletionTokens
	}
	return Result{
		Text:         parsed.Choices[0].Message.Content,
		Model:        parsed.Model,
		RequestID:    parsed.ID,
		FinishReason: parsed.Choices[0].FinishReason,
		Usage:        usage,
	}, nil
}

// anthropicProvider speaks the Anthropic messages wire format.
type anthropicProvider struct {
	key    string
	base   string
	model  string
	client *http.Client
}

func (p *anthropicProvider) Name() string  { return "anthropic" }
func (p *anthropicProvider) Model() string { return p.model }

func (p *anthropicProvider) Complete(ctx context.Context, system, user string) (string, error) {
	payload := map[string]any{
		"model":      p.model,
		"system":     system,
		"max_tokens": 4096,
		"messages": []map[string]string{
			{"role": "user", "content": user},
		},
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.base+"/messages", bytes.NewReader(raw))
	if err != nil {
		return "", err
	}
	req.Header.Set("x-api-key", p.key)
	req.Header.Set("anthropic-version", "2023-06-01")
	req.Header.Set("Content-Type", "application/json")

	return decodeAnthropic(p.client.Do(req))
}

func decodeAnthropic(res *http.Response, err error) (string, error) {
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return "", err
	}
	if res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("ai: anthropic status %d", res.StatusCode)
	}
	var parsed struct {
		Content []struct {
			Text string `json:"text"`
		} `json:"content"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return "", err
	}
	if len(parsed.Content) == 0 {
		return "", fmt.Errorf("ai: anthropic returned no content")
	}
	return parsed.Content[0].Text, nil
}