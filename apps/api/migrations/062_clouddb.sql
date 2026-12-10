-- BATCH 7.4.7: CloudDB — project- and owner-scoped key/value store with realtime.
-- Rows are isolated by owner_id AND project_id; every server operation re-verifies
-- project ownership through the project service before touching this table, so a
-- project id alone never grants access. JSONB keeps values queryable and lets the
-- payload cap / quota be enforced in the service. The primary key makes store and
-- update a single upsert; updated_at drives the realtime change feed.
CREATE TABLE IF NOT EXISTS clouddb_entries (
    owner_id    UUID        NOT NULL,
    project_id  UUID        NOT NULL,
    namespace   TEXT        NOT NULL DEFAULT 'default',
    key         TEXT        NOT NULL,
    value       JSONB       NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, namespace, key)
);

CREATE INDEX IF NOT EXISTS clouddb_entries_owner_idx
    ON clouddb_entries (owner_id, project_id);

-- Per-project quota helper: total stored bytes (approximate, text length).
CREATE INDEX IF NOT EXISTS clouddb_entries_project_idx
    ON clouddb_entries (project_id);