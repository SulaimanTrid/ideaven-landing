// Command ai-check verifies the backend OpenRouter AI provider wiring end to
// end. It is a manual diagnostic, never run by `go test` or the server. It:
//   - proves ai.LoadProvider builds a provider from the environment,
//   - verifies configured tier models against the OpenRouter catalog,
//   - makes ONE tiny low-cost health request (and, with --tiers, one tiny
//     request per tier) with a strict output cap and a USD budget guard.
// It NEVER prints, logs, or returns the API key (any occurrence is redacted).
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"ideaven/apps/api/internal/ai"
	"ideaven/apps/api/internal/config"
)

func main() { os.Exit(run()) }

func run() int {
	tiers := flag.Bool("tiers", false, "test every configured tier (tiny, budget-guarded)")
	budget := flag.Float64("budget", 0.25, "max USD to spend across tier checks")
	flag.Parse()

	if _, err := config.Load(); err != nil {
		fmt.Println("FAIL config load:", err)
		return 1
	}

	key := strings.TrimSpace(os.Getenv("OPENROUTER_API_KEY"))
	redact := func(s string) string {
		if key == "" {
			return s
		}
		return strings.ReplaceAll(s, key, "***REDACTED***")
	}
	fail := func(format string, args ...any) int {
		fmt.Println("FAIL " + redact(fmt.Sprintf(format, args...)))
		return 1
	}

	provider := ai.LoadProvider(os.Getenv, nil)
	if provider == nil {
		return fail("provider not configured: AI_PROVIDER set but no usable credentials (need OPENROUTER_API_KEY)")
	}
	fmt.Printf("provider.Name()=%s provider.Model()=%s\n", provider.Name(), provider.Model())
	if provider.Name() != "openrouter" {
		return fail("expected provider %q, got %q (check AI_PROVIDER)", "openrouter", provider.Name())
	}
	if key == "" {
		return fail("OPENROUTER_API_KEY is empty")
	}

	base := strings.TrimRight(strings.TrimSpace(os.Getenv("OPENROUTER_BASE_URL")), "/")
	if base == "" {
		base = "https://openrouter.ai/api/v1"
	}
	client := &http.Client{Timeout: 60 * time.Second}

	// 1) Catalog availability check (free GET /models).
	router := ai.LoadRouterConfig(os.Getenv)
	available := map[string]bool{}
	if req, err := http.NewRequestWithContext(context.Background(), http.MethodGet, base+"/models", nil); err == nil {
		req.Header.Set("Authorization", "Bearer "+key)
		if res, err := client.Do(req); err == nil {
			body, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))
			res.Body.Close()
			if res.StatusCode == http.StatusOK {
				var cat struct {
					Data []struct {
						ID string `json:"id"`
					} `json:"data"`
				}
				if json.Unmarshal(body, &cat) == nil {
					for _, m := range cat.Data {
						available[m.ID] = true
					}
					fmt.Printf("catalog.models=%d\n", len(available))
				}
			} else {
				fmt.Printf("catalog.status=%d (availability unverified)\n", res.StatusCode)
			}
		}
	}
	check := func(label, model string) {
		if len(available) == 0 {
			fmt.Printf("  %-9s %-32s availability=unknown\n", label, model)
			return
		}
		if available[model] {
			fmt.Printf("  %-9s %-32s available=yes\n", label, model)
		} else {
			fmt.Printf("  %-9s %-32s available=NO (configure AI_FALLBACK_%s or change AI_MODEL_%s)\n",
				label, model, strings.ToUpper(label), strings.ToUpper(label))
		}
	}
	fmt.Println("tier availability:")
	check("economy", router.ModelFor(ai.TierEconomy))
	check("standard", router.ModelFor(ai.TierStandard))
	check("advanced", router.ModelFor(ai.TierAdvanced))
	check("expert", router.ModelFor(ai.TierExpert))

	// 2) Tiny budget-guarded live request(s).
	spent := 0.0
	one := func(label, model string) int {
		payload := map[string]any{
			"model":      model,
			"max_tokens": 8,
			"messages":   []map[string]string{{"role": "user", "content": "Reply with exactly: OK"}},
		}
		raw, _ := json.Marshal(payload)
		ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
		defer cancel()
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/chat/completions", bytes.NewReader(raw))
		if err != nil {
			return fail("%s build request: %v", label, err)
		}
		req.Header.Set("Authorization", "Bearer "+key)
		req.Header.Set("Content-Type", "application/json")
		res, err := client.Do(req)
		if err != nil {
			return fail("%s request failed: %v", label, err)
		}
		defer res.Body.Close()
		body, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
		if res.StatusCode == http.StatusNotFound {
			fmt.Printf("  %-9s requested=%s -> UNAVAILABLE (404); not retried\n", label, model)
			return 0
		}
		if res.StatusCode != http.StatusOK {
			return fail("%s status %d: %s", label, res.StatusCode, redact(string(body)))
		}
		var parsed struct {
			Model   string `json:"model"`
			Choices []struct {
				Message struct {
					Content string `json:"content"`
				} `json:"message"`
				FinishReason string `json:"finish_reason"`
			} `json:"choices"`
			Usage struct {
				PromptTokens     int     `json:"prompt_tokens"`
				CompletionTokens int     `json:"completion_tokens"`
				TotalTokens      int     `json:"total_tokens"`
				Cost             float64 `json:"cost"`
			} `json:"usage"`
		}
		if json.Unmarshal(body, &parsed) != nil || len(parsed.Choices) == 0 {
			return fail("%s decode: no choices", label)
		}
		spent += parsed.Usage.Cost
		fmt.Printf("  %-9s requested=%s returned=%s finish=%s tokens=%d cost=$%.6f content=%q\n",
			label, model, parsed.Model, parsed.Choices[0].FinishReason,
			parsed.Usage.TotalTokens, parsed.Usage.Cost, strings.TrimSpace(parsed.Choices[0].Message.Content))
		return 0
	}

	healthModel := strings.TrimSpace(os.Getenv("AI_MODEL"))
	if healthModel == "" {
		healthModel = "openai/gpt-4o-mini"
	}
	if rc := one("health", healthModel); rc != 0 {
		return rc
	}
	if *tiers {
		fmt.Println("tier checks (tiny, budget-guarded):")
		for _, t := range []ai.Tier{ai.TierEconomy, ai.TierStandard, ai.TierAdvanced, ai.TierExpert} {
			if spent >= *budget {
				fmt.Printf("  budget guard reached ($%.4f >= $%.4f); stopping\n", spent, *budget)
				break
			}
			if rc := one(string(t), router.ModelFor(t)); rc != 0 {
				return rc
			}
		}
	}
	fmt.Printf("spent≈$%.6f (budget $%.4f)\n", spent, *budget)
	fmt.Println("PASS provider connection verified")
	return 0
}