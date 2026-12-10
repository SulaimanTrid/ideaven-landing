package ai

import (
	"net/http"
	"strconv"
	"strings"
	"time"
)

func atoiSafe(s string) int {
	n, err := strconv.Atoi(strings.TrimSpace(s))
	if err != nil {
		return 0
	}
	return n
}

func atofSafe(s string) float64 {
	f, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	if err != nil {
		return 0
	}
	return f
}

// Tier is a model-cost class. Auto is a request hint, not a served tier: the
// backend always resolves Auto to a concrete tier via the deterministic
// classifier. Expert is restricted — it is served only when explicitly
// enabled by configuration (and, in a future batch, explicit user approval).
type Tier string

const (
	TierAuto     Tier = "auto"
	TierEconomy  Tier = "economy"
	TierStandard Tier = "standard"
	TierAdvanced Tier = "advanced"
	TierExpert   Tier = "expert"
)

// concreteTiers is the ordered set of served tiers (Auto excluded).
var concreteTiers = []Tier{TierEconomy, TierStandard, TierAdvanced, TierExpert}

// RouterConfig is the environment-configured model routing + cost policy.
// Model IDs are NEVER hardcoded in business logic or the frontend — they come
// from here (AI_MODEL_* env). Prices are not assumed: actual cost comes from
// the provider's usage metadata at request time.
type RouterConfig struct {
	// Models maps each tier to its configured model ID.
	Models map[Tier]string
	// Fallbacks maps a tier to explicitly-configured availability fallbacks
	// (same tier only — a fallback is for availability, never quality
	// escalation). Empty means no model-level fallback.
	Fallbacks map[Tier][]string
	// DefaultTier is used when the classifier is unsure (never Expert).
	DefaultTier Tier
	// MaxOutputTokens caps every completion's output (strict budget guard).
	MaxOutputTokens int
	// DailyBudgetUSD is the GLOBAL dev budget across all users (default 3).
	DailyBudgetUSD float64
	// PerUserDailyBudgetUSD caps one user's daily provider spend.
	PerUserDailyBudgetUSD float64
	// MaxConcurrent caps simultaneous in-flight provider calls.
	MaxConcurrent int
	// RequestTimeout bounds one provider call.
	RequestTimeout time.Duration
	// ExpertAllowed gates the Expert tier. False → Expert requests are
	// rejected with a structured error (no silent expensive escalation).
	ExpertAllowed bool
}

// ModelFor returns the configured model ID for a concrete tier.
func (c RouterConfig) ModelFor(t Tier) string { return strings.TrimSpace(c.Models[t]) }

// FallbacksFor returns the configured availability fallbacks for a tier.
func (c RouterConfig) FallbacksFor(t Tier) []string { return c.Fallbacks[t] }

// LoadRouterConfig reads AI_MODEL_* and cost-policy env vars, applying safe
// defaults for the USD 3 development budget. Model IDs default to the batch's
// initial set but are fully overridable via environment.
func LoadRouterConfig(getenv func(string) string) RouterConfig {
	model := func(key, def string) string {
		if v := strings.TrimSpace(getenv(key)); v != "" {
			return v
		}
		return def
	}
	cfg := RouterConfig{
		Models: map[Tier]string{
			TierEconomy:  model("AI_MODEL_ECONOMY", "z-ai/glm-5.3-flash"),
			TierStandard: model("AI_MODEL_STANDARD", "qwen/qwen4-35b-a3b"),
			TierAdvanced: model("AI_MODEL_ADVANCED", "deepseek/deepseek-v4.1-flash-1017"),
			TierExpert:   model("AI_MODEL_EXPERT", "google/gemini-3.8-flash"),
		},
		Fallbacks:             map[Tier][]string{},
		DefaultTier:           TierStandard,
		MaxOutputTokens:       4096,
		DailyBudgetUSD:        3.0,
		PerUserDailyBudgetUSD: 1.0,
		MaxConcurrent:         4,
		RequestTimeout:        90 * time.Second,
		ExpertAllowed:         false,
	}
	// Per-tier availability fallbacks (comma-separated, same tier only).
	for _, t := range concreteTiers {
		envKey := "AI_FALLBACK_" + strings.ToUpper(string(t))
		if raw := strings.TrimSpace(getenv(envKey)); raw != "" {
			list := []string{}
			for _, part := range strings.Split(raw, ",") {
				if id := strings.TrimSpace(part); id != "" {
					list = append(list, id)
				}
			}
			cfg.Fallbacks[t] = list
		}
	}
	if v := strings.TrimSpace(getenv("AI_MAX_OUTPUT_TOKENS")); v != "" {
		if n := atoiSafe(v); n > 0 {
			cfg.MaxOutputTokens = n
		}
	}
	if v := strings.TrimSpace(getenv("AI_DAILY_BUDGET_USD")); v != "" {
		if f := atofSafe(v); f > 0 {
			cfg.DailyBudgetUSD = f
		}
	}
	if v := strings.TrimSpace(getenv("AI_PER_USER_DAILY_BUDGET_USD")); v != "" {
		if f := atofSafe(v); f > 0 {
			cfg.PerUserDailyBudgetUSD = f
		}
	}
	if v := strings.TrimSpace(getenv("AI_MAX_CONCURRENT")); v != "" {
		if n := atoiSafe(v); n > 0 {
			cfg.MaxConcurrent = n
		}
	}
	if v := strings.TrimSpace(getenv("AI_REQUEST_TIMEOUT")); v != "" {
		if d, err := time.ParseDuration(v); err == nil && d > 0 {
			cfg.RequestTimeout = d
		}
	}
	if v := strings.TrimSpace(getenv("AI_EXPERT_ALLOWED")); v != "" {
		cfg.ExpertAllowed = strings.EqualFold(v, "true") || v == "1"
	}
	return cfg
}

// NormalizeTier validates a client-requested tier. Auto/empty is allowed
// (resolved later). A concrete tier is allowed only if it is a known tier;
// Expert is allowed through here but gated later by ExpertAllowed.
func NormalizeTier(t Tier) (Tier, bool) {
	switch t {
	case "", TierAuto:
		return TierAuto, true
	case TierEconomy, TierStandard, TierAdvanced, TierExpert:
		return t, true
	default:
		return TierAuto, false
	}
}

// Classify deterministically maps a request to a concrete tier WITHOUT any
// extra LLM call. It uses the requested tier (when concrete), then prompt
// signals and context volume. It never returns Expert on its own — Expert is
// only ever the explicit requested tier (and still gated by ExpertAllowed).
func (c RouterConfig) Classify(requested Tier, prompt string, contextItems int, contextChars int) Tier {
	if requested != TierAuto && requested != "" {
		if requested == TierExpert {
			return TierExpert // gated by caller via ExpertAllowed
		}
		return requested
	}
	p := strings.ToLower(strings.TrimSpace(prompt))

	// ADVANCED signals: multi-file / cross-component / build / architecture.
	advanced := []string{
		"multi-file", "multi file", "multiple files", "cross-component", "cross component",
		"build error", "build failure", "pipeline", "architecture", "integration plan",
		"debug", "refactor", "migrate", "performance", "optimize", "complex",
	}
	// STANDARD signals: create/generate a component, form, function, blockly.
	standard := []string{
		"create a component", "create component", "add a component", "add component",
		"form", "function", "blockly", "generate", "fix bug", "fix a bug", "explain code",
	}
	for _, s := range advanced {
		if strings.Contains(p, s) {
			// Large context also pushes toward Advanced.
			if contextItems >= 6 || contextChars >= 8000 {
				return TierAdvanced
			}
			return TierAdvanced
		}
	}
	for _, s := range standard {
		if strings.Contains(p, s) {
			return TierStandard
		}
	}
	// Small context + short prompt → Economy; otherwise Standard default.
	if contextItems <= 2 && contextChars <= 2000 && len(p) <= 120 {
		return TierEconomy
	}
	return c.DefaultTier
}

// ResolveTier enforces the served tier: Auto is classified; Expert is gated.
// Returns the concrete tier and, when rejected, a structured error.
func (c RouterConfig) ResolveTier(requested Tier, prompt string, contextItems, contextChars int) (Tier, *ProviderError) {
	norm, ok := NormalizeTier(requested)
	if !ok {
		return TierAuto, &ProviderError{Kind: "validation", Status: http.StatusBadRequest,
			Message: "ai: unknown model tier requested"}
	}
	tier := c.Classify(norm, prompt, contextItems, contextChars)
	if tier == TierExpert && !c.ExpertAllowed {
		return tier, &ProviderError{Kind: "validation", Status: http.StatusForbidden,
			Message: "ai: the Expert tier is not enabled for this workspace"}
	}
	return tier, nil
}