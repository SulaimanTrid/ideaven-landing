package ai

import (
	"context"
	"log/slog"
)

// recordDetailed writes one fully-metered AI request into ai_usage. Provider
// tokens and USD cost are stored separately from IDEAVEN credits; cost is
// NULL when the provider did not report it (never invented). Logging must
// never break the request path.
func (s *usageStore) recordDetailed(ctx context.Context, userID, projectID, provider, model, tier, requestID, status string, promptChars, outputChars, inputTokens, outputTokens, reasoningTokens int, costUSD float64, costKnown, ok bool) {
	if s.db == nil {
		return
	}
	const q = `INSERT INTO ai_usage
	    (user_id, project_id, provider, model, prompt_chars, output_chars, ok,
	     request_id, task_category, model_tier, actual_model,
	     input_tokens, output_tokens, reasoning_tokens, cost_usd, cost_known, status)
	   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`
	var pid *string
	if projectID != "" {
		pid = &projectID
	}
	var cost *float64
	if costKnown {
		c := costUSD
		cost = &c
	}
	if _, err := s.db.ExecContext(ctx, q,
		userID, pid, provider, model, promptChars, outputChars, ok,
		requestID, tier, tier, model,
		inputTokens, outputTokens, reasoningTokens, cost, costKnown, status); err != nil {
		// Usage logging must never break the request path, and never includes
		// prompt/context contents.
		slog.Warn("ai: usage log failed", "error", err)
	}
}

// globalDailyCostUSD sums the ACTUAL provider USD cost across all users since
// local midnight. Unknown-cost rows contribute 0 (never guessed).
func (s *usageStore) globalDailyCostUSD(ctx context.Context) (float64, error) {
	if s.db == nil {
		return 0, nil
	}
	var cost float64
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(cost_usd), 0) FROM ai_usage
		 WHERE cost_usd IS NOT NULL AND created_at >= date_trunc('day', now())`).Scan(&cost)
	return cost, err
}

// userDailyCostUSD sums one user's actual provider USD cost since midnight.
func (s *usageStore) userDailyCostUSD(ctx context.Context, userID string) (float64, error) {
	if s.db == nil {
		return 0, nil
	}
	var cost float64
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(cost_usd), 0) FROM ai_usage
		 WHERE user_id = $1 AND cost_usd IS NOT NULL AND created_at >= date_trunc('day', now())`,
		userID).Scan(&cost)
	return cost, err
}

// budgetDecision is the outcome of the cost guard.
type budgetDecision struct {
	Allowed bool
	Reason  string
}

// checkBudget enforces the global + per-user daily USD budgets. Ledger errors
// fail OPEN (a counting problem must not lock users out), matching the credit
// gate's philosophy. The global guard protects the shared dev budget.
func (s *usageStore) checkBudget(ctx context.Context, userID string, cfg RouterConfig) budgetDecision {
	global, err := s.globalDailyCostUSD(ctx)
	if err != nil {
		return budgetDecision{Allowed: true}
	}
	if cfg.DailyBudgetUSD > 0 && global >= cfg.DailyBudgetUSD {
		return budgetDecision{Allowed: false, Reason: "The development AI budget for today is exhausted. Try again tomorrow."}
	}
	if cfg.PerUserDailyBudgetUSD > 0 {
		user, err := s.userDailyCostUSD(ctx, userID)
		if err == nil && user >= cfg.PerUserDailyBudgetUSD {
			return budgetDecision{Allowed: false, Reason: "You've reached your AI usage budget for today. Try again tomorrow."}
		}
	}
	return budgetDecision{Allowed: true}
}