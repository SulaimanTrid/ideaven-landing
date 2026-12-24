-- Distributed fixed-window rate limit buckets shared by all API instances.
-- Keys are namespaced per limiter and contain only hashed identifiers.
CREATE TABLE rate_limit_buckets (
    key          TEXT PRIMARY KEY,
    window_start TIMESTAMPTZ NOT NULL,
    count        INTEGER NOT NULL,
    expires_at   TIMESTAMPTZ NOT NULL
);

CREATE INDEX rate_limit_buckets_expires_at_idx ON rate_limit_buckets (expires_at);
