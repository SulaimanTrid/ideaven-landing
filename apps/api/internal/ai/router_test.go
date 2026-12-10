package ai

import "testing"

func TestClassifyDeterministic(t *testing.T) {
	cfg := LoadRouterConfig(func(string) string { return "" })
	cases := []struct {
		name     string
		prompt   string
		items    int
		chars    int
		expected Tier
	}{
		{"economy short label", "rename the title", 1, 200, TierEconomy},
		{"economy copy", "write a short description", 0, 100, TierEconomy},
		{"standard create component", "create a component with a name field", 2, 1500, TierStandard},
		{"standard form", "generate a registration form", 2, 1200, TierStandard},
		{"standard blockly", "generate blockly logic for a counter", 1, 800, TierStandard},
		{"advanced multi-file", "debug this multi-file bug", 3, 3000, TierAdvanced},
		{"advanced build", "analyze the build pipeline failure", 2, 2500, TierAdvanced},
		{"advanced large context", "refactor the code", 8, 9000, TierAdvanced},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := cfg.Classify(TierAuto, c.prompt, c.items, c.chars)
			if got != c.expected {
				t.Fatalf("Classify(%q) = %q, want %q", c.prompt, got, c.expected)
			}
		})
	}
}

func TestClassifyNeverAutoSelectsExpert(t *testing.T) {
	cfg := LoadRouterConfig(func(string) string { return "" })
	for _, p := range []string{"complex architecture analysis", "large project reasoning", "difficult multi-step debugging"} {
		if got := cfg.Classify(TierAuto, p, 20, 20000); got == TierExpert {
			t.Fatalf("classifier auto-selected Expert for %q", p)
		}
	}
}

func TestResolveTierExpertGating(t *testing.T) {
	cfg := LoadRouterConfig(func(string) string { return "" })
	cfg.ExpertAllowed = false
	if _, err := cfg.ResolveTier(TierExpert, "anything", 0, 0); err == nil {
		t.Fatal("Expert must be rejected when ExpertAllowed=false")
	}
	cfg.ExpertAllowed = true
	tier, err := cfg.ResolveTier(TierExpert, "anything", 0, 0)
	if err != nil || tier != TierExpert {
		t.Fatalf("Expert allowed: tier=%q err=%v", tier, err)
	}
}

func TestResolveTierRejectsUnknown(t *testing.T) {
	cfg := LoadRouterConfig(func(string) string { return "" })
	if _, err := cfg.ResolveTier(Tier("ultra"), "x", 0, 0); err == nil {
		t.Fatal("unknown tier must be rejected")
	}
}

func TestNormalizeTier(t *testing.T) {
	if tier, ok := NormalizeTier(""); !ok || tier != TierAuto {
		t.Fatalf("empty → %q ok=%v", tier, ok)
	}
	if _, ok := NormalizeTier("bogus"); ok {
		t.Fatal("bogus tier must be rejected")
	}
}

func TestRouterConfigModelsFromEnv(t *testing.T) {
	env := map[string]string{
		"AI_MODEL_ECONOMY":  "custom/economy",
		"AI_MODEL_EXPERT":   "custom/expert",
		"AI_DAILY_BUDGET_USD": "2.5",
		"AI_MAX_OUTPUT_TOKENS": "256",
		"AI_EXPERT_ALLOWED": "true",
	}
	cfg := LoadRouterConfig(func(k string) string { return env[k] })
	if cfg.ModelFor(TierEconomy) != "custom/economy" {
		t.Fatalf("economy model = %q", cfg.ModelFor(TierEconomy))
	}
	if cfg.ModelFor(TierExpert) != "custom/expert" {
		t.Fatalf("expert model = %q", cfg.ModelFor(TierExpert))
	}
	if cfg.DailyBudgetUSD != 2.5 || cfg.MaxOutputTokens != 256 || !cfg.ExpertAllowed {
		t.Fatalf("policy not applied: %+v", cfg)
	}
	// Standard/Advanced keep the batch defaults (configurable, not hardcoded in logic).
	if cfg.ModelFor(TierStandard) == "" || cfg.ModelFor(TierAdvanced) == "" {
		t.Fatal("default tier models must be non-empty")
	}
}