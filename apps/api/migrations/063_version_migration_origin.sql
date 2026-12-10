-- Add "migration" as a valid origin for project_versions
-- This allows the one-time Blockly workspace migration to record its origin

ALTER TABLE project_versions
    DROP CONSTRAINT IF EXISTS project_versions_origin_check,
    ADD CONSTRAINT project_versions_origin_check CHECK (origin IN ('edit', 'ai', 'migration'));