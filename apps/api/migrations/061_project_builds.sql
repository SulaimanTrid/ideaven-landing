-- BATCH 5: project build history. Every real build run (success, failure,
-- cancellation) is recorded so the builder can show a timeline and the logs
-- can be audited. Owner isolation is inherited from projects (the store scopes
-- every read by owner_id). The source origin (blockly | manual | ai) is kept
-- so a failure can point back at the right surface.
CREATE TABLE project_builds (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id  UUID NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    build_id    TEXT NOT NULL,
    origin      TEXT NOT NULL DEFAULT 'manual',
    status      TEXT NOT NULL,
    checksum    TEXT NOT NULL DEFAULT '',
    size        INTEGER NOT NULL DEFAULT 0,
    error       TEXT NOT NULL DEFAULT '',
    failed_step TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX project_builds_project_idx ON project_builds (project_id, created_at DESC);