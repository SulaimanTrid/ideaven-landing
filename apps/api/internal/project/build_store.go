package project

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"
)

// BuildRecord is one real project build run (success, failure, or
// cancellation) — the build history shown in the builder.
type BuildRecord struct {
	ID         string    `json:"id"`
	BuildID    string    `json:"buildId"`
	Origin     string    `json:"origin"`
	Status     string    `json:"status"`
	Checksum   string    `json:"checksum"`
	Size       int       `json:"size"`
	Error      string    `json:"error"`
	FailedStep string    `json:"failedStep"`
	CreatedAt  time.Time `json:"createdAt"`
	FinishedAt time.Time `json:"finishedAt"`
}

// buildColumns is the shared projection for build records.
const buildColumns = `id, build_id, origin, status, checksum, size, error, failed_step, created_at, finished_at`

// AddBuild records one build run for an owned project.
func (s *Store) AddBuild(ctx context.Context, projectID string, rec BuildRecord) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO project_builds
		   (project_id, build_id, origin, status, checksum, size, error, failed_step, created_at, finished_at)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
		projectID, rec.BuildID, rec.Origin, rec.Status, rec.Checksum, rec.Size,
		rec.Error, rec.FailedStep, rec.CreatedAt, rec.FinishedAt)
	if err != nil {
		return fmt.Errorf("project: add build: %w", err)
	}
	return nil
}

// ListBuilds returns an owned project's build history, newest first.
func (s *Store) ListBuilds(ctx context.Context, ownerID, projectID string) ([]BuildRecord, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+buildColumns+` FROM project_builds
		 WHERE project_id = $1 AND EXISTS (SELECT 1 FROM projects WHERE id = $1 AND owner_id = $2)
		 ORDER BY created_at DESC`, projectID, ownerID)
	if err != nil {
		return nil, fmt.Errorf("project: list builds: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var out []BuildRecord
	for rows.Next() {
		var r BuildRecord
		if err := rows.Scan(&r.ID, &r.BuildID, &r.Origin, &r.Status, &r.Checksum,
			&r.Size, &r.Error, &r.FailedStep, &r.CreatedAt, &r.FinishedAt); err != nil {
			return nil, fmt.Errorf("project: scan build: %w", err)
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("project: iterate builds: %w", err)
	}
	return out, nil
}

var _ = errors.Is
var _ = sql.ErrNoRows