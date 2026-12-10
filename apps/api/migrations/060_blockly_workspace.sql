-- BATCH 4: Blockly workspace persistence, per project per user.
-- The Blockly workspace (blocks + variables + UI state such as scroll/zoom)
-- is stored SEPARATELY from the canonical platform model (projects.model) so
-- the visual block editor can reload its exact canvas without polluting the
-- platform-agnostic document. Owner isolation is inherited from projects
-- (every read/write is scoped by owner_id in the store). JSONB keeps it
-- queryable and lets future migrations add a schema/version field inside.
ALTER TABLE projects ADD COLUMN blockly_workspace JSONB;