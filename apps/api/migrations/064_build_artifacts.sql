-- Build artifacts table for storing Android APK/AAB build outputs
CREATE TABLE IF NOT EXISTS build_artifacts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id      UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    build_id        TEXT NOT NULL,
    filename        TEXT NOT NULL,
    checksum        TEXT NOT NULL,
    size            INTEGER NOT NULL,
    build_type      TEXT NOT NULL, -- 'debug', 'release-apk', 'release-aab'
    metadata        JSONB NOT NULL DEFAULT '{}',
    storage_path    TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_build_artifacts_project_build ON build_artifacts(project_id, build_id);
CREATE INDEX IF NOT EXISTS idx_build_artifacts_created_at ON build_artifacts(created_at DESC);