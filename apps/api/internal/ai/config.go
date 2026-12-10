package ai

import (
	"net/http"
	"strings"
	"time"
)

// LoadProvider reads AI_* environment variables and returns nil when AI is
// deliberately unconfigured — Ask AI then reports unavailable honestly.
//
//	AI_PROVIDER=openai      → OpenAI-compatible chat completions (AI_BASE_URL
//	                          override works for compatible gateways)
//	AI_PROVIDER=anthropic   → Anthropic messages API
//	AI_PROVIDER=openrouter  → OpenRouter (OpenAI-compatible); key from
//	                          OPENROUTER_API_KEY, base from OPENROUTER_BASE_URL
//
// The API key is required whenever AI_PROVIDER is set and lives only in the
// environment — it is never logged, returned, or persisted. AI_MODEL selects
// the model (per-provider low-cost default otherwise). The http client
// factory is injectable for tests.
func LoadProvider(getenv func(string) string, newClient func() *http.Client) Provider {
	provider := strings.TrimSpace(getenv("AI_PROVIDER"))
	if provider == "" {
		return nil
	}

	client := newClient
	if client == nil {
		client = func() *http.Client { return &http.Client{Timeout: 90 * time.Second} }
	}

	switch strings.ToLower(provider) {
	case "openrouter":
		// OpenRouter speaks the OpenAI chat-completions wire format. The key
		// is read from OPENROUTER_API_KEY (never AI_API_KEY) and the base from
		// OPENROUTER_BASE_URL, so the OpenRouter account is configured
		// independently of any direct OpenAI/Anthropic credentials.
		key := strings.TrimSpace(getenv("OPENROUTER_API_KEY"))
		if key == "" {
			return nil
		}
		base := strings.TrimRight(strings.TrimSpace(getenv("OPENROUTER_BASE_URL")), "/")
		if base == "" {
			base = "https://openrouter.ai/api/v1"
		}
		model := strings.TrimSpace(getenv("AI_MODEL"))
		if model == "" {
			// Low-cost default; override with AI_MODEL for other models.
			model = "openai/gpt-4o-mini"
		}
		return &openAIProvider{name: "openrouter", key: key, base: base, model: model, client: client()}
	default:
		key := strings.TrimSpace(getenv("AI_API_KEY"))
		if key == "" {
			return nil
		}
		base := strings.TrimRight(strings.TrimSpace(getenv("AI_BASE_URL")), "/")
		model := strings.TrimSpace(getenv("AI_MODEL"))

		switch strings.ToLower(provider) {
		case "openai":
			if model == "" {
				model = "gpt-4o-mini"
			}
			if base == "" {
				base = "https://api.openai.com/v1"
			}
			return &openAIProvider{name: "openai", key: key, base: base, model: model, client: client()}
		case "anthropic":
			if model == "" {
				model = "claude-3-5-haiku-latest"
			}
			if base == "" {
				base = "https://api.anthropic.com/v1"
			}
			return &anthropicProvider{key: key, base: base, model: model, client: client()}
		default:
			return nil
		}
	}
}
