package project

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/google/uuid"
	"ideaven/apps/api/internal/httpx"
)

// BuildArtifact represents a stored build artifact.
type BuildArtifact struct {
	ID          uuid.UUID         `json:"id"`
	ProjectID   uuid.UUID         `json:"projectId"`
	BuildID     string            `json:"buildId"`
	Filename    string            `json:"filename"`
	Data        []byte            `json:"-"`
	Checksum    string            `json:"checksum"`
	Size        int               `json:"size"`
	BuildType   string            `json:"buildType"`
	Metadata    map[string]string `json:"metadata"`
	CreatedAt   time.Time         `json:"createdAt"`
	StoragePath string            `json:"-"`
}

// BuildArtifactStore manages build artifact storage.
type BuildArtifactStore struct {
	db        *sql.DB
	storePath string
}

// NewBuildArtifactStore creates a new artifact store.
func NewBuildArtifactStore(db *sql.DB, storePath string) *BuildArtifactStore {
	if storePath == "" {
		storePath = filepath.Join(os.TempDir(), "ideaven-build-artifacts")
	}
	os.MkdirAll(storePath, 0755)
	return &BuildArtifactStore{
		db:        db,
		storePath: storePath,
	}
}

// StoreArtifact stores a build artifact and returns the artifact ID.
func (s *BuildArtifactStore) StoreArtifact(ctx context.Context, ownerID, projectID, buildID string, data []byte, checksum, buildType string) (string, error) {
	// Verify project ownership
	_, err := s.verifyOwnership(ctx, ownerID, projectID)
	if err != nil {
		return "", err
	}

	artifactID := uuid.New()
	filename := fmt.Sprintf("%s-%s.%s", projectID, buildID, buildType)
	if buildType == "release-aab" {
		filename += ".aab"
	} else {
		filename += ".apk"
	}

	storagePath := filepath.Join(s.storePath, artifactID.String())
	if err := os.WriteFile(storagePath, data, 0644); err != nil {
		return "", fmt.Errorf("failed to write artifact: %w", err)
	}

	metadata := map[string]string{
		"buildType": buildType,
		"ownerID":   ownerID,
	}

	metadataJSON, _ := json.Marshal(metadata)

	_, err = s.db.ExecContext(ctx, `
		INSERT INTO build_artifacts (id, project_id, build_id, filename, checksum, size, build_type, metadata, storage_path, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		artifactID, projectID, buildID, filename, checksum, len(data), buildType, metadataJSON, storagePath, time.Now().UTC())
	if err != nil {
		os.Remove(storagePath)
		return "", fmt.Errorf("failed to store artifact metadata: %w", err)
	}

	return artifactID.String(), nil
}

// GetArtifact retrieves a build artifact.
func (s *BuildArtifactStore) GetArtifact(ctx context.Context, ownerID, projectID, buildID, artifactID string) (*BuildArtifact, error) {
	// Verify project ownership
	_, err := s.verifyOwnership(ctx, ownerID, projectID)
	if err != nil {
		return nil, err
	}

	artifactUUID, err := uuid.Parse(artifactID)
	if err != nil {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Invalid artifact ID")
	}

	projectUUID, err := uuid.Parse(projectID)
	if err != nil {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Invalid project ID")
	}

	var artifact BuildArtifact
	var metadataJSON []byte
	err = s.db.QueryRowContext(ctx, `
		SELECT id, project_id, build_id, filename, checksum, size, build_type, metadata, storage_path, created_at
		FROM build_artifacts
		WHERE id = $1 AND project_id = $2 AND build_id = $3`,
		artifactUUID, projectUUID, buildID).Scan(
		&artifact.ID, &artifact.ProjectID, &artifact.BuildID, &artifact.Filename,
		&artifact.Checksum, &artifact.Size, &artifact.BuildType, &metadataJSON,
		&artifact.StoragePath, &artifact.CreatedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, httpx.Errorf(http.StatusNotFound, httpx.CodeNotFound, "Artifact not found")
		}
		return nil, fmt.Errorf("failed to get artifact: %w", err)
	}

	json.Unmarshal(metadataJSON, &artifact.Metadata)

	// Read artifact data
	data, err := os.ReadFile(artifact.StoragePath)
	if err != nil {
		return nil, fmt.Errorf("failed to read artifact: %w", err)
	}
	artifact.Data = data

	return &artifact, nil
}

// ListArtifacts lists artifacts for a build.
func (s *BuildArtifactStore) ListArtifacts(ctx context.Context, ownerID, projectID, buildID string) ([]BuildArtifact, error) {
	_, err := s.verifyOwnership(ctx, ownerID, projectID)
	if err != nil {
		return nil, err
	}

	projectUUID, err := uuid.Parse(projectID)
	if err != nil {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Invalid project ID")
	}

	rows, err := s.db.QueryContext(ctx, `
		SELECT id, project_id, build_id, filename, checksum, size, build_type, metadata, storage_path, created_at
		FROM build_artifacts
		WHERE project_id = $1 AND build_id = $2
		ORDER BY created_at DESC`, projectUUID, buildID)
	if err != nil {
		return nil, fmt.Errorf("failed to list artifacts: %w", err)
	}
	defer rows.Close()

	var artifacts []BuildArtifact
	for rows.Next() {
		var artifact BuildArtifact
		var metadataJSON []byte
		if err := rows.Scan(&artifact.ID, &artifact.ProjectID, &artifact.BuildID, &artifact.Filename,
			&artifact.Checksum, &artifact.Size, &artifact.BuildType, &metadataJSON,
			&artifact.StoragePath, &artifact.CreatedAt); err != nil {
			return nil, fmt.Errorf("failed to scan artifact: %w", err)
		}
		json.Unmarshal(metadataJSON, &artifact.Metadata)
		artifacts = append(artifacts, artifact)
	}
	return artifacts, nil
}

// DeleteArtifact deletes a build artifact.
func (s *BuildArtifactStore) DeleteArtifact(ctx context.Context, ownerID, projectID, buildID, artifactID string) error {
	_, err := s.verifyOwnership(ctx, ownerID, projectID)
	if err != nil {
		return err
	}

	artifactUUID, err := uuid.Parse(artifactID)
	if err != nil {
		return httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Invalid artifact ID")
	}

	projectUUID, err := uuid.Parse(projectID)
	if err != nil {
		return httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Invalid project ID")
	}

	var storagePath string
	err = s.db.QueryRowContext(ctx, `
		SELECT storage_path FROM build_artifacts
		WHERE id = $1 AND project_id = $2 AND build_id = $3`,
		artifactUUID, projectUUID, buildID).Scan(&storagePath)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return httpx.Errorf(http.StatusNotFound, httpx.CodeNotFound, "Artifact not found")
		}
		return fmt.Errorf("failed to get artifact: %w", err)
	}

	_, err = s.db.ExecContext(ctx, `
		DELETE FROM build_artifacts
		WHERE id = $1 AND project_id = $2 AND build_id = $3`,
		artifactUUID, projectUUID, buildID)
	if err != nil {
		return fmt.Errorf("failed to delete artifact: %w", err)
	}

	os.Remove(storagePath)
	return nil
}

func (s *BuildArtifactStore) verifyOwnership(ctx context.Context, ownerID, projectID string) (*Project, error) {
	projectUUID, err := uuid.Parse(projectID)
	if err != nil {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Invalid project ID")
	}

	ownerUUID, err := uuid.Parse(ownerID)
	if err != nil {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Invalid owner ID")
	}

	var project Project
	err = s.db.QueryRowContext(ctx, `
		SELECT id, owner_id, name, slug, description, type, status, visibility, thumbnail, model, model_version, created_at, updated_at, last_opened_at
		FROM projects
		WHERE id = $1 AND owner_id = $2`, projectUUID, ownerUUID).Scan(
		&project.ID, &project.OwnerID, &project.Name, &project.Slug, &project.Description,
		&project.Type, &project.Status, &project.Visibility, &project.Thumbnail,
		&project.Model, &project.ModelVersion, &project.CreatedAt, &project.UpdatedAt, &project.LastOpenedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, httpx.Errorf(http.StatusNotFound, httpx.CodeNotFound, "Project not found")
		}
		return nil, fmt.Errorf("failed to verify ownership: %w", err)
	}
	return &project, nil
}

func randomString(n int) string {
	const letters = "abcdefghijklmnopqrstuvwxyz0123456789"
	b := make([]byte, n)
	for i := range b {
		b[i] = letters[time.Now().UnixNano()%int64(len(letters))]
		time.Sleep(time.Nanosecond)
	}
	return string(b)
}