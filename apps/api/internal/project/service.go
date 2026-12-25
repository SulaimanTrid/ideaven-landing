package project

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"ideaven/apps/api/internal/httpx"
)

// Project statuses.
const (
	StatusDraft     = "draft"
	StatusPublished = "published"
	StatusArchived  = "archived"
)

// Project visibilities.
const (
	VisibilityPrivate  = "private"
	VisibilityUnlisted = "unlisted"
	VisibilityPublic   = "public"
)

// Service holds the project business logic on top of the store.
// AssetRef is the project package's view of one stored asset (M30).
type AssetRef struct {
	ID   string
	Name string
	MIME string
	Size int
}

// AssetBytes is one asset's media payload with its identity.
type AssetBytes struct {
	Name string
	MIME string
	Data []byte
}

// AssetMediaSource (M30) is the narrow view of the asset store the project
// package needs; the concrete store is injected by the server wiring. The
// interface keeps project ↔ asset acyclic (the asset package adapts).
type AssetMediaSource interface {
	ProjectMediaList(ctx context.Context, projectID string) ([]AssetRef, error)
	ProjectMediaData(ctx context.Context, ownerID, id string) (AssetBytes, error)
}

type Service struct {
	store      *Store
	db         *sql.DB
	logger     *slog.Logger
	assetStore AssetMediaSource
	// assetMedia aliases the same source for package portability (6J).
	assetMedia AssetMediaSource
	// AssetInserter, when injected, stores new media during package import
	// and returns the new asset:<id> reference.
	AssetInserter func(ctx context.Context, ownerID, projectID, fileName string, data []byte) (newRef string, err error)
	// feature3DEnabled mirrors the API's IDEAVEN_3D_ENABLED developer-only
	// flag. Default false: the 3D Engine is "Coming Soon" and no new 3D
	// project can be created through any route.
	feature3DEnabled bool
}

// Set3DEnabled configures whether new 3D projects may be created. Existing
// 3D projects stay readable and editable either way.
func (s *Service) Set3DEnabled(enabled bool) {
	s.feature3DEnabled = enabled
}

// err3DUnavailable is the single refusal for every new-3D creation path.
func err3DUnavailable() *httpx.Error {
	return httpx.Errorf(http.StatusForbidden, "FEATURE_UNAVAILABLE",
		"The 3D Game Engine is coming soon and is not available for new projects yet.")
}

// SetAssetMediaSource injects the asset store (server wiring only).
func (s *Service) SetAssetMediaSource(source AssetMediaSource) {
	s.assetStore = source
	s.assetMedia = source
}

// AssetStore returns the injected asset store for export operations.
func (s *Service) AssetStore() AssetMediaSource {
	return s.assetStore
}

// NewService wires a Service.
func NewService(db *sql.DB, logger *slog.Logger) *Service {
	return &Service{store: NewStore(db), db: db, logger: logger}
}

// marshalModel encodes the canonical model document for storage.
func marshalModel(m *Model) ([]byte, error) {
	data, err := json.Marshal(m)
	if err != nil {
		return nil, fmt.Errorf("project: encode model: %w", err)
	}
	return data, nil
}

// CreateInput is the validated shape of a project creation request.
type CreateInput struct {
	Type        string
	Name        string
	Description string
	// Template optionally names a built-in template whose model becomes the
	// project's starting document; empty means the blank initial model.
	Template string
}

// Limits and allowed values for validation.
const (
	NameMaxLen        = 80
	DescriptionMaxLen = 280
	DefaultListLimit  = 50
	MaxListLimit      = 100
)

// Create validates the request and inserts a new project with its initial
// canonical model.
func (s *Service) Create(ctx context.Context, ownerID string, input CreateInput) (*Project, error) {
	input.Type = strings.TrimSpace(input.Type)
	name := strings.TrimSpace(input.Name)
	description := strings.TrimSpace(input.Description)

	if !typeVocabulary[input.Type] {
		return nil, field("type", errors.New("Choose a project type: app, game, website, backend, api, database, experience, extension, tool, or education."))
	}
	if input.Type == Type3D && !s.feature3DEnabled {
		return nil, err3DUnavailable()
	}
	if err := ValidateName(name); err != nil {
		return nil, field("name", err)
	}
	if len(description) > DescriptionMaxLen {
		return nil, field("description", fmt.Errorf("Keep the description under %d characters.", DescriptionMaxLen))
	}

	model := InitialModel(input.Type)
	if templateID := strings.TrimSpace(input.Template); templateID != "" {
		fromTemplate, err := TemplateModel(templateID, input.Type)
		if err != nil {
			return nil, field("template", errors.New("Choose one of the listed templates."))
		}
		model = fromTemplate
	}
	if err := ValidateModel(&model); err != nil {
		return nil, err
	}
	modelJSON, err := marshalModel(&model)
	if err != nil {
		return nil, err
	}

	slug, err := newSlug(name)
	if err != nil {
		return nil, err
	}

	created, err := s.store.Create(ctx, NewProject{
		OwnerID:     ownerID,
		Name:        name,
		Slug:        slug,
		Description: description,
		Type:        input.Type,
		Model:       modelJSON,
	})
	if errors.Is(err, ErrDuplicateSlug) {
		// The 6-char suffix collides with an existing slug of this owner;
		// one retry is statistically more than enough.
		slug, err = newSlug(name)
		if err != nil {
			return nil, err
		}
		created, err = s.store.Create(ctx, NewProject{
			OwnerID:     ownerID,
			Name:        name,
			Slug:        slug,
			Description: description,
			Type:        input.Type,
			Model:       modelJSON,
		})
	}
	if err != nil {
		return nil, fmt.Errorf("project: create: %w", err)
	}

	s.logger.Info("project created", "user_id", ownerID, "project_id", created.ID, "type", created.Type)
	return created, nil
}

// ListQuery is the parsed listing request.
type ListQuery struct {
	Query  string
	Status string // draft | published | archived | all (default: draft+published)
	Sort   string // updated | created | name | opened
	Limit  int
	Offset int
}

// List returns one page of the owner's library plus the total count.
func (s *Service) List(ctx context.Context, ownerID string, query ListQuery) ([]Project, int, error) {
	query.Query = strings.TrimSpace(query.Query)

	switch query.Status {
	case "", "draft", "published", "archived", "all", "active":
	default:
		return nil, 0, field("status", errors.New("Unknown status filter."))
	}
	switch query.Sort {
	case "", "updated", "created", "name", "opened":
	default:
		return nil, 0, field("sort", errors.New("Unknown sort option."))
	}
	if query.Limit <= 0 {
		query.Limit = DefaultListLimit
	}
	if query.Limit > MaxListLimit {
		query.Limit = MaxListLimit
	}
	if query.Offset < 0 {
		query.Offset = 0
	}

	statuses := map[string][]string{
		"":          {StatusDraft, StatusPublished},
		"active":    {StatusDraft, StatusPublished},
		"draft":     {StatusDraft},
		"published": {StatusPublished},
		"archived":  {StatusArchived},
		"all":       {StatusDraft, StatusPublished, StatusArchived},
	}[query.Status]

	projects, total, err := s.store.List(ctx, ListFilter{
		OwnerID:  ownerID,
		Query:    query.Query,
		Statuses: statuses,
		Sort:     query.Sort,
		Limit:    query.Limit,
		Offset:   query.Offset,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("project: list: %w", err)
	}
	return projects, total, nil
}

// Get returns one owned project. A missing project and someone else's project
// are indistinguishable to the caller.
func (s *Service) Get(ctx context.Context, ownerID, id string) (*Project, error) {
	if err := validateID(id); err != nil {
		return nil, err
	}
	found, err := s.store.FindForOwner(ctx, ownerID, id)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, notFound()
		}
		return nil, fmt.Errorf("project: get: %w", err)
	}
	return found, nil
}

// UpdateInput is a partial metadata edit; nil fields stay unchanged.
type UpdateInput struct {
	Name        *string
	Description *string
	Status      *string
	Visibility  *string
}

// Update rewrites mutable metadata of an owned project. Slugs are identities
// and deliberately never change on rename.
func (s *Service) Update(ctx context.Context, ownerID, id string, input UpdateInput) (*Project, error) {
	if err := validateID(id); err != nil {
		return nil, err
	}

	if input.Name != nil {
		name := strings.TrimSpace(*input.Name)
		if err := ValidateName(name); err != nil {
			return nil, field("name", err)
		}
		input.Name = &name
	}
	if input.Description != nil {
		description := strings.TrimSpace(*input.Description)
		if len(description) > DescriptionMaxLen {
			return nil, field("description", fmt.Errorf("Keep the description under %d characters.", DescriptionMaxLen))
		}
		input.Description = &description
	}
	if input.Status != nil {
		switch *input.Status {
		case StatusDraft, StatusPublished, StatusArchived:
		default:
			return nil, field("status", errors.New("Unknown project status."))
		}
	}
	if input.Visibility != nil {
		switch *input.Visibility {
		case VisibilityPrivate, VisibilityUnlisted, VisibilityPublic:
		default:
			return nil, field("visibility", errors.New("Unknown project visibility."))
		}
	}
	if input.Name == nil && input.Description == nil && input.Status == nil && input.Visibility == nil {
		return nil, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, "Nothing to update.")
	}

	updated, err := s.store.UpdateMeta(ctx, ownerID, id, MetaUpdate{
		Name:        input.Name,
		Description: input.Description,
		Status:      input.Status,
		Visibility:  input.Visibility,
	})
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, notFound()
		}
		return nil, fmt.Errorf("project: update: %w", err)
	}
	s.logger.Info("project updated", "user_id", ownerID, "project_id", updated.ID)
	return updated, nil
}

// Duplicate copies an owned project under a fresh identity. The copy starts
// as a private draft; attribution for remixes of *other* users' projects is
// a separate future mechanism — this is the same-owner copy path.
func (s *Service) Duplicate(ctx context.Context, ownerID, id string) (*Project, error) {
	if err := validateID(id); err != nil {
		return nil, err
	}
	source, err := s.store.FindForOwner(ctx, ownerID, id)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, notFound()
		}
		return nil, fmt.Errorf("project: duplicate: find: %w", err)
	}

	if source.Type == Type3D && !s.feature3DEnabled {
		return nil, err3DUnavailable()
	}

	name := source.Name + " (Copy)"
	if len(name) > NameMaxLen {
		name = strings.TrimSpace(name[:NameMaxLen-1]) + "…"
	}

	slug, err := newSlug(name)
	if err != nil {
		return nil, err
	}

	created, err := s.store.Create(ctx, NewProject{
		OwnerID:     ownerID,
		Name:        name,
		Slug:        slug,
		Description: source.Description,
		Type:        source.Type,
		Model:       source.Model,
	})
	if errors.Is(err, ErrDuplicateSlug) {
		slug, err = newSlug(name)
		if err != nil {
			return nil, err
		}
		created, err = s.store.Create(ctx, NewProject{
			OwnerID:     ownerID,
			Name:        name,
			Slug:        slug,
			Description: source.Description,
			Type:        source.Type,
			Model:       source.Model,
		})
	}
	if err != nil {
		return nil, fmt.Errorf("project: duplicate: create: %w", err)
	}

	s.logger.Info("project duplicated", "user_id", ownerID, "project_id", created.ID, "source_id", source.ID)
	return created, nil
}

// Open marks the project as just opened and returns the fresh row.
func (s *Service) Open(ctx context.Context, ownerID, id string) (*Project, error) {
	found, err := s.Get(ctx, ownerID, id)
	if err != nil {
		return nil, err
	}
	if err := s.store.TouchOpened(ctx, ownerID, found.ID); err != nil {
		return nil, fmt.Errorf("project: open: %w", err)
	}
	return s.Get(ctx, ownerID, id)
}

// UpdateModel replaces the canonical model document after validating it
// against the schema and the project's own type. This is the single write
// path for every editor surface — design, blocks, code, and AI mutations all
// land here, so no surface can fork the source of truth.
// Optimistic concurrency: the incoming model's Revision must match the stored
// revision; otherwise 409 Conflict is returned with the server revision.
func (s *Service) UpdateModel(ctx context.Context, ownerID, id string, model *Model, origin string) (*Project, error) {
	if err := validateID(id); err != nil {
		return nil, err
	}
	switch origin {
	case "", "edit", "ai":
	default:
		return nil, field("origin", fmt.Errorf("Unknown save origin %q.", origin))
	}

	found, err := s.store.FindForOwner(ctx, ownerID, id)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, notFound()
		}
		return nil, fmt.Errorf("project: update model: find: %w", err)
	}

	// Parse the stored model to check revision
	var storedModel Model
	if err := json.Unmarshal(found.Model, &storedModel); err != nil {
		return nil, fmt.Errorf("project: update model: decode stored: %w", err)
	}

	// Optimistic concurrency check
	if model.Revision != storedModel.Revision {
		return nil, httpx.Errorf(http.StatusConflict, httpx.CodeConflict,
			"The project model has been modified by another session. Please reload and try again.").
			WithDetails(
				httpx.FieldError{Field: "revision", Message: fmt.Sprintf("Expected revision %d, got %d", storedModel.Revision, model.Revision)},
				httpx.FieldError{Field: "serverRevision", Message: fmt.Sprintf("%d", storedModel.Revision)},
			)
	}

	StripModelSecrets(model)
	if err := ValidateModel(model); err != nil {
		return nil, err
	}
	if model.Type != found.Type {
		return nil, field("model", fmt.Errorf("The model type %q does not match this project's type %q.", model.Type, found.Type))
	}

	// Increment revision for the new version
	model.Revision = storedModel.Revision + 1

	modelJSON, err := marshalModel(model)
	if err != nil {
		return nil, err
	}

	updated, err := s.store.UpdateModel(ctx, ownerID, id, modelJSON)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, notFound()
		}
		return nil, fmt.Errorf("project: update model: %w", err)
	}
	if origin == "" {
		origin = "edit"
	}
	s.recordVersion(ctx, updated.ID, modelJSON, origin)
	s.logger.Info("project model saved", "user_id", ownerID, "project_id", updated.ID, "revision", model.Revision)
	return updated, nil
}

// Delete permanently removes an owned project.
func (s *Service) Delete(ctx context.Context, ownerID, id string) error {
	if err := validateID(id); err != nil {
		return err
	}
	if err := s.store.Delete(ctx, ownerID, id); err != nil {
		if errors.Is(err, ErrNotFound) {
			return notFound()
		}
		return fmt.Errorf("project: delete: %w", err)
	}
	s.logger.Info("project deleted", "user_id", ownerID, "project_id", id)
	return nil
}

// MigrateWorkspace migrates legacy Blockly workspace to canonical IR logic.
// It loads the stored Blockly workspace (if any), converts it to canonical
// logic for the start screen, and updates the model. Safe to call multiple
// times — if the model already has logic, it does nothing.
func (s *Service) MigrateWorkspace(ctx context.Context, ownerID, id string) (int, error) {
	if err := validateID(id); err != nil {
		return 0, err
	}

	found, err := s.store.FindForOwner(ctx, ownerID, id)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return 0, notFound()
		}
		return 0, fmt.Errorf("project: migrate workspace: find: %w", err)
	}

	// Check if model already has logic (already migrated)
	var model Model
	if err := json.Unmarshal(found.Model, &model); err != nil {
		return 0, fmt.Errorf("project: migrate workspace: decode model: %w", err)
	}

	// Check if any screen has logic
	hasLogic := false
	for _, screen := range model.Screens {
		if screen.Logic != nil && len(screen.Logic.Handlers) > 0 {
			hasLogic = true
			break
		}
	}
	if hasLogic {
		return model.Revision, nil // Already migrated
	}

	// Get legacy workspace
	workspace, err := s.store.GetLegacyWorkspace(ctx, ownerID, id)
	if err != nil {
		return 0, fmt.Errorf("project: migrate workspace: get legacy: %w", err)
	}
	if len(workspace) == 0 {
		return model.Revision, nil // No legacy workspace to migrate
	}

	// Convert Blockly workspace to canonical logic for ALL screens
	screenLogic, diagnostics := convertBlocklyWorkspaceToScreenLogic(workspace, model)
	if len(diagnostics) > 0 {
		// Log diagnostics but don't fail - migration is best effort
		s.logger.Info("workspace migration diagnostics", "project_id", id, "diagnostics", diagnostics)
	}

	// Update model with migrated logic for each screen
	migratedScreenCount := 0
	for i := range model.Screens {
		screenID := model.Screens[i].ID
		if logic, ok := screenLogic[screenID]; ok && (len(logic.Handlers) > 0 || len(logic.Parked) > 0) {
			model.Screens[i].Logic = logic
			migratedScreenCount++
		}
	}

	s.logger.Info("project workspace migrated", "user_id", ownerID, "project_id", id, "revision", model.Revision, "migrated_screens", migratedScreenCount)

	model.Revision++

	modelJSON, err := json.Marshal(model)
	if err != nil {
		return 0, fmt.Errorf("project: migrate workspace: marshal: %w", err)
	}

	// Use a transaction to ensure atomicity of model update and version recording
	err = s.store.WithTx(ctx, func(tx *sql.Tx) error {
		// Update model
		row := tx.QueryRowContext(ctx, `
			UPDATE projects SET model = $3, updated_at = now()
			WHERE id = $2 AND owner_id = $1
			RETURNING `+columns, ownerID, id, modelJSON)

		updated, err := scanProject(row)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrNotFound
			}
			return fmt.Errorf("project: migrate workspace: update model: %w", err)
		}

		// Record version
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO project_versions (project_id, model, size, origin)
			VALUES ($1, $2, $3, $4)`, updated.ID, modelJSON, len(modelJSON), "migration"); err != nil {
			return fmt.Errorf("project: migrate workspace: insert version: %w", err)
		}

		s.logger.Info("project workspace migrated", "user_id", ownerID, "project_id", id, "revision", model.Revision, "migrated_screens", migratedScreenCount)
		return nil
	})
	if err != nil {
		return 0, err
	}

	return model.Revision, nil
}

func convertBlocklyWorkspaceToLogic(workspace []byte, model Model, screenID string) (*Logic, []ConversionDiagnostic) {
	var ws BlocklyWorkspace
	if err := json.Unmarshal(workspace, &ws); err != nil {
		return &Logic{Handlers: []EventHandler{}, Parked: [][]Block{}},
			[]ConversionDiagnostic{{Severity: "error", Code: "INVALID_WORKSPACE", Message: "Failed to parse Blockly workspace JSON: " + err.Error()}}
	}
	if ws.Blocks == nil {
		return &Logic{Handlers: []EventHandler{}, Parked: [][]Block{}},
			[]ConversionDiagnostic{{Severity: "error", Code: "INVALID_WORKSPACE", Message: "Blockly workspace has no blocks section"}}
	}

	diagnostics := []ConversionDiagnostic{}
	unsupportedBlocks := []struct {
		BlocklyBlockID string
		Type           string
		Reason         string
	}{}

	// Collect top-level event blocks
	var topLevelBlocks []BlocklyBlockData
	for _, block := range ws.Blocks {
		if block != nil && isBlocklyEventBlockType(block.Type) {
			topLevelBlocks = append(topLevelBlocks, *block)
		}
	}

	// Convert event handlers
	handlers := []EventHandler{}
	for _, topBlock := range topLevelBlocks {
		handler := convertEventBlockToHandler(topBlock, ws.Blocks, &diagnostics, &unsupportedBlocks)
		if handler != nil {
			handlers = append(handlers, *handler)
		}
	}

	// Convert parked (orphan) blocks
	parked := [][]Block{}
	for _, block := range ws.Blocks {
		if block == nil {
			continue
		}
		isEventHandler := isBlocklyEventBlockType(block.Type)
		hasParent := false
		for _, b := range ws.Blocks {
			if b != nil && b.Next != nil && b.Next.Block != nil && b.Next.Block.ID == block.ID {
				hasParent = true
				break
			}
		}
		if !isEventHandler && !hasParent {
			run := convertStatementChainToIR(block, ws.Blocks, &diagnostics, &unsupportedBlocks)
			if len(run) > 0 {
				parked = append(parked, run)
			}
		}
	}

	// Collect positions
	positions := map[string]Position{}
	for _, block := range ws.Blocks {
		if block != nil && block.X != 0 && block.Y != 0 {
			if _, ok := blocklyToCanonical[block.Type]; ok {
				positions[block.ID] = Position{X: block.X, Y: block.Y}
			}
		}
	}

	// Add diagnostics for unsupported blocks
	for _, ub := range unsupportedBlocks {
		diagnostics = append(diagnostics, ConversionDiagnostic{
			Severity: "warning",
			Code:     "UNSUPPORTED_BLOCK",
			Message:  fmt.Sprintf("Unsupported Blockly block type: %s", ub.Type),
			BlockID:  ub.BlocklyBlockID,
		})
	}

	return &Logic{
		Handlers:  handlers,
		Parked:    parked,
		Positions: positions,
	}, diagnostics
}

// convertBlocklyWorkspaceToScreenLogic converts a legacy Blockly workspace to
// canonical logic for ALL screens in the project, distributing handlers and
// parked blocks based on component references.
func convertBlocklyWorkspaceToScreenLogic(workspace []byte, model Model) (map[string]*Logic, []ConversionDiagnostic) {
	var ws BlocklyWorkspace
	if err := json.Unmarshal(workspace, &ws); err != nil {
		return nil, []ConversionDiagnostic{{Severity: "error", Code: "INVALID_WORKSPACE", Message: "Failed to parse Blockly workspace JSON: " + err.Error()}}
	}
	if ws.Blocks == nil {
		return nil, []ConversionDiagnostic{{Severity: "error", Code: "INVALID_WORKSPACE", Message: "Blockly workspace has no blocks section"}}
	}

	diagnostics := []ConversionDiagnostic{}
	unsupportedBlocks := []struct {
		BlocklyBlockID string
		Type           string
		Reason         string
	}{}

	// Build componentId -> screenId map from the model
	componentToScreen := make(map[string]string)
	for _, screen := range model.Screens {
		collectComponentIDs(screen.Components, componentToScreen, screen.ID)
	}

	// Initialize logic for each screen
	screenLogic := make(map[string]*Logic)
	for _, screen := range model.Screens {
		screenLogic[screen.ID] = &Logic{
			Handlers:  []EventHandler{},
			Parked:    [][]Block{},
			Positions: map[string]Position{},
		}
	}

	// Collect top-level event blocks
	var topLevelBlocks []BlocklyBlockData
	for _, block := range ws.Blocks {
		if block != nil && isBlocklyEventBlockType(block.Type) {
			topLevelBlocks = append(topLevelBlocks, *block)
		}
	}

	// Convert event handlers and distribute to screens
	for _, topBlock := range topLevelBlocks {
		handler := convertEventBlockToHandler(topBlock, ws.Blocks, &diagnostics, &unsupportedBlocks)
		if handler == nil {
			continue
		}

		// Determine target screen
		targetScreenID := model.Navigation.StartScreenID // default to start screen
		if handler.ComponentID != nil {
			if screenID, ok := componentToScreen[*handler.ComponentID]; ok {
				targetScreenID = screenID
			}
		}

		// Add handler to target screen
		if logic, ok := screenLogic[targetScreenID]; ok {
			logic.Handlers = append(logic.Handlers, *handler)
		}
	}

	// Convert parked (orphan) blocks and distribute to screens
	for _, block := range ws.Blocks {
		if block == nil {
			continue
		}
		isEventHandler := isBlocklyEventBlockType(block.Type)
		hasParent := false
		for _, b := range ws.Blocks {
			if b != nil && b.Next != nil && b.Next.Block != nil && b.Next.Block.ID == block.ID {
				hasParent = true
				break
			}
		}
		if !isEventHandler && !hasParent {
			run := convertStatementChainToIR(block, ws.Blocks, &diagnostics, &unsupportedBlocks)
			if len(run) > 0 {
				// Determine target screen for parked run based on first component reference
				targetScreenID := model.Navigation.StartScreenID
				if screenID := findScreenForBlockChain(run, componentToScreen); screenID != "" {
					targetScreenID = screenID
				}
				if logic, ok := screenLogic[targetScreenID]; ok {
					logic.Parked = append(logic.Parked, run)
				}
			}
		}
	}

	// Collect positions for all screens
	for _, block := range ws.Blocks {
		if block != nil && block.X != 0 && block.Y != 0 {
			if _, ok := blocklyToCanonical[block.Type]; ok {
				// Assign position to all screens (positions are keyed by block ID)
				for _, logic := range screenLogic {
					logic.Positions[block.ID] = Position{X: block.X, Y: block.Y}
				}
			}
		}
	}

	// Add diagnostics for unsupported blocks
	for _, ub := range unsupportedBlocks {
		diagnostics = append(diagnostics, ConversionDiagnostic{
			Severity: "warning",
			Code:     "UNSUPPORTED_BLOCK",
			Message:  fmt.Sprintf("Unsupported Blockly block type: %s", ub.Type),
			BlockID:  ub.BlocklyBlockID,
		})
	}

	return screenLogic, diagnostics
}

// collectComponentIDs recursively collects all component IDs from a screen's component tree
func collectComponentIDs(components []Component, componentToScreen map[string]string, screenID string) {
	for _, comp := range components {
		componentToScreen[comp.ID] = screenID
		if len(comp.Children) > 0 {
			collectComponentIDs(comp.Children, componentToScreen, screenID)
		}
	}
}

// findScreenForBlockChain finds the screen ID for a block chain by looking for component references
func findScreenForBlockChain(blocks []Block, componentToScreen map[string]string) string {
	for _, block := range blocks {
		if screenID := findScreenForBlock(block, componentToScreen); screenID != "" {
			return screenID
		}
	}
	return ""
}

// findScreenForBlock recursively searches a block and its children for component references
func findScreenForBlock(block Block, componentToScreen map[string]string) string {
	// Check inputs for componentId
	if compID, ok := block.Inputs["componentId"].(string); ok && compID != "" {
		if screenID, ok := componentToScreen[compID]; ok {
			return screenID
		}
	}
	// Check slots
	for _, slot := range block.Slots {
		if slot != nil {
			if screenID := findScreenForBlock(*slot, componentToScreen); screenID != "" {
				return screenID
			}
		}
	}
	// Check children
	for _, child := range block.Children {
		if screenID := findScreenForBlock(child, componentToScreen); screenID != "" {
			return screenID
		}
	}
	// Check elseChildren
	for _, child := range block.ElseChildren {
		if screenID := findScreenForBlock(child, componentToScreen); screenID != "" {
			return screenID
		}
	}
	return ""
}

// Blockly workspace data structures matching the TypeScript definitions
type BlocklyWorkspace struct {
	Blocks    map[string]*BlocklyBlockData `json:"blocks"`
	Variables []BlocklyVariable            `json:"variables,omitempty"`
	Version   int                          `json:"version,omitempty"`
}

type BlocklyBlockData struct {
	Type       string                       `json:"type"`
	ID         string                       `json:"id"`
	Fields     map[string]any               `json:"fields,omitempty"`
	Inputs     map[string]*BlocklyInputData `json:"inputs,omitempty"`
	Next       *BlocklyNextData             `json:"next,omitempty"`
	X          float64                      `json:"x,omitempty"`
	Y          float64                      `json:"y,omitempty"`
	Collapsed  bool                         `json:"collapsed,omitempty"`
	Mutation   map[string]any               `json:"mutation,omitempty"`
	ExtraState map[string]any               `json:"extraState,omitempty"`
}

type BlocklyInputData struct {
	Block  *BlocklyBlockData `json:"block,omitempty"`
	Shadow *BlocklyBlockData `json:"shadow,omitempty"`
}

type BlocklyNextData struct {
	Block *BlocklyBlockData `json:"block"`
}

type BlocklyVariable struct {
	Name string `json:"name"`
	Type string `json:"type,omitempty"`
	ID   string `json:"id"`
}

// Blockly to Canonical type mapping (mirrors BLOCKLY_TO_CANONICAL in blockly-adapter.ts)
var blocklyToCanonical = map[string]struct {
	CanonicalType string
	Kind          string // "statement" | "expression"
}{
	"ideaven_on_start":            {"on-start", "statement"},
	"ideaven_on_click":            {"on-click", "statement"},
	"ideaven_on_key":              {"on-key", "statement"},
	"ideaven_on_event":            {"on-event", "statement"},
	"ideaven_set_text":            {"set-property", "statement"},
	"ideaven_navigate":            {"navigate", "statement"},
	"ideaven_change_score":        {"change-variable", "statement"},
	"ideaven_set_score":           {"set-variable", "statement"},
	"ideaven_get_score":           {"get-variable", "expression"},
	"ideaven_set_position":        {"set-property", "statement"},
	"ideaven_set_visible":         {"set-property", "statement"},
	"ideaven_set_rotation":        {"set-property", "statement"},
	"ideaven_set_size":            {"set-property", "statement"},
	"ideaven_set_color":           {"set-property", "statement"},
	"ideaven_move":                {"move", "statement"},
	"ideaven_set_position3":       {"set-property", "statement"},
	"ideaven_set_rotation3":       {"set-property", "statement"},
	"ideaven_set_scale3":          {"set-property", "statement"},
	"ideaven_move3":               {"move3d", "statement"},
	"ideaven_set_visible3":        {"set-property", "statement"},
	"ideaven_set_color3":          {"set-property", "statement"},
	"ideaven_set_camera_position": {"camera-set-position", "statement"},
	"ideaven_set_camera_fov":      {"camera-set-fov", "statement"},
	"ideaven_set_light_intensity": {"set-property", "statement"},
	"ideaven_set_light_color":     {"set-property", "statement"},
	"ideaven_set_light_enabled":   {"set-property", "statement"},
	"ideaven_set_var":             {"set-variable", "statement"},
	"ideaven_get_var":             {"get-variable", "expression"},
	"ideaven_tinydb_store":        {"tinydb-store", "statement"},
	"ideaven_tinydb_delete":       {"tinydb-delete", "statement"},
	"ideaven_tinydb_clear":        {"tinydb-clear", "statement"},
	"ideaven_web_get":             {"web-get", "statement"},
	"ideaven_web_post":            {"web-post", "statement"},
	"ideaven_player_command":      {"player-command", "statement"},
	"ideaven_player_volume":       {"player-volume", "statement"},
	"ideaven_file_download":       {"file-download", "statement"},
	"ideaven_file_read":           {"file-read-text", "statement"},
	"ideaven_clouddb_store":       {"clouddb-store", "statement"},
	"ideaven_clouddb_get":         {"clouddb-get", "statement"},
	"ideaven_clouddb_delete":      {"clouddb-delete", "statement"},
	"ideaven_clouddb_has":         {"clouddb-has", "statement"},
	"ideaven_clouddb_subscribe":   {"clouddb-subscribe", "statement"},
	"ideaven_clouddb_unsubscribe": {"clouddb-unsubscribe", "statement"},
	"ideaven_webdb_read":          {"webdb-read", "statement"},
	"ideaven_webdb_write":         {"webdb-write", "statement"},
	"ideaven_bt_request":          {"bt-request", "statement"},
	"ideaven_bt_connect":          {"bt-connect", "statement"},
	"ideaven_bt_disconnect":       {"bt-disconnect", "statement"},
	"ideaven_bt_read":             {"bt-read", "statement"},
	"ideaven_bt_write":            {"bt-write", "statement"},
	"ideaven_bt_subscribe":        {"bt-subscribe", "statement"},
	"ideaven_bt_unsubscribe":      {"bt-unsubscribe", "statement"},
	"ideaven_bt_server_start":     {"bt-server-start", "statement"},
	"ideaven_apply_force3":        {"apply-force3d", "statement"},
	"ideaven_apply_impulse3":      {"apply-impulse3d", "statement"},
	"ideaven_set_velocity3":       {"set-velocity3d", "statement"},
	"ideaven_set_mass3":           {"set-mass3d", "statement"},
	"ideaven_set_friction3":       {"set-friction3d", "statement"},
	"ideaven_set_restitution3":    {"set-restitution3d", "statement"},
	"ideaven_set_gravity3":        {"set-gravity3d", "statement"},
	"controls_if":                 {"if", "statement"},
}

// Field/Input mapping for Blockly blocks (mirrors BLOCKLY_FIELD_MAP in blockly-adapter.ts)
var blocklyFieldMap = map[string]map[string]struct {
	Field string
	Input string
}{
	"ideaven_set_text": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_position": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_visible": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_rotation": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_size": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_color": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_position3": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_rotation3": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_scale3": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_visible3": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_color3": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_light_intensity": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_light_color": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_light_enabled": {
		"componentId": {Field: "COMPONENT"},
		"property":    {Field: "PROPERTY"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_camera_position": {
		"componentId": {Field: "COMPONENT"},
	},
	"ideaven_set_camera_fov": {
		"componentId": {Field: "COMPONENT"},
	},
	"ideaven_player_command": {
		"componentId": {Field: "COMPONENT"},
	},
	"ideaven_player_volume": {
		"componentId": {Field: "COMPONENT"},
	},
	"ideaven_navigate": {
		"screenId": {Field: "SCREEN"},
	},
	"ideaven_set_score": {
		"name":  {Field: "VAR"},
		"value": {Input: "VALUE"},
	},
	"ideaven_change_score": {
		"name":   {Field: "VAR"},
		"amount": {Input: "VALUE"},
	},
	"ideaven_get_score": {
		"name": {Field: "VAR"},
	},
	"ideaven_set_var": {
		"name":  {Field: "VAR"},
		"value": {Input: "VALUE"},
	},
	"ideaven_get_var": {
		"name": {Field: "VAR"},
	},
	"controls_if": {
		"condition": {Input: "IF0"},
		"then":      {Input: "DO0"},
		"else":      {Input: "ELSE"},
	},
	"ideaven_apply_force3": {
		"componentId": {Field: "COMPONENT"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_apply_impulse3": {
		"componentId": {Field: "COMPONENT"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_velocity3": {
		"componentId": {Field: "COMPONENT"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_mass3": {
		"componentId": {Field: "COMPONENT"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_friction3": {
		"componentId": {Field: "COMPONENT"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_restitution3": {
		"componentId": {Field: "COMPONENT"},
		"value":       {Input: "VALUE"},
	},
	"ideaven_set_gravity3": {
		"value": {Input: "VALUE"},
	},
	"ideaven_tinydb_store": {
		"key":   {Input: "key"},
		"value": {Input: "value"},
	},
	"ideaven_tinydb_delete": {
		"key": {Input: "key"},
	},
	"ideaven_tinydb_clear": {},
	"ideaven_web_get": {
		"url":     {Input: "url"},
		"headers": {Input: "headers"},
		"method":  {Input: "method"},
	},
	"ideaven_web_post": {
		"url":     {Input: "url"},
		"headers": {Input: "headers"},
		"body":    {Input: "body"},
	},
	"ideaven_file_download": {
		"url":      {Input: "url"},
		"filename": {Input: "filename"},
	},
	"ideaven_file_read": {
		"url": {Input: "url"},
	},
	"ideaven_clouddb_store": {
		"key":   {Input: "key"},
		"value": {Input: "value"},
	},
	"ideaven_clouddb_get": {
		"key": {Input: "key"},
	},
	"ideaven_clouddb_delete": {
		"key": {Input: "key"},
	},
	"ideaven_clouddb_has": {
		"key": {Input: "key"},
	},
	"ideaven_clouddb_subscribe": {
		"key": {Input: "key"},
	},
	"ideaven_clouddb_unsubscribe": {
		"key": {Input: "key"},
	},
	"ideaven_webdb_read": {
		"query": {Input: "query"},
	},
	"ideaven_webdb_write": {
		"query": {Input: "query"},
	},
	"ideaven_bt_request": {
		"device":         {Input: "device"},
		"service":        {Input: "service"},
		"characteristic": {Input: "characteristic"},
	},
	"ideaven_bt_connect": {
		"device": {Input: "device"},
	},
	"ideaven_bt_disconnect": {
		"device": {Input: "device"},
	},
	"ideaven_bt_read": {
		"device":         {Input: "device"},
		"service":        {Input: "service"},
		"characteristic": {Input: "characteristic"},
	},
	"ideaven_bt_write": {
		"device":         {Input: "device"},
		"service":        {Input: "service"},
		"characteristic": {Input: "characteristic"},
		"value":          {Input: "value"},
	},
	"ideaven_bt_subscribe": {
		"device":         {Input: "device"},
		"service":        {Input: "service"},
		"characteristic": {Input: "characteristic"},
	},
	"ideaven_bt_unsubscribe": {
		"device":         {Input: "device"},
		"service":        {Input: "service"},
		"characteristic": {Input: "characteristic"},
	},
	"ideaven_bt_server_start": {
		"service": {Input: "service"},
	},
}

// isBlocklyEventBlockType reports whether a Blockly block type is a top-level
// event handler block.
func isBlocklyEventBlockType(blockType string) bool {
	switch blockType {
	case "ideaven_on_start", "ideaven_on_click", "ideaven_on_key", "ideaven_on_event":
		return true
	default:
		return false
	}
}

func convertEventBlockToHandler(eventBlock BlocklyBlockData, allBlocks map[string]*BlocklyBlockData, diagnostics *[]ConversionDiagnostic, unsupportedBlocks *[]struct{ BlocklyBlockID, Type, Reason string }) *EventHandler {
	var componentID *string
	var event string

	switch eventBlock.Type {
	case "ideaven_on_start":
		event = "initialize"
	case "ideaven_on_click":
		comp := extractFieldValue(eventBlock.Fields, "COMPONENT")
		if comp != "" {
			componentID = &comp
		}
		event = "click"
	case "ideaven_on_key":
		key := extractFieldValue(eventBlock.Fields, "KEY")
		event = "key-" + key
	case "ideaven_on_event":
		event = strings.TrimSpace(extractFieldValue(eventBlock.Fields, "EVENT"))
		if event == "" {
			return nil
		}
		comp := strings.TrimSpace(extractFieldValue(eventBlock.Fields, "COMPONENT"))
		if comp != "" && event != "initialize" {
			componentID = &comp
		}
	default:
		return nil
	}

	body := []Block{}
	current := eventBlock.Next
	for current != nil && current.Block != nil {
		blockIR := convertBlocklyBlockToIR(current.Block, allBlocks, diagnostics, unsupportedBlocks)
		if blockIR != nil {
			body = append(body, *blockIR)
		}
		current = current.Block.Next
	}

	if len(body) == 0 && len(*unsupportedBlocks) > 0 {
		// Add diagnostic for unsupported blocks in handler
		*diagnostics = append(*diagnostics, ConversionDiagnostic{
			Severity: "warning",
			Code:     "UNSUPPORTED_BLOCKS_IN_HANDLER",
			Message:  fmt.Sprintf("%d unsupported block(s) in handler %s", len(*unsupportedBlocks), event),
		})
	}

	return &EventHandler{
		ID:          generateHandlerID(),
		ComponentID: componentID,
		Event:       event,
		Body:        body,
	}
}

func convertStatementChainToIR(startBlock *BlocklyBlockData, allBlocks map[string]*BlocklyBlockData, diagnostics *[]ConversionDiagnostic, unsupportedBlocks *[]struct{ BlocklyBlockID, Type, Reason string }) []Block {
	result := []Block{}
	current := startBlock
	for current != nil {
		blockIR := convertBlocklyBlockToIR(current, allBlocks, diagnostics, unsupportedBlocks)
		if blockIR != nil {
			result = append(result, *blockIR)
		}
		if current.Next != nil {
			current = current.Next.Block
		} else {
			current = nil
		}
	}
	return result
}

func convertBlocklyBlockToIR(blocklyBlock *BlocklyBlockData, allBlocks map[string]*BlocklyBlockData, diagnostics *[]ConversionDiagnostic, unsupportedBlocks *[]struct{ BlocklyBlockID, Type, Reason string }) *Block {
	mapping, ok := blocklyToCanonical[blocklyBlock.Type]
	if !ok {
		*unsupportedBlocks = append(*unsupportedBlocks, struct{ BlocklyBlockID, Type, Reason string }{blocklyBlock.ID, blocklyBlock.Type, "No canonical mapping for Blockly block type"})
		return nil
	}

	canonicalType := mapping.CanonicalType
	canonicalKind := mapping.Kind

	inputs := map[string]any{}
	slots := map[string]*Block{}

	fieldMap := blocklyFieldMap[blocklyBlock.Type]

	// Handle inputs from field map
	if fieldMap != nil {
		for canonicalKey, mapping := range fieldMap {
			if mapping.Field != "" {
				val := extractFieldValue(blocklyBlock.Fields, mapping.Field)
				if val != "" {
					inputs[canonicalKey] = val
				}
			}
			if mapping.Input != "" {
				inputData := blocklyBlock.Inputs[mapping.Input]
				if inputData != nil {
					slotBlock := extractInputValue(inputData, allBlocks, diagnostics, unsupportedBlocks)
					if slotBlock != nil {
						// If the extracted block is a literal (string/number/boolean), treat it as a scalar input
						if slotBlock.Type == "text" || slotBlock.Type == "number" || slotBlock.Type == "boolean" {
							if val, ok := slotBlock.Inputs["value"].(string); ok {
								inputs[canonicalKey] = val
							}
						} else {
							slots[canonicalKey] = slotBlock
						}
					}
				}
			}
		}
	}

	// Handle children (next chain)
	children := []Block{}
	current := blocklyBlock.Next
	for current != nil && current.Block != nil {
		childIR := convertBlocklyBlockToIR(current.Block, allBlocks, diagnostics, unsupportedBlocks)
		if childIR != nil {
			children = append(children, *childIR)
		}
		current = current.Block.Next
	}

	// Handle if/else special case
	var elseChildren []Block
	if blocklyBlock.Type == "controls_if" {
		// Condition
		if condInput := blocklyBlock.Inputs["IF0"]; condInput != nil {
			condBlock := extractInputValue(condInput, allBlocks, diagnostics, unsupportedBlocks)
			if condBlock != nil {
				slots["condition"] = condBlock
			}
		}
		// Then branch (DO0)
		if thenInput := blocklyBlock.Inputs["DO0"]; thenInput != nil {
			thenBlock := thenInput.Block
			if thenBlock == nil {
				thenBlock = thenInput.Shadow
			}
			for thenBlock != nil {
				childIR := convertBlocklyBlockToIR(thenBlock, allBlocks, diagnostics, unsupportedBlocks)
				if childIR != nil {
					children = append(children, *childIR)
				}
				if thenBlock.Next != nil {
					thenBlock = thenBlock.Next.Block
				} else {
					thenBlock = nil
				}
			}
		}
		// Else branch (ELSE)
		if elseInput := blocklyBlock.Inputs["ELSE"]; elseInput != nil {
			elseBlock := elseInput.Block
			if elseBlock == nil {
				elseBlock = elseInput.Shadow
			}
			for elseBlock != nil {
				childIR := convertBlocklyBlockToIR(elseBlock, allBlocks, diagnostics, unsupportedBlocks)
				if childIR != nil {
					elseChildren = append(elseChildren, *childIR)
				}
				if elseBlock.Next != nil {
					elseBlock = elseBlock.Next.Block
				} else {
					elseBlock = nil
				}
			}
		}
	}

	return &Block{
		ID:           blocklyBlock.ID,
		Kind:         canonicalKind,
		Type:         canonicalType,
		Inputs:       inputs,
		Slots:        slots,
		Children:     children,
		ElseChildren: elseChildren,
		Mutation:     blocklyBlock.Mutation,
		ExtraState:   blocklyBlock.ExtraState,
	}
}

func extractInputValue(inputData *BlocklyInputData, allBlocks map[string]*BlocklyBlockData, diagnostics *[]ConversionDiagnostic, unsupportedBlocks *[]struct{ BlocklyBlockID, Type, Reason string }) *Block {
	if inputData == nil {
		return nil
	}
	if inputData.Block != nil {
		// Handle Blockly built-in shadow blocks used as regular blocks (text, number, boolean literals)
		block := inputData.Block
		if block.Type == "text" {
			if val := extractFieldValue(block.Fields, "TEXT"); val != "" {
				return &Block{
					ID:     block.ID,
					Kind:   "expression",
					Type:   "text",
					Inputs: map[string]any{"value": val},
				}
			}
		}
		if block.Type == "math_number" {
			if val := extractFieldValue(block.Fields, "NUM"); val != "" {
				return &Block{
					ID:     block.ID,
					Kind:   "expression",
					Type:   "number",
					Inputs: map[string]any{"value": val},
				}
			}
		}
		if block.Type == "logic_boolean" {
			if val := extractFieldValue(block.Fields, "BOOL"); val != "" {
				return &Block{
					ID:     block.ID,
					Kind:   "expression",
					Type:   "boolean",
					Inputs: map[string]any{"value": val},
				}
			}
		}
		return convertBlocklyBlockToIR(block, allBlocks, diagnostics, unsupportedBlocks)
	}
	if inputData.Shadow != nil {
		// Handle Blockly built-in shadow blocks (text, number, boolean literals)
		shadow := inputData.Shadow
		if shadow.Type == "text" {
			if val := extractFieldValue(shadow.Fields, "TEXT"); val != "" {
				// Return a synthetic block representing a string literal
				return &Block{
					ID:     shadow.ID,
					Kind:   "expression",
					Type:   "text",
					Inputs: map[string]any{"value": val},
				}
			}
		}
		if shadow.Type == "math_number" {
			if val := extractFieldValue(shadow.Fields, "NUM"); val != "" {
				return &Block{
					ID:     shadow.ID,
					Kind:   "expression",
					Type:   "number",
					Inputs: map[string]any{"value": val},
				}
			}
		}
		if shadow.Type == "logic_boolean" {
			if val := extractFieldValue(shadow.Fields, "BOOL"); val != "" {
				return &Block{
					ID:     shadow.ID,
					Kind:   "expression",
					Type:   "boolean",
					Inputs: map[string]any{"value": val},
				}
			}
		}
		// Fall back to normal conversion for other shadow types
		return convertBlocklyBlockToIR(shadow, allBlocks, diagnostics, unsupportedBlocks)
	}
	return nil
}

func extractFieldValue(fields map[string]any, key string) string {
	if fields == nil {
		return ""
	}
	if val, ok := fields[key]; ok {
		switch v := val.(type) {
		case string:
			return v
		case float64:
			return fmt.Sprintf("%g", v)
		case bool:
			if v {
				return "true"
			}
			return "false"
		}
	}
	return ""
}

func generateHandlerID() string {
	return fmt.Sprintf("h_%d", time.Now().UnixNano())
}

// ValidateName enforces the shared project-name rules.
func ValidateName(name string) error {
	if name == "" {
		return errors.New("Give your project a name.")
	}
	if len(name) > NameMaxLen {
		return fmt.Errorf("Keep the name under %d characters.", NameMaxLen)
	}
	return nil
}

// slugSaver strips anything that is not a lowercase letter, digit, or dash.
var slugInvalid = regexp.MustCompile(`[^a-z0-9]+`)

// newSlug builds a stable, URL-safe slug: a readable prefix from the name
// plus a random suffix so renames and duplicates never collide.
func newSlug(name string) (string, error) {
	prefix := slugInvalid.ReplaceAllString(strings.ToLower(strings.TrimSpace(name)), "-")
	prefix = strings.Trim(prefix, "-")
	if prefix == "" {
		prefix = "project"
	}
	if len(prefix) > 48 {
		prefix = strings.Trim(prefix[:48], "-")
	}

	suffix := make([]byte, 3)
	if _, err := rand.Read(suffix); err != nil {
		return "", fmt.Errorf("project: slug: %w", err)
	}
	return prefix + "-" + hex.EncodeToString(suffix), nil
}

// uuidShape matches canonical 8-4-4-4-12 hex UUIDs; anything else can never
// match a row and is answered with a not-found instead of a database error.
var uuidShape = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// validateID rejects obviously malformed project IDs before touching the DB.
func validateID(id string) error {
	if !uuidShape.MatchString(strings.TrimSpace(id)) {
		return notFound()
	}
	return nil
}

// AddBuild records a build run, after verifying the project is owned.
func (s *Service) AddBuild(ctx context.Context, ownerID, projectID string, rec BuildRecord) error {
	if _, err := s.Get(ctx, ownerID, projectID); err != nil {
		return err
	}
	if err := validateID(projectID); err != nil {
		return err
	}
	if rec.CreatedAt.IsZero() {
		rec.CreatedAt = time.Now().UTC()
	}
	if rec.FinishedAt.IsZero() {
		rec.FinishedAt = rec.CreatedAt
	}
	if err := s.store.AddBuild(ctx, projectID, rec); err != nil {
		return fmt.Errorf("project: add build: %w", err)
	}
	return nil
}

// ListBuilds returns an owned project's build history.
func (s *Service) ListBuilds(ctx context.Context, ownerID, projectID string) ([]BuildRecord, error) {
	if _, err := s.Get(ctx, ownerID, projectID); err != nil {
		return nil, err
	}
	return s.store.ListBuilds(ctx, ownerID, projectID)
}

// IRDiffResult is the result of a diff computation.
type IRDiffResult struct {
	BaseRevision   int           `json:"baseRevision"`
	TargetRevision int           `json:"targetRevision"`
	Operations     []AIOperation `json:"operations"`
	Summary        IRDiffSummary `json:"summary"`
}

type IRDiffSummary struct {
	ComponentsAdded    int `json:"componentsAdded"`
	ComponentsRemoved  int `json:"componentsRemoved"`
	ComponentsModified int `json:"componentsModified"`
	BlocksAdded        int `json:"blocksAdded"`
	BlocksRemoved      int `json:"blocksRemoved"`
	BlocksModified     int `json:"blocksModified"`
	VariablesAdded     int `json:"variablesAdded"`
	VariablesRemoved   int `json:"variablesRemoved"`
	AssetsAdded        int `json:"assetsAdded"`
	AssetsRemoved      int `json:"assetsRemoved"`
}

// ComputeIRDiff computes the diff between two model revisions.
func (s *Service) ComputeIRDiff(ctx context.Context, ownerID, projectID string, baseRev, targetRev int, targetModel json.RawMessage) (*IRDiffResult, error) {
	if err := validateID(projectID); err != nil {
		return nil, err
	}
	_, err := s.store.FindForOwner(ctx, ownerID, projectID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, notFound()
		}
		return nil, fmt.Errorf("project: diff: find: %w", err)
	}

	// Get base model (at baseRev)
	// For now, we use the current model as target if targetModel not provided
	var target Model
	if len(targetModel) > 0 {
		if err := json.Unmarshal(targetModel, &target); err != nil {
			return nil, field("targetModel", fmt.Errorf("invalid target model: %w", err))
		}
	} else {
		// Get the model at target revision from versions
		version, err := s.store.GetVersionAtRevision(ctx, projectID, targetRev)
		if err != nil {
			return nil, fmt.Errorf("project: diff: get version: %w", err)
		}
		if err := json.Unmarshal(version.Model, &target); err != nil {
			return nil, fmt.Errorf("project: diff: decode target: %w", err)
		}
	}

	// Get base model from versions
	baseVersion, err := s.store.GetVersionAtRevision(ctx, projectID, baseRev)
	if err != nil {
		return nil, fmt.Errorf("project: diff: get base version: %w", err)
	}
	var base Model
	if err := json.Unmarshal(baseVersion.Model, &base); err != nil {
		return nil, fmt.Errorf("project: diff: decode base: %w", err)
	}

	// Compute diff using AI operations generation
	operations := generateAIOperations(&base, &target)
	summary := computeDiffSummary(&base, &target)

	return &IRDiffResult{
		BaseRevision:   baseRev,
		TargetRevision: targetRev,
		Operations:     operations,
		Summary:        summary,
	}, nil
}

// IRValidateResult is the result of model validation.
type IRValidateResult struct {
	Valid       bool                   `json:"valid"`
	Diagnostics []ValidationDiagnostic `json:"diagnostics"`
}

type ValidationDiagnostic struct {
	Severity string `json:"severity"`
	Code     string `json:"code"`
	Message  string `json:"message"`
	Path     string `json:"path,omitempty"`
}

// ValidateIRModel validates a model document.
func (s *Service) ValidateIRModel(ctx context.Context, ownerID, projectID string, modelJSON json.RawMessage) (*IRValidateResult, error) {
	if err := validateID(projectID); err != nil {
		return nil, err
	}
	// Verify ownership
	if _, err := s.store.FindForOwner(ctx, ownerID, projectID); err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, notFound()
		}
		return nil, fmt.Errorf("project: validate: find: %w", err)
	}

	var model Model
	if err := json.Unmarshal(modelJSON, &model); err != nil {
		return &IRValidateResult{
			Valid: false,
			Diagnostics: []ValidationDiagnostic{{
				Severity: "error",
				Code:     "INVALID_JSON",
				Message:  "Model is not valid JSON: " + err.Error(),
			}},
		}, nil
	}

	if err := ValidateModel(&model); err != nil {
		return &IRValidateResult{
			Valid: false,
			Diagnostics: []ValidationDiagnostic{{
				Severity: "error",
				Code:     "VALIDATION_ERROR",
				Message:  err.Error(),
			}},
		}, nil
	}

	return &IRValidateResult{Valid: true, Diagnostics: []ValidationDiagnostic{}}, nil
}

// IRConvertResult is the result of format conversion.
type IRConvertResult struct {
	TargetFormat string                 `json:"targetFormat"`
	Result       json.RawMessage        `json:"result"`
	Diagnostics  []ConversionDiagnostic `json:"diagnostics"`
}

type ConversionDiagnostic struct {
	Severity string `json:"severity"`
	Code     string `json:"code"`
	Message  string `json:"message"`
	BlockID  string `json:"blockId,omitempty"`
}

// ConvertIRFormat converts between formats (blockly <-> canonical <-> code).
func (s *Service) ConvertIRFormat(ctx context.Context, ownerID, projectID, fromFormat, toFormat string, source json.RawMessage, screenID string) (*IRConvertResult, error) {
	if err := validateID(projectID); err != nil {
		return nil, err
	}
	if _, err := s.store.FindForOwner(ctx, ownerID, projectID); err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, notFound()
		}
		return nil, fmt.Errorf("project: convert: find: %w", err)
	}

	diagnostics := []ConversionDiagnostic{}

	switch {
	case fromFormat == "blockly" && toFormat == "canonical":
		// Convert Blockly workspace to canonical model logic
		var workspace map[string]any
		if err := json.Unmarshal(source, &workspace); err != nil {
			return nil, field("source", fmt.Errorf("invalid blockly workspace: %w", err))
		}
		// This would use the blockly adapter - for now return placeholder
		diagnostics = append(diagnostics, ConversionDiagnostic{
			Severity: "info",
			Code:     "NOT_IMPLEMENTED",
			Message:  "Blockly to canonical conversion not yet implemented in Go",
		})
		return &IRConvertResult{
			TargetFormat: "canonical",
			Result:       json.RawMessage("{}"),
			Diagnostics:  diagnostics,
		}, nil

	case fromFormat == "canonical" && toFormat == "blockly":
		// Convert canonical model to Blockly workspace
		diagnostics = append(diagnostics, ConversionDiagnostic{
			Severity: "info",
			Code:     "NOT_IMPLEMENTED",
			Message:  "Canonical to Blockly conversion not yet implemented in Go",
		})
		return &IRConvertResult{
			TargetFormat: "blockly",
			Result:       json.RawMessage("{}"),
			Diagnostics:  diagnostics,
		}, nil

	default:
		return nil, field("format", fmt.Errorf("unsupported conversion: %s -> %s", fromFormat, toFormat))
	}
}

// IRGraphResult is the result of a graph query.
type IRGraphResult struct {
	Nodes []GraphNode `json:"nodes"`
	Edges []GraphEdge `json:"edges"`
}

type GraphNode struct {
	ID    string                 `json:"id"`
	Type  string                 `json:"type"`
	Label string                 `json:"label"`
	Data  map[string]interface{} `json:"data"`
}

type GraphEdge struct {
	From     string                 `json:"from"`
	To       string                 `json:"to"`
	Type     string                 `json:"type"`
	Metadata map[string]interface{} `json:"metadata,omitempty"`
}

// QueryIRGraph executes a graph query.
func (s *Service) QueryIRGraph(ctx context.Context, ownerID, projectID, query string, params map[string]string) (*IRGraphResult, error) {
	if err := validateID(projectID); err != nil {
		return nil, err
	}
	found, err := s.store.FindForOwner(ctx, ownerID, projectID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, notFound()
		}
		return nil, fmt.Errorf("project: graph: find: %w", err)
	}

	var model Model
	if err := json.Unmarshal(found.Model, &model); err != nil {
		return nil, fmt.Errorf("project: graph: decode model: %w", err)
	}

	// Build graph and execute query
	// This is a simplified implementation - real implementation would use the graph package
	nodes, edges := buildSimpleGraph(&model, query, params)

	return &IRGraphResult{Nodes: nodes, Edges: edges}, nil
}

// IRMigrateResult is the result of model migration.
type IRMigrateResult struct {
	Model       json.RawMessage       `json:"model"`
	Diagnostics []MigrationDiagnostic `json:"diagnostics"`
	Migrated    bool                  `json:"migrated"`
}

type MigrationDiagnostic struct {
	Severity string `json:"severity"`
	Code     string `json:"code"`
	Message  string `json:"message"`
	BlockID  string `json:"blockId,omitempty"`
}

// MigrateIRModel migrates a model to the latest schema version.
func (s *Service) MigrateIRModel(ctx context.Context, ownerID, projectID string, modelJSON json.RawMessage, targetVersion int, blocklyWorkspace json.RawMessage) (*IRMigrateResult, error) {
	if err := validateID(projectID); err != nil {
		return nil, err
	}
	if _, err := s.store.FindForOwner(ctx, ownerID, projectID); err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, notFound()
		}
		return nil, fmt.Errorf("project: migrate: find: %w", err)
	}

	var model Model
	if err := json.Unmarshal(modelJSON, &model); err != nil {
		return nil, field("model", fmt.Errorf("invalid model: %w", err))
	}

	if targetVersion == 0 {
		targetVersion = ModelSchemaVersion
	}

	diagnostics := []MigrationDiagnostic{}
	migrated := false

	// Apply migration steps
	for v := model.SchemaVersion; v < targetVersion; v++ {
		stepDiagnostics := applyMigrationStep(&model, v, v+1)
		for _, d := range stepDiagnostics {
			diagnostics = append(diagnostics, MigrationDiagnostic{
				Severity: d.Severity,
				Code:     d.Code,
				Message:  d.Message,
			})
		}
		migrated = true
	}

	model.SchemaVersion = targetVersion

	modelBytes, err := json.Marshal(model)
	if err != nil {
		return nil, fmt.Errorf("project: migrate: marshal: %w", err)
	}

	return &IRMigrateResult{
		Model:       modelBytes,
		Diagnostics: diagnostics,
		Migrated:    migrated,
	}, nil
}

// Helper functions for diff computation.

func generateAIOperations(base, target *Model) []AIOperation {
	var ops []AIOperation
	// Simplified diff - real implementation would do proper tree diff
	// For now, return empty ops
	return ops
}

func computeDiffSummary(base, target *Model) IRDiffSummary {
	return IRDiffSummary{}
}

func buildSimpleGraph(model *Model, query string, params map[string]string) ([]GraphNode, []GraphEdge) {
	// Simplified graph building - real implementation would use the graph package
	return []GraphNode{}, []GraphEdge{}
}

func applyMigrationStep(model *Model, fromVersion, toVersion int) []ValidationDiagnostic {
	var diagnostics []ValidationDiagnostic
	if fromVersion == 1 && toVersion == 2 {
		for _, screen := range model.Screens {
			if screen.Logic == nil {
				screen.Logic = &Logic{Handlers: []EventHandler{}, Parked: [][]Block{}}
			}
		}
		diagnostics = append(diagnostics, ValidationDiagnostic{
			Severity: "info",
			Code:     "MIGRATION_1_TO_2",
			Message:  "Added logic structure to all screens",
		})
	}
	return diagnostics
}

func notFound() *httpx.Error {
	return httpx.Errorf(http.StatusNotFound, httpx.CodeNotFound, "That project does not exist or is not yours.")
}

func field(name string, err error) *httpx.Error {
	return httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation, err.Error()).
		WithDetails(httpx.FieldError{Field: name, Message: err.Error()})
}
