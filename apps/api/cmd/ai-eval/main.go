// Command ai-eval is the repeatable IDEAVEN model-quality evaluation harness
// (Batch 7.5.0 Phase 10). It runs a fixed set of IDEAVEN-specific prompts
// across the configured tiers and measures output validity, latency, token
// usage, actual USD cost, and the actual model that served each request.
//
// It is budget-guarded and conservative by default: --limit caps prompts per
// tier and --budget caps total USD. It NEVER prints the API key. It does not
// conclude that a pricier model is "better" — it only reports measurements.
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"strings"
	"time"

	"ideaven/apps/api/internal/ai"
	"ideaven/apps/api/internal/config"
)

type evalPrompt struct {
	name     string
	prompt   string
	keywords []string // validity: output should mention at least one
}

// Ten IDEAVEN-specific evaluation prompts (Phase 10 list).
var evalPrompts = []evalPrompt{
	{"add_label", "Add a UI label that says Welcome back", []string{"label", "text", "welcome"}},
	{"button_style", "Change the primary button styling to rounded and bold", []string{"button", "style", "radius"}},
	{"registration_form", "Create a registration form with name, email and password", []string{"form", "email", "password"}},
	{"blockly_conditional", "Generate Blockly logic: if score > 10 then show win", []string{"if", "score", "block"}},
	{"explain_component", "Explain what a card component does", []string{"card", "container", "content"}},
	{"debug_js", "Debug this invalid JavaScript: let x = ;", []string{"syntax", "error", "let", "missing"}},
	{"multi_file_bug", "Fix a multi-file bug where the API client sends the wrong user id", []string{"api", "user", "id", "file"}},
	{"build_failure", "Analyze a build pipeline failure: module not found", []string{"module", "import", "build", "dependency"}},
	{"component_interaction", "Design a component interaction: clicking a card opens a modal", []string{"card", "modal", "click", "event"}},
	{"complex_requirement", "Analyze this complex project requirement: multi-tenant SaaS with billing", []string{"tenant", "billing", "architecture", "plan"}},
}

func main() { os.Exit(run()) }

func run() int {
	limit := flag.Int("limit", 1, "max prompts per tier (keep small for budget)")
	budget := flag.Float64("budget", 0.10, "max USD to spend in total")
	flag.Parse()

	if _, err := config.Load(); err != nil {
		fmt.Println("FAIL config load:", err)
		return 1
	}
	key := strings.TrimSpace(os.Getenv("OPENROUTER_API_KEY"))
	if key == "" {
		fmt.Println("FAIL OPENROUTER_API_KEY is empty; set it in apps/api/.env")
		return 1
	}
	provider := ai.LoadProvider(os.Getenv, nil)
	sw, ok := provider.(ai.ModelSwitcher)
	if !ok {
		fmt.Println("FAIL provider cannot switch models (need OpenRouter)")
		return 1
	}
	router := ai.LoadRouterConfig(os.Getenv)

	spent := 0.0
	tiers := []ai.Tier{ai.TierEconomy, ai.TierStandard, ai.TierAdvanced, ai.TierExpert}
	fmt.Printf("%-8s %-18s %-9s %-6s %-7s %-8s %s\n", "tier", "model", "valid", "ms", "tokens", "cost$", "prompt")
	for _, tier := range tiers {
		model := router.ModelFor(tier)
		dp := sw.ForModel(model)
		for i := 0; i < *limit && i < len(evalPrompts); i++ {
			if spent >= *budget {
				fmt.Printf("budget guard reached ($%.4f); stopping\n", spent)
				return 0
			}
			ep := evalPrompts[i]
			ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
			start := time.Now()
			res, err := dp.CompleteDetailed(ctx, "You are IDEAVEN's assistant. Reply with a short structured suggestion.", ep.prompt, 256)
			cancel()
			ms := time.Since(start).Milliseconds()
			if err != nil {
				fmt.Printf("%-8s %-18s %-9s %-6d %-7s %-8s %s (ERROR: %s)\n",
					tier, model, "ERR", ms, "-", "-", ep.name, err.Error())
				continue
			}
			spent += res.Usage.CostUSD
			valid := res.Text != "" && containsAny(res.Text, ep.keywords)
			fmt.Printf("%-8s %-18s %-9t %-6d %-7d $%.6f %s\n",
				tier, res.Model, valid, ms, res.Usage.TotalTokens, res.Usage.CostUSD, ep.name)
		}
	}
	fmt.Printf("spent≈$%.6f (budget $%.4f)\n", spent, *budget)
	return 0
}

func containsAny(s string, subs []string) bool {
	s = strings.ToLower(s)
	for _, sub := range subs {
		if strings.Contains(s, strings.ToLower(sub)) {
			return true
		}
	}
	return false
}