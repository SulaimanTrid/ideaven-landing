-- Batch 7.5.0 (OpenRouter multi-model AI): cost metering. The ai_usage ledger
-- gains provider token counts, the ACTUAL model that served the request, the
-- resolved task tier, reasoning tokens, and the provider's actual USD cost.
-- Provider tokens/cost stay SEPARATE from IDEAVEN credits — a token is never a
-- credit. Existing rows keep working: new columns are nullable / defaulted.

ALTER TABLE ai_usage
    ADD COLUMN request_id       TEXT,
    ADD COLUMN task_category    TEXT,
    ADD COLUMN model_tier       TEXT,
    ADD COLUMN actual_model     TEXT,
    ADD COLUMN input_tokens     INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN output_tokens    INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN reasoning_tokens INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN cost_usd         DOUBLE PRECISION,
    ADD COLUMN cost_known       BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN status           TEXT NOT NULL DEFAULT 'ok';

-- Budget guard lookups: global + per-user daily provider spend.
CREATE INDEX ai_usage_cost_daily_idx ON ai_usage (created_at) WHERE cost_usd IS NOT NULL;
CREATE INDEX ai_usage_user_cost_daily_idx ON ai_usage (user_id, created_at) WHERE cost_usd IS NOT NULL;