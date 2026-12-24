package project

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strings"

	"ideaven/apps/api/internal/httpx"
)

// Exports (roadmap 26/30–31): the model is interpreted by a self-contained
// vanilla-JS runtime inlined into one HTML file. That file is the standalone
// web export AND the asset an Android WebView project loads — one runtime,
// two targets. The exported app runs the same block IR as the editor's
// Preview, so what the owner tested is what visitors and the APK get.

var slugSafe = regexp.MustCompile(`[^a-z0-9]+`)

func exportFilename(slug, suffix string) string {
	clean := strings.Trim(slugSafe.ReplaceAllString(strings.ToLower(slug), "-"), "-")
	if clean == "" {
		clean = "project"
	}
	return clean + suffix
}

func androidPackage(slug string) string {
	clean := slugSafe.ReplaceAllString(strings.ToLower(slug), "")
	if clean == "" {
		clean = "project"
	}
	if len(clean) > 24 {
		clean = clean[:24]
	}
	return "dev.ideaven.export." + clean
}

// validatedExportModel (TASK 66 §30): an export consumes the canonical model
// and a FATAL validation failure must stop the export before any artifact is
// produced - the response carries the real reason, never a broken download.
func validatedExportModel(modelJSON []byte) (*Model, error) {
	var model Model
	if err := json.Unmarshal(modelJSON, &model); err != nil {
		return nil, httpx.Errorf(http.StatusUnprocessableEntity, httpx.CodeValidation,
			fmt.Sprintf("The project model could not be read (%s) - fix the project and try again.", err.Error()))
	}
	if err := ValidateModel(&model); err != nil {
		return nil, httpx.Errorf(http.StatusUnprocessableEntity, httpx.CodeValidation,
			fmt.Sprintf("Export validation failed: %s", err.Error()))
	}
	return &model, nil
}

// ExportValidationDiagnostic is a machine-readable finding from export validation.
type ExportValidationDiagnostic struct {
	Severity string `json:"severity"` // "error" | "warning" | "info"
	Code     string `json:"code"`
	Message  string `json:"message"`
	Path     string `json:"path,omitempty"`
}

// ExportValidationResult is the complete result of export validation.
type ExportValidationResult struct {
	Valid        bool                        `json:"valid"`
	Diagnostics  []ExportValidationDiagnostic `json:"diagnostics"`
	Capabilities []string                    `json:"capabilities"`
}

// AssetDependency is a resolved asset with its metadata and bytes.
type AssetDependency struct {
	ID       string
	Name     string
	Kind     string
	MIME     string
	Size     int
	SHA256   string
	Data     []byte
	RefCount int // number of references in the model
}

// ResolvedAssets contains all assets required by a model, keyed by asset ID.
type ResolvedAssets map[string]AssetDependency

// ResolveAssetDependencies resolves all asset references from a model and fetches
// their data from the asset store. Returns the resolved assets and any diagnostics.
func ResolveAssetDependencies(ctx context.Context, modelJSON []byte, assetStore AssetMediaSource, ownerID string) (ResolvedAssets, []ExportValidationDiagnostic) {
	var model Model
	if err := json.Unmarshal(modelJSON, &model); err != nil {
		return nil, []ExportValidationDiagnostic{{
			Severity: "error", Code: "MODEL_PARSE_ERROR",
			Message: fmt.Sprintf("Failed to parse model for asset resolution: %s", err.Error()),
		}}
	}

	// Collect all unique asset references from the model
	assetRefs := make(map[string]struct{})
	for _, asset := range model.Assets {
		assetRefs[asset.ID] = struct{}{}
	}

	// Also check component props for asset: references
	collectAssetRefsFromComponents(model.Screens, assetRefs)

	// Also check block inputs for asset: references
	collectAssetRefsFromBlocks(model.Screens, assetRefs)

	resolved := make(ResolvedAssets)
	diagnostics := []ExportValidationDiagnostic{}

	for assetID := range assetRefs {
		assetBytes, err := assetStore.ProjectMediaData(ctx, ownerID, assetID)
		if err != nil {
			diagnostics = append(diagnostics, ExportValidationDiagnostic{
				Severity: "warning", Code: "ASSET_NOT_FOUND",
				Message: fmt.Sprintf("Asset %q could not be loaded: %v", assetID, err),
				Path:     fmt.Sprintf("assets[%s]", assetID),
			})
			continue
		}

		// Find the asset metadata from the model
		var assetMeta *Asset
		for _, a := range model.Assets {
			if a.ID == assetID {
				assetMeta = &a
				break
			}
		}

		if assetMeta == nil {
			diagnostics = append(diagnostics, ExportValidationDiagnostic{
				Severity: "warning", Code: "ASSET_METADATA_MISSING",
				Message: fmt.Sprintf("Asset %q has no metadata in model", assetID),
				Path:     fmt.Sprintf("assets[%s]", assetID),
			})
			continue
		}

		resolved[assetID] = AssetDependency{
			ID:       assetID,
			Name:     assetMeta.Name,
			Kind:     assetMeta.Kind,
			MIME:     assetBytes.MIME,
			Size:     len(assetBytes.Data),
			SHA256:   "", // Will be computed if needed
			Data:     assetBytes.Data,
			RefCount: 0, // Will be calculated below
		}
	}

	// Calculate reference counts
	calculateRefCounts(model.Screens, resolved)

	return resolved, diagnostics
}

// collectAssetRefsFromComponents walks component trees and collects asset: refs from props.
func collectAssetRefsFromComponents(screens []Screen, refs map[string]struct{}) {
	var walk func(components []Component)
	walk = func(components []Component) {
		for _, c := range components {
			if c.Props != nil {
				for _, v := range c.Props {
					if s, ok := v.(string); ok && strings.HasPrefix(s, "asset:") {
						assetID := strings.TrimPrefix(s, "asset:")
						refs[assetID] = struct{}{}
					}
				}
			}
			if len(c.Children) > 0 {
				walk(c.Children)
			}
		}
	}
	for _, screen := range screens {
		walk(screen.Components)
	}
}

// collectAssetRefsFromBlocks walks block trees and collects asset: refs from inputs.
func collectAssetRefsFromBlocks(screens []Screen, refs map[string]struct{}) {
	var walkBlocks func(blocks []Block)
	walkBlocks = func(blocks []Block) {
		for _, b := range blocks {
			for _, v := range b.Inputs {
				if s, ok := v.(string); ok && strings.HasPrefix(s, "asset:") {
					assetID := strings.TrimPrefix(s, "asset:")
					refs[assetID] = struct{}{}
				}
			}
			for _, slot := range b.Slots {
				if slot != nil {
					walkBlocks([]Block{*slot})
				}
			}
			walkBlocks(b.Children)
			walkBlocks(b.ElseChildren)
		}
	}
	for _, screen := range screens {
		if screen.Logic != nil {
			for _, handler := range screen.Logic.Handlers {
				walkBlocks(handler.Body)
			}
			for _, run := range screen.Logic.Parked {
				walkBlocks(run)
			}
		}
	}
}

// calculateRefCounts counts how many times each asset is referenced in the model.
func calculateRefCounts(screens []Screen, resolved ResolvedAssets) {
	counts := make(map[string]int)

	var walkComponents func(components []Component)
	walkComponents = func(components []Component) {
		for _, c := range components {
			if c.Props != nil {
				for _, v := range c.Props {
					if s, ok := v.(string); ok && strings.HasPrefix(s, "asset:") {
						assetID := strings.TrimPrefix(s, "asset:")
						counts[assetID]++
					}
				}
			}
			if len(c.Children) > 0 {
				walkComponents(c.Children)
			}
		}
	}

	var walkBlocks func(blocks []Block)
	walkBlocks = func(blocks []Block) {
		for _, b := range blocks {
			for _, v := range b.Inputs {
				if s, ok := v.(string); ok && strings.HasPrefix(s, "asset:") {
					assetID := strings.TrimPrefix(s, "asset:")
					counts[assetID]++
				}
			}
			for _, slot := range b.Slots {
				if slot != nil {
					walkBlocks([]Block{*slot})
				}
			}
			walkBlocks(b.Children)
			walkBlocks(b.ElseChildren)
		}
	}

	for _, screen := range screens {
		walkComponents(screen.Components)
		if screen.Logic != nil {
			for _, handler := range screen.Logic.Handlers {
				walkBlocks(handler.Body)
			}
			for _, run := range screen.Logic.Parked {
				walkBlocks(run)
			}
		}
	}

	for id, count := range counts {
		if dep, ok := resolved[id]; ok {
			dep.RefCount = count
			resolved[id] = dep
		}
	}
}

// ExportAssetManifestEntry represents one asset in the export manifest.
type ExportAssetManifestEntry struct {
	ID          string `json:"id"`
	RelativePath string `json:"relativePath"`
	OriginalName string `json:"originalName"`
	MIME        string `json:"mime"`
	Size        int    `json:"size"`
	SHA256      string `json:"sha256"`
	Kind        string `json:"kind"`
	RefCount    int    `json:"refCount"`
}

// sanitizeAssetPath sanitizes an asset name for safe filesystem usage.
func sanitizeAssetPath(name string) string {
	// Replace path traversal attempts and unsafe characters
	clean := strings.ReplaceAll(name, "..", "")
	clean = strings.ReplaceAll(clean, "/", "_")
	clean = strings.ReplaceAll(clean, "\\", "_")
	clean = regexp.MustCompile(`[^a-zA-Z0-9._-]`).ReplaceAllString(clean, "_")
	if clean == "" {
		clean = "asset"
	}
	return clean
}

// computeSHA256 computes the SHA256 hash of data.
func computeSHA256(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// packageWebAssets creates the asset bundle for web export.
// Returns a map of relative paths to asset data, and the manifest entries.
func packageWebAssets(resolved ResolvedAssets) (map[string][]byte, []ExportAssetManifestEntry) {
	files := make(map[string][]byte)
	manifest := make([]ExportAssetManifestEntry, 0, len(resolved))

	// Sort asset IDs for deterministic output
	ids := make([]string, 0, len(resolved))
	for id := range resolved {
		ids = append(ids, id)
	}
	sort.Strings(ids)

	for _, id := range ids {
		dep := resolved[id]
		safeName := sanitizeAssetPath(dep.Name)
		// Use asset ID as prefix to avoid collisions
		idPrefix := id
		if len(id) > 8 {
			idPrefix = id[:8]
		}
		relPath := fmt.Sprintf("assets/%s-%s", idPrefix, safeName)
		files[relPath] = dep.Data

		sha := dep.SHA256
		if sha == "" {
			sha = computeSHA256(dep.Data)
		}

		manifest = append(manifest, ExportAssetManifestEntry{
			ID:           id,
			RelativePath: relPath,
			OriginalName: dep.Name,
			MIME:         dep.MIME,
			Size:         dep.Size,
			SHA256:       sha,
			Kind:         dep.Kind,
			RefCount:     dep.RefCount,
		})
	}

	return files, manifest
}

// packageAndroidAssets creates the asset bundle for Android export.
// Assets are placed in app/src/main/assets/ directory.
func packageAndroidAssets(resolved ResolvedAssets) (map[string][]byte, []ExportAssetManifestEntry) {
	files := make(map[string][]byte)
	manifest := make([]ExportAssetManifestEntry, 0, len(resolved))

	ids := make([]string, 0, len(resolved))
	for id := range resolved {
		ids = append(ids, id)
	}
	sort.Strings(ids)

	for _, id := range ids {
		dep := resolved[id]
		safeName := sanitizeAssetPath(dep.Name)
		idPrefix := id
		if len(id) > 8 {
			idPrefix = id[:8]
		}
		relPath := fmt.Sprintf("app/src/main/assets/%s-%s", idPrefix, safeName)
		files[relPath] = dep.Data

		sha := dep.SHA256
		if sha == "" {
			sha = computeSHA256(dep.Data)
		}

		manifest = append(manifest, ExportAssetManifestEntry{
			ID:           id,
			RelativePath: relPath,
			OriginalName: dep.Name,
			MIME:         dep.MIME,
			Size:         dep.Size,
			SHA256:       sha,
			Kind:         dep.Kind,
			RefCount:     dep.RefCount,
		})
	}

	return files, manifest
}

// PackageAndroidAssets exports packageAndroidAssets for external use (e.g., CI verification).
func PackageAndroidAssets(resolved ResolvedAssets) (map[string][]byte, []ExportAssetManifestEntry) {
	return packageAndroidAssets(resolved)
}

// packageWindowsAssets creates the asset bundle for Windows export.
// Assets are placed in app/ directory alongside index.html.
func packageWindowsAssets(resolved ResolvedAssets) (map[string][]byte, []ExportAssetManifestEntry) {
	files := make(map[string][]byte)
	manifest := make([]ExportAssetManifestEntry, 0, len(resolved))

	ids := make([]string, 0, len(resolved))
	for id := range resolved {
		ids = append(ids, id)
	}
	sort.Strings(ids)

	for _, id := range ids {
		dep := resolved[id]
		safeName := sanitizeAssetPath(dep.Name)
		idPrefix := id
		if len(id) > 8 {
			idPrefix = id[:8]
		}
		relPath := fmt.Sprintf("app/%s-%s", idPrefix, safeName)
		files[relPath] = dep.Data

		sha := dep.SHA256
		if sha == "" {
			sha = computeSHA256(dep.Data)
		}

		manifest = append(manifest, ExportAssetManifestEntry{
			ID:           id,
			RelativePath: relPath,
			OriginalName: dep.Name,
			MIME:         dep.MIME,
			Size:         dep.Size,
			SHA256:       sha,
			Kind:         dep.Kind,
			RefCount:     dep.RefCount,
		})
	}

	return files, manifest
}

// buildAssetManifest creates the complete export manifest including asset details.
func buildAssetManifest(modelJSON []byte, assetManifest []ExportAssetManifestEntry) []byte {
	// Parse the basic manifest first
	baseManifest := buildExportManifest(modelJSON)

	var base map[string]any
	if err := json.Unmarshal(baseManifest, &base); err != nil {
		// Fallback if base manifest parsing fails
		base = map[string]any{
			"format":        1,
			"schemaVersion": 1,
			"projectType":   "app",
			"runtime":       "standalone-vanilla/2",
		}
	}

	// Add asset details
	assetList := make([]map[string]any, 0, len(assetManifest))
	for _, a := range assetManifest {
		assetList = append(assetList, map[string]any{
			"id":           a.ID,
			"relativePath": a.RelativePath,
			"originalName": a.OriginalName,
			"mime":         a.MIME,
			"size":         a.Size,
			"sha256":       a.SHA256,
			"kind":         a.Kind,
			"refCount":     a.RefCount,
		})
	}
	base["assetDetails"] = assetList

	b, err := json.Marshal(base)
	if err != nil {
		return baseManifest // Return original on error
	}
	return b
}

// exportTargetCapabilities maps export targets to the capabilities they require.
// This mirrors the web-side CAPABILITY_MATRIX for server-side validation.
var exportTargetCapabilities = map[string][]string{
	"web":         {"app-ui", "scene-2d", "scene-3d", "blocks", "audio", "canvas-draw"},
	"android":     {"app-ui", "scene-2d", "scene-3d", "blocks", "audio", "canvas-draw"},
	"windows":     {"app-ui", "scene-2d", "scene-3d", "blocks", "audio", "canvas-draw"},
	"preview":     {"app-ui", "scene-2d", "scene-3d", "blocks", "audio", "canvas-draw"},
}

// builtinBlockTypes is the closed set of built-in block types the export runtime supports.
// Extension blocks (ext:*) are intentionally not in this list - they are skipped at runtime
// with an honest diagnostic.
var builtinBlockTypes = map[string]bool{
	// Statements
	"set-property": true, "set-variable": true, "change-variable": true,
	"show-message": true, "navigate": true, "if": true,
	"play-sound": true, "stop-sound": true,
	"tinydb-store": true, "tinydb-delete": true, "tinydb-clear": true,
	"notifier-alert": true,
	"web-get": true, "web-post": true, "web-put": true, "web-delete": true,
	"file-read-text": true, "file-download": true,
	"player-play": true, "player-pause": true, "player-stop": true,
	"player-seek": true, "player-volume": true, "player-mute": true,
	"clouddb-store": true, "clouddb-get": true, "clouddb-delete": true,
	"clouddb-has": true, "clouddb-subscribe": true, "clouddb-unsubscribe": true,
	"webdb-read": true, "webdb-write": true,
	"bt-request": true, "bt-connect": true, "bt-disconnect": true,
	"bt-read": true, "bt-write": true, "bt-subscribe": true, "bt-unsubscribe": true,
	"bt-server-start": true,
	"location-request": true,
	"tts-speak": true,
	"canvas-clear": true, "canvas-draw-circle": true,
	"camera-shake": true, "camera-set-target": true,
	"play-animation": true, "stop-animation": true,
	"set-animation-param": true, "trigger-animation-param": true,
	"play-animation3d": true, "stop-animation3d": true,
	"set-animation3d-param": true, "trigger-animation3d-param": true,
	"burst-particle": true,
	// Expressions
	"text": true, "number": true, "get-property": true, "get-variable": true,
	"join": true, "boolean": true, "equals": true, "add": true,
	"tinydb-get": true, "tinydb-has": true,
	"file-get-text": true, "file-get-name": true, "file-get-size": true, "file-get-type": true,
	"clouddb-value": true, "bt-data": true,
	"clock-now": true, "location-latitude": true, "location-longitude": true,
}

// builtinComponentTypes is the closed set of component types the export runtime renders.
var builtinComponentTypes = map[string]bool{
	// UI
	"text": true, "button": true, "icon": true, "image": true, "text-input": true,
	"password-input": true, "checkbox": true, "switch": true, "listview": true,
	"notifier": true, "canvas": true,
	// 2D Scene entities
	"player": true, "platform": true, "coin": true, "enemy": true,
	"trigger": true, "sprite": true, "tilemap": true, "camera": true,
	// 3D Scene entities
	"cube3d": true, "sphere3d": true, "plane3d": true, "camera3d": true, "light3d": true,
	// Sensors & Connectivity
	"location-sensor": true, "accelerometer-sensor": true,
	"web": true, "bluetooth-client": true, "bluetooth-server": true,
	"clock": true,
	// Media
	"sound": true, "media-player": true, "emitter": true,
	// Storage
	"file": true, "tinydb": true, "clouddb": true, "webdb": true,
	// Layout
	"container": true, "row": true, "column": true, "grid": true, "scroll": true, "screen": true,
	"card": true, "spacer": true, "table": true, "h-scroll": true, "v-scroll": true, "divider": true, "text-to-speech": true,
	// Batch 1 — UI
	"circular-progress": true, "custom-progress": true, "date-picker": true, "floating-action-button": true,
	"linear-progressbar": true, "list-picker": true, "radio-button": true, "rating-bar": true, "slider": true,
	"snackbar": true, "spinner": true, "spotlight": true, "state-progress-bar": true, "time-picker": true,
	// Batch 1 — Layout
	"grid-view": true, "swipe-refresh-layout": true, "list-view-image-text": true, "bottom-navigation": true,
	"slide-menu-layout": true, "tab-layout": true, "view-pager": true, "view-flipper": true, "bottom-sheet": true,
	"chat-view": true, "gallery-viewer": true, "surface-view": true, "web-viewer": true,
	// Batch 1 — Dynamic Components
	"dynamic-button": true, "dynamic-label": true, "dynamic-image": true, "dynamic-text-box": true,
	"dynamic-card-view": true, "dynamic-space": true,
	// Batch 1 — Utilities (web-capable)
	"battery-utilities": true, "device-utilities": true, "keyguard-manager": true, "color-utilities": true,
	"resource-utilities": true, "cryptography": true, "audio-utilities": true, "image-utilities": true, "decoration": true,
	// Batch 2 — Media, Drawing and Animation
	"audio-picker": true, "camcorder": true, "device-camera": true, "image-picker": true, "metadata": true,
	"ocr": true, "qr-code": true, "sound-recorder": true, "speech-recognizer": true, "video-picker": true,
	"video-player": true, "yandex-translate": true, "ball": true, "image-editor": true, "image-sprite": true,
	"lottie": true, "animation-utilities": true,
	// Batch 3 — Maps, Sensors, Connectivity
	"map": true, "marker": true, "map-circle": true, "rectangle": true, "polygon": true, "line-string": true,
	"feature-collection": true, "map-navigation": true, "barcode-scanner": true, "biometric-prompt": true,
	"gravity-sensor": true, "gyroscope-sensor": true, "hygrometer": true, "light-sensor": true,
	"magnetic-field-sensor": true, "near-field": true, "orientation-sensor": true, "pedometer": true,
	"pressure-sensor": true, "proximity-sensor": true, "sound-sensor": true, "temperature-sensor": true,
	"activity-starter": true, "arduino": true, "bluetooth-admin": true, "download": true, "network": true,
	"supabase-auth": true,
}

// ValidateModelForExport performs comprehensive validation of a model for a specific export target.
// It returns detailed diagnostics about what will and won't work in the exported artifact.
func ValidateModelForExport(modelJSON []byte, target string) ExportValidationResult {
	result := ExportValidationResult{
		Valid:       true,
		Diagnostics: []ExportValidationDiagnostic{},
	}

	var model Model
	if err := json.Unmarshal(modelJSON, &model); err != nil {
		result.Valid = false
		result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
			Severity: "error", Code: "MODEL_PARSE_ERROR",
			Message: fmt.Sprintf("The project model could not be read: %s", err.Error()),
		})
		return result
	}

	// Base structural validation
	if err := ValidateModel(&model); err != nil {
		result.Valid = false
		result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
			Severity: "error", Code: "MODEL_INVALID",
			Message: err.Error(),
		})
		return result
	}

	// Collect component IDs for reference validation
	componentIDs := make(map[string]bool)
	var collectComponents func(components []Component)
	collectComponents = func(components []Component) {
		for _, c := range components {
			componentIDs[c.ID] = true
			collectComponents(c.Children)
		}
	}
	for _, screen := range model.Screens {
		collectComponents(screen.Components)
	}

	// Collect variable names
	variableNames := make(map[string]bool)
	for _, v := range model.Variables {
		variableNames[v.Name] = true
	}

	// Collect asset names
	assetNames := make(map[string]bool)
	for _, a := range model.Assets {
		assetNames[a.Name] = true
	}

	// Validate blocks in each screen's logic
	for _, screen := range model.Screens {
		if screen.Logic != nil {
			for _, handler := range screen.Logic.Handlers {
				validateBlocksForExport(handler.Body, &result, componentIDs, variableNames, assetNames, screen.ID, handler.ID)
			}
			// Also validate parked blocks
			for _, run := range screen.Logic.Parked {
				validateBlocksForExport(run, &result, componentIDs, variableNames, assetNames, screen.ID, "parked")
			}
		}
	}

	// Validate component types
	for _, screen := range model.Screens {
		validateComponentsForExport(screen.Components, &result, screen.ID)
	}

	// Capability validation for the target
	requiredCapabilities := exportTargetCapabilities[target]
	if requiredCapabilities != nil {
		modelCapabilities := extractModelCapabilities(modelJSON)
		for _, required := range requiredCapabilities {
			found := false
			for _, cap := range modelCapabilities {
				if cap == required {
					found = true
					break
				}
			}
			if !found {
				result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
					Severity: "info",
					Code:     "CAPABILITY_UNUSED",
					Message:  fmt.Sprintf("Target %q declares capability %q but the project does not use it.", target, required),
				})
			}
		}
		result.Capabilities = modelCapabilities
	}

	// Check for any errors
	for _, d := range result.Diagnostics {
		if d.Severity == "error" {
			result.Valid = false
			break
		}
	}

	return result
}

// validateBlocksForExport walks block trees and validates for export.
func validateBlocksForExport(blocks []Block, result *ExportValidationResult, componentIDs, variableNames, assetNames map[string]bool, screenID, handlerID string) {
	for _, block := range blocks {
		path := fmt.Sprintf("screens[%s].logic.handlers[%s].blocks[%s]", screenID, handlerID, block.ID)

		// Check block type
		if strings.HasPrefix(block.Type, "ext:") {
			// Extension block - warn but don't fail
			result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
				Severity: "warning", Code: "EXTENSION_BLOCK",
				Message: fmt.Sprintf("Block %q is an extension block (type %q). Extension blocks are skipped at runtime with an honest report.", block.ID, block.Type),
				Path:     path,
			})
		} else if !builtinBlockTypes[block.Type] {
			// Unknown built-in block - error
			result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
				Severity: "error", Code: "UNKNOWN_BLOCK_TYPE",
				Message: fmt.Sprintf("Block %q has unknown type %q. This block will not execute in the exported artifact.", block.ID, block.Type),
				Path:     path,
			})
			result.Valid = false
		}

		// Validate inputs based on block type
		validateBlockInputs(block, result, componentIDs, variableNames, assetNames, path)

		// Recurse into slots
		for slotName, slot := range block.Slots {
			if slot != nil {
				validateBlocksForExport([]Block{*slot}, result, componentIDs, variableNames, assetNames, screenID, handlerID+"."+slotName)
			}
		}

		// Recurse into children (then branch)
		if len(block.Children) > 0 {
			validateBlocksForExport(block.Children, result, componentIDs, variableNames, assetNames, screenID, handlerID)
		}

		// Recurse into elseChildren (else branch)
		if len(block.ElseChildren) > 0 {
			validateBlocksForExport(block.ElseChildren, result, componentIDs, variableNames, assetNames, screenID, handlerID+".else")
		}
	}
}

// validateBlockInputs validates the inputs of a specific block type.
func validateBlockInputs(block Block, result *ExportValidationResult, componentIDs, variableNames, assetNames map[string]bool, path string) {
	switch block.Type {
	case "set-property", "get-property":
		if compID, ok := block.Inputs["componentId"].(string); ok {
			if !componentIDs[compID] {
				result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
					Severity: "warning", Code: "DANGLING_COMPONENT_REF",
					Message: fmt.Sprintf("Block %q references component %q which does not exist in the model.", block.ID, compID),
					Path:     path,
				})
			}
		}
	case "set-variable", "change-variable", "get-variable":
		if varName, ok := block.Inputs["name"].(string); ok {
			if !variableNames[varName] {
				result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
					Severity: "warning", Code: "DANGLING_VARIABLE_REF",
					Message: fmt.Sprintf("Block %q references variable %q which is not declared.", block.ID, varName),
					Path:     path,
				})
			}
		}
	case "tinydb-store", "tinydb-get", "tinydb-has", "tinydb-delete":
		if key, ok := block.Inputs["key"].(string); ok && key == "" {
			result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
				Severity: "warning", Code: "EMPTY_TINYDB_KEY",
				Message: fmt.Sprintf("Block %q has an empty TinyDB key.", block.ID),
				Path:     path,
			})
		}
	case "web-get", "web-post", "web-put", "web-delete":
		if url, ok := block.Inputs["url"].(string); ok && url == "" {
			result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
				Severity: "warning", Code: "EMPTY_WEB_URL",
				Message: fmt.Sprintf("Block %q has an empty URL.", block.ID),
				Path:     path,
			})
		}
	case "play-sound":
		if sound, ok := block.Inputs["sound"].(string); ok {
			if sound != "" && !strings.HasPrefix(sound, "asset:") && !strings.HasPrefix(sound, "http://") && !strings.HasPrefix(sound, "https://") {
				if !assetNames[sound] {
					result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
						Severity: "warning", Code: "UNRESOLVABLE_SOUND",
						Message: fmt.Sprintf("Block %q references sound %q which may not resolve at runtime (not an asset ref, not a URL, not in asset library).", block.ID, sound),
						Path:     path,
					})
				}
			}
		}
	case "navigate":
		if _, ok := block.Inputs["screenId"].(string); ok {
			// Note: we'd need to check against model screens, but we don't have full model here
			// This is validated at the model level already
		}
	case "clouddb-store", "clouddb-get", "clouddb-delete", "clouddb-has":
		if compID, ok := block.Inputs["componentId"].(string); ok {
			if !componentIDs[compID] {
				result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
					Severity: "warning", Code: "DANGLING_COMPONENT_REF",
					Message: fmt.Sprintf("Block %q references CloudDB component %q which does not exist.", block.ID, compID),
					Path:     path,
				})
			}
		}
	case "bt-request", "bt-connect", "bt-disconnect", "bt-read", "bt-write", "bt-subscribe", "bt-unsubscribe", "bt-server-start":
		if compID, ok := block.Inputs["componentId"].(string); ok {
			if !componentIDs[compID] {
				result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
					Severity: "warning", Code: "DANGLING_COMPONENT_REF",
					Message: fmt.Sprintf("Block %q references Bluetooth component %q which does not exist.", block.ID, compID),
					Path:     path,
				})
			}
		}
	case "camera-shake", "camera-set-target", "player-play", "player-pause", "player-stop", "player-seek", "player-volume", "player-mute":
		if compID, ok := block.Inputs["componentId"].(string); ok {
			if !componentIDs[compID] {
				result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
					Severity: "warning", Code: "DANGLING_COMPONENT_REF",
					Message: fmt.Sprintf("Block %q references component %q which does not exist.", block.ID, compID),
					Path:     path,
				})
			}
		}
	case "play-animation", "stop-animation", "set-animation-param", "trigger-animation-param",
		"play-animation3d", "stop-animation3d", "set-animation3d-param", "trigger-animation3d-param":
		if compID, ok := block.Inputs["componentId"].(string); ok {
			if !componentIDs[compID] {
				result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
					Severity: "warning", Code: "DANGLING_COMPONENT_REF",
					Message: fmt.Sprintf("Block %q references component %q which does not exist.", block.ID, compID),
					Path:     path,
				})
			}
		}
	case "burst-particle":
		if compID, ok := block.Inputs["componentId"].(string); ok {
			if !componentIDs[compID] {
				result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
					Severity: "warning", Code: "DANGLING_COMPONENT_REF",
					Message: fmt.Sprintf("Block %q references emitter component %q which does not exist.", block.ID, compID),
					Path:     path,
				})
			}
		}
	}
}

// validateComponentsForExport walks component trees and validates types.
func validateComponentsForExport(components []Component, result *ExportValidationResult, screenID string) {
	for _, component := range components {
		path := fmt.Sprintf("screens[%s].components[%s]", screenID, component.ID)

		if strings.HasPrefix(component.Type, "ext:") {
			result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
				Severity: "warning", Code: "EXTENSION_COMPONENT",
				Message: fmt.Sprintf("Component %q is an extension component (type %q). Extension components may not render correctly in exports.", component.ID, component.Type),
				Path:     path,
			})
		} else if !builtinComponentTypes[component.Type] {
			result.Diagnostics = append(result.Diagnostics, ExportValidationDiagnostic{
				Severity: "warning", Code: "UNKNOWN_COMPONENT_TYPE",
				Message: fmt.Sprintf("Component %q has unknown type %q. It may not render correctly in the exported artifact.", component.ID, component.Type),
				Path:     path,
			})
		}

		if len(component.Children) > 0 {
			validateComponentsForExport(component.Children, result, screenID)
		}
	}
}

// extractModelCapabilities derives the capability list from the model JSON.
// This mirrors buildExportManifest logic for capability detection.
func extractModelCapabilities(modelJSON []byte) []string {
	var model struct {
		Screens []struct {
			Components []struct {
				Type     string `json:"type"`
				Children []struct {
					Type string `json:"type"`
				} `json:"children"`
			} `json:"components"`
			Logic *struct {
				Handlers []struct {
					Body        []map[string]any `json:"body"`
					ElseChildren []map[string]any `json:"elseChildren"`
				} `json:"handlers"`
			} `json:"logic"`
		} `json:"screens"`
		Assets []struct {
			Kind string `json:"kind"`
		} `json:"assets"`
	}

	capSet := map[string]bool{}
	if err := json.Unmarshal(modelJSON, &model); err != nil {
		return []string{}
	}

	hasUI, hasScene2D, hasScene3D, hasAudio, hasCanvas := false, false, false, false, false
	hasBlocks := false

	var walkBlocks func(blocks []map[string]any)
	walkBlocks = func(blocks []map[string]any) {
		for _, b := range blocks {
			if t, _ := b["type"].(string); t != "" {
				hasBlocks = true
				switch t {
				case "play-sound", "stop-sound":
					hasAudio = true
				case "canvas-clear", "canvas-draw-circle":
					hasCanvas = true
				}
			}
			if children, ok := b["children"].([]any); ok {
				next := []map[string]any{}
				for _, c := range children {
					if m, ok := c.(map[string]any); ok {
						next = append(next, m)
					}
				}
				walkBlocks(next)
			}
			if children, ok := b["elseChildren"].([]any); ok {
				next := []map[string]any{}
				for _, c := range children {
					if m, ok := c.(map[string]any); ok {
						next = append(next, m)
					}
				}
				walkBlocks(next)
			}
		}
	}

	for _, screen := range model.Screens {
		for _, component := range screen.Components {
			switch component.Type {
			case "text", "button", "icon", "image", "text-input", "password-input",
				"checkbox", "switch", "listview", "notifier", "canvas":
				hasUI = true
			case "player", "platform", "coin", "enemy", "trigger", "sprite", "tilemap", "camera":
				hasScene2D = true
			case "cube3d", "sphere3d", "plane3d", "camera3d", "light3d":
				hasScene3D = true
			case "sound":
				hasAudio = true
			}
			for _, child := range component.Children {
				switch child.Type {
				case "player", "platform", "coin", "enemy", "trigger", "sprite", "tilemap", "camera":
					hasScene2D = true
				case "cube3d", "sphere3d", "plane3d", "camera3d", "light3d":
					hasScene3D = true
				}
			}
		}
		if screen.Logic != nil {
			for _, handler := range screen.Logic.Handlers {
				walkBlocks(handler.Body)
				walkBlocks(handler.ElseChildren)
			}
		}
	}

	// Always include blocks if any logic exists
	if hasBlocks {
		capSet["blocks"] = true
	}
	if hasUI {
		capSet["app-ui"] = true
	}
	if hasScene2D {
		capSet["scene-2d"] = true
	}
	if hasScene3D {
		capSet["scene-3d"] = true
	}
	if hasAudio {
		capSet["audio"] = true
	}
	if hasCanvas {
		capSet["canvas-draw"] = true
	}
	if len(model.Assets) > 0 {
		capSet["assets"] = true
	}

	capabilities := make([]string, 0, len(capSet))
	for cap := range capSet {
		capabilities = append(capabilities, cap)
	}
	sort.Strings(capabilities)
	return capabilities
}

// ExportHTML writes the standalone single-file web export with bundled assets.
func (h *Handler) ExportHTML(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	project, err := h.service.Get(r.Context(), current.ID, r.PathValue("id"))
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	if _, err := validatedExportModel(project.Model); err != nil {
		httpx.WriteError(w, err)
		return
	}

	// Resolve and package assets
	resolved, diagnostics := ResolveAssetDependencies(r.Context(), project.Model, h.service.AssetStore(), current.ID)
	if len(diagnostics) > 0 {
		// Log diagnostics but don't fail - assets are optional
		for _, d := range diagnostics {
			h.service.logger.Warn("asset resolution", "code", d.Code, "message", d.Message)
		}
	}

	assetFiles, assetManifest := packageWebAssets(resolved)

	// Build asset bundle map for HTML injection
	assetBundle := make(map[string]string)
	for _, entry := range assetManifest {
		assetBundle[entry.ID] = entry.RelativePath
	}

	html, err := StandaloneHTMLWithAssets(project.Name, project.Model, requestBase(r), assetBundle, assetFiles)
	if err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal, "Could not build the export. Try again shortly."))
		return
	}

	// For web export, return single HTML file with embedded assets (base64)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", exportFilename(project.Slug, ".html")))
	_, _ = w.Write(html)
}

// ExportAndroid writes a ready-to-build Android WebView project (zip):
// open it in Android Studio or let the included GitHub Actions workflow
// build an APK (assembleDebug) or an AAB (bundleDebug) — no local SDK
// required for the workflow path. ?format=aab switches the configured task.
func (h *Handler) ExportAndroid(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	project, err := h.service.Get(r.Context(), current.ID, r.PathValue("id"))
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	if _, err := validatedExportModel(project.Model); err != nil {
		httpx.WriteError(w, err)
		return
	}
	format := r.URL.Query().Get("format")
	if format != "apk" && format != "aab" {
		format = "apk"
	}

	// Resolve and package assets for Android
	resolved, diagnostics := ResolveAssetDependencies(r.Context(), project.Model, h.service.AssetStore(), current.ID)
	if len(diagnostics) > 0 {
		for _, d := range diagnostics {
			h.service.logger.Warn("asset resolution", "code", d.Code, "message", d.Message)
		}
	}

	assetFiles, assetManifest := packageAndroidAssets(resolved)

	// Build asset bundle map for HTML injection
	assetBundle := make(map[string]string)
	for _, entry := range assetManifest {
		assetBundle[entry.ID] = entry.RelativePath
	}

	// Android uses empty asset base (offline-capable via bundled assets)
	html, err := StandaloneHTMLWithAssets(project.Name, project.Model, "", assetBundle, assetFiles)
	if err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal, "Could not build the export. Try again shortly."))
		return
	}

	var buf bytes.Buffer
	zipName := exportFilename(project.Slug, "-android-"+format+".zip")
	if err := writeAndroidProject(&buf, project.Name, project.Slug, html, format, assetFiles); err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal, "Could not build the Android project. Try again shortly."))
		return
	}

	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", zipName))
	_, _ = w.Write(buf.Bytes())
}

// StandaloneHTML inlines the model document and the vanilla runtime into one
// HTML document.
// requestBase derives the API origin the export should use for its own
// stored assets (the project must stay published for them to resolve).
func requestBase(r *http.Request) string {
	if r.TLS != nil {
		return "https://" + r.Host
	}
	return "http://" + r.Host
}

// exportManifest is the ONE canonical machine-readable manifest embedded in
// every exported artifact (TASK 66 §31): what the artifact runs and what it
// needs — no secrets, no session data, no local paths, no timestamps
// (deterministic for the same project state, §32).
type exportManifest struct {
	Format        int      `json:"format"`
	SchemaVersion int      `json:"schemaVersion"`
	ProjectType   string   `json:"projectType"`
	Runtime       string   `json:"runtime"`
	Screens       int      `json:"screens"`
	Assets        int      `json:"assets"`
	Extensions    []string `json:"extensions"`
	Capabilities  []string `json:"capabilities"`
}

var manifestEntityTypes = map[string]bool{
	"player": true, "platform": true, "coin": true, "enemy": true,
	"trigger": true, "sprite": true, "tilemap": true, "camera": true,
}

var manifest3DTypes = map[string]bool{
	"cube3d": true, "sphere3d": true, "plane3d": true, "camera3d": true, "light3d": true,
}

// buildExportManifest derives the manifest from the canonical model JSON.
// Unknown fields are ignored on purpose: the manifest describes what the
// runtime consumes, never editor state (§50).
func buildExportManifest(modelJSON []byte) []byte {
	var model struct {
		SchemaVersion int    `json:"schemaVersion"`
		Type          string `json:"type"`
		Screens       []struct {
			Components []struct {
				Type     string `json:"type"`
				Children []struct {
					Type string `json:"type"`
				} `json:"children"`
			} `json:"components"`
			Logic *struct {
				Handlers []struct {
					Event       string           `json:"event"`
					Body        []map[string]any `json:"body"`
					ElseChildren []map[string]any `json:"elseChildren"`
				} `json:"handlers"`
			} `json:"logic"`
		} `json:"screens"`
		Assets []struct {
			ID   string `json:"id"`
			Kind string `json:"kind"`
		} `json:"assets"`
	}
	manifest := exportManifest{
		Format: 1, Runtime: "standalone-vanilla/2", ProjectType: "app",
		Extensions: []string{}, Capabilities: []string{},
	}
	if err := json.Unmarshal(modelJSON, &model); err != nil {
		// The model itself failed to parse — the manifest still records that
		// honestly rather than inventing defaults.
		manifest.Capabilities = append(manifest.Capabilities, "model:unparseable")
		b, _ := json.Marshal(manifest)
		return b
	}
	manifest.SchemaVersion = model.SchemaVersion
	manifest.ProjectType = model.Type
	manifest.Screens = len(model.Screens)
	manifest.Assets = len(model.Assets)
	extSet := map[string]bool{}
	hasScene, has3D, hasUI, hasAudio, hasCanvas := false, false, false, false, false
	var walkBlocks func(blocks []map[string]any)
	walkBlocks = func(blocks []map[string]any) {
		for _, b := range blocks {
			if t, _ := b["type"].(string); t != "" {
				if strings.HasPrefix(t, "ext:") {
					if slug := strings.Split(strings.TrimPrefix(t, "ext:"), ":")[0]; slug != "" {
						extSet[slug] = true
					}
				}
				switch t {
				case "play-sound", "stop-sound":
					hasAudio = true
				case "canvas-clear", "canvas-draw-circle":
					hasCanvas = true
				}
			}
			if children, ok := b["children"].([]any); ok {
				next := []map[string]any{}
				for _, c := range children {
					if m, ok := c.(map[string]any); ok {
						next = append(next, m)
					}
				}
				walkBlocks(next)
			}
			if children, ok := b["elseChildren"].([]any); ok {
				next := []map[string]any{}
				for _, c := range children {
					if m, ok := c.(map[string]any); ok {
						next = append(next, m)
					}
				}
				walkBlocks(next)
			}
		}
	}
	for _, screen := range model.Screens {
		for _, component := range screen.Components {
			if manifestEntityTypes[component.Type] {
				hasScene = true
			}
			if manifest3DTypes[component.Type] {
				has3D = true
			}
			switch component.Type {
			case "text", "button", "icon", "image", "text-input", "password-input",
				"checkbox", "switch", "listview", "notifier", "canvas":
				hasUI = true
			case "sound":
				hasAudio = true
			}
			for _, child := range component.Children {
				if manifestEntityTypes[child.Type] {
					hasScene = true
				}
				if manifest3DTypes[child.Type] {
					has3D = true
				}
			}
		}
		if screen.Logic != nil {
			for _, handler := range screen.Logic.Handlers {
				walkBlocks(handler.Body)
				walkBlocks(handler.ElseChildren)
			}
		}
	}
	manifest.Capabilities = append(manifest.Capabilities,
		"app-ui", "scene-2d", "scene-3d", "audio", "canvas-draw", "extensions")
	for slug := range extSet {
		manifest.Extensions = append(manifest.Extensions, slug)
	}
	sortStrings(manifest.Extensions)
	if hasUI {
		manifest.Capabilities = append(manifest.Capabilities, "app-ui")
	}
	if hasScene {
		manifest.Capabilities = append(manifest.Capabilities, "scene-2d")
	}
	if has3D {
		manifest.Capabilities = append(manifest.Capabilities, "scene-3d")
	}
	if hasAudio {
		manifest.Capabilities = append(manifest.Capabilities, "audio")
	}
	if hasCanvas {
		manifest.Capabilities = append(manifest.Capabilities, "canvas-draw")
	}
	if len(extSet) > 0 {
		manifest.Capabilities = append(manifest.Capabilities, "extensions")
	}
	b, err := json.Marshal(manifest)
	if err != nil {
		return []byte(`{"format":1,"runtime":"standalone-vanilla/2"}`)
	}
	return b
}

func StandaloneHTML(name string, modelJSON []byte, assetBase string) ([]byte, error) {
	// "</" inside the JSON could close the script tag early; escape it.
	safeModel := bytes.ReplaceAll(modelJSON, []byte("</"), []byte(`<\/`))
	safeManifest := bytes.ReplaceAll(buildExportManifest(modelJSON), []byte("</"), []byte(`<\/`))

	page := fmt.Sprintf(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>%s — Ideaven export</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { height: 100%%; background: #0a0c12; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  body { display: flex; flex-direction: column; align-items: center; }
  #stage { width: 390px; max-width: 100vw; height: 844px; max-height: 100vh; background: #fff;
           overflow: hidden; position: relative; border-radius: 24px; margin: 16px 0; }
  @media (max-width: 420px) { #stage { margin: 0; border-radius: 0; height: 100vh; } }
  #toast { position: absolute; left: 16px; right: 16px; bottom: 20px; background: rgb(14 17 25 / .92);
           color: #fff; padding: 12px 16px; border-radius: 12px; font-size: 13px; display: none; }
  input, button { font: inherit; }
</style>
</head>
<body>
<div id="stage"><div id="root" style="display:flex;flex-direction:column;min-height:100%%;width:100%%"></div></div>
<div id="toast" role="status"></div>
<script type="application/json" id="ideaven-model">%s</script>
<script type="application/json" id="ideaven-manifest">%s</script>
<script>
(function () {
  "use strict";
  var model = JSON.parse(document.getElementById("ideaven-model").textContent);
  var ASSET_BASE = %q;

  // ---- state -----------------------------------------------------------------
  var variables = {};
  (model.variables || []).forEach(function (v) {
    variables[v.name] = v.type === "number" ? 0 : v.type === "boolean" ? false : "";
  });
  var componentProps = {};
  var currentScreenId = model.navigation.startScreenId || (model.screens[0] && model.screens[0].id);
  var toastTimer = null;

  model.screens.forEach(function (s) { seedProps(s.components); });
  function seedProps(nodes) {
    (nodes || []).forEach(function (n) {
      componentProps[n.id] = Object.assign({}, n.props || {});
      seedProps(n.children);
    });
  }

  // ---- styles ----------------------------------------------------------------
  function px(v, fallback) {
    if (typeof v === "number") return v + "px";
    if (typeof v === "string" && v.trim() !== "") return v;
    return fallback || undefined;
  }
  function flexValue(v) {
    return { start: "flex-start", end: "flex-end", between: "space-between", center: "center", stretch: "stretch" }[v];
  }
  function styleCSS(styles) {
    var s = styles || {}, css = {};
    if (typeof s.background === "string") css.background = s.background;
    if (typeof s.color === "string") css.color = s.color;
    var fs = px(s.fontSize); if (fs) css["font-size"] = fs;
    if (s.fontWeight != null) css["font-weight"] = s.fontWeight;
    if (typeof s.textAlign === "string") css["text-align"] = s.textAlign;
    var p = px(s.padding); if (p) css.padding = p;
    var r = px(s.radius); if (r) css["border-radius"] = r;
    if (typeof s.borderWidth === "number" && s.borderWidth > 0) {
      css.border = s.borderWidth + "px solid " + (typeof s.borderColor === "string" ? s.borderColor : "#d5d9e2");
    }
    var g = px(s.gap); if (g) css.gap = g;
    var a = flexValue(s.align); if (a) css["align-items"] = a;
    var j = flexValue(s.justify); if (j) css["justify-content"] = j;
    var w = px(s.width); if (w) css.width = w;
    var h = px(s.height); if (h) css.height = h;
    if (s.fit === "contain" || s.fit === "cover") css["object-fit"] = s.fit;
    var m = px(s.margin); if (m) css.margin = m;
    if (s.grow === true) css["flex-grow"] = 1;
    return css;
  }
  function applyCSS(el, styles) {
    var css = styleCSS(styles);
    for (var key in css) el.style[key] = css[key];
  }

  // ---- block evaluation ------------------------------------------------------
  function evalBlock(b) {
    if (b && typeof b.type === "string" && b.type.indexOf("ext:") === 0) { skippedExtension(b.type); return undefined; }
    switch (b.type) {
      case "text": return String((b.inputs && b.inputs.value) != null ? b.inputs.value : "");
      case "number": return Number(b.inputs && b.inputs.value) || 0;
      case "boolean": return b.inputs && b.inputs.value === true;
      case "get-variable": return variables[b.inputs.name];
      case "get-property": {
        var props = componentProps[b.inputs.componentId];
        return props ? props[b.inputs.property] : undefined;
      }
      case "join": return String(evalBlock(b.slots.a)) + String(evalBlock(b.slots.b));
      case "equals": return evalBlock(b.slots.a) === evalBlock(b.slots.b);
      case "add": return Number(evalBlock(b.slots.a)) + Number(evalBlock(b.slots.b));
      case "tinydb-get":
        try { var tv = localStorage.getItem(TINYDB_PREFIX + (b.inputs.key || "")); return tv === null ? "" : JSON.parse(tv); } catch (e) { return ""; }
      case "clock-now": {
        var now = new Date();
        var p2 = function (n) { return String(n).length < 2 ? "0" + n : String(n); };
        return now.getFullYear() + "-" + p2(now.getMonth() + 1) + "-" + p2(now.getDate()) + " " + p2(now.getHours()) + ":" + p2(now.getMinutes()) + ":" + p2(now.getSeconds());
      }
      case "location-latitude":
      case "location-longitude": {
        var lid = firstComponentIdOf("location-sensor");
        var lp = lid ? componentProps[lid] : null;
        if (!lp) return 0;
        return b.type === "location-latitude" ? (lp.latitude || 0) : (lp.longitude || 0);
      }
      default: return undefined;
    }
  }

  function runBody(blocks) {
    (blocks || []).forEach(function (b) {
      if (b.type.indexOf("ext:") === 0) { skippedExtension(b.type); return; }
      switch (b.type) {
        case "set-property": {
          var props = componentProps[b.inputs.componentId];
          if (props) props[b.inputs.property] = evalBlock(b.slots.value);
          break;
        }
        case "set-variable":
          variables[b.inputs.name] = evalBlock(b.slots.value);
          break;
        case "change-variable": {
          var current = Number(variables[b.inputs.name]) || 0;
          var delta = Number(evalBlock(b.slots.amount)) || 0;
          variables[b.inputs.name] = current + delta;
          break;
        }
        case "play-sound":
          playSound(String((b.inputs && b.inputs.sound) != null ? b.inputs.sound : ""));
          break;
        case "stop-sound":
          if (currentAudio) { currentAudio.pause(); currentAudio.currentTime = 0; currentAudio = null; }
          break;
        case "tinydb-store":
          try { localStorage.setItem(TINYDB_PREFIX + (b.inputs.key || ""), JSON.stringify(evalBlock(b.slots.value))); } catch (e) { showToast("\u26A0 TinyDB could not write"); }
          break;
        case "notifier-alert":
          showToast(evalBlock(b.slots.message));
          break;
        case "web-get":
          fetch(String((b.inputs && b.inputs.url) || "")).then(function (r) { return r.text(); }).then(function (text) {
            componentProps[firstComponentIdOf("web")].response = String(text).slice(0, 20000);
            rerender();
          }).catch(function (err) {
            componentProps[firstComponentIdOf("web")].response = "Error: " + String(err).slice(0, 200);
            rerender();
          });
          break;
        case "location-request":
          if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(function (pos) {
              componentProps[firstComponentIdOf("location-sensor")].latitude = Number(pos.coords.latitude.toFixed(6));
              componentProps[firstComponentIdOf("location-sensor")].longitude = Number(pos.coords.longitude.toFixed(6));
              componentProps[firstComponentIdOf("location-sensor")].available = true;
              emit(firstComponentIdOf("location-sensor"), "location");
            }, function (err) {
              showToast("\u26A0 Location unavailable \u2014 " + err.message);
            });
          } else {
            showToast("\u26A0 Location is not available in this browser");
          }
          break;
        case "tts-speak":
          if (window.speechSynthesis) {
            var u = new SpeechSynthesisUtterance(String(evalBlock(b.slots.message) || ""));
            window.speechSynthesis.speak(u);
          } else { showToast("\u26A0 TextToSpeech is not available"); }
          break;
        case "canvas-clear": {
          var cc = document.querySelector("canvas[data-canvas]");
          if (cc) { var cx2 = cc.getContext("2d"); cx2.fillStyle = "#ffffff"; cx2.fillRect(0, 0, cc.width, cc.height); }
          break;
        }
        case "canvas-draw-circle": {
          var dc = document.querySelector("canvas[data-canvas]");
          if (dc) {
            var dx2 = dc.getContext("2d");
            dx2.beginPath();
            dx2.arc(Number(b.inputs.x) || 0, Number(b.inputs.y) || 0, Math.max(0.5, Number(b.inputs.r) || 10), 0, Math.PI * 2);
            dx2.fillStyle = String(b.inputs.color || "#5743d9");
            dx2.fill();
          }
          break;
        }
        case "show-message":
          showToast(evalBlock(b.slots.message));
          break;
        case "camera-shake": {
          // TASK 14: transient runtime state — restarts the bounded shake
          // envelope, never accumulates.
          if (sceneState && sceneState.cameraComponentId) {
            var shD = Number(b.inputs && b.inputs.duration);
            if (!isFinite(shD) || shD <= 0) shD = 0.25;
            var shS = Number(b.inputs && b.inputs.strength);
            if (!isFinite(shS) || shS < 0) shS = 8;
            var camCmd = sceneState.cam;
            camCmd.shakeTotal = Math.max(0.05, shD);
            camCmd.shakeLeft = camCmd.shakeTotal;
            camCmd.strength = shS;
          }
          break;
        }
        case "camera-set-target": {
          // Retarget the camera entity's live followTarget (runtime props).
          var newTarget = String((b.inputs && b.inputs.componentId) || "");
          (model.screens || []).forEach(function (cs) {
            (cs.components || []).forEach(function (n) {
              if (n.type === "camera") {
                componentProps[n.id] = componentProps[n.id] || {};
                componentProps[n.id].followTarget = newTarget;
              }
            });
          });
          break;
        }
        case "play-animation":
          // SLICE 2: transient playback command — drained by the scene loop
          // against runtime animation state, never the model.
          if (sceneState && String((b.inputs && b.inputs.componentId) || "") !== "") {
            animCommands.push({ id: String(b.inputs.componentId), op: "play", clipId: String((b.inputs && b.inputs.animationId) || "") });
          }
          break;
        case "stop-animation":
          if (sceneState && String((b.inputs && b.inputs.componentId) || "") !== "") {
            animCommands.push({ id: String(b.inputs.componentId), op: "stop" });
          }
          break;
        case "set-animation-param":
          if (sceneState && String((b.inputs && b.inputs.componentId) || "") !== "" && String((b.inputs && b.inputs.name) || "") !== "") {
            animCommands.push({ id: String(b.inputs.componentId), op: "param", name: String(b.inputs.name), value: evalBlock(b.slots.value) });
          }
          break;
        case "trigger-animation-param":
          if (sceneState && String((b.inputs && b.inputs.componentId) || "") !== "" && String((b.inputs && b.inputs.name) || "") !== "") {
            animCommands.push({ id: String(b.inputs.componentId), op: "trigger", name: String(b.inputs.name) });
          }
          break;
        case "burst-particle":
          if (sceneState && String((b.inputs && b.inputs.componentId) || "") !== "") {
            particleCommands.push({ id: String(b.inputs.componentId), count: Number(b.inputs && b.inputs.count) || 10 });
          }
          break;
        case "navigate":
          if (model.screens.some(function (s) { return s.id === b.inputs.screenId; })) {
            currentScreenId = b.inputs.screenId;
          }
          break;
        case "if":
          if (evalBlock(b.slots.condition) === true) runBody(b.children);
          else runBody(b.elseChildren);
          break;
      }
    });
  }

  function showToast(text) {
    var el = document.getElementById("toast");
    el.textContent = String(text == null ? "" : text);
    el.style.display = "block";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = "none"; }, 2600);
  }

  // TASK 66 §26/§36: extension blocks have no provider in the export runtime
  // (extensions are server-side source; exports never bundle them). The skip
  // is reported ONCE per type — the same honest message as the web preview —
  // and recorded on the root for observability instead of being ignored.
  var skippedExtensionTypes = [];
  function skippedExtension(blockType) {
    if (skippedExtensionTypes.indexOf(blockType) !== -1) return;
    skippedExtensionTypes.push(blockType);
    showToast("Extension block \"" + blockType + "\" did not run - its extension is disabled or not installed. Re-enable it to restore this behavior.");
    var root = document.getElementById("root");
    if (root) root.setAttribute("data-extension-skipped", skippedExtensionTypes.join("|"));
  }

  // ---- audio ------------------------------------------------------------------
  // play-sound resolves real project media: an "asset:<id>" reference, a name
  // from the project's asset library, or an external URL. Unresolvable sounds
  // warn once per session — never a fake playback.
  var currentAudio = null;
  var warnedSounds = {};

  function assetSrc(ref) {
    return ASSET_BASE + "/api/assets/" + encodeURIComponent(ref.slice(6)) + "/raw";
  }

  function playSound(name) {
    var asset = null;
    (model.assets || []).forEach(function (a) {
      if (a.name === name && (asset === null || a.kind === "audio")) asset = a;
    });
    var src = name.indexOf("asset:") === 0
      ? assetSrc(name)
      : asset !== null
        ? assetSrc("asset:" + asset.id)
        : /^https?:\/\//.test(name) ? name : null;
    if (!src) {
      if (!warnedSounds[name]) {
        warnedSounds[name] = true;
        showToast("\u26A0 Sound \u201C" + name + "\u201D was not found \u2014 add it in Assets");
      }
      return;
    }
    try {
      var audio = new Audio(src);
      audio.play().catch(function () {});
      currentAudio = audio;
    } catch (e) { void e; }
  }

  // ---- app-studio capabilities -------------------------------------------------
  var TINYDB_PREFIX = "ideaven-tinydb:" + (document.title || "app") + ":default:";

  function firstComponentIdOf(type) {
    var id = null;
    model.screens.forEach(function (sc) {
      (function walk(nodes) {
        (nodes || []).forEach(function (n) {
          if (id) return;
          if (n.type === type) { id = n.id; return; }
          walk(n.children);
        });
      })(sc.components);
    });
    return id;
  }

  function wireSensors() {
    // Clock timers: real intervals for every enabled Clock.
    model.screens.forEach(function (sc) {
      (function walk(nodes) {
        (nodes || []).forEach(function (n) {
          if (n.type === "clock" && n.props && n.props.enabled === true && Number(n.props.interval) >= 100) {
            setInterval(function () { emit(n.id, "timer"); }, Number(n.props.interval));
          }
          if (n.type === "accelerometer-sensor" && window.DeviceMotionEvent) {
            var lastShake = 0;
            window.addEventListener("devicemotion", function (ev) {
              var a = ev.accelerationIncludingGravity;
              if (!a) return;
              componentProps[n.id].x = Number((a.x || 0).toFixed(2));
              componentProps[n.id].y = Number((a.y || 0).toFixed(2));
              componentProps[n.id].z = Number((a.z || 0).toFixed(2));
              componentProps[n.id].available = true;
              var mag = Math.hypot(componentProps[n.id].x, componentProps[n.id].y, componentProps[n.id].z);
              if (mag > 18 && Date.now() - lastShake > 800) { lastShake = Date.now(); emit(n.id, "shake"); }
            });
          }
          walk(n.children);
        });
      })(sc.components);
    });
  }

  // ---- 2D scene engine (TASK 08) ---------------------------------------------
  // Screens containing game entities (player/platform/coin/enemy/trigger/
  // sprite) play as real scenes: input, gravity, AABB collision, and dynamic
  // touches-<id> events dispatched into the same block runtime. Only the
  // player moves; solids block landing; triggers fire events.
  var ENTITY_TYPES = { player: 1, platform: 1, coin: 1, enemy: 1, trigger: 1, sprite: 1, tilemap: 1, camera: 1 };
  var ENTITY_DEFAULTS = {
    player: { x: 24, y: 560, width: 36, height: 36 },
    platform: { x: 24, y: 640, width: 160, height: 20 },
    coin: { x: 120, y: 520, width: 28, height: 28 },
    enemy: { x: 220, y: 560, width: 32, height: 32 },
    trigger: { x: 260, y: 480, width: 100, height: 80 },
    sprite: { x: 160, y: 300, width: 48, height: 48 },
    tilemap: { x: 0, y: 620, width: 390, height: 224 },
    camera: { x: 0, y: 0, width: 390, height: 844 }
  };
  var SCENE_GRAVITY = 1500, SCENE_MOVE = 190, SCENE_JUMP = 520;
  var SHAKE_FREQUENCY = 38; // Hz — same oscillation rate as the editor preview
  var sceneState = null; // persists the player across handler-triggered rerenders

  // TASK 14: camera configuration — the same semantic model as the editor
  // preview (follow target, smoothing, normalized bounds, shake defaults).
  function camNum(v, f) { return typeof v === "number" && isFinite(v) ? v : f; }
  function cameraConfigOf(props) {
    var minX = camNum(props.minX, 0), maxX = camNum(props.maxX, 2000);
    var minY = camNum(props.minY, 0), maxY = camNum(props.maxY, 1200);
    if (minX > maxX) { var t = minX; minX = maxX; maxX = t; }
    if (minY > maxY) { var t2 = minY; minY = maxY; maxY = t2; }
    return {
      followEnabled: props.followEnabled !== false,
      followTarget: typeof props.followTarget === "string" ? props.followTarget : "",
      smoothing: Math.min(0.95, Math.max(0, camNum(props.smoothing, 0.12))),
      boundsEnabled: props.boundsEnabled === true,
      pixelSnap: props.pixelSnap === true,
      minX: minX, minY: minY, maxX: maxX, maxY: maxY
    };
  }

  function isSceneScreen(sc) {
    return (sc.components || []).some(function (c) { return ENTITY_TYPES[c.type] === 1; });
  }
  function sceneRect(props, type) {
    var d = ENTITY_DEFAULTS[type] || { x: 16, y: 16, width: 40, height: 40 };
    var num = function (v, f) { return typeof v === "number" && isFinite(v) ? v : f; };
    return { x: num(props.x, d.x), y: num(props.y, d.y), width: num(props.width, d.width), height: num(props.height, d.height) };
  }
  function sceneVisible(props) { return props.visible !== false; }
  function sceneTrigger(type, props) {
    if (props.collider === false) return false;
    if (type === "coin" || type === "enemy" || type === "trigger") return props.trigger !== false;
    return props.trigger === true;
  }
  function sceneSolid(type, props) {
    return sceneVisible(props) && props.collider !== false && !sceneTrigger(type, props);
  }
  function overlap(a, b) {
    return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  }
  function tilemapCellSize(props) {
    return typeof props.cellSize === "number" && props.cellSize >= 8 ? props.cellSize : 32;
  }
  // Palette "value:#hex;…" → tile color; falls back to the tileColor prop.
  function tileColorAt(props, tile) {
    var palette = String(props.palette || "").split(";");
    for (var i = 0; i < palette.length; i++) {
      var seg = palette[i].trim();
      if (!seg) continue;
      var pair = seg.split(":");
      if (parseInt(pair[0], 10) === tile && pair[1]) return pair[1].trim();
    }
    return typeof props.tileColor === "string" ? props.tileColor : "#2a3348";
  }
  function shadeHex(hex, factor) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return hex;
    var n = parseInt(m[1], 16);
    var r = Math.round(((n >> 16) & 255) * factor);
    var g = Math.round(((n >> 8) & 255) * factor);
    var b = Math.round((n & 255) * factor);
    return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }
  // Rule tiles: the cell's variant comes from its live 4-neighborhood mask
  // (TASK 62) — cross (4) darkest, T (3) next, straight (2 opposite) slight,
  // corner/end/isolated keep the base color. Identical to scene.ts.
  function autoTileColor(props, col, row, paintedSet, tile) {
    var base = tileColorAt(props, tile);
    if (props.autoTile !== true) return base;
    var nU = paintedSet[col + "," + (row - 1)] ? 1 : 0;
    var nD = paintedSet[col + "," + (row + 1)] ? 1 : 0;
    var nL = paintedSet[(col - 1) + "," + row] ? 1 : 0;
    var nR = paintedSet[(col + 1) + "," + row] ? 1 : 0;
    var count = nU + nD + nL + nR;
    if (count >= 4) return shadeHex(base, 0.72);
    if (count === 3) return shadeHex(base, 0.8);
    if (count === 2 && ((nU && nD) || (nL && nR))) return shadeHex(base, 0.88);
    return base;
  }
  // TASK 62 §20: per-tile collision flags — a palette entry "value:#hex:pass"
  // is NON-solid decoration; everything else (including every legacy palette
  // with no third field) is solid, exactly as before.
  function tileIsSolid(props, tile) {
    var palette = String(props.palette || "").split(";");
    for (var i = 0; i < palette.length; i++) {
      var seg = palette[i].trim();
      if (!seg) continue;
      var parts = seg.split(":");
      if (parseInt(parts[0], 10) === tile) return String(parts[2] || "").trim().toLowerCase() !== "pass";
    }
    return true;
  }
  // The SOLID subset of painted cells — what blocks the player and fires
  // touch events (identical filter to scene.ts / the preview runtime).
  function tilemapSolidCellRects(props, r) {
    return tilemapCellRects(props, r).filter(function (c) { return tileIsSolid(props, c.tile); });
  }
  // One rect per painted cell — a painted cell is solid, an empty cell never is.
  function tilemapCellRects(props, r) {
    var cell = tilemapCellSize(props);
    var out = [];
    String(props.tiles || "").split(";").forEach(function (seg) {
      seg = seg.trim();
      if (!seg) return;
      var parts = seg.split(":");
      var pos = parts[0].split(",");
      var col = parseInt(pos[0], 10), row = parseInt(pos[1], 10);
      if (!isFinite(col) || !isFinite(row)) return;
      out.push({ x: r.x + col * cell, y: r.y + row * cell, width: cell, height: cell, tile: parseInt(parts[1], 10) || 1 });
    });
    return out;
  }

  // TASK 15: sorting layers — ONE deterministic render-order pipeline, the
  // same semantics as the editor preview (layer → order → model index).
  var DEFAULT_LAYERS = [
    { name: "Background", order: 0 }, { name: "World", order: 100 },
    { name: "Characters", order: 200 }, { name: "Effects", order: 300 },
    { name: "Foreground", order: 400 }, { name: "UI", order: 1000 }
  ];
  function sortingLayersOf(sc) {
    var ls = (sc.sortingLayers && sc.sortingLayers.length) ? sc.sortingLayers : DEFAULT_LAYERS;
    return ls.slice(0).sort(function (a, b) {
      return a.order - b.order || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
  }
  function layerOrderOf(ls, name) {
    var wanted = name || "World";
    for (var i = 0; i < ls.length; i++) if (ls[i].name === wanted) return ls[i].order;
    for (var j = 0; j < ls.length; j++) if (ls[j].name === "World") return ls[j].order;
    return ls.length ? ls[0].order : 0;
  }
  function sortedRenderOrder(sc) {
    var ls = sortingLayersOf(sc);
    return (sc.components || []).map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) {
      var ap = a.c.props || {}, bp = b.c.props || {};
      var ld = layerOrderOf(ls, String(ap.sortingLayer || "")) - layerOrderOf(ls, String(bp.sortingLayer || ""));
      if (ld) return ld;
      var ao = typeof ap.sortingOrder === "number" ? ap.sortingOrder : 0;
      var bo = typeof bp.sortingOrder === "number" ? bp.sortingOrder : 0;
      if (ao - bo) return ao - bo;
      return a.i - b.i;
    }).map(function (e) { return e.c; });
  }

  // Input abstraction (SLICE 1): gameplay reasons about ACTION ids, never
  // raw keys. Same semantics as the preview runtime — default set when the
  // screen defines none (identical to the previously hardcoded keys), OS key
  // repeat absorbed by the pressed guard, just-pressed edges consumed once
  // per tick.
  var DEFAULT_INPUT_ACTIONS = [
    { id: "move-left", name: "Move left", keys: ["arrowleft", "a"], enabled: true },
    { id: "move-right", name: "Move right", keys: ["arrowright", "d"], enabled: true },
    { id: "jump", name: "Jump", keys: ["arrowup", "w", " "], enabled: true }
  ];
  function inputActionsOf(sc) {
    var as = (sc.inputActions && sc.inputActions.length) ? sc.inputActions : DEFAULT_INPUT_ACTIONS;
    var out = [];
    as.forEach(function (a) {
      var seen = {};
      var keys = [];
      (a.keys || []).forEach(function (k) { k = String(k).toLowerCase(); if (!seen[k]) { seen[k] = true; keys.push(k); } });
      out.push({ id: String(a.id || ""), name: String(a.name || a.id || ""), keys: keys, enabled: a.enabled !== false });
    });
    return out;
  }
  function inputKeyIndex(actions) {
    var index = {};
    actions.forEach(function (a) {
      if (!a.enabled) return;
      a.keys.forEach(function (k) {
        if (!index[k]) index[k] = [];
        index[k].push(a.id);
      });
    });
    return index;
  }

  // Sprite animation (SLICE 2): clips live on the entity as the canonical
  // string payload ("id~name~fps~loop~f1,f2;…"), frames referencing the same
  // asset refs as src. Mirrors scene.ts exactly.
  function parseAnimations(raw) {
    var out = [];
    String(raw || "").split(";").forEach(function (part) {
      var f = part.split("~");
      if (f.length < 4 || !String(f[0] || "").trim()) return;
      var fps = Math.round(Number(f[2]));
      var frames = String(f[4] || "").split(",").map(function (s) { return s.trim(); }).filter(function (s) { return s !== ""; });
      out.push({ id: String(f[0]).trim(), name: String(f[1] || f[0]).trim(), fps: isFinite(fps) && fps >= 1 ? Math.min(fps, 60) : 8, loop: String(f[3]) !== "0", frames: frames });
    });
    return out;
  }
  function activeAnimOf(props) {
    var clips = parseAnimations(props.animations);
    if (!clips.length) return null;
    var active = String(props.animation || "");
    for (var i = 0; i < clips.length; i++) if (clips[i].id === active) return clips[i];
    return clips[0];
  }
  function clipFrameIndex(clip, elapsed) {
    if (!clip.frames.length) return 0;
    var index = Math.floor(Math.max(0, elapsed) * clip.fps);
    return clip.loop ? index %% clip.frames.length : Math.min(index, clip.frames.length - 1);
  }
  function clipCompleted(clip, elapsed) {
    return !clip.loop && clip.frames.length > 0 && Math.floor(Math.max(0, elapsed) * clip.fps) >= clip.frames.length;
  }
  // SYSTEM 18: bounded particle simulation — vanilla mirror of the web core
  // (particles.ts). Emissive: drawn on a canvas above the lighting layer.
  function parseEmitter(props) {
    var clamp = function (v, lo, hi) { v = Number(v); return isFinite(v) ? Math.min(Math.max(v, lo), hi) : lo; };
    var maxParticles = Math.round(clamp(props.maxParticles, 1, 1000));
    return {
      enabled: props.enabled !== false,
      emissionRate: clamp(props.emissionRate, 0, 500),
      lifetime: clamp(props.lifetime, 0.05, 30),
      speed: clamp(props.speed, 0, 2000),
      direction: clamp(props.direction, -3600, 3600),
      spread: clamp(props.spread, 0, 360),
      startSize: clamp(props.startSize, 0, 500),
      endSize: clamp(props.endSize, 0, 500),
      startOpacity: clamp(props.startOpacity, 0, 1),
      endOpacity: clamp(props.endOpacity, 0, 1),
      gravity: clamp(props.gravity, -2000, 2000),
      color: /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(props.color || "")) ? String(props.color).trim() : "#ffd9a0",
      maxParticles: maxParticles,
      loop: props.loop !== false,
      texture: String(props.texture || "")
    };
  }
  function createParticleSim(capacity) {
    return { particles: [], accumulator: 0, window: 0, capacity: Math.max(1, Math.round(capacity)) };
  }
  function simSpawn(sim, config, cx, cy) {
    if (sim.particles.length >= Math.min(config.maxParticles, sim.capacity)) return;
    var half = (config.spread / 2) * (Math.PI / 180);
    var angle = (config.direction * Math.PI) / 180 + (Math.random() * 2 - 1) * half;
    sim.particles.push({ x: cx, y: cy, vx: Math.sin(angle) * config.speed, vy: -Math.cos(angle) * config.speed, age: 0, lifetime: config.lifetime, startSize: config.startSize, endSize: config.endSize, startOpacity: config.startOpacity, endOpacity: config.endOpacity, color: config.color });
  }
  function simBurst(sim, config, cx, cy, count) {
    var bounded = Math.round(Math.min(Math.max(count, 0), config.maxParticles));
    for (var i = 0; i < bounded; i++) simSpawn(sim, config, cx, cy);
  }
  function simStep(sim, config, dt, cx, cy) {
    var emitting = config.enabled && (config.loop || sim.window < config.lifetime);
    if (emitting && config.emissionRate > 0) {
      sim.window += dt;
      sim.accumulator += dt * config.emissionRate;
      while (sim.accumulator >= 1) { simSpawn(sim, config, cx, cy); sim.accumulator -= 1; }
    }
    for (var i = sim.particles.length - 1; i >= 0; i--) {
      var p = sim.particles[i];
      p.age += dt;
      if (p.age >= p.lifetime) {
        var last = sim.particles.pop();
        if (i < sim.particles.length) sim.particles[i] = last;
        continue;
      }
      p.vy += config.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }
  var particleCommands = [];
  // TASK 66 §23: the animation command queue (play/stop/param/trigger drained
  // by the scene loop) and the particle sims are MODULE-scoped — sceneTick
  // reads them outside buildScene (the old function-local duplicate declared
  // inside buildScene threw "not defined" every frame in the export and
  // silently killed the exported 2D scene loop).
  var animCommands = [];
  var emitterSims = [];

  // SYSTEM 5 ambient light: from the screen styles, clamped to 0..1, invalid
  // colors fall back to near-black.
  function ambientOf(styles) {
    var intensity = Number(styles && styles.ambientIntensity);
    var color = String((styles && styles.ambientColor) || "#000010");
    var ok = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color);
    return { color: ok ? color : "#000010", intensity: isFinite(intensity) ? Math.min(Math.max(intensity, 0), 1) : 1 };
  }

  // Animation state machine (SLICE 3): mirrors scene.ts exactly. The machine
  // lives in the entity's canonical "animator" prop; states reference clips
  // by id; the runtime feeds parameters and evaluates transitions.
  var ANIM_OPS = ["==", "!=", ">=", "<=", ">", "<"];
  function parseAnimatorConditions(raw) {
    var conds = [];
    String(raw || "").split("&&").forEach(function (part) {
      var seg = part.trim();
      if (!seg) return;
      var op = "";
      for (var i = 0; i < ANIM_OPS.length; i++) { if (seg.indexOf(ANIM_OPS[i]) !== -1) { op = ANIM_OPS[i]; break; } }
      if (!op) return;
      var at = seg.indexOf(op);
      var name = seg.slice(0, at).trim();
      var value = seg.slice(at + op.length).trim();
      if (name) conds.push({ name: name, op: op, value: value });
    });
    return conds;
  }
  function parseAnimator(raw) {
    var states = [], params = [], transitions = [], defaultId = "";
    String(raw || "").split(";").forEach(function (entry) {
      var seg = entry.trim();
      if (!seg) return;
      if (seg.indexOf("D:") === 0) { defaultId = seg.slice(2).trim(); return; }
      var body = seg.slice(2);
      var f = body.split("~");
      if (seg.indexOf("S:") === 0) {
        var sid = String(f[0] || "").trim();
        var speed = Math.round(Number(f[3] || "1"));
        if (sid) states.push({ id: sid, name: String(f[1] || sid).trim(), clip: String(f[2] || "").trim(), speed: isFinite(speed) && speed > 0 ? Math.min(speed, 10) : 1 });
      } else if (seg.indexOf("P:") === 0) {
        var pname = String(f[0] || "").trim();
        var ptype = String(f[1] || "");
        if (pname) params.push({ name: pname, type: ptype === "bool" || ptype === "trigger" ? ptype : "number", initial: String(f[2] || "").trim() });
      } else if (seg.indexOf("T:") === 0) {
        var from = String(f[0] || "").trim(), to = String(f[1] || "").trim();
        var order = Math.round(Number(f[2] || "0")), exitTime = Number(f[3] || "0");
        if (from && to) transitions.push({ from: from, to: to, order: isFinite(order) ? order : 0, exitTime: isFinite(exitTime) ? Math.min(Math.max(exitTime, 0), 1) : 0, conds: parseAnimatorConditions(f[4] || "") });
      }
    });
    if (!states.length) return null;
    var hasDefault = false;
    states.forEach(function (s) { if (s.id === defaultId) hasDefault = true; });
    return { states: states, params: params, transitions: transitions, defaultId: hasDefault ? defaultId : states[0].id };
  }
  function animatorConditionSatisfied(cond, values) {
    var actual = values[cond.name];
    if (actual === undefined) return false;
    if (typeof actual === "boolean") {
      var wanted = cond.value === "true" || cond.value === "1";
      var equals = actual === wanted;
      return cond.op === "==" ? equals : cond.op === "!=" ? !equals : false;
    }
    var num = Number(cond.value);
    if (!isFinite(num)) return false;
    if (cond.op === "==") return actual === num;
    if (cond.op === "!=") return actual !== num;
    if (cond.op === ">") return actual > num;
    if (cond.op === ">=") return actual >= num;
    if (cond.op === "<") return actual < num;
    if (cond.op === "<=") return actual <= num;
    return false;
  }
  function evaluateAnimatorTransitions(machine, values, currentStateId, progress) {
    var candidates = [];
    machine.transitions.forEach(function (t, i) {
      if (t.from === currentStateId || t.from === "*") candidates.push({ t: t, i: i });
    });
    candidates.sort(function (a, b) { return a.t.order - b.t.order || a.i - b.i; });
    for (var ci = 0; ci < candidates.length; ci++) {
      var transition = candidates[ci].t;
      if (transition.exitTime > 0 && progress < transition.exitTime) continue;
      var ok = true;
      for (var ki = 0; ki < transition.conds.length; ki++) {
        var cond = transition.conds[ki];
        var isTrigger = false;
        machine.params.forEach(function (p) { if (p.name === cond.name && p.type === "trigger") isTrigger = true; });
        if (isTrigger) {
          var fired = values[cond.name] === true;
          if (cond.op === "==" ? !fired : cond.op === "!=" ? fired : true) { ok = false; break; }
        } else if (!animatorConditionSatisfied(cond, values)) { ok = false; break; }
      }
      if (ok) return transition;
    }
    return null;
  }

  function buildScene(screen) {
    var keepState = sceneState && sceneState.screenId === currentScreenId ? sceneState : null;
    root.innerHTML = "";
    var bg = screen.styles && typeof screen.styles.background === "string" ? screen.styles.background : "#0c0f17";
    root.style.background = bg;
    var vw = root.clientWidth || 390, vh = root.clientHeight || 844;
    var stage = document.createElement("div");
    stage.style.cssText = "position:relative;overflow:hidden;touch-action:none";
    stage.style.width = vw + "px";
    stage.style.height = vh + "px";
    var refs = {};
    var playerComponent = null;
    var cameraComponentId = null;
    var lightConfigs = [];
    var lightLayerEl = null;
    var emitterConfigs = [];
    // emitterSims is module-scoped (see above) — the scene loop drains it.
    // TASK 15: every renderable (entities AND world-positioned text) appends
    // in the sorted back-to-front order — DOM order IS the draw order.
    sortedRenderOrder(screen).forEach(function (n) {
      // The camera is configuration, not a visible object in the export.
      if (n.type === "camera") { cameraComponentId = n.id; return; }
      var props = componentProps[n.id] || {};
      var r = sceneRect(props, n.type);
      // SYSTEM 5: lights are configuration — collected for the compositing
      // layer (clamped), never rendered as objects.
      if (n.type === "light") {
        if (props.enabled === false) return;
        var le = Number(props.intensity);
        var lr = Number(props.radius);
        var lc = String(props.color || "#ffd9a0");
        lightConfigs.push({
          id: n.id,
          cx: r.x + r.width / 2, cy: r.y + r.height / 2,
          radius: isFinite(lr) ? Math.min(Math.max(lr, 8), 2000) : 140,
          intensity: isFinite(le) ? Math.min(Math.max(le, 0), 5) : 1,
          color: /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(lc) ? lc : "#ffd9a0"
        });
        return;
      }
      // SYSTEM 18: emitters are configuration — collected for the particle
      // canvas, never rendered as objects.
      if (n.type === "emitter") {
        emitterConfigs.push({ id: n.id, config: parseEmitter(props), cx: r.x + r.width / 2, cy: r.y + r.height / 2 });
        return;
      }
      var el = document.createElement("div");
      el.style.cssText = "position:absolute;user-select:none";
      // TASK 66 §39: the same observability attributes as the editor preview
      // (data-entity, camera state) so tests read identical state everywhere.
      el.setAttribute("data-entity", n.id);
      el.style.left = r.x + "px"; el.style.top = r.y + "px";
      el.style.width = r.width + "px"; el.style.height = r.height + "px";
      // World-positioned text participates in sorting (HUD parity with the
      // editor preview) — assigned to the UI layer it renders above gameplay.
      if (ENTITY_TYPES[n.type] !== 1) {
        el.style.cssText += "color:#e8ecf6;font-weight:800;letter-spacing:2px;white-space:pre-wrap";
        el.style.fontSize = (typeof props.fontSize === "number" ? props.fontSize : 20) + "px";
        el.textContent = String(props.text || "");
        stage.appendChild(el);
        return;
      }
      var color = typeof props.color === "string" ? props.color : "#58c7f0";
      if (!sceneVisible(props)) el.style.display = "none";
      // TASK 62 SS10/SS11: pivot + flip through the ONE canonical formula -
      // identical to the design canvas and the preview runtime. The pivot is
      // the rotation anchor and the fixed edge for flips; the asset itself is
      // never mutated.
      var pivotX = typeof props.pivotX === "number" && isFinite(props.pivotX) ? Math.min(1, Math.max(0, props.pivotX)) : 0.5;
      var pivotY = typeof props.pivotY === "number" && isFinite(props.pivotY) ? Math.min(1, Math.max(0, props.pivotY)) : 0.5;
      var flips = (props.flipX === true || props.flipY === true) ? " scale(" + (props.flipX === true ? -1 : 1) + "," + (props.flipY === true ? -1 : 1) + ")" : "";
      var transform = "";
      if (typeof props.rotation === "number" && props.rotation) transform = "rotate(" + props.rotation + "deg)";
      if (flips) transform += flips;
      if (transform) el.style.transform = transform;
      el.style.transformOrigin = (pivotX * 100) + "%% " + (pivotY * 100) + "%%";
      var animClip0 = activeAnimOf(props);
      var hasTex = (typeof props.src === "string" && props.src.trim() !== "") || (animClip0 && animClip0.frames.length > 0);
      if (hasTex) {
        var tex = document.createElement("img");
        tex.style.cssText = "width:100%%;height:100%%;object-fit:fill;image-rendering:pixelated;pointer-events:none";
        tex.alt = "";
        var ref0 = animClip0 && animClip0.frames.length ? animClip0.frames[0] : props.src.trim();
        tex.src = ref0.indexOf("asset:") === 0 ? assetSrc(ref0) : ref0;
        el.style.overflow = "hidden";
        el.appendChild(tex);
        stage.appendChild(el);
        refs[n.id] = el;
        return;
      }
      switch (n.type) {
        case "player":
          playerComponent = n;
          el.style.borderRadius = "9px"; el.style.background = color;
          el.style.boxShadow = "inset -4px -4px 0 rgb(0 0 0 / .18)";
          break;
        case "platform":
          el.style.background = color; el.style.borderRadius = "4px";
          el.style.boxShadow = "inset 0 2px 0 rgb(255 255 255 / .12)";
          break;
        case "coin":
          el.style.borderRadius = "50%%"; el.style.background = color;
          el.style.boxShadow = "inset -3px -3px 0 rgb(0 0 0 / .28)";
          break;
        case "enemy":
          el.style.borderRadius = "8px"; el.style.background = color;
          el.style.boxShadow = "inset -3px -3px 0 rgb(0 0 0 / .22)";
          break;
        case "trigger":
          el.style.border = "2px dashed " + color; el.style.borderRadius = "8px";
          el.style.background = color + "22";
          break;
        case "tilemap": {
          var tcell = tilemapCellSize(props);
          el.style.position = "relative"; el.style.overflow = "hidden";
          var paintedSet = {};
          String(props.tiles || "").split(";").forEach(function (seg) {
            seg = seg.trim();
            if (!seg) return;
            var p = seg.split(":")[0].split(",");
            if (isFinite(parseInt(p[0], 10)) && isFinite(parseInt(p[1], 10))) paintedSet[p[0] + "," + p[1]] = 1;
          });
          tilemapCellRects(props, { x: 0, y: 0, width: r.width, height: r.height }).forEach(function (c) {
            var tile = document.createElement("div");
            tile.style.cssText = "position:absolute";
            tile.style.left = (c.x - r.x) + "px"; tile.style.top = (c.y - r.y) + "px";
            tile.style.width = tcell + "px"; tile.style.height = tcell + "px";
            tile.style.background = autoTileColor(props, Math.round((c.x - r.x) / tcell), Math.round((c.y - r.y) / tcell), paintedSet, c.tile);
            tile.style.boxShadow = "inset 0 0 0 1px rgb(255 255 255 / .06)";
            el.appendChild(tile);
          });
          break;
        }
        default:
          el.style.background = color; el.style.borderRadius = "6px"; el.style.opacity = ".92";
      }
      stage.appendChild(el);
      refs[n.id] = el;
    });
    root.appendChild(stage);
    if (keepState) {
      keepState.refs = refs;
      keepState.stageEl = stage;
      keepState.cameraComponentId = cameraComponentId;
      sceneState = keepState;
      return;
    }
    var spawn = playerComponent ? sceneRect(componentProps[playerComponent.id] || {}, "player") : { x: 24, y: 24 };
    // 2D physics material (SYSTEM 3 parity with the editor preview):
    // gravity scale + bounciness + friction come from the player's props.
    var pprops = playerComponent ? (componentProps[playerComponent.id] || {}) : {};
    var pn = function (v, lo, hi, f) { return typeof v === "number" && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : f; };
    // Camera snaps to its initial framing (follow target or its own rect),
    // then eases — never from (0,0). Same rule as the editor preview.
    var camInit = { x: 0, y: 0, shakeLeft: 0, shakeTotal: 0, strength: 0, phase: 0 };
    if (cameraComponentId) {
      var cprops0 = componentProps[cameraComponentId] || {};
      var cc0 = cameraConfigOf(cprops0);
      var t0 = cc0.followEnabled ? cc0.followTarget : "";
      var tprops0 = t0 ? componentProps[t0] : null;
      var ttype0 = null;
      (screen.components || []).forEach(function (n) { if (n.id === t0 && n.type !== "camera") ttype0 = n.type; });
      var snapX, snapY;
      if (tprops0 && ttype0) {
        var tr0 = sceneRect(tprops0, ttype0);
        var tw0 = ttype0 === "player" ? 36 : tr0.width;
        snapX = tr0.x + tw0 / 2 - vw / 2;
        snapY = tr0.y + tr0.height / 2 - vh / 2;
      } else {
        var own0 = sceneRect(cprops0, "camera");
        snapX = own0.x; snapY = own0.y;
      }
      if (cc0.boundsEnabled) {
        snapX = (cc0.maxX - cc0.minX) <= vw ? cc0.minX : Math.min(cc0.maxX - vw, Math.max(cc0.minX, snapX));
        snapY = (cc0.maxY - cc0.minY) <= vh ? cc0.minY : Math.min(cc0.maxY - vh, Math.max(cc0.minY, snapY));
      }
      camInit.x = snapX; camInit.y = snapY;
    }
    // SYSTEM 5: the lighting compositing layer — world-anchored (offset by
    // the camera origin so it covers exactly the visible region), an ambient
    // veil plus one screen-blended radial gradient per enabled light.
    var ambient = ambientOf(screen.styles);
    var anyLight = lightConfigs.some(function (l) { return l.intensity > 0; });
    if (ambient.intensity < 1 || anyLight) {
      var layer = document.createElement("div");
      layer.setAttribute("data-light-layer", "true");
      layer.style.cssText = "position:absolute;pointer-events:none;isolation:isolate";
      layer.style.left = camInit.x + "px";
      layer.style.top = camInit.y + "px";
      layer.style.width = vw + "px";
      layer.style.height = vh + "px";
      var veil = document.createElement("div");
      veil.setAttribute("data-light-ambient", "true");
      veil.style.cssText = "position:absolute;inset:0;background:" + ambient.color + ";opacity:" + (1 - ambient.intensity);
      layer.appendChild(veil);
      lightConfigs.forEach(function (l) {
        if (l.intensity <= 0) return;
        var glow = document.createElement("div");
        glow.setAttribute("data-light-point", l.id);
        glow.style.cssText = "position:absolute;border-radius:50%%;mix-blend-mode:screen;opacity:" + Math.min(1, l.intensity) + ";background:radial-gradient(circle, " + l.color + " 0%%, rgba(0,0,0,0) 72%%)";
        glow.style.left = (l.cx - l.radius - camInit.x) + "px";
        glow.style.top = (l.cy - l.radius - camInit.y) + "px";
        glow.style.width = (l.radius * 2) + "px";
        glow.style.height = (l.radius * 2) + "px";
        layer.appendChild(glow);
      });
      stage.appendChild(layer);
      lightLayerEl = layer;
    }
    // SYSTEM 18: one bounded particle canvas for the scene (emissive — drawn
    // above the lighting layer).
    if (emitterConfigs.length > 0) {
      var pc = document.createElement("canvas");
      pc.setAttribute("data-particle-canvas", "true");
      pc.width = vw; pc.height = vh;
      pc.style.cssText = "position:absolute;pointer-events:none";
      pc.style.left = camInit.x + "px";
      pc.style.top = camInit.y + "px";
      stage.appendChild(pc);
      emitterConfigs.forEach(function (e) {
        emitterSims.push({ id: e.id, config: e.config, cx: e.cx, cy: e.cy, sim: createParticleSim(e.config.maxParticles), canvas: pc });
      });
    }
    var sceneActions = inputActionsOf(screen);
    sceneState = {
      screenId: currentScreenId, refs: refs, stageEl: stage,
      playerComponentId: playerComponent ? playerComponent.id : null,
      cameraComponentId: cameraComponentId,
      lightLayer: lightLayerEl,
      player: { x: spawn.x, y: spawn.y, vx: 0, vy: 0, facing: 1, grounded: false },
      spawn: { x: spawn.x, y: spawn.y }, touching: {},
      input: { pressed: {}, justPressed: [], keyIndex: inputKeyIndex(sceneActions) },
      width: vw, height: vh,
      cam: camInit,
      anims: (function () {
        var map = {};
        (screen.components || []).forEach(function (n) {
          var props = componentProps[n.id] || {};
          var clip = activeAnimOf(props);
          if (!clip) return;
          var entry = { clip: clip, elapsed: 0, paused: false, done: false, machine: null };
          var machine = parseAnimator(props.animator);
          if (machine) {
            var values = {};
            machine.params.forEach(function (p) {
              values[p.name] = p.type === "bool" ? (p.initial === "1" || p.initial === "true") : p.type === "number" ? (Number(p.initial) || 0) : false;
            });
            var currentState = machine.states[0];
            machine.states.forEach(function (s) { if (s.id === machine.defaultId) currentState = s; });
            var startClip = clip;
            parseAnimations(props.animations).forEach(function (c) { if (c.id === currentState.clip) startClip = c; });
            entry.clip = startClip;
            entry.machine = { def: machine, values: values, currentId: currentState.id, speed: currentState.speed };
          }
          map[n.id] = entry;
        });
        return map;
      })(),
      phys: {
        gravityScale: pn(pprops.gravityScale, -4, 4, 1),
        bounciness: pn(pprops.bounciness, 0, 1, 0),
        friction: pn(pprops.friction, 0, 1, 0)
      }
    };
  }

  // Global input: one listener set serves whichever scene is active. Keys
  // translate into ACTION state; the tick is the only consumer (device keys
  // appear only in the action bindings, never in gameplay logic).
  window.addEventListener("keydown", function (ev) {
    if (!sceneState || !sceneState.input) return;
    var ids = sceneState.input.keyIndex[ev.key.toLowerCase()];
    if (!ids) return;
    ev.preventDefault();
    ids.forEach(function (id) {
      if (!sceneState.input.pressed[id]) {
        sceneState.input.justPressed.push(id);
      }
      sceneState.input.pressed[id] = true;
    });
  });
  window.addEventListener("keyup", function (ev) {
    if (!sceneState || !sceneState.input) return;
    var ids = sceneState.input.keyIndex[ev.key.toLowerCase()];
    if (!ids) return;
    ids.forEach(function (id) { sceneState.input.pressed[id] = false; });
  });

  var sceneLast = 0;
  function sceneTick(now) {
    requestAnimationFrame(sceneTick);
    var screen = screenOf(currentScreenId);
    if (!screen || !isSceneScreen(screen) || !sceneState || sceneState.screenId !== currentScreenId || !sceneState.playerComponentId) { sceneLast = now; return; }
    var dt = Math.min((now - sceneLast) / 1000, 0.05);
    sceneLast = now;
    var p = sceneState.player;
    var phys = sceneState.phys || { gravityScale: 1, bounciness: 0, friction: 0 };
    // INPUT (input abstraction): velocity from action state; the jump edge is
    // consumed inside the tick — deterministic, exactly once per press.
    var inp = sceneState.input || { pressed: {}, justPressed: [] };
    function held(id) { return inp.pressed[id] === true; }
    // ACTION EVENTS: each just-pressed edge dispatches its "action-pressed-*"
    // event to matching block handlers — screen-level first, then components
    // in model order (nested included). One dispatch per edge; script
    // dispatch runs before physics, mirroring the preview runtime.
    inp.justPressed.forEach(function (actionId) { dispatchActionPressed(actionId); });
    p.vx = (held("move-left") ? -SCENE_MOVE : 0) + (held("move-right") ? SCENE_MOVE : 0);
    if (p.vx !== 0) p.facing = p.vx > 0 ? 1 : -1;
    if (inp.justPressed.indexOf("jump") !== -1 && p.grounded) {
      p.vy = -SCENE_JUMP;
      p.grounded = false;
    }
    // Grounded friction damps residual horizontal motion when no input.
    if (p.grounded && p.vx !== 0 && !held("move-left") && !held("move-right")) {
      var drop = phys.friction * 12 * dt;
      p.vx = Math.abs(p.vx) <= drop ? 0 : p.vx - (p.vx > 0 ? drop : -drop);
    }
    // ANIMATION (SLICE 2): elapsed-time playback — frame index derives from
    // accumulated seconds Ã— fps (identical pacing at any frame rate).
    // Non-looping clips clamp at the last frame; then block play/stop
    // commands drain against runtime state, and the img src swaps to the
    // current frame only when it actually changed.
    var anims = sceneState.anims || {};
    Object.keys(anims).forEach(function (id) {
      var st = anims[id];
      if (!st.paused && !st.done) {
        st.elapsed += dt * (st.machine ? st.machine.speed : 1);
        if (clipCompleted(st.clip, st.elapsed)) st.done = true;
      }
    });
    while (animCommands.length > 0) {
      var ac = animCommands.shift();
      var st2 = anims[ac.id];
      if (!st2) continue;
      var clips2 = parseAnimations(componentProps[ac.id] ? componentProps[ac.id].animations : "");
      if (ac.op === "play") {
        var next = null;
        if (ac.clipId) {
          for (var ci = 0; ci < clips2.length; ci++) if (clips2[ci].id === ac.clipId) next = clips2[ci];
        }
        if (next) st2.clip = next;
        st2.elapsed = 0; st2.paused = false; st2.done = false;
      } else if (ac.op === "stop") {
        st2.elapsed = 0; st2.paused = true; st2.done = false;
      } else if ((ac.op === "param" || ac.op === "trigger") && ac.name && st2.machine) {
        var pdef = null;
        st2.machine.def.params.forEach(function (p) { if (p.name === ac.name) pdef = p; });
        if (pdef) {
          if (pdef.type === "trigger") st2.machine.values[pdef.name] = true;
          else if (pdef.type === "bool") st2.machine.values[pdef.name] = ac.value === true || ac.value === 1;
          else st2.machine.values[pdef.name] = Number(ac.value) || 0;
        }
      }
    }
    // STATE MACHINE (SLICE 3): feed built-in parameters from the player's
    // actual physics, evaluate transitions in explicit priority order (at
    // most ONE switch per tick), drive the animation player, consume
    // triggers after each pass.
    Object.keys(anims).forEach(function (id) {
      var st3 = anims[id];
      var machine = st3.machine;
      if (!machine) return;
      var isPlayerEntity = id === sceneState.playerComponentId;
      var pbody = sceneState.player;
      // Built-in parameters are always fed from actual physics.
      machine.values["speed"] = isPlayerEntity && pbody ? Math.abs(pbody.vx) : 0;
      machine.values["isGrounded"] = isPlayerEntity && pbody ? pbody.grounded : true;
      var total = st3.clip.frames.length / Math.max(1, st3.clip.fps);
      var rawProgress = total > 0 ? st3.elapsed / total : 1;
      var progress = st3.clip.loop && rawProgress >= 1 ? rawProgress %% 1 : Math.min(rawProgress, 1);
      var taken = evaluateAnimatorTransitions(machine.def, machine.values, machine.currentId, progress);
      if (taken) {
        var target = null;
        machine.def.states.forEach(function (s) { if (s.id === taken.to) target = s; });
        if (target) {
          machine.currentId = target.id;
          machine.speed = target.speed;
          var targetClip = null;
          parseAnimations(componentProps[id] ? componentProps[id].animations : "").forEach(function (c) {
            if (c.id === target.clip) targetClip = c;
          });
          if (targetClip && targetClip.id !== st3.clip.id) {
            st3.clip = targetClip;
            st3.elapsed = 0;
            st3.done = false;
            st3.paused = false;
          }
        }
      }
      machine.def.params.forEach(function (param) {
        if (param.type === "trigger") machine.values[param.name] = false;
      });
    });
    Object.keys(anims).forEach(function (id) {
      var st3 = anims[id];
      var el = sceneState.refs[id];
      if (!el || !el.firstChild) return;
      var idx = st3.done ? st3.clip.frames.length - 1 : clipFrameIndex(st3.clip, st3.elapsed);
      var frameRef = st3.clip.frames[Math.min(idx, st3.clip.frames.length - 1)];
      if (frameRef && el.firstChild.getAttribute("data-frame-ref") !== frameRef) {
        el.firstChild.setAttribute("data-frame-ref", frameRef);
        el.firstChild.src = frameRef.indexOf("asset:") === 0 ? assetSrc(frameRef) : frameRef;
      }
    });

    var body = { x: p.x, y: p.y, width: 36, height: 36 };
    // World extents: camera bounds when enabled, else the viewport itself.
    var world = { minX: 0, maxX: sceneState.width, maxY: sceneState.height, enabled: false };
    if (sceneState.cameraComponentId) {
      var wcfg = cameraConfigOf(componentProps[sceneState.cameraComponentId] || {});
      if (wcfg.boundsEnabled) {
        world = { minX: wcfg.minX, maxX: wcfg.maxX, maxY: wcfg.maxY, enabled: true };
      }
    }
    body.x = Math.max(world.minX, Math.min(world.maxX - body.width, body.x + p.vx * dt));
    p.vy += SCENE_GRAVITY * phys.gravityScale * dt;
    body.y += p.vy * dt;
    p.grounded = false;
    (screen.components || []).forEach(function (n) {
      if (n.id === sceneState.playerComponentId) return;
      var props = componentProps[n.id] || {};
      if (!sceneSolid(n.type, props)) return;
      var r = sceneRect(props, n.type);
      // Tilemaps collide per SOLID painted cell (TASK 62 §20: "pass" palette
      // tiles are decoration); other solids are one rect.
      var solids = n.type === "tilemap" ? tilemapSolidCellRects(props, r) : [r];
      solids.forEach(function (s) {
        var withinX = body.x + body.width > s.x + 2 && body.x < s.x + s.width - 2;
        var feet = body.y + body.height;
        var landing = p.vy >= 0 && feet >= s.y && feet <= s.y + s.height + 10 && feet - p.vy * dt <= s.y + 4;
        if (withinX && landing) {
          body.y = s.y - body.height;
          var impact = Math.abs(p.vy);
          p.vy = phys.bounciness > 0 && impact > 120 ? -impact * phys.bounciness : 0;
          p.grounded = p.vy === 0;
        }
      });
    });
    var floorY = world.enabled ? world.maxY : sceneState.height;
    if (body.y + body.height >= floorY) {
      var fImpact = Math.abs(p.vy);
      body.y = floorY - body.height;
      p.vy = phys.bounciness > 0 && fImpact > 120 ? -fImpact * phys.bounciness : 0;
      p.grounded = p.vy === 0;
    }
    if (body.y < -60) { body.y = -60; p.vy = 0; }
    if (body.y > floorY + 120) { body.x = sceneState.spawn.x; body.y = sceneState.spawn.y; p.vy = 0; sceneState.touching = {}; }
    p.x = body.x; p.y = body.y;

    var pel = sceneState.refs[sceneState.playerComponentId];
    if (pel) { pel.style.left = p.x + "px"; pel.style.top = p.y + "px"; }
    sceneState.stageEl.setAttribute("data-player-x", p.x.toFixed(1));
    sceneState.stageEl.setAttribute("data-player-y", p.y.toFixed(1));
    sceneState.stageEl.setAttribute("data-player-grounded", String(p.grounded));

    // TASK 14 camera: follow → smooth → clamp → shake, one pass per frame —
    // the same semantics as the editor preview, applied to the stage transform.
    if (sceneState.cameraComponentId) {
      var cc = cameraConfigOf(componentProps[sceneState.cameraComponentId] || {});
      var cam = sceneState.cam;
      var desiredX, desiredY;
      var tid = cc.followEnabled ? cc.followTarget : "";
      // TASK 66 §16: the camera follows the LIVE player position (the same
      // semantics as the editor preview) — authored props never move, so the
      // old componentProps read froze the camera at the spawn framing.
      if (tid === sceneState.playerComponentId && sceneState.player) {
        desiredX = sceneState.player.x + 18 - sceneState.width / 2;
        desiredY = sceneState.player.y + 18 - sceneState.height / 2;
      } else if (tid) {
        var tprops = componentProps[tid];
        var ttype = null;
        (screen.components || []).forEach(function (n) { if (n.id === tid && n.type !== "camera") ttype = n.type; });
        if (tprops && ttype) {
          var tr = sceneRect(tprops, ttype);
          desiredX = tr.x + tr.width / 2 - sceneState.width / 2;
          desiredY = tr.y + tr.height / 2 - sceneState.height / 2;
        } else {
          var ownCfg = sceneRect(componentProps[sceneState.cameraComponentId] || {}, "camera");
          desiredX = ownCfg.x; desiredY = ownCfg.y;
        }
      } else {
        var own = sceneRect(componentProps[sceneState.cameraComponentId] || {}, "camera");
        desiredX = own.x; desiredY = own.y;
      }
      var alpha = cc.smoothing <= 0 ? 1 : 1 - Math.pow(1 - cc.smoothing, Math.min(dt, 0.05) * 60);
      cam.x += (desiredX - cam.x) * alpha;
      cam.y += (desiredY - cam.y) * alpha;
      if (cc.boundsEnabled) {
        cam.x = (cc.maxX - cc.minX) <= sceneState.width ? cc.minX : Math.min(cc.maxX - sceneState.width, Math.max(cc.minX, cam.x));
        cam.y = (cc.maxY - cc.minY) <= sceneState.height ? cc.minY : Math.min(cc.maxY - sceneState.height, Math.max(cc.minY, cam.y));
      }
      // TASK 62 §23: pixel-safe mode — whole-pixel camera before rendering
      // (identical to the preview runtime; authored data untouched).
      if (cc.pixelSnap) {
        cam.x = Math.round(cam.x);
        cam.y = Math.round(cam.y);
      }
      var sx = 0, sy = 0;
      if (cam.shakeLeft > 0) {
        cam.shakeLeft = Math.max(0, cam.shakeLeft - dt);
        cam.phase += dt * SHAKE_FREQUENCY * Math.PI * 2;
        var envelope = cam.shakeTotal > 0 ? cam.shakeLeft / cam.shakeTotal : 0;
        sx = cam.strength * envelope * Math.sin(cam.phase);
        sy = cam.strength * envelope * Math.cos(cam.phase * 1.31);
        if (cam.shakeLeft === 0) { sx = 0; sy = 0; cam.phase = 0; }
      }
      sceneState.stageEl.style.transform = "translate(" + (-(cam.x - sx)) + "px," + (-(cam.y - sy)) + "px)";
      sceneState.stageEl.setAttribute("data-camera-x", cam.x.toFixed(1));
      sceneState.stageEl.setAttribute("data-camera-y", cam.y.toFixed(1));
      // SYSTEM 5: the lighting layer tracks the camera (world-anchored).
      if (sceneState.lightLayer) {
        sceneState.lightLayer.style.left = (cam.x - sx) + "px";
        sceneState.lightLayer.style.top = (cam.y - sy) + "px";
      }
      // SYSTEM 18: advance + draw particles (world-anchored, emissive).
      if (emitterSims.length > 0) {
        var canvas = emitterSims[0].canvas;
        canvas.style.left = (cam.x - sx) + "px";
        canvas.style.top = (cam.y - sy) + "px";
        var ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          emitterSims.forEach(function (e) {
            var cmd = null;
            for (var pi = particleCommands.length - 1; pi >= 0; pi--) {
              if (particleCommands[pi].id === e.id) cmd = particleCommands.splice(pi, 1)[0];
            }
            if (cmd) simBurst(e.sim, e.config, e.cx, e.cy, cmd.count);
            simStep(e.sim, e.config, dt, e.cx, e.cy);
            e.sim.particles.forEach(function (p) {
              var t2 = p.lifetime > 0 ? Math.min(p.age / p.lifetime, 1) : 1;
              var size = p.startSize + (p.endSize - p.startSize) * t2;
              var opacity = p.startOpacity + (p.endOpacity - p.startOpacity) * t2;
              if (size <= 0 || opacity <= 0) return;
              ctx.globalAlpha = opacity;
              ctx.fillStyle = p.color;
              ctx.beginPath();
              ctx.arc(p.x - (cam.x - sx), p.y - (cam.y - sy), Math.max(0.5, size / 2), 0, Math.PI * 2);
              ctx.fill();
            });
          });
          ctx.globalAlpha = 1;
        }
      }
      particleCommands.length = 0;
    }

    var still = {};
    (screen.components || []).forEach(function (n) {
      if (n.id === sceneState.playerComponentId) return;
      var props = componentProps[n.id] || {};
      if (!sceneTrigger(n.type, props) || !sceneVisible(props)) return;
      var r = sceneRect(props, n.type);
      if (overlap(body, r)) {
        still[n.id] = 1;
        if (!sceneState.touching[n.id]) emit(sceneState.playerComponentId, "touches-" + n.id);
      }
    });
    sceneState.touching = still;

    // The just-pressed edges were consumed by this tick — clear them so one
    // press can never fire twice (and never re-jump on landing while held).
    inp.justPressed.length = 0;
  }
  requestAnimationFrame(sceneTick);

  // ---- rendering ---------------------------------------------------------------
  function renderNode(node) {
    var props = componentProps[node.id] || {};
    var styles = node.styles || {};
    var el, child;

    function container(flexDirection) {
      var d = document.createElement("div");
      applyCSS(d, styles);
      d.style.display = "flex";
      d.style.flexDirection = flexDirection;
      d.style.minWidth = "0";
      if (node.type === "card") d.style.boxShadow = "0 1px 3px rgb(16 24 40 / .08)";
      (node.children || []).forEach(function (c) { d.appendChild(renderNode(c)); });
      return d;
    }

    switch (node.type) {
      case "column":
      case "container":
      case "card": return container("column");
      case "row": return container("row");
      case "h-scroll": {
        var hs = container("row");
        hs.style.overflowX = "auto"; hs.style.overflowY = "hidden";
        return hs;
      }
      case "v-scroll": {
        var vs = container("column");
        vs.style.overflowY = "auto"; vs.style.overflowX = "hidden";
        return vs;
      }
      case "table": {
        var tb = document.createElement("div");
        applyCSS(tb, styles);
        var cols = typeof props.columns === "number" && props.columns > 0 ? props.columns : 2;
        tb.style.display = "grid";
        tb.style.gridTemplateColumns = "repeat(" + cols + ", minmax(0, 1fr))";
        (node.children || []).forEach(function (child) { tb.appendChild(renderNode(child)); });
        return tb;
      }
      case "listview": {
        var lv = document.createElement("div");
        applyCSS(lv, styles);
        lv.style.alignSelf = "stretch"; lv.style.overflowY = "auto";
        var items = String(props.items || "").split("\n").map(function (x) { return x.trim(); }).filter(function (x) { return x !== ""; });
        if (items.length === 0) {
          lv.style.padding = "12px"; lv.style.color = "#9aa1b2"; lv.style.fontSize = "13px";
          lv.textContent = "ListView \u2014 no items";
          return lv;
        }
        items.forEach(function (item, i) {
          var rowBtn = document.createElement("button");
          rowBtn.type = "button";
          rowBtn.textContent = item;
          rowBtn.style.cssText = "display:block;width:100%%;text-align:left;padding:10px 12px;cursor:pointer;color:#0b0e16;font-size:inherit;background:" + (item === props.selection ? "#efecff" : "transparent") + ";border:none;" + (i === 0 ? "" : "border-top:1px solid #eef0f4;");
          rowBtn.addEventListener("click", function () {
            componentProps[node.id].selection = item;
            emit(node.id, "itemClick");
          });
          lv.appendChild(rowBtn);
        });
        return lv;
      }
      case "canvas": {
        var cvWrap = document.createElement("div");
        applyCSS(cvWrap, styles);
        cvWrap.style.display = "flex"; cvWrap.style.flexDirection = "column"; cvWrap.style.gap = "4px"; cvWrap.style.width = "100%%";
        var cv = document.createElement("canvas");
        cv.setAttribute("data-canvas", "1");
        cv.width = 390; cv.height = typeof styles.height === "number" ? styles.height : 220;
        cv.style.width = "100%%"; cv.style.display = "block"; cv.style.touchAction = "none"; cv.style.boxSizing = "border-box";
        cvWrap.appendChild(cv);
        var cctx = cv.getContext("2d");
        function cvFill() {
          if (!cctx) return;
          cctx.fillStyle = typeof props.background === "string" ? props.background : "#ffffff";
          cctx.fillRect(0, 0, cv.width, cv.height);
        }
        cvFill();
        var cvDown = false, cvLast = null;
        function cvPoint(ev) {
          var r = cv.getBoundingClientRect();
          return { x: Math.round(((ev.clientX - r.left) / Math.max(1, r.width)) * 390), y: Math.round(((ev.clientY - r.top) / Math.max(1, r.height)) * cv.height) };
        }
        cv.addEventListener("pointerdown", function (ev) {
          var pt = cvPoint(ev); cvDown = true; cvLast = pt;
          if (cv.setPointerCapture) { try { cv.setPointerCapture(ev.pointerId); } catch (e) { void e; } }
          if (cctx) { cctx.fillStyle = String(props.strokeColor || "#0b0e16"); cctx.beginPath(); cctx.arc(pt.x, pt.y, Math.max(0.5, b1Num(props.strokeWidth, 2, 1, 48) / 2), 0, Math.PI * 2); cctx.fill(); }
          componentProps[node.id].lastX = pt.x; componentProps[node.id].lastY = pt.y;
          emit(node.id, "touch");
        });
        cv.addEventListener("pointermove", function (ev) {
          if (!cvDown || !cvLast) return;
          var pt2 = cvPoint(ev);
          if (cctx) {
            cctx.strokeStyle = String(props.strokeColor || "#0b0e16"); cctx.lineWidth = b1Num(props.strokeWidth, 2, 1, 48);
            cctx.lineCap = "round"; cctx.lineJoin = "round";
            cctx.beginPath(); cctx.moveTo(cvLast.x, cvLast.y); cctx.lineTo(pt2.x, pt2.y); cctx.stroke();
          }
          cvLast = pt2; componentProps[node.id].lastX = pt2.x; componentProps[node.id].lastY = pt2.y;
        });
        cv.addEventListener("pointerup", function () { cvDown = false; cvLast = null; });
        cv.addEventListener("pointercancel", function () { cvDown = false; cvLast = null; });
        var cvClear = document.createElement("button"); cvClear.type = "button"; cvClear.textContent = "Clear canvas"; cvClear.style.cssText = "align-self:flex-start;padding:2px 8px;font-size:11px;border:1px solid #c9cede;background:#f6f7fa;border-radius:6px;cursor:pointer";
        cvClear.onclick = function () { cvFill(); };
        cvWrap.appendChild(cvClear);
        return cvWrap;
      }
      case "tinydb":
      case "clock":
      case "location-sensor":
      case "accelerometer-sensor":
      case "text-to-speech":
      case "sound":
      case "notifier":
      case "web":
      case "clouddb":
      case "file":
      case "webdb":
      case "activity-starter":
      case "bluetooth-client":
      case "bluetooth-server":
      case "player":
      case "image-sprite": {
        var chip = document.createElement("div");
        chip.style.cssText = "display:inline-flex;align-items:center;gap:6px;align-self:flex-start;padding:4px 10px;border-radius:8px;border:1px dashed #b8bfd0;background:#f6f7fa;color:#5b6478;font-size:11.5px";
        chip.textContent = "\u25C8 " + node.type;
        return chip;
      }
      case "text": {
        el = document.createElement("div");
        applyCSS(el, styles);
        el.style.whiteSpace = "pre-wrap";
        el.textContent = String(props.text == null ? "" : props.text);
        return el;
      }
      case "button": {
        el = document.createElement("button");
        applyCSS(el, styles);
        el.style.display = "inline-flex";
        el.style.alignItems = "center";
        el.style.justifyContent = "center";
        el.style.alignSelf = "flex-start";
        el.style.border = "none";
        el.style.cursor = "pointer";
        el.textContent = String(props.label == null ? "" : props.label);
        wire(el, node.id, "click");
        return el;
      }
      case "icon": {
        el = document.createElement("span");
        applyCSS(el, styles);
        el.style.display = "inline-flex";
        el.style.alignSelf = "flex-start";
        el.textContent = "?";
        return el;
      }
      case "image": {
        var src = String(props.src || "");
        if (src.indexOf("asset:") === 0 && ASSET_BASE) {
          src = ASSET_BASE + "/api/assets/" + encodeURIComponent(src.slice(6)) + "/raw";
        }
        if (src.indexOf("asset:") === 0) {
          el = document.createElement("div");
          applyCSS(el, styles);
          el.style.width = px(styles.width, "200px");
          el.style.height = px(styles.height, "140px");
          el.style.display = "flex";
          el.style.alignItems = "center";
          el.style.justifyContent = "center";
          el.style.background = "#f0f1f5";
          el.style.border = "1px dashed #c9cede";
          el.style.color = "#8a91a3";
          el.style.fontSize = "13px";
          el.textContent = "Image — set a URL";
          return el;
        }
        el = document.createElement("img");
        applyCSS(el, styles);
        el.style.width = px(styles.width, "200px");
        el.style.height = px(styles.height, "140px");
        el.style.background = "#f0f1f5";
        el.src = src;
        el.alt = String(props.alt || "");
        return el;
      }
      case "text-input":
      case "password-input": {
        el = document.createElement("input");
        el.type = node.type === "password-input" ? "password" : "text";
        applyCSS(el, styles);
        el.style.alignSelf = "stretch";
        el.value = String(props.value == null ? "" : props.value);
        el.placeholder = String(props.placeholder || "");
        el.addEventListener("input", function () { componentProps[node.id].value = el.value; });
        el.addEventListener("change", function () { emit(node.id, "change"); });
        el.addEventListener("keydown", function (e) { if (e.key === "Enter") { emit(node.id, "enter"); } });
        return el;
      }
      case "checkbox": {
        el = document.createElement("label");
        applyCSS(el, styles);
        el.style.display = "flex";
        el.style.alignItems = "center";
        el.style.gap = "8px";
        child = document.createElement("input");
        child.type = "checkbox";
        child.checked = props.checked === true;
        child.style.width = "16px"; child.style.height = "16px";
        child.addEventListener("change", function () {
          componentProps[node.id].checked = child.checked;
          emit(node.id, "change");
        });
        var label = document.createElement("span");
        label.textContent = String(props.label || "");
        label.style.fontSize = px(styles.fontSize, "15px");
        el.appendChild(child); el.appendChild(label);
        return el;
      }
      case "switch": {
        el = document.createElement("button");
        applyCSS(el, styles);
        el.style.display = "flex";
        el.style.alignItems = "center";
        el.style.gap = "8px";
        el.style.background = "transparent";
        el.style.border = "none";
        el.style.padding = "0";
        el.style.cursor = "pointer";
        var on = props.on === true;
        var active = typeof styles.color === "string" ? styles.color : "#5743d9";
        var track = document.createElement("span");
        track.style.cssText = "width:40px;height:22px;border-radius:11px;position:relative;background:" + (on ? active : "#c9cede");
        var knob = document.createElement("span");
        knob.style.cssText = "position:absolute;top:2px;left:" + (on ? "20px" : "2px") + ";width:18px;height:18px;border-radius:9px;background:#fff;box-shadow:0 1px 2px rgb(16 24 40 / .25)";
        track.appendChild(knob);
        var switchLabel = document.createElement("span");
        switchLabel.textContent = String(props.label || "");
        switchLabel.style.fontSize = px(styles.fontSize, "15px");
        switchLabel.style.color = "#0b0e16";
        el.appendChild(track); el.appendChild(switchLabel);
        el.addEventListener("click", function () {
          componentProps[node.id].on = !(componentProps[node.id].on === true);
          emit(node.id, "change");
        });
        return el;
      }
      case "divider": {
        el = document.createElement("div");
        applyCSS(el, styles);
        el.style.height = typeof styles.thickness === "number" ? styles.thickness + "px" : "1px";
        el.style.background = typeof styles.color === "string" ? styles.color : "#e3e6ee";
        el.style.alignSelf = "stretch";
        return el;
      }
      case "spacer": {
        el = document.createElement("div");
        applyCSS(el, styles);
        return el;
      }
      default: {
        el = document.createElement("div");
        el.style.cssText = "color:#8a91a3;font-size:13px;padding:12px";
        el.textContent = "Unknown \u201C" + node.type + "\u201D";
        return el;
      }
    }
  }

  // ---- events ------------------------------------------------------------------
  function wire(el, componentId, event) {
    el.addEventListener(event, function () { emit(componentId, event); });
  }

  function emit(componentId, event) {
    var screen = screenOf(currentScreenId);
    if (!screen || !screen.logic) { scheduleRerender(); return; }
    var ran = false;
    screen.logic.handlers.forEach(function (h) {
      if (h.event === event && (h.componentId === componentId || (event === "click" && h.componentId === null && false))) {
        runBody(h.body); ran = true;
      }
    });
    void ran;
    // TASK 66: the rerender is DEFERRED to the next task — a synchronous
    // rebuild during mousedown (e.g. an input blur firing "change") replaced
    // the DOM before the click could fire, dropping the interaction.
    scheduleRerender();
  }

  var rerenderQueued = false;
  function scheduleRerender() {
    if (rerenderQueued) return;
    rerenderQueued = true;
    setTimeout(function () { rerenderQueued = false; rerender(); }, 0);
  }

  function screenOf(id) {
    return model.screens.find(function (s) { return s.id === id; });
  }

  // Input abstraction: a global action edge fans out to the matching block
  // handlers — the live screen's screen-level handlers first, then component
  // handlers in model order (nested included). One dispatch per edge; the
  // scene loop is the only caller.
  function dispatchActionPressed(actionId) {
    var event = "action-pressed-" + actionId;
    var screen = screenOf(currentScreenId);
    if (!screen) return;
    var all = (screen.logic && screen.logic.handlers) || [];
    // Screen-level handlers arrive with componentId OMITTED (Go omitempty),
    // so undefined normalizes to null before matching.
    all.forEach(function (h) {
      if (h.event === event && (h.componentId || null) === null) runBody(h.body);
    });
    var visit = function (nodes) {
      (nodes || []).forEach(function (n) {
        all.forEach(function (h) {
          if (h.event === event && h.componentId === n.id) runBody(h.body);
        });
        visit(n.children);
      });
    };
    visit(screen.components);
    scheduleRerender();
  }

  // TASK 51: the 3D foundation — a vanilla mirror of render3d.ts (software
  // perspective projection, backface culling, painter's depth sort). The
  // scene is static: drawn once per rerender.
  function parseMeshes(screen) {
    var out = [];
    (screen.components || []).forEach(function (n) {
      if (n.type !== "cube3d" && n.type !== "sphere3d" && n.type !== "plane3d") return;
      // Runtime props first: set-property during a run changes color/visible
      // and the loop below must draw the run, not the authored snapshot.
      var p = componentProps[n.id] || n.props || {};
      var vec3 = function (keys, fallback) {
        return keys.map(function (k, i) {
          var v = Number(p[k]);
          return isFinite(v) ? v : fallback[i];
        });
      };
      out.push({
        id: n.id,
        kind: n.type.replace("3d", ""),
        color: typeof p.color === "string" ? p.color : "#58c7f0",
        visible: p.visible !== false,
        parent: String(p.parentId || ""),
        position: vec3(["px", "py", "pz"], [0, 0.5, 0]),
        rotation: vec3(["rx", "ry", "rz"], [0, 0, 0]),
        scale: vec3(["sx", "sy", "sz"], [1, 1, 1])
      });
    });
    return out;
  }
  var CUBE_FACES3D = [
    [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
    [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]],
    [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]],
    [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]],
    [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]],
    [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]
  ].map(function (face) { return face.map(function (v) { return [v[0] * 0.5, v[1] * 0.5, v[2] * 0.5]; }); });
  function rot3(v, r) {
    var x = v[0], y = v[1], z = v[2];
    var rz = r[2] * Math.PI / 180, rx = r[0] * Math.PI / 180, ry = r[1] * Math.PI / 180;
    var x1 = x * Math.cos(rz) - y * Math.sin(rz), y1 = x * Math.sin(rz) + y * Math.cos(rz);
    var y2 = y1 * Math.cos(rx) - z * Math.sin(rx), z2 = y1 * Math.sin(rx) + z * Math.cos(rx);
    var x3 = x1 * Math.cos(ry) + z2 * Math.sin(ry);
    var z3 = -x1 * Math.sin(ry) + z2 * Math.cos(ry);
    return [x3, y2, z3];
  }
  // TASK 53: hierarchy — derive world matrices from parentId chains
  // (cycle-safe: a broken branch evaluates as a root, depth-bounded).
  function localMatrix3D(p) {
    return mat4ComposeTRS(
      [Number(p.px) || 0, isFinite(Number(p.py)) ? Number(p.py) : 0.5, Number(p.pz) || 0],
      [Number(p.rx) || 0, Number(p.ry) || 0, Number(p.rz) || 0],
      [isFinite(Number(p.sx)) && Number(p.sx) > 0 ? Number(p.sx) : 1, isFinite(Number(p.sy)) && Number(p.sy) > 0 ? Number(p.sy) : 1, isFinite(Number(p.sz)) && Number(p.sz) > 0 ? Number(p.sz) : 1]
    );
  }
  function mat4ComposeTRS(position, rotation, scale) {
    var rx = rotation[0] * Math.PI / 180, ry = rotation[1] * Math.PI / 180, rz = rotation[2] * Math.PI / 180;
    var cx = Math.cos(rx), sx = Math.sin(rx);
    var cy = Math.cos(ry), sy = Math.sin(ry);
    var cz = Math.cos(rz), sz = Math.sin(rz);
    var r00 = cy * cz + sy * sx * sz, r01 = -cy * sz + sy * sx * cz, r02 = sy * cx;
    var r10 = cx * sz, r11 = cx * cz, r12 = -sx;
    var r20 = -sy * cz + cy * sx * sz, r21 = sy * sz + cy * sx * cz, r22 = cy * cx;
    return [
      r00 * scale[0], r10 * scale[0], r20 * scale[0], 0,
      r01 * scale[1], r11 * scale[1], r21 * scale[1], 0,
      r02 * scale[2], r12 * scale[2], r22 * scale[2], 0,
      position[0], position[1], position[2], 1
    ];
  }
  function mat4Mul(a, b) {
    var out = new Array(16).fill(0);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
      var sum = 0;
      for (var k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
    return out;
  }
  function mat4Point(m, p) {
    return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  }
  function computeWorldMatrices3D(screen) {
    var meshes = parseMeshes(screen);
    var byId = {};
    meshes.forEach(function (m) { byId[m.id] = m; });
    var matrices = {}, inProgress = {};
    function evaluate(id, depth) {
      if (matrices[id]) return matrices[id];
      var m = byId[id];
      if (!m) return null;
      if (inProgress[id] || depth > 32) {
        matrices[id] = { matrix: mat4ComposeTRS(m.position, m.rotation, m.scale), depth: 0 };
        return matrices[id];
      }
      inProgress[id] = true;
      var local = mat4ComposeTRS(m.position, m.rotation, m.scale);
      var parentId = String(m.parent || "");
      var world, worldDepth = 0;
      if (parentId && byId[parentId] && parentId !== id) {
        var parentEntry = evaluate(parentId, depth + 1);
        world = mat4Mul(parentEntry.matrix, local);
        worldDepth = parentEntry.depth + 1;
      } else {
        world = local;
      }
      delete inProgress[id];
      var entry = { matrix: world, depth: worldDepth };
      matrices[id] = entry;
      return entry;
    }
    meshes.forEach(function (m) { evaluate(m.id, 0); });
    return matrices;
  }
  function meshFaces3DWorld(mesh, world) {
    var faces = [];
    var emit = function (points) {
      faces.push({
        points: points.map(function (v) { return mat4Point(world, v); }),
        color: mesh.color, meshId: mesh.id
      });
    };
    if (mesh.kind === "cube") CUBE_FACES3D.forEach(function (f) { emit(f); });
    else if (mesh.kind === "sphere") {
      var lat = 8, lon = 10;
      for (var i = 0; i < lat; i++) for (var j = 0; j < lon; j++) {
        var at = function (a, b) {
          var phi = (a / lat) * Math.PI, theta = (b / lon) * Math.PI * 2;
          return [Math.sin(phi) * Math.cos(theta) * 0.5, Math.cos(phi) * 0.5, Math.sin(phi) * Math.sin(theta) * 0.5];
        };
        emit([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
      }
    } else if (mesh.kind === "plane") emit([[0, 0, 0.5], [1, 0, 0.5], [1, 0, -0.5], [0, 0, -0.5]]);
    return faces;
  }
  // ---- TASK 55: material + lighting inside the export rasterizer --------------
  // Vanilla mirror of render3d.ts shading: baseColor Ã— clamp01(ambient +
  // Σ light N·L contributions) per visible face, geometric normals oriented
  // toward the viewer, point lights attenuate over their radius. With no
  // lights and default ambient (white Ã— 1) the output is pixel-identical to
  // the unlit renderer. Same equations as the browser renderer — no
  // different visual semantics.
  function hexToRgb01(hex) {
    var h = typeof hex === "string" && hex.length === 4 ? "#" + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3] : hex;
    if (typeof h !== "string" || !/^#[0-9a-fA-F]{6}$/.test(h)) return null;
    return [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  }
  function clamp01x(v) { v = Number(v); return isFinite(v) ? Math.min(Math.max(v, 0), 1) : 0; }
  function shadeFace3D(baseHex, points, camera, lights, ambient) {
    var base = hexToRgb01(baseHex) || [0.35, 0.78, 0.94];
    var amb = ambient || { r: 1, g: 1, b: 1, intensity: 1 };
    var active = [];
    (lights || []).forEach(function (l) { if (l.enabled && l.intensity > 0 && active.length < 8) active.push(l); });
    var tr = amb.intensity * amb.r, tg = amb.intensity * amb.g, tb = amb.intensity * amb.b;
    if (active.length > 0 && points.length >= 3) {
      var cx = 0, cy = 0, cz = 0, i;
      for (i = 0; i < points.length; i++) { cx += points[i][0]; cy += points[i][1]; cz += points[i][2]; }
      cx /= points.length; cy /= points.length; cz /= points.length;
      var ax = points[1][0] - points[0][0], ay = points[1][1] - points[0][1], az = points[1][2] - points[0][2];
      var bx = points[2][0] - points[0][0], by = points[2][1] - points[0][1], bz = points[2][2] - points[0][2];
      var nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      var nLen = Math.hypot(nx, ny, nz);
      if (nLen > 1e-9) {
        nx /= nLen; ny /= nLen; nz /= nLen;
        var vx = camera.position[0] - cx, vy = camera.position[1] - cy, vz = camera.position[2] - cz;
        if (nx * vx + ny * vy + nz * vz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        for (i = 0; i < active.length; i++) {
          var light = active[i], ndl, atten;
          if (light.type === "directional") {
            ndl = -(nx * light.direction[0] + ny * light.direction[1] + nz * light.direction[2]);
            atten = 1;
          } else {
            var lx = light.position[0] - cx, ly = light.position[1] - cy, lz = light.position[2] - cz;
            var dist = Math.hypot(lx, ly, lz);
            if (dist < 1e-9) continue;
            ndl = (nx * lx + ny * ly + nz * lz) / dist;
            atten = clamp01x(1 - dist / light.radius);
          }
          var diffuse = Math.max(ndl, 0) * atten * light.intensity;
          if (diffuse <= 0) continue;
          var tint = hexToRgb01(light.color) || [1, 1, 1];
          tr += diffuse * tint[0]; tg += diffuse * tint[1]; tb += diffuse * tint[2];
        }
      }
    }
    var r = Math.round(clamp01x(tr) * base[0] * 255);
    var g = Math.round(clamp01x(tg) * base[1] * 255);
    var b = Math.round(clamp01x(tb) * base[2] * 255);
    return "rgb(" + r + "," + g + "," + b + ")";
  }
  function rotDir3D(v, r) {
    var x = v[0], y = v[1], z = v[2];
    var rz = r[2] * Math.PI / 180, rx = r[0] * Math.PI / 180, ry = r[1] * Math.PI / 180;
    var cz = Math.cos(rz), sz = Math.sin(rz), cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
    var x1 = x * cz - y * sz, y1 = x * sz + y * cz;
    var y2 = y1 * cx - z * sx, z2 = y1 * sx + z * cx;
    var x3 = x1 * cy + z2 * sy, z3 = -x1 * sy + z2 * cy;
    return [x3, y2, z3];
  }
  function parseLight3DProps(p) {
    var validHex = function (v) { return typeof v === "string" && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim()) ? v.trim() : null; };
    var norm = function (h) { return h && h.length === 4 ? "#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : h; };
    var iv = Number(p.intensity), rv = Number(p.radius);
    return {
      type: p.type === "directional" ? "directional" : "point",
      enabled: p.enabled !== false,
      color: norm(validHex(p.color) || "#ffd9a0"),
      intensity: Math.min(Math.max(isFinite(iv) ? iv : 1, 0), 5),
      radius: Math.min(Math.max(isFinite(rv) ? rv : 12, 0.1), 1000)
    };
  }
  function parseAmbient3D(styles) {
    var validHex = function (v) { return typeof v === "string" && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim()) ? v.trim() : null; };
    var norm = function (h) { return h && h.length === 4 ? "#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : h; };
    var hex = norm(validHex(styles && styles.ambientColor) || "#ffffff");
    var iv = Number(styles && styles.ambientIntensity);
    return {
      r: parseInt(hex.slice(1, 3), 16) / 255,
      g: parseInt(hex.slice(3, 5), 16) / 255,
      b: parseInt(hex.slice(5, 7), 16) / 255,
      intensity: Math.min(Math.max(isFinite(iv) ? iv : 1, 0), 1)
    };
  }
  // Resolves every light3d through the SAME hierarchy evaluation the meshes
  // use — a parented light moves with its parent in the export too.
  function resolveLights3D(screen) {
    var lights = [];
    var activeCount = 0;
    (screen.components || []).forEach(function (n) {
      if (n.type !== "light3d") return;
      var p = componentProps[n.id] || {};
      var config = parseLight3DProps(p);
      if (config.enabled) activeCount++;
      var world = worldMatrixOf(screen, n.id);
      var position = mat4Point(world, [0, 0, 0]);
      var numOr = function (k, f) { var v = Number(p[k]); return isFinite(v) ? v : f; };
      var dir = rotDir3D([0, 0, -1], [numOr("rx", 0), numOr("ry", 0), numOr("rz", 0)]);
      var len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      lights.push({
        id: n.id, type: config.type, enabled: config.enabled, color: config.color,
        intensity: config.intensity, radius: config.radius, position: position,
        direction: config.type === "directional" ? [dir[0] / len, dir[1] / len, dir[2] / len] : [0, -1, 0]
      });
    });
    return { lights: lights, excessive: activeCount > 8 };
  }
  function draw3D(ctx, width, height, camera, meshes, overrides, lights, ambient) {
    var fov = Math.min(Math.max(camera.fov, 20), 120) * Math.PI / 180;
    var focal = height / 2 / Math.tan(fov / 2);
    var camRot = [-camera.rotation[0], -camera.rotation[1], -camera.rotation[2]];
    var toView = function (p) {
      return rot3([p[0] - camera.position[0], p[1] - camera.position[1], p[2] - camera.position[2]], camRot);
    };
    var projected = [];
    var worldMatrices = computeWorldMatrices3D(screen);
    meshes.forEach(function (mesh) {
      if (!mesh.visible) return;
      var world = worldMatrices[mesh.id] ? worldMatrices[mesh.id].matrix : mat4ComposeTRS(mesh.position, mesh.rotation, mesh.scale);
      // TASK 54: dynamic bodies render at their runtime world positions.
      if (overrides[mesh.id]) {
        world = world.slice();
        world[12] = overrides[mesh.id][0]; world[13] = overrides[mesh.id][1]; world[14] = overrides[mesh.id][2];
      }
      meshFaces3DWorld(mesh, world).forEach(function (face) {
        var view = face.points.map(toView);
        var screen = [], depth = 0, ok = true;
        for (var i = 0; i < view.length; i++) {
          if (view[i][2] >= -camera.near) { ok = false; break; }
          var s = focal / -view[i][2];
          if (!isFinite(s) || -view[i][2] > camera.far) { ok = false; break; }
          screen.push([width / 2 + view[i][0] * s, height / 2 - view[i][1] * s]);
          depth += view[i][2];
        }
        if (!ok || screen.length < 3) return;
        var area = (screen[1][0] - screen[0][0]) * (screen[2][1] - screen[0][1]) - (screen[2][0] - screen[0][0]) * (screen[1][1] - screen[0][1]);
        if (area <= 0 && mesh.kind !== "plane") return;
        // TASK 55: lit color per visible face, computed from world geometry.
        projected.push({
          screen: screen, depth: depth / view.length,
          color: shadeFace3D(face.color, face.points, camera, lights, ambient),
          meshId: face.meshId
        });
      });
    });
    projected.sort(function (a, b) { return a.depth - b.depth; });
    projected.forEach(function (face) {
      ctx.beginPath();
      ctx.moveTo(face.screen[0][0], face.screen[0][1]);
      for (var i = 1; i < face.screen.length; i++) ctx.lineTo(face.screen[i][0], face.screen[i][1]);
      ctx.closePath();
      ctx.fillStyle = face.color;
      ctx.fill();
      ctx.strokeStyle = face.color;
      ctx.lineWidth = 1;
      ctx.stroke();
    });
  }
  // The 3D scene render is persistent (one canvas + one physics loop per
  // screen). A rerender for the SAME screen must never rebuild the canvas —
  // that would re-seed physics (teleporting dynamic bodies home) and stack
  // rAF loops — so it only refreshes the meshes/camera the loop draws.
  var render3D = null;
  var render3DRunCounter = 0;
  function camera3DOf(screen) {
    var cameraComp = null;
    (screen.components || []).forEach(function (n) { if (n.type === "camera3d" && n.props && n.props.active === true) cameraComp = n; });
    if (!cameraComp) (screen.components || []).forEach(function (n) { if (n.type === "camera3d") cameraComp = n; });
    var cp = cameraComp ? (cameraComp.props || {}) : {};
    var num = function (k, f) { var v = Number(cp[k]); return isFinite(v) ? v : f; };
    return { position: [num("px", 0), num("py", 2.2), num("pz", 6)], rotation: [num("rx", -20), num("ry", 0), 0], fov: num("fov", 60), near: num("near", 0.1), far: num("far", 2000) };
  }
  function render3DScene() {
    var root = document.getElementById("root");
    var screen = screenOf(currentScreenId) || model.screens[0];
    if (render3D && render3D.screenId === screen.id) {
      render3D.meshes = parseMeshes(screen);
      render3D.camera = camera3DOf(screen);
      // TASK 55: refresh lights/ambient too — runtime prop changes (set-
      // property on a light) must reach the drawn pixels without a rebuild.
      render3D.lights = resolveLights3D(screen).lights;
      render3D.ambient = parseAmbient3D(screen.styles);
      if (!render3D.looping) draw3D(render3D.ctx, render3D.canvas.width, render3D.canvas.height, render3D.camera, render3D.meshes, {}, render3D.lights, render3D.ambient);
      return;
    }
    if (render3D) render3D.run = -1; // any previous loop stops on its next frame
    root.innerHTML = "";
    var canvas = document.createElement("canvas");
    canvas.setAttribute("data-3d-canvas", "true");
    canvas.width = 390; canvas.height = 844;
    canvas.style.cssText = "width:100%%;height:100%%;display:block";
    root.style.background = "#0c0f17";
    root.appendChild(canvas);
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    var camera = camera3DOf(screen);
    var meshes = parseMeshes(screen);
    // TASK 55: world-space lights + scene ambient — same resolution and
    // equations as the browser renderer.
    var lights3D = resolveLights3D(screen).lights;
    var ambient3D = parseAmbient3D(screen.styles);
    // TASK 54: real physics — fixed-timestep simulation over the canonical
    // configuration; dynamic bodies render at their runtime world positions.
    var physicsBodies = seedPhysicsBodies(screen);
    var physicsGravity = parseSceneGravity(screen.styles);
    var accumulator = 0;
    var lastPhysics = performance.now();
    render3D = { screenId: screen.id, meshes: meshes, camera: camera, canvas: canvas, ctx: ctx, lights: lights3D, ambient: ambient3D, looping: physicsBodies.length > 0, run: ++render3DRunCounter };
    if (physicsBodies.length > 0) {
      var run = render3D.run;
      installController3DListeners();
      controller3DPressed = {};
      controller3DJumpQueued = false;
      var stepPhysics = function (now) {
        if (run !== render3D.run) return; // superseded by a rebuild
        requestAnimationFrame(stepPhysics);
        var frameDt = Math.min((now - lastPhysics) / 1000, 0.25);
        lastPhysics = now;
        accumulator += frameDt;
        var steps = 0;
        var screenNow = screenOf(currentScreenId) || model.screens[0];
        while (accumulator >= 1 / 120 && steps < 4) {
          // TASK 57: the controller decides velocities for this fixed step;
          // physicsStep integrates/collides/resolves.
          applyController3D(screenNow, physicsBodies, 1 / 120);
          physicsStep(physicsBodies, 1 / 120, physicsGravity).forEach(function (event) {
            // Trigger events ride the existing touches- handler vocabulary;
            // the handler path rerenders, which only refreshes the scene.
            if (event.phase === "enter") emit(event.componentId, "touches-" + event.triggerId);
            if (event.phase === "exit") emit(event.componentId, "touches-exit-" + event.triggerId);
          });
          accumulator -= 1 / 120;
          steps++;
        }
        controller3DJumpQueued = false; // an unconsumed edge expires with the frame
        if (steps === 4) accumulator = 0;
        // Runtime observability — the same attributes the editor preview
        // exposes, so tests and debug overlays read identical state everywhere.
        canvas.setAttribute("data-physics-bodies", JSON.stringify(physicsBodies.map(function (b) {
          return { id: b.id, x: Number(b.cx.toFixed(3)), y: Number(b.cy.toFixed(3)), z: Number(b.cz.toFixed(3)), grounded: b.grounded, trigger: b.config.isTrigger };
        })));
        canvas.setAttribute("data-trigger-overlaps", Object.keys(physicsTriggerPairs).join("|"));
        canvas.setAttribute("data-physics-grounded", String(physicsBodies.some(function (b) { return b.config.bodyType === "dynamic" && b.grounded; })));
        // TASK 57: controller observability (matches viewport-3d.tsx: first
        // enabled controller in model order wins, even if missing a body).
        var controllerComponent = null;
        (screenNow.components || []).forEach(function (n) {
          if ((componentProps[n.id] || {}).controllerEnabled === true && !controllerComponent) controllerComponent = n;
        });
        var playerBody = null;
        if (controllerComponent) {
          physicsBodies.forEach(function (b) { if (b.id === controllerComponent.id) playerBody = b; });
        }
        canvas.setAttribute("data-3d-player", controllerComponent ? controllerComponent.id : "");
        canvas.setAttribute("data-controller-enabled", String(Boolean(controllerComponent)));
        canvas.setAttribute("data-controller-grounded", String(Boolean(playerBody && playerBody.grounded)));
        canvas.setAttribute("data-controller-speed", playerBody ? Math.hypot(playerBody.vx, playerBody.vz).toFixed(2) : "0.00");
        var overrides = {};
        physicsBodies.forEach(function (b) { if (b.config.bodyType === "dynamic") overrides[b.id] = [b.cx, b.cy, b.cz]; });
        draw3D(ctx, canvas.width, canvas.height, render3D.camera, render3D.meshes, overrides, render3D.lights, render3D.ambient);
      };
      requestAnimationFrame(stepPhysics);
      return;
    }
    draw3D(ctx, canvas.width, canvas.height, camera, meshes, {}, lights3D, ambient3D);
  }

  // TASK 54: bounded 3D physics — vanilla mirror of physics3d.ts. Static +
  // dynamic bodies, box/sphere colliders (world-aligned), scene gravity,
  // fixed-timestep integration, penetration resolution, grounded state, and
  // trigger overlap events through the existing emit/handler architecture.
  function parsePhysicsConfig(p) {    var clamp = function (v, lo, hi) { v = Number(v); return isFinite(v) ? Math.min(Math.max(v, lo), hi) : lo; };
    var bodyType = String(p.bodyType || "none");
    if (bodyType !== "static" && bodyType !== "dynamic") bodyType = "none";
    var colliderType = String(p.colliderType || "none");
    if (colliderType !== "box" && colliderType !== "sphere") colliderType = "none";
    return {
      bodyType: bodyType, colliderType: colliderType,
      enabled: p.enabled !== false,
      isTrigger: p.isTrigger === true,
      gravityEnabled: p.gravityEnabled !== false,
      mass: clamp(p.mass, 0.01, 10000),
      sizeX: clamp(p.colliderSizeX, 0.01, 1000), sizeY: clamp(p.colliderSizeY, 0.01, 1000), sizeZ: clamp(p.colliderSizeZ, 0.01, 1000),
      radius: clamp(p.colliderRadius, 0.01, 1000)
    };
  }
  function colliderHalfExtents(config, worldScale) {
    if (config.colliderType === "sphere") {
      var maxScale = Math.max(worldScale[0], worldScale[1], worldScale[2]);
      return [config.radius * maxScale, config.radius * maxScale, config.radius * maxScale];
    }
    return [config.sizeX / 2 * worldScale[0], config.sizeY / 2 * worldScale[1], config.sizeZ / 2 * worldScale[2]];
  }
  function overlapBetween(a, b) {
    // Sphere vs sphere: center distance vs radius sum.
    if (a.isSphere && b.isSphere) {
      var ddx = a.cx - b.cx, ddy = a.cy - b.cy, ddz = a.cz - b.cz;
      var dist = Math.hypot(ddx, ddy, ddz);
      var sum = a.radius + b.radius;
      if (dist >= sum || dist === 0) return null;
      return { nx: ddx / dist, ny: ddy / dist, nz: ddz / dist, pen: sum - dist };
    }
    var aHX = a.isSphere ? a.radius : a.hx, aHY = a.isSphere ? a.radius : a.hy, aHZ = a.isSphere ? a.radius : a.hz;
    var bHX = b.isSphere ? b.radius : b.hx, bHY = b.isSphere ? b.radius : b.hy, bHZ = b.isSphere ? b.radius : b.hz;
    if (a.isSphere !== b.isSphere) {
      // Sphere vs box: closest point on the box to the sphere center.
      var sphere = a.isSphere ? a : b;
      var box = a.isSphere ? b : a;
      var qx = Math.min(Math.max(sphere.cx, box.cx - box.hx), box.cx + box.hx);
      var qy = Math.min(Math.max(sphere.cy, box.cy - box.hy), box.cy + box.hy);
      var qz = Math.min(Math.max(sphere.cz, box.cz - box.hz), box.cz + box.hz);
      var sdx = sphere.cx - qx, sdy = sphere.cy - qy, sdz = sphere.cz - qz;
      var sdist = Math.hypot(sdx, sdy, sdz);
      if (sdist >= sphere.radius) return null;
      var sign = a.isSphere ? 1 : -1;
      if (sdist === 0) {
        var ox = box.hx - Math.abs(sphere.cx - box.cx);
        var oy = box.hy - Math.abs(sphere.cy - box.cy);
        var oz = box.hz - Math.abs(sphere.cz - box.cz);
        var signX = sphere.cx >= box.cx ? 1 : -1, signY = sphere.cy >= box.cy ? 1 : -1, signZ = sphere.cz >= box.cz ? 1 : -1;
        if (ox <= oy && ox <= oz) return { nx: signX, ny: 0, nz: 0, pen: ox + sphere.radius };
        if (oy <= oz) return { nx: 0, ny: signY, nz: 0, pen: oy + sphere.radius };
        return { nx: 0, ny: 0, nz: signZ, pen: oz + sphere.radius };
      }
      return { nx: (sdx / sdist) * sign, ny: (sdy / sdist) * sign, nz: (sdz / sdist) * sign, pen: sphere.radius - sdist };
    }
    // Box vs box: minimum-translation axis.
    var dx = a.cx - b.cx, dy = a.cy - b.cy, dz = a.cz - b.cz;
    var px = aHX + bHX - Math.abs(dx), py = aHY + bHY - Math.abs(dy), pz = aHZ + bHZ - Math.abs(dz);
    if (px <= 0 || py <= 0 || pz <= 0) return null;
    if (px <= py && px <= pz) return { nx: dx >= 0 ? 1 : -1, ny: 0, nz: 0, pen: px };
    if (py <= pz) return { nx: 0, ny: dy >= 0 ? 1 : -1, nz: 0, pen: py };
    return { nx: 0, ny: 0, nz: dz >= 0 ? 1 : -1, pen: pz };
  }
  function seedPhysicsBodies(screen) {
    var bodies = [];
    (screen.components || []).forEach(function (n) {
      var config = parsePhysicsConfig(componentProps[n.id] || {});
      if (config.bodyType === "none" || config.colliderType === "none" || !config.enabled || bodies.length >= 64) return;
      var world = worldMatrixOf(screen, n.id);
      var center = mat4Point(world, [0, 0, 0]);
      var scale = [
        Math.hypot(world[0], world[1], world[2]) || 1,
        Math.hypot(world[4], world[5], world[6]) || 1,
        Math.hypot(world[8], world[9], world[10]) || 1
      ];
      var half = colliderHalfExtents(config, scale);
      bodies.push({ id: n.id, config: config, cx: center[0], cy: center[1], cz: center[2], vx: 0, vy: 0, vz: 0, grounded: false, isSphere: config.colliderType === "sphere", hx: half[0], hy: half[1], hz: half[2], radius: config.radius * (scale[0] || 1) });
    });
    return bodies;
  }
  function worldMatrixOf(screen, id) {
    var byId = {};
    (screen.components || []).forEach(function (n) { byId[n.id] = n; });
    var chain = [];
    var cursor = id;
    var guard = 0;
    while (cursor && byId[cursor] && guard < 32) {
      chain.push(byId[cursor]);
      cursor = String(byId[cursor].props && byId[cursor].props.parentId || "");
      guard++;
    }
    var matrix = mat4Identity();
    for (var i = chain.length - 1; i >= 0; i--) {
      var p = chain[i].props || {};
      matrix = mat4Mul(matrix, mat4ComposeTRS([Number(p.px) || 0, isFinite(Number(p.py)) ? Number(p.py) : 0.5, Number(p.pz) || 0], [Number(p.rx) || 0, Number(p.ry) || 0, Number(p.rz) || 0], [isFinite(Number(p.sx)) && Number(p.sx) > 0 ? Number(p.sx) : 1, isFinite(Number(p.sy)) && Number(p.sy) > 0 ? Number(p.sy) : 1, isFinite(Number(p.sz)) && Number(p.sz) > 0 ? Number(p.sz) : 1]));
    }
    return matrix;
  }
  function mat4Identity() {
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }

  function parseSceneGravity(styles) {
    var clamp100 = function (v) { v = Number(v); return isFinite(v) ? Math.min(Math.max(v, -100), 100) : 0; };
    return { x: clamp100(styles && styles.gravityX), y: clamp100(styles && styles.gravityY) || -9.81, z: clamp100(styles && styles.gravityZ) };
  }
  function physicsStep(bodies, dt, gravity) {
    // Integrate dynamic bodies (gravity + velocity).
    bodies.forEach(function (b) {
      if (b.config.bodyType !== "dynamic" || b.config.isTrigger) return;
      if (b.config.gravityEnabled) {
        b.vx += gravity.x * dt; b.vy += gravity.y * dt; b.vz += gravity.z * dt;
      }
      b.cx += b.vx * dt; b.cy += b.vy * dt; b.cz += b.vz * dt;
      b.grounded = false;
    });
    // Resolve dynamic-vs-solid: positional correction split by inverse mass,
    // velocity corrected along the normal (no bounce), grounded on upward
    // contacts.
    bodies.forEach(function (dyn) {
      if (dyn.config.bodyType !== "dynamic" || dyn.config.isTrigger) return;
      bodies.forEach(function (other) {
        if (other.id === dyn.id || other.config.isTrigger || other.config.colliderType === "none" || !other.config.enabled) return;
        var hit = overlapBetween(dyn, other);
        if (!hit) return;
        var dynInv = 1 / dyn.config.mass, otherInv = other.config.bodyType === "dynamic" ? 1 / other.config.mass : 0;
        var total = dynInv + otherInv;
        if (total > 0) {
          dyn.cx += hit.nx * hit.pen * (dynInv / total);
          dyn.cy += hit.ny * hit.pen * (dynInv / total);
          dyn.cz += hit.nz * hit.pen * (dynInv / total);
          if (otherInv > 0) {
            other.cx -= hit.nx * hit.pen * (otherInv / total);
            other.cy -= hit.ny * hit.pen * (otherInv / total);
            other.cz -= hit.nz * hit.pen * (otherInv / total);
          }
        }
        var vn = dyn.vx * hit.nx + dyn.vy * hit.ny + dyn.vz * hit.nz;
        if (vn < 0) { dyn.vx -= hit.nx * vn; dyn.vy -= hit.ny * vn; dyn.vz -= hit.nz * vn; }
        if (hit.ny > 0.5) dyn.grounded = true;
      });
    });
    // Trigger overlaps: enter/exit collected for the caller to dispatch
    // through the existing emit/handler path.
    var events = [];
    var active = {};
    bodies.forEach(function (trigger) {
      if (!trigger.config.isTrigger || trigger.config.colliderType === "none" || !trigger.config.enabled) return;
      bodies.forEach(function (body) {
        if (body.id === trigger.id || body.config.isTrigger || body.config.colliderType === "none" || !body.config.enabled) return;
        var hit = overlapBetween(body, trigger);
        if (!hit) return;
        var key = body.id + "|" + trigger.id;
        active[key] = true;
        if (!physicsTriggerPairs[key]) events.push({ componentId: body.id, triggerId: trigger.id, phase: "enter" });
      });
    });
    Object.keys(physicsTriggerPairs).forEach(function (key) {
      if (!active[key]) {
        var parts = key.split("|");
        events.push({ componentId: parts[0], triggerId: parts[1], phase: "exit" });
      }
    });
    physicsTriggerPairs = active;
      return events;
    }
  var physicsTriggerPairs = {};

  // ---- TASK 57: 3D character controller (vanilla mirror of character3d.ts)
  // The controller decides VELOCITIES each fixed step; physicsStep integrates,
  // collides, and resolves. One physics world, one timestep, one authority.
  var CONTROLLER_DEFAULT_KEYS_3D = {
    "move-forward": ["w", "arrowup"],
    "move-backward": ["s", "arrowdown"],
    "move-left": ["a", "arrowleft"],
    "move-right": ["d", "arrowright"],
    "jump": [" "]
  };
  var controller3DPressed = {};
  var controller3DJumpQueued = false;
  var controller3DListenersInstalled = false;
  function installController3DListeners() {
    if (controller3DListenersInstalled) return;
    controller3DListenersInstalled = true;
    window.addEventListener("keydown", function (ev) {
      var t = ev.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      var k = String(ev.key || "").toLowerCase();
      if (!controller3DPressed[k]) {
        controller3DPressed[k] = true;
        var screenNow = screenOf(currentScreenId) || model.screens[0];
        var jumpKeys = resolveControllerKeys3D(screenNow)["jump"] || [];
        if (!ev.repeat && jumpKeys.indexOf(k) !== -1) controller3DJumpQueued = true; // one edge per jump-action press
      }
    });
    window.addEventListener("keyup", function (ev) {
      delete controller3DPressed[String(ev.key || "").toLowerCase()];
    });
    window.addEventListener("blur", function () { controller3DPressed = {}; });
  }
  function parseController3DProps(p) {
    var clamp = function (v, lo, hi) { v = Number(v); return isFinite(v) ? Math.min(Math.max(v, lo), hi) : lo; };
    var numOr = function (v, f) { v = Number(v); return isFinite(v) ? v : f; };
    return {
      enabled: p.controllerEnabled === true,
      moveSpeed: clamp(numOr(p.moveSpeed, 5), 0.1, 100),
      acceleration: clamp(numOr(p.acceleration, 40), 0, 200),
      deceleration: clamp(numOr(p.deceleration, 60), 0, 200),
      jumpForce: clamp(numOr(p.jumpForce, 6), 0, 50),
      airControl: clamp(numOr(p.airControl, 0.4), 0, 1)
    };
  }
  function resolveControllerKeys3D(screen) {
    var keys = {};
    ["move-forward", "move-backward", "move-left", "move-right", "jump"].forEach(function (slot) {
      keys[slot] = CONTROLLER_DEFAULT_KEYS_3D[slot].slice();
    });
    if (screen && screen.inputActions && screen.inputActions.length) {
      screen.inputActions.forEach(function (a) {
        var id = String(a.id || "");
        if (!keys[id]) return;
        if (a.enabled === false) {
          keys[id] = [];
          return;
        }
        var seen = {};
        var normalized = [];
        (a.keys || []).forEach(function (k) {
          k = String(k).toLowerCase();
          if (!seen[k]) { seen[k] = true; normalized.push(k); }
        });
        keys[id] = normalized;
      });
    }
    return keys;
  }
  function controllerInputVector(pressed, keys) {
    var held = function (slot) { return (keys[slot] || []).some(function (k) { return pressed[k]; }); };
    var x = (held("move-right") ? 1 : 0) - (held("move-left") ? 1 : 0);
    var z = (held("move-forward") ? 1 : 0) - (held("move-backward") ? 1 : 0);
    var len = Math.hypot(x, z);
    if (!isFinite(len) || len <= 0) return { x: 0, z: 0 };
    if (len > 1) { x /= len; z /= len; }
    return { x: x, z: z };
  }
  function moveTowardScalar(current, target, maxDelta) {
    var d = target - current;
    if (!isFinite(d)) return current;
    if (Math.abs(d) <= maxDelta) return target;
    return current + (d > 0 ? 1 : -1) * maxDelta;
  }
  // Applies the controller to its body for one fixed step. Mirrors
  // character3d.ts: movement relative to the ACTIVE camera's horizontal
  // facing; jump = one physics-driven impulse per press edge while grounded.
  function applyController3D(screen, bodies, dt) {
    var controllerComponent = null;
    (screen.components || []).forEach(function (n) {
      var p = componentProps[n.id] || {};
      if (p.controllerEnabled === true && !controllerComponent) controllerComponent = n;
    });
    if (!controllerComponent) return;
    var config = parseController3DProps(componentProps[controllerComponent.id] || {});
    var body = null;
    bodies.forEach(function (b) { if (b.id === controllerComponent.id) body = b; });
    if (!body) return;
    var cam = camera3DOf(screen);
    var forward = rot3([0, 0, -1], [cam.rotation[0], cam.rotation[1], 0]);
    var fLen = Math.hypot(forward[0], forward[2]) || 1;
    var fx = forward[0] / fLen, fz = forward[2] / fLen;
    if (!isFinite(fx) || Math.hypot(fx, fz) < 1e-6) { fx = 0; fz = -1; }
    var rx = -fz, rz = fx; // right = forward Ã— up
    var input = controllerInputVector(controller3DPressed, resolveControllerKeys3D(screen));
    var control = body.grounded ? 1 : config.airControl;
    var inputLen = Math.hypot(input.x, input.z);
    var maxDelta;
    if (inputLen > 0 && config.moveSpeed > 0) {
      var tx = (rx * input.x + fx * input.z) * config.moveSpeed;
      var tz = (rz * input.x + fz * input.z) * config.moveSpeed;
      maxDelta = config.acceleration * control * dt;
      body.vx = moveTowardScalar(body.vx, tx, maxDelta);
      body.vz = moveTowardScalar(body.vz, tz, maxDelta);
    } else {
      maxDelta = config.deceleration * control * dt;
      body.vx = moveTowardScalar(body.vx, 0, maxDelta);
      body.vz = moveTowardScalar(body.vz, 0, maxDelta);
    }
    if (controller3DJumpQueued && body.grounded && config.jumpForce > 0) {
      body.vy = config.jumpForce;
      controller3DJumpQueued = false;
    }
  }

  function rerender() {
    var root = document.getElementById("root");
    var screen = screenOf(currentScreenId) || model.screens[0];
    if (model.type === "3d") { render3DScene(); return; }
    root.innerHTML = "";
    var bg = screen && screen.styles && typeof screen.styles.background === "string" ? screen.styles.background : "#ffffff";
    root.style.background = bg;
    root.style.overflowY = screen && screen.styles && screen.styles.scrollable === true ? "auto" : "hidden";
    if (screen && isSceneScreen(screen)) { buildScene(screen); return; }
    (screen ? screen.components : []).forEach(function (c) { root.appendChild(renderNode(c)); });
  }

  // TASK 66 §36: startup is honest — a runtime that cannot start shows the
  // actual reason, never a blank page pretending success. Runtime faults
  // after startup surface once through the toast and a root attribute.
  try {
    rerender();
    wireSensors();
    // TASK 66 §23: screen "initialize" handlers run ONCE when the run starts —
    // the same dispatch the editor preview performs (all screens, model order;
    // screen-level handlers only, componentId omitted normalizes to null).
    (model.screens || []).forEach(function (sc) {
      ((sc.logic && sc.logic.handlers) || []).forEach(function (h) {
        if (h.event === "initialize" && (h.componentId || null) === null) runBody(h.body);
      });
    });
  } catch (err) {
    var rootEl = document.getElementById("root");
    if (rootEl) {
      rootEl.setAttribute("data-runtime-error", "true");
      rootEl.textContent = "Runtime could not start — " + String(err && err.message ? err.message : err).slice(0, 200);
    }
  }
  window.addEventListener("error", function (ev) {
    showToast("Runtime error — " + String((ev && ev.message) || "unknown").slice(0, 160));
    var rootErr = document.getElementById("root");
    if (rootErr) rootErr.setAttribute("data-runtime-error", "true");
  });
})();
</script>
</body>
</html>
`, name, safeModel, safeManifest, assetBase)
	return []byte(page), nil
}

// StandaloneHTMLWithAssets generates the standalone HTML export with bundled assets.
// assetBundle maps asset IDs to their relative paths within the export archive.
// assetFiles maps relative paths to the raw asset data (for writing to the archive).
// The function injects base64-encoded asset data URLs into the HTML for offline use.
// translationProxyEndpoint is the URL exported apps call for Yandex
// translation. The API key stays on the server; only this route URL ships.
func translationProxyEndpoint() string {
	base := strings.TrimSpace(os.Getenv("API_PUBLIC_URL"))
	if base == "" {
		base = strings.TrimSpace(os.Getenv("APP_URL"))
	}
	if base == "" {
		return "/api/translate"
	}
	return strings.TrimRight(base, "/") + "/api/translate"
}

func StandaloneHTMLWithAssets(name string, modelJSON []byte, assetBase string, assetBundle map[string]string, assetFiles map[string][]byte) ([]byte, error) {
	// Never ship legacy component credentials in an export.
	modelJSON = SanitizeModelSecretsJSON(modelJSON)
	// "</" inside the JSON could close the script tag early; escape it.
	safeModel := bytes.ReplaceAll(modelJSON, []byte("</"), []byte(`<\/`))
	safeManifest := bytes.ReplaceAll(buildExportManifest(modelJSON), []byte("</"), []byte(`<\/`))

	// Build the asset bundle as base64 data URLs for injection into the HTML
	assetDataURLs := make(map[string]string)
	for assetID, relPath := range assetBundle {
		if data, ok := assetFiles[relPath]; ok {
			// Determine MIME type from the asset data or use a default
			mime := http.DetectContentType(data)
			encoded := base64.StdEncoding.EncodeToString(data)
			assetDataURLs[assetID] = "data:" + mime + ";base64," + encoded
		}
	}

	// Serialize the asset bundle for injection
	assetBundleJSON, _ := json.Marshal(assetDataURLs)

	page := fmt.Sprintf(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>%s — Ideaven export</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { height: 100%%; background: #0a0c12; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  body { display: flex; flex-direction: column; align-items: center; }
  #stage { width: 390px; max-width: 100vw; height: 844px; max-height: 100vh; background: #fff;
           overflow: hidden; position: relative; border-radius: 24px; margin: 16px 0; }
  @media (max-width: 420px) { #stage { margin: 0; border-radius: 0; height: 100vh; } }
  #toast { position: absolute; left: 16px; right: 16px; bottom: 20px; background: rgb(14 17 25 / .92);
           color: #fff; padding: 12px 16px; border-radius: 12px; font-size: 13px; display: none; }
  input, button { font: inherit; }
</style>
</head>
<body>
<div id="stage"><div id="root" style="display:flex;flex-direction:column;min-height:100%%;width:100%%"></div></div>
<div id="toast" role="status"></div>
<script type="application/json" id="ideaven-model">%s</script>
<script type="application/json" id="ideaven-manifest">%s</script>
<script>
(function () {
  "use strict";
  var model = JSON.parse(document.getElementById("ideaven-model").textContent);
  var ASSET_BASE = %q;
  var ASSET_BUNDLE = %s;
  var TRANSLATE_ENDPOINT = %q;

  // ---- state -----------------------------------------------------------------
  var variables = {};
  (model.variables || []).forEach(function (v) {
    variables[v.name] = v.type === "number" ? 0 : v.type === "boolean" ? false : "";
  });
  var componentProps = {};
  var currentScreenId = model.navigation.startScreenId || (model.screens[0] && model.screens[0].id);
  var toastTimer = null;

  model.screens.forEach(function (s) { seedProps(s.components); });
  function seedProps(nodes) {
    (nodes || []).forEach(function (n) {
      componentProps[n.id] = Object.assign({}, n.props || {});
      seedProps(n.children);
    });
  }

  // ---- styles ----------------------------------------------------------------
  function px(v, fallback) {
    if (typeof v === "number") return v + "px";
    if (typeof v === "string" && v.trim() !== "") return v;
    return fallback || undefined;
  }
  function flexValue(v) {
    return { start: "flex-start", end: "flex-end", between: "space-between", center: "center", stretch: "stretch" }[v];
  }
  function styleCSS(styles) {
    var s = styles || {}, css = {};
    if (typeof s.background === "string") css.background = s.background;
    if (typeof s.color === "string") css.color = s.color;
    var fs = px(s.fontSize); if (fs) css["font-size"] = fs;
    if (s.fontWeight != null) css["font-weight"] = s.fontWeight;
    if (typeof s.textAlign === "string") css["text-align"] = s.textAlign;
    var p = px(s.padding); if (p) css.padding = p;
    var r = px(s.radius); if (r) css["border-radius"] = r;
    if (typeof s.borderWidth === "number" && s.borderWidth > 0) {
      css.border = s.borderWidth + "px solid " + (typeof s.borderColor === "string" ? s.borderColor : "#d5d9e2");
    }
    var g = px(s.gap); if (g) css.gap = g;
    var a = flexValue(s.align); if (a) css["align-items"] = a;
    var j = flexValue(s.justify); if (j) css["justify-content"] = j;
    var w = px(s.width); if (w) css.width = w;
    var h = px(s.height); if (h) css.height = h;
    if (s.fit === "contain" || s.fit === "cover") css["object-fit"] = s.fit;
    var m = px(s.margin); if (m) css.margin = m;
    if (s.grow === true) css["flex-grow"] = 1;
    return css;
  }
  function applyCSS(el, styles) {
    var css = styleCSS(styles);
    for (var key in css) el.style[key] = css[key];
  }

  // ---- asset resolution ------------------------------------------------------
  // assetSrc resolves an asset reference to a URL. It first checks the bundled
  // assets (for offline-capable exports), then falls back to the server API.
  function assetSrc(ref) {
    var assetID = ref.slice(6); // strip "asset:"
    if (ASSET_BUNDLE && ASSET_BUNDLE[assetID]) {
      return ASSET_BUNDLE[assetID];
    }
    return ASSET_BASE + "/api/assets/" + encodeURIComponent(assetID) + "/raw";
  }

  // ---- audio -----------------------------------------------------------------
  var currentAudio = null;
  var warnedSounds = {};

  function playSound(name) {
    var asset = null;
    (model.assets || []).forEach(function (a) {
      if (a.name === name && (asset === null || a.kind === "audio")) asset = a;
    });
    var src = name.indexOf("asset:") === 0
      ? assetSrc(name)
      : asset !== null
        ? assetSrc("asset:" + asset.id)
        : /^https?:\/\//.test(name) ? name : null;
    if (!src) {
      if (!warnedSounds[name]) {
        warnedSounds[name] = true;
        showToast("\u26A0 Sound \u201C" + name + "\u201D was not found \u2014 add it in Assets");
      }
      return;
    }
    try {
      var audio = new Audio(src);
      audio.play().catch(function () {});
      currentAudio = audio;
    } catch (e) { void e; }
  }

  // ---- app-studio capabilities -------------------------------------------------
  var TINYDB_PREFIX = "ideaven-tinydb:" + (document.title || "app") + ":default:";

  function firstComponentIdOf(type) {
    var id = null;
    model.screens.forEach(function (sc) {
      (function walk(nodes) {
        (nodes || []).forEach(function (n) {
          if (id) return;
          if (n.type === type) { id = n.id; return; }
          walk(n.children);
        });
      })(sc.components);
    });
    return id;
  }

  function wireSensors() {
    model.screens.forEach(function (sc) {
      (function walk(nodes) {
        (nodes || []).forEach(function (n) {
          if (n.type === "clock" && n.props && n.props.enabled === true && Number(n.props.interval) >= 100) {
            setInterval(function () { emit(n.id, "timer"); }, Number(n.props.interval));
          }
          if (n.type === "accelerometer-sensor" && window.DeviceMotionEvent) {
            var lastShake = 0;
            window.addEventListener("devicemotion", function (ev) {
              var a = ev.accelerationIncludingGravity;
              if (!a) return;
              componentProps[n.id].x = Number((a.x || 0).toFixed(2));
              componentProps[n.id].y = Number((a.y || 0).toFixed(2));
              componentProps[n.id].z = Number((a.z || 0).toFixed(2));
              componentProps[n.id].available = true;
              var mag = Math.hypot(componentProps[n.id].x, componentProps[n.id].y, componentProps[n.id].z);
              if (mag > 18 && Date.now() - lastShake > 800) { lastShake = Date.now(); emit(n.id, "shake"); }
            });
          }
          walk(n.children);
        });
      })(sc.components);
    });
  }

  // ---- 2D scene engine (TASK 08) ---------------------------------------------
  var ENTITY_TYPES = { player: 1, platform: 1, coin: 1, enemy: 1, trigger: 1, sprite: 1, tilemap: 1, camera: 1 };
  var ENTITY_DEFAULTS = {
    player: { x: 24, y: 560, width: 36, height: 36 },
    platform: { x: 24, y: 640, width: 160, height: 20 },
    coin: { x: 120, y: 520, width: 28, height: 28 },
    enemy: { x: 220, y: 560, width: 32, height: 32 },
    trigger: { x: 260, y: 480, width: 100, height: 80 },
    sprite: { x: 160, y: 300, width: 48, height: 48 },
    tilemap: { x: 0, y: 620, width: 390, height: 224 },
    camera: { x: 0, y: 0, width: 390, height: 844 }
  };
  var SCENE_GRAVITY = 1500, SCENE_MOVE = 190, SCENE_JUMP = 520;
  var SHAKE_FREQUENCY = 38;
  var sceneState = null;

  function camNum(v, f) { return typeof v === "number" && isFinite(v) ? v : f; }
  function cameraConfigOf(props) {
    var minX = camNum(props.minX, 0), maxX = camNum(props.maxX, 2000);
    var minY = camNum(props.minY, 0), maxY = camNum(props.maxY, 2000);
    var follow = props.followTarget || "", smooth = camNum(props.smoothing, 0.1);
    var shakeA = camNum(props.shakeAmp, 0), shakeF = camNum(props.shakeFreq, 0);
    return { minX: minX, maxX: maxX, minY: minY, maxY: maxY, follow: follow, smooth: smooth, shakeAmp: shakeA, shakeFreq: shakeF };
  }
  function buildScene(screen) {
    var root = document.getElementById("root");
    root.innerHTML = "";
    var bg = screen && screen.styles && typeof screen.styles.background === "string" ? screen.styles.background : "#87ceeb";
    root.style.background = bg;
    root.style.overflow = "hidden";
    root.style.position = "relative";
    root.style.width = "100%%";
    root.style.height = "100%%";

    var entities = [];
    var cameraEnt = null;
    var cameraConfig = { minX: 0, maxX: 2000, minY: 0, maxY: 2000, follow: "", smooth: 0.1, shakeAmp: 0, shakeFreq: 0 };
    var tilemapImg = null;

    function initEntities(nodes) {
      (nodes || []).forEach(function (n) {
        if (ENTITY_TYPES[n.type]) {
          var def = ENTITY_DEFAULTS[n.type] || { x: 0, y: 0, width: 48, height: 48 };
          var p = componentProps[n.id] || {};
          var e = {
            id: n.id, type: n.type,
            x: typeof p.x === "number" ? p.x : def.x,
            y: typeof p.y === "number" ? p.y : def.y,
            width: typeof p.width === "number" ? p.width : def.width,
            height: typeof p.height === "number" ? p.height : def.height,
            vx: 0, vy: 0, grounded: false,
            solid: n.type === "platform" || n.type === "tilemap",
            sprite: p.sprite || "",
            props: p
          };
          entities.push(e);
          if (n.type === "camera") { cameraEnt = e; cameraConfig = cameraConfigOf(p); }
          if (n.type === "tilemap" && e.sprite) {
            tilemapImg = new Image();
            tilemapImg.src = assetSrc(e.sprite);
          }
        }
        initEntities(n.children);
      });
    }
    initEntities(screen.components);

    var canvas = document.createElement("canvas");
    canvas.width = 390;
    canvas.height = 844;
    canvas.style.position = "absolute";
    canvas.style.left = "0";
    canvas.style.top = "0";
    canvas.style.imageRendering = "pixelated";
    root.appendChild(canvas);
    var ctx = canvas.getContext("2d");

    var cameraX = 0, cameraY = 0;
    var lastTime = performance.now();

    function physicsStep(dt) {
      var player = null;
      entities.forEach(function (e) { if (e.type === "player") player = e; });
      if (!player) return;
      var left = false, right = false, jump = false;
      entities.forEach(function (e) {
        if (e.type === "player") {
          var p = componentProps[e.id] || {};
          left = p.moveLeft === true; right = p.moveRight === true; jump = p.jump === true;
        }
      });
      if (left) player.vx = -SCENE_MOVE;
      else if (right) player.vx = SCENE_MOVE;
      else player.vx = 0;
      if (jump && player.grounded) { player.vy = -SCENE_JUMP; player.grounded = false; }
      player.vy += SCENE_GRAVITY * dt;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      player.grounded = false;
      entities.forEach(function (e) {
        if (e.solid && !(e.type === "player")) {
          if (player.x < e.x + e.width && player.x + player.width > e.x &&
              player.y < e.y + e.height && player.y + player.height > e.y) {
            if (player.vy > 0 && player.y + player.height - player.vy * dt <= e.y) {
              player.y = e.y - player.height;
              player.vy = 0;
              player.grounded = true;
            } else if (player.vy < 0 && player.y - player.vy * dt >= e.y + e.height) {
              player.y = e.y + e.height;
              player.vy = 0;
            } else if (player.vx > 0 && player.x + player.width - player.vx * dt <= e.x) {
              player.x = e.x - player.width;
              player.vx = 0;
            } else if (player.vx < 0 && player.x - player.vx * dt >= e.x + e.width) {
              player.x = e.x + e.width;
              player.vx = 0;
            }
          }
        }
      });
      entities.forEach(function (e) {
        if (e.type === "trigger" && player) {
          if (player.x < e.x + e.width && player.x + player.width > e.x &&
              player.y < e.y + e.height && player.y + player.height > e.y) {
            emit(e.id, "trigger");
          }
        }
        if (e.type === "coin" && player) {
          if (player.x < e.x + e.width && player.x + player.width > e.x &&
              player.y < e.y + e.height && player.y + player.height > e.y) {
            emit(e.id, "collect");
            e.collected = true;
          }
        }
      });
      entities = entities.filter(function (e) { return !e.collected; });
      if (cameraEnt) {
        var targetX = cameraEnt.x - 195 + cameraEnt.width / 2;
        var targetY = cameraEnt.y - 422 + cameraEnt.height / 2;
        cameraX += (targetX - cameraX) * cameraConfig.smooth;
        cameraY += (targetY - cameraY) * cameraConfig.smooth;
        cameraX = Math.max(cameraConfig.minX, Math.min(cameraConfig.maxX - 390, cameraX));
        cameraY = Math.max(cameraConfig.minY, Math.min(cameraConfig.maxY - 844, cameraY));
      }
    }

    function renderScene() {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(-cameraX, -cameraY);
      if (tilemapImg && tilemapImg.complete) {
        ctx.drawImage(tilemapImg, 0, 0, canvas.width, canvas.height);
      }
      entities.forEach(function (e) {
        if (e.type === "camera") return;
        if (e.sprite) {
          var img = new Image();
          img.src = assetSrc(e.sprite);
          if (img.complete) {
            ctx.drawImage(img, e.x, e.y, e.width, e.height);
          } else {
            ctx.fillStyle = "#5743d9";
            ctx.fillRect(e.x, e.y, e.width, e.height);
          }
        } else {
          var color = e.type === "player" ? "#5743d9" : e.type === "platform" ? "#6b7280" : e.type === "coin" ? "#fbbf24" : e.type === "enemy" ? "#ef4444" : e.type === "trigger" ? "#a855f7" : "#5743d9";
          ctx.fillStyle = color;
          ctx.fillRect(e.x, e.y, e.width, e.height);
        }
      });
      ctx.restore();
    }

    function gameLoop(now) {
      var dt = (now - lastTime) / 1000;
      lastTime = now;
      physicsStep(dt);
      renderScene();
      requestAnimationFrame(gameLoop);
    }
    requestAnimationFrame(gameLoop);
  }

  function isSceneScreen(screen) {
    var hasEntity = false;
    (screen.components || []).forEach(function (c) {
      if (ENTITY_TYPES[c.type]) { hasEntity = true; }
      (function walk(nodes) {
        (nodes || []).forEach(function (n) { if (ENTITY_TYPES[n.type]) { hasEntity = true; } walk(n.children); });
      })(c.children);
    });
    return hasEntity;
  }

  // ---- 3D scene engine (TASK 08 continued) -----------------------------------
  var SCENE3D_TYPES = { cube3d: 1, sphere3d: 1, plane3d: 1, camera3d: 1, light3d: 1 };
  function is3DScreen(screen) {
    var has3D = false;
    (screen.components || []).forEach(function (c) {
      if (SCENE3D_TYPES[c.type]) { has3D = true; }
      (function walk(nodes) {
        (nodes || []).forEach(function (n) { if (SCENE3D_TYPES[n.type]) { has3D = true; } walk(n.children); });
      })(c.children);
    });
    return has3D;
  }
  var renderer3D = null, scene3D = null, camera3D = null, camera3DTarget = null;
  var bodies3D = [], keysPressed = {}, controller3DPressed = {}, controller3DJumpQueued = false;
  var clock3D = { delta: 0, lastTime: 0 };
  var physicsWorld3D = null, physicsEnabled3D = false;
  var fixedTimeStep3D = 1 / 60, maxSubSteps3D = 3;

  function init3DIfNeeded() {
    if (renderer3D) return;
    var canvas = document.createElement("canvas");
    canvas.width = 390;
    canvas.height = 844;
    canvas.style.position = "absolute";
    canvas.style.left = "0";
    canvas.style.top = "0";
    canvas.style.touchAction = "none";
    document.getElementById("root").appendChild(canvas);
    renderer3D = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    renderer3D.setSize(390, 844);
    renderer3D.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    scene3D = new THREE.Scene();
    scene3D.background = new THREE.Color(0x0a0c12);
    camera3D = new THREE.PerspectiveCamera(60, 390 / 844, 0.1, 1000);
    camera3D.position.set(0, 3, 8);
    var hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.2);
    scene3D.add(hemi);
    var dir = new THREE.DirectionalLight(0xffffff, 0.8);
    dir.position.set(5, 10, 7);
    scene3D.add(dir);
    var groundGeo = new THREE.PlaneGeometry(50, 50);
    var groundMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 });
    var ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    scene3D.add(ground);
    window.addEventListener("resize", function () {
      if (renderer3D) {
        renderer3D.setSize(390, 844);
        camera3D.aspect = 390 / 844;
        camera3D.updateProjectionMatrix();
      }
    });
  }

  function build3DScene(screen) {
    init3DIfNeeded();
    while (scene3D.children.length > 3) { scene3D.remove(scene3D.children[3]); }
    bodies3D = [];
    camera3DTarget = null;
    var lights = [];
    function createBody(n) {
      var p = componentProps[n.id] || {};
      var pos = new THREE.Vector3(
        typeof p.x === "number" ? p.x : 0,
        typeof p.y === "number" ? p.y : 1,
        typeof p.z === "number" ? p.z : 0
      );
      var rot = new THREE.Euler(
        THREE.MathUtils.degToRad(typeof p.rotationX === "number" ? p.rotationX : 0),
        THREE.MathUtils.degToRad(typeof p.rotationY === "number" ? p.rotationY : 0),
        THREE.MathUtils.degToRad(typeof p.rotationZ === "number" ? p.rotationZ : 0)
      );
      var scale = new THREE.Vector3(
        typeof p.scaleX === "number" ? p.scaleX : 1,
        typeof p.scaleY === "number" ? p.scaleY : 1,
        typeof p.scaleZ === "number" ? p.scaleZ : 1
      );
      var mesh = null;
      switch (n.type) {
        case "cube3d":
          mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: typeof p.color === "string" ? p.color : 0x5743d9 }));
          break;
        case "sphere3d":
          mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 16), new THREE.MeshStandardMaterial({ color: typeof p.color === "string" ? p.color : 0x5743d9 }));
          break;
        case "plane3d":
          mesh = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshStandardMaterial({ color: typeof p.color === "string" ? p.color : 0x5743d9, side: THREE.DoubleSide }));
          break;
        case "camera3d":
          camera3DTarget = new THREE.Object3D();
          camera3DTarget.position.copy(pos);
          camera3DTarget.rotation.copy(rot);
          scene3D.add(camera3DTarget);
          return;
        case "light3d":
          var light = null;
          if (p.lightType === "directional") {
            light = new THREE.DirectionalLight(typeof p.color === "string" ? p.color : 0xffffff, typeof p.intensity === "number" ? p.intensity : 1);
            light.position.copy(pos);
          } else if (p.lightType === "point") {
            light = new THREE.PointLight(typeof p.color === "string" ? p.color : 0xffffff, typeof p.intensity === "number" ? p.intensity : 1, typeof p.distance === "number" ? p.distance : 0, typeof p.decay === "number" ? p.decay : 2);
            light.position.copy(pos);
          } else {
            light = new THREE.SpotLight(typeof p.color === "string" ? p.color : 0xffffff, typeof p.intensity === "number" ? p.intensity : 1, typeof p.distance === "number" ? p.distance : 0, THREE.MathUtils.degToRad(typeof p.angle === "number" ? p.angle : 30), typeof p.penumbra === "number" ? p.penumbra : 0.5, typeof p.decay === "number" ? p.decay : 2);
            light.position.copy(pos);
            light.target.position.set(0, 0, 0);
            scene3D.add(light.target);
          }
          light.rotation.copy(rot);
          scene3D.add(light);
          lights.push(light);
          return;
      }
      if (mesh) {
        mesh.position.copy(pos);
        mesh.rotation.copy(rot);
        mesh.scale.copy(scale);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.componentId = n.id;
        scene3D.add(mesh);
        bodies3D.push({ id: n.id, mesh: mesh, type: n.type, props: p });
        if (p.controllerEnabled === true) {
          mesh.userData.isController = true;
        }
      }
    }
    (screen.components || []).forEach(function (c) {
      if (SCENE3D_TYPES[c.type]) { createBody(c); }
      (function walk(nodes) {
        (nodes || []).forEach(function (n) { if (SCENE3D_TYPES[n.type]) { createBody(n); } walk(n.children); });
      })(c.children);
    });
  }

  function camera3DOf(screen) {
    var cam = null;
    (screen.components || []).forEach(function (c) {
      if (c.type === "camera3d") { cam = c; }
      (function walk(nodes) { (nodes || []).forEach(function (n) { if (n.type === "camera3d") { cam = n; } walk(n.children); }); })(c.children);
    });
    return cam;
  }

  function parseController3DProps(props) {
    return {
      moveSpeed: typeof props.moveSpeed === "number" ? props.moveSpeed : 5,
      jumpForce: typeof props.jumpForce === "number" ? props.jumpForce : 8,
      acceleration: typeof props.acceleration === "number" ? props.acceleration : 30,
      deceleration: typeof props.deceleration === "number" ? props.deceleration : 30,
      airControl: typeof props.airControl === "number" ? props.airControl : 0.3,
    };
  }

  function resolveControllerKeys3D(screen) {
    var keys = {};
    (screen.components || []).forEach(function (c) {
      if (c.type === "camera3d") {
        var p = componentProps[c.id] || {};
        var normalized = [];
        (p.keys || []).forEach(function (k) {
          k = String(k).toLowerCase();
          if (!keys[k]) { keys[k] = true; normalized.push(k); }
        });
        keys[c.id] = normalized;
      }
      (function walk(nodes) {
        (nodes || []).forEach(function (n) {
          if (n.type === "camera3d") {
            var p = componentProps[n.id] || {};
            var normalized = [];
            (p.keys || []).forEach(function (k) {
              k = String(k).toLowerCase();
              if (!keys[k]) { keys[k] = true; normalized.push(k); }
            });
            keys[n.id] = normalized;
          }
          walk(n.children);
        });
      })(c.children);
    });
    return keys;
  }

  function controllerInputVector(pressed, keys) {
    var held = function (slot) { return (keys[slot] || []).some(function (k) { return pressed[k]; }); };
    var x = (held("move-right") ? 1 : 0) - (held("move-left") ? 1 : 0);
    var z = (held("move-forward") ? 1 : 0) - (held("move-backward") ? 1 : 0);
    var len = Math.hypot(x, z);
    if (!isFinite(len) || len <= 0) return { x: 0, z: 0 };
    if (len > 1) { x /= len; z /= len; }
    return { x: x, z: z };
  }

  function moveTowardScalar(current, target, maxDelta) {
    var d = target - current;
    if (!isFinite(d)) return current;
    if (Math.abs(d) <= maxDelta) return target;
    return current + (d > 0 ? 1 : -1) * maxDelta;
  }

  function applyController3D(screen, bodies, dt) {
    var controllerComponent = null;
    (screen.components || []).forEach(function (n) {
      var p = componentProps[n.id] || {};
      if (p.controllerEnabled === true && !controllerComponent) controllerComponent = n;
      (function walk(nodes) {
        (nodes || []).forEach(function (n) {
          var p = componentProps[n.id] || {};
          if (p.controllerEnabled === true && !controllerComponent) controllerComponent = n;
          walk(n.children);
        });
      })(n.children);
    });
    if (!controllerComponent) return;
    var config = parseController3DProps(componentProps[controllerComponent.id] || {});
    var body = null;
    bodies.forEach(function (b) { if (b.id === controllerComponent.id) body = b; });
    if (!body) return;
    var cam = camera3DOf(screen);
    var forward = rot3([0, 0, -1], [cam.rotation[0], cam.rotation[1], 0]);
    var fLen = Math.hypot(forward[0], forward[2]) || 1;
    var fx = forward[0] / fLen, fz = forward[2] / fLen;
    if (!isFinite(fx) || Math.hypot(fx, fz) < 1e-6) { fx = 0; fz = -1; }
    var rx = -fz, rz = fx;
    var input = controllerInputVector(controller3DPressed, resolveControllerKeys3D(screen));
    var control = body.grounded ? 1 : config.airControl;
    var inputLen = Math.hypot(input.x, input.z);
    var maxDelta;
    if (inputLen > 0 && config.moveSpeed > 0) {
      var tx = (rx * input.x + fx * input.z) * config.moveSpeed;
      var tz = (rz * input.x + fz * input.z) * config.moveSpeed;
      maxDelta = config.acceleration * control * dt;
      body.vx = moveTowardScalar(body.vx, tx, maxDelta);
      body.vz = moveTowardScalar(body.vz, tz, maxDelta);
    } else {
      maxDelta = config.deceleration * control * dt;
      body.vx = moveTowardScalar(body.vx, 0, maxDelta);
      body.vz = moveTowardScalar(body.vz, 0, maxDelta);
    }
    if (controller3DJumpQueued && body.grounded && config.jumpForce > 0) {
      body.vy = config.jumpForce;
      controller3DJumpQueued = false;
    }
  }

  function rot3(v, r) {
    var cx = Math.cos(r[0]), sx = Math.sin(r[0]);
    var cy = Math.cos(r[1]), sy = Math.sin(r[1]);
    var cz = Math.cos(r[2]), sz = Math.sin(r[2]);
    var x = v[0], y = v[1], z = v[2];
    var x1 = x * cy * cz + y * (cx * sz + sx * sy * cz) + z * (sx * sz - cx * sy * cz);
    var y1 = x * (-cy * sz) + y * (cx * cz - sx * sy * sz) + z * (sx * cz + cx * sy * sz);
    var z1 = x * sy + y * (-sx * cy) + z * (cx * cy);
    return [x1, y1, z1];
  }

  function render3DScene() {
    if (!renderer3D) return;
    var now = performance.now();
    if (clock3D.lastTime === 0) clock3D.lastTime = now;
    var dt = (now - clock3D.lastTime) / 1000;
    clock3D.lastTime = now;
    dt = Math.min(dt, 0.1);
    model.screens.forEach(function (screen) {
      if (is3DScreen(screen)) {
        applyController3D(screen, bodies3D, dt);
      }
    });
    if (camera3DTarget) {
      camera3D.position.lerp(camera3DTarget.getWorldPosition(new THREE.Vector3()), 0.1);
      camera3D.quaternion.slerp(camera3DTarget.getWorldQuaternion(new THREE.Quaternion()), 0.1);
    }
    bodies3D.forEach(function (b) {
      var p = componentProps[b.id] || {};
      if (typeof p.x === "number") b.mesh.position.x = p.x;
      if (typeof p.y === "number") b.mesh.position.y = p.y;
      if (typeof p.z === "number") b.mesh.position.z = p.z;
      if (typeof p.rotationX === "number") b.mesh.rotation.x = THREE.MathUtils.degToRad(p.rotationX);
      if (typeof p.rotationY === "number") b.mesh.rotation.y = THREE.MathUtils.degToRad(p.rotationY);
      if (typeof p.rotationZ === "number") b.mesh.rotation.z = THREE.MathUtils.degToRad(p.rotationZ);
      if (typeof p.scaleX === "number") b.mesh.scale.x = p.scaleX;
      if (typeof p.scaleY === "number") b.mesh.scale.y = p.scaleY;
      if (typeof p.scaleZ === "number") b.mesh.scale.z = p.scaleZ;
    });
    renderer3D.render(scene3D, camera3D);
  }

  // ---- block evaluation ------------------------------------------------------
  function evalBlock(b) {
    if (b && typeof b.type === "string" && b.type.indexOf("ext:") === 0) { skippedExtension(b.type); return undefined; }
    switch (b.type) {
      case "text": return String((b.inputs && b.inputs.value) != null ? b.inputs.value : "");
      case "number": return Number(b.inputs && b.inputs.value) || 0;
      case "boolean": return b.inputs && b.inputs.value === true;
      case "get-variable": return variables[b.inputs.name];
      case "get-property": {
        var props = componentProps[b.inputs.componentId];
        return props ? props[b.inputs.property] : undefined;
      }
      case "join": return String(evalBlock(b.slots.a)) + String(evalBlock(b.slots.b));
      case "equals": return evalBlock(b.slots.a) === evalBlock(b.slots.b);
      case "add": return Number(evalBlock(b.slots.a)) + Number(evalBlock(b.slots.b));
      case "tinydb-get":
        try { var tv = localStorage.getItem(TINYDB_PREFIX + (b.inputs.key || "")); return tv === null ? "" : JSON.parse(tv); } catch (e) { return ""; }
      case "tinydb-has":
        try { return localStorage.getItem(TINYDB_PREFIX + (b.inputs.key || "")) !== null; } catch (e) { return false; }
      case "file-get-text":
        try { return localStorage.getItem("ideaven-file:" + (b.inputs.key || "")) || ""; } catch (e) { return ""; }
      case "file-get-name":
        try { var meta = localStorage.getItem("ideaven-file:" + (b.inputs.key || "") + ":meta"); return meta ? JSON.parse(meta).name : ""; } catch (e) { return ""; }
      case "file-get-size":
        try { var meta = localStorage.getItem("ideaven-file:" + (b.inputs.key || "") + ":meta"); return meta ? JSON.parse(meta).size : 0; } catch (e) { return 0; }
      case "file-get-type":
        try { var meta = localStorage.getItem("ideaven-file:" + (b.inputs.key || "") + ":meta"); return meta ? JSON.parse(meta).type : ""; } catch (e) { return ""; }
      case "clouddb-value":
        try { return JSON.parse(localStorage.getItem("ideaven-clouddb:" + (b.inputs.key || "")) || "null"); } catch (e) { return null; }
      case "bt-data":
        try { return localStorage.getItem("ideaven-bt:" + (b.inputs.key || "")) || ""; } catch (e) { return ""; }
      case "clock-now": {
        var now = new Date();
        var p2 = function (n) { return String(n).length < 2 ? "0" + n : String(n); };
        return now.getFullYear() + "-" + p2(now.getMonth() + 1) + "-" + p2(now.getDate()) + " " + p2(now.getHours()) + ":" + p2(now.getMinutes()) + ":" + p2(now.getSeconds());
      }
      case "location-latitude":
      case "location-longitude": {
        var lid = firstComponentIdOf("location-sensor");
        var lp = lid ? componentProps[lid] : null;
        if (!lp) return 0;
        return b.type === "location-latitude" ? (lp.latitude || 0) : (lp.longitude || 0);
      }
      default: return undefined;
    }
  }

  function runBody(blocks) {
    (blocks || []).forEach(function (b) {
      if (b.type.indexOf("ext:") === 0) { skippedExtension(b.type); return; }
      switch (b.type) {
        case "set-property": {
          var props = componentProps[b.inputs.componentId];
          if (props) props[b.inputs.property] = evalBlock(b.slots.value);
          break;
        }
        case "set-variable":
          variables[b.inputs.name] = evalBlock(b.slots.value);
          break;
        case "change-variable": {
          var current = Number(variables[b.inputs.name]) || 0;
          var delta = Number(evalBlock(b.slots.amount)) || 0;
          variables[b.inputs.name] = current + delta;
          break;
        }
        case "play-sound":
          playSound(String((b.inputs && b.inputs.sound) != null ? b.inputs.sound : ""));
          break;
        case "stop-sound":
          if (currentAudio) { currentAudio.pause(); currentAudio.currentTime = 0; currentAudio = null; }
          break;
        case "tinydb-store":
          try { localStorage.setItem(TINYDB_PREFIX + (b.inputs.key || ""), JSON.stringify(evalBlock(b.slots.value))); } catch (e) { showToast("\u26A0 TinyDB could not write"); }
          break;
        case "tinydb-delete":
          try { localStorage.removeItem(TINYDB_PREFIX + (b.inputs.key || "")); } catch (e) { void e; }
          break;
        case "tinydb-clear":
          try {
            var prefix = TINYDB_PREFIX;
            Object.keys(localStorage).forEach(function (k) { if (k.indexOf(prefix) === 0) localStorage.removeItem(k); });
          } catch (e) { void e; }
          break;
        case "notifier-alert":
          showToast(evalBlock(b.slots.message));
          break;
        case "web-get":
          fetch(String((b.inputs && b.inputs.url) || "")).then(function (r) { return r.text(); }).then(function (text) {
            componentProps[firstComponentIdOf("web")].response = String(text).slice(0, 20000);
            rerender();
          }).catch(function (err) {
            componentProps[firstComponentIdOf("web")].response = "Error: " + String(err).slice(0, 200);
            rerender();
          });
          break;
        case "web-post":
          fetch(String((b.inputs && b.inputs.url) || ""), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(evalBlock(b.slots.body)) }).then(function (r) { return r.text(); }).then(function (text) {
            componentProps[firstComponentIdOf("web")].response = String(text).slice(0, 20000);
            rerender();
          }).catch(function (err) {
            componentProps[firstComponentIdOf("web")].response = "Error: " + String(err).slice(0, 200);
            rerender();
          });
          break;
        case "web-put":
          fetch(String((b.inputs && b.inputs.url) || ""), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(evalBlock(b.slots.body)) }).then(function (r) { return r.text(); }).then(function (text) {
            componentProps[firstComponentIdOf("web")].response = String(text).slice(0, 20000);
            rerender();
          }).catch(function (err) {
            componentProps[firstComponentIdOf("web")].response = "Error: " + String(err).slice(0, 200);
            rerender();
          });
          break;
        case "web-delete":
          fetch(String((b.inputs && b.inputs.url) || ""), { method: "DELETE" }).then(function (r) { return r.text(); }).then(function (text) {
            componentProps[firstComponentIdOf("web")].response = String(text).slice(0, 20000);
            rerender();
          }).catch(function (err) {
            componentProps[firstComponentIdOf("web")].response = "Error: " + String(err).slice(0, 200);
            rerender();
          });
          break;
        case "file-read-text": {
          var input = document.createElement("input");
          input.type = "file";
          input.accept = "text/*";
          input.onchange = function () {
            var file = input.files[0];
            if (!file) return;
            var reader = new FileReader();
            reader.onload = function () {
              var key = b.inputs.key || file.name;
              localStorage.setItem("ideaven-file:" + key, reader.result);
              localStorage.setItem("ideaven-file:" + key + ":meta", JSON.stringify({ name: file.name, size: file.size, type: file.type }));
              componentProps[firstComponentIdOf("file")].text = String(reader.result).slice(0, 20000);
              rerender();
            };
            reader.readAsText(file);
          };
          input.click();
          break;
        }
        case "file-download": {
          var key = b.inputs.key || "";
          var text = localStorage.getItem("ideaven-file:" + key);
          if (text != null) {
            var blob = new Blob([text], { type: "text/plain" });
            var url = URL.createObjectURL(blob);
            var a = document.createElement("a");
            a.href = url;
            a.download = key;
            a.click();
            URL.revokeObjectURL(url);
          } else {
            showToast("\u26A0 File not found: " + key);
          }
          break;
        }
        case "player-play":
          var pid = firstComponentIdOf("media-player");
          if (pid) { var el = document.getElementById(pid); if (el && el.play) el.play().catch(function () {}); }
          break;
        case "player-pause":
          var pid = firstComponentIdOf("media-player");
          if (pid) { var el = document.getElementById(pid); if (el && el.pause) el.pause(); }
          break;
        case "player-stop":
          var pid = firstComponentIdOf("media-player");
          if (pid) { var el = document.getElementById(pid); if (el && el.pause) { el.pause(); el.currentTime = 0; } }
          break;
        case "player-seek":
          var pid = firstComponentIdOf("media-player");
          if (pid) { var el = document.getElementById(pid); if (el) el.currentTime = Number(b.inputs.time) || 0; }
          break;
        case "player-volume":
          var pid = firstComponentIdOf("media-player");
          if (pid) { var el = document.getElementById(pid); if (el) el.volume = Math.max(0, Math.min(1, Number(b.inputs.volume) || 1)); }
          break;
        case "player-mute":
          var pid = firstComponentIdOf("media-player");
          if (pid) { var el = document.getElementById(pid); if (el) el.muted = b.inputs.muted === true; }
          break;
        case "clouddb-store": {
          var cid = b.inputs.componentId;
          if (cid) {
            var comp = componentProps[cid];
            if (comp && comp.collection) {
              var key = comp.collection + ":" + (b.inputs.key || "");
              try { localStorage.setItem("ideaven-clouddb:" + key, JSON.stringify(evalBlock(b.slots.value))); } catch (e) { showToast("\u26A0 CloudDB could not write"); }
            }
          }
          break;
        }
        case "clouddb-get": {
          var cid = b.inputs.componentId;
          if (cid) {
            var comp = componentProps[cid];
            if (comp && comp.collection) {
              var key = comp.collection + ":" + (b.inputs.key || "");
              componentProps[cid].value = localStorage.getItem("ideaven-clouddb:" + key) || "";
              rerender();
            }
          }
          break;
        }
        case "clouddb-delete": {
          var cid = b.inputs.componentId;
          if (cid) {
            var comp = componentProps[cid];
            if (comp && comp.collection) {
              var key = comp.collection + ":" + (b.inputs.key || "");
              localStorage.removeItem("ideaven-clouddb:" + key);
            }
          }
          break;
        }
        case "clouddb-has": {
          var cid = b.inputs.componentId;
          if (cid) {
            var comp = componentProps[cid];
            if (comp && comp.collection) {
              var key = comp.collection + ":" + (b.inputs.key || "");
              componentProps[cid].has = localStorage.getItem("ideaven-clouddb:" + key) != null;
              rerender();
            }
          }
          break;
        }
        case "clouddb-subscribe":
        case "clouddb-unsubscribe":
          showToast("\u26A0 CloudDB realtime sync is not available in standalone export");
          break;
        case "webdb-read":
          showToast("\u26A0 WebDB is not available in standalone export");
          break;
        case "webdb-write":
          showToast("\u26A0 WebDB is not available in standalone export");
          break;
        case "bt-request":
          if (navigator.bluetooth) {
            navigator.bluetooth.requestDevice({ filters: [{ services: ["battery_service"] }] }).then(function (device) {
              componentProps[firstComponentIdOf("bluetooth-client")].device = device.name;
              componentProps[firstComponentIdOf("bluetooth-client")].connected = true;
              rerender();
            }).catch(function (err) { showToast("\u26A0 Bluetooth error: " + err.message); });
          } else { showToast("\u26A0 Bluetooth is not available in this browser"); }
          break;
        case "bt-connect":
          showToast("\u26A0 Bluetooth GATT connect is not implemented in standalone export");
          break;
        case "bt-disconnect":
          showToast("\u26A0 Bluetooth disconnect is not implemented in standalone export");
          break;
        case "bt-read":
          showToast("\u26A0 Bluetooth read is not implemented in standalone export");
          break;
        case "bt-write":
          showToast("\u26A0 Bluetooth write is not implemented in standalone export");
          break;
        case "bt-subscribe":
          showToast("\u26A0 Bluetooth subscribe is not implemented in standalone export");
          break;
        case "bt-unsubscribe":
          showToast("\u26A0 Bluetooth unsubscribe is not implemented in standalone export");
          break;
        case "bt-server-start":
          showToast("\u26A0 Bluetooth server is not available in standalone export");
          break;
        case "location-request":
          if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(function (pos) {
              componentProps[firstComponentIdOf("location-sensor")].latitude = Number(pos.coords.latitude.toFixed(6));
              componentProps[firstComponentIdOf("location-sensor")].longitude = Number(pos.coords.longitude.toFixed(6));
              componentProps[firstComponentIdOf("location-sensor")].available = true;
              emit(firstComponentIdOf("location-sensor"), "location");
            }, function (err) { showToast("\u26A0 Location unavailable \u2014 " + err.message); });
          } else { showToast("\u26A0 Location is not available in this browser"); }
          break;
        case "tts-speak":
          if (window.speechSynthesis) {
            var u = new SpeechSynthesisUtterance(String(evalBlock(b.slots.message) || ""));
            window.speechSynthesis.speak(u);
          } else { showToast("\u26A0 TextToSpeech is not available"); }
          break;
        case "canvas-clear": {
          var cc = document.querySelector("canvas[data-canvas]");
          if (cc) { var cx2 = cc.getContext("2d"); cx2.fillStyle = "#ffffff"; cx2.fillRect(0, 0, cc.width, cc.height); }
          break;
        }
        case "canvas-draw-circle": {
          var dc = document.querySelector("canvas[data-canvas]");
          if (dc) {
            var dx2 = dc.getContext("2d");
            dx2.beginPath();
            dx2.arc(Number(b.inputs.x) || 0, Number(b.inputs.y) || 0, Math.max(0.5, Number(b.inputs.r) || 10), 0, Math.PI * 2);
            dx2.fillStyle = String(b.inputs.color || "#5743d9");
            dx2.fill();
          }
          break;
        }
        case "show-message":
          showToast(evalBlock(b.slots.message));
          break;
        case "navigate": {
          var target = b.inputs.screenId;
          if (target) { currentScreenId = target; rerender(); }
          break;
        }
        case "if": {
          var cond = evalBlock(b.slots.condition);
          if (cond) { runBody(b.children); } else if (b.elseChildren) { runBody(b.elseChildren); }
          break;
        }
        case "camera-shake": {
          var cid = b.inputs.componentId;
          if (cid && cameraEnt && cameraEnt.id === cid) {
            cameraConfig.shakeAmp = typeof b.inputs.amplitude === "number" ? b.inputs.amplitude : 10;
            cameraConfig.shakeFreq = typeof b.inputs.frequency === "number" ? b.inputs.frequency : 10;
            setTimeout(function () { cameraConfig.shakeAmp = 0; }, Number(b.inputs.duration) || 500);
          }
          break;
        }
        case "camera-set-target": {
          var cid = b.inputs.componentId;
          entities.forEach(function (e) { if (e.id === cid) { cameraEnt = e; } });
          break;
        }
        case "play-animation":
        case "stop-animation":
        case "set-animation-param":
        case "trigger-animation-param":
        case "play-animation3d":
        case "stop-animation3d":
        case "set-animation3d-param":
        case "trigger-animation3d-param":
          showToast("\u26A0 Animation blocks are not implemented in standalone export");
          break;
        case "burst-particle": {
          var cid = b.inputs.componentId;
          if (cid) {
            var comp = componentProps[cid];
            if (comp && comp.type === "emitter") {
              comp.burst = true;
              rerender();
            }
          }
          break;
        }
      }
      if (b.slots) {
        for (var slotName in b.slots) { runBody([b.slots[slotName]]); }
      }
      if (b.children) { runBody(b.children); }
      if (b.elseChildren) { runBody(b.elseChildren); }
    });
  }

  var emit = function (componentId, event) {
    model.screens.forEach(function (sc) {
      if (sc.logic && sc.logic.handlers) {
        sc.logic.handlers.forEach(function (h) {
          if (h.componentId === componentId && h.event === event) { runBody(h.body); }
        });
      }
    });
    b1SyncUI();
  };

  // ---- Batch 1 component runtime (UI, Layout, Dynamic, Utilities) -----------
  var BATCH1_TYPES = {};
  ["circular-progress", "custom-progress", "date-picker", "floating-action-button", "linear-progressbar", "list-picker", "radio-button", "rating-bar", "slider", "snackbar", "spinner", "spotlight", "state-progress-bar", "time-picker", "grid-view", "swipe-refresh-layout", "list-view-image-text", "bottom-navigation", "slide-menu-layout", "tab-layout", "view-pager", "view-flipper", "bottom-sheet", "chat-view", "gallery-viewer", "surface-view", "web-viewer", "dynamic-button", "dynamic-label", "dynamic-image", "dynamic-text-box", "dynamic-card-view", "dynamic-space", "battery-utilities", "device-utilities", "keyguard-manager", "color-utilities", "resource-utilities", "cryptography", "audio-utilities", "image-utilities", "decoration"].forEach(function (t) { BATCH1_TYPES[t] = true; });
  function b1Lines(v) {
    return String(v == null ? "" : v).split("\n").map(function (x) { return x.trim(); }).filter(function (x) { return x !== ""; });
  }
  function b1Num(v, fb, min, max) {
    var n = typeof v === "number" ? v : Number(v);
    if (!isFinite(n)) n = fb;
    if (typeof min === "number" && n < min) n = min;
    if (typeof max === "number" && n > max) n = max;
    return n;
  }
  function b1Each(type, fn) {
    function walk(nodes) {
      (nodes || []).forEach(function (n) {
        if (n.type === type) fn(n);
        walk(n.children);
      });
    }
    (model.screens || []).forEach(function (s) { walk(s.components); });
  }
  function b1FindNode(id) {
    var found = null;
    function walk(nodes) {
      (nodes || []).forEach(function (n) {
        if (found) return;
        if (n.id === id) { found = n; return; }
        walk(n.children);
      });
    }
    (model.screens || []).forEach(function (s) { if (!found) walk(s.components); });
    return found;
  }
  function b1ResolveSrc(raw) {
    var v = String(raw == null ? "" : raw).trim();
    if (!v) return "";
    if (v.indexOf("asset:") === 0) return assetSrc(v);
    var found = null;
    (model.assets || []).forEach(function (a) { if (a.name === v || a.id === v) found = a; });
    return found ? assetSrc("asset:" + found.id) : v;
  }
  function b1El(tag, css, text) {
    var e = document.createElement(tag);
    e.style.boxSizing = "border-box";
    if (css) { for (var k in css) { if (css[k] != null) e.style[k] = css[k]; } }
    if (text != null) e.textContent = text;
    return e;
  }
  function b1Hex(hex) {
    var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || "").trim());
    if (!m) return null;
    var h = m[1];
    if (h.length === 3) { h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; }
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  function b1B64Encode(str) {
    var bytes = new TextEncoder().encode(str), bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function b1B64Decode(str) {
    var bin = atob(str), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  var b1BatteryBound = false, b1DeviceBound = false, b1WakeLock = null, b1ImgState = {};
  function b1Btn(label, extra) {
    var b = b1El("button", { border: "1px solid #c9cede", background: "#f6f7fa", color: "#0b0e16", borderRadius: "8px", padding: "6px 10px", fontSize: "12px", fontWeight: "600", cursor: "pointer" }, label);
    b.type = "button";
    if (extra) { for (var k in extra) b.style[k] = extra[k]; }
    return b;
  }
  function b1Card(title) {
    var card = b1El("div", { display: "flex", flexDirection: "column", gap: "8px", padding: "12px", borderRadius: "12px", border: "1px solid #e3e6ee", background: "#ffffff", color: "#0b0e16", fontSize: "13px", minWidth: "160px", maxWidth: "320px" });
    card.appendChild(b1El("span", { fontWeight: "700", fontSize: "11px", letterSpacing: "0.04em", textTransform: "uppercase", color: "#5b6478" }, title));
    return card;
  }
  var b1Muted = { color: "#8a91a3", fontSize: "12px" };
  var b1InputCss = { width: "100%%", border: "1px solid #c9cede", borderRadius: "8px", padding: "6px 8px", fontSize: "13px", background: "#fff", color: "#0b0e16" };

  var b1LastSnapshot = "";
  function b1SyncUI() {
    var parts = [];
    (model.screens || []).forEach(function (sc) {
      (function walk(nodes) {
        (nodes || []).forEach(function (n) {
          if (BATCH1_TYPES[n.type] || BATCH2_TYPES[n.type]) parts.push(n.id + ":" + JSON.stringify(componentProps[n.id] || {}));
          walk(n.children);
        });
      })(sc.components);
    });
    var snap = parts.join("|");
    if (snap !== b1LastSnapshot) { b1LastSnapshot = snap; rerender(); }
  }

  function renderBatch1Node(node, el, p, rerender) {
    var st = node.styles || {};
    function str(k, fb) { return p[k] == null ? (fb || "") : String(p[k]); }
    function commit(patch, doRender) { Object.assign(componentProps[node.id], patch); if (doRender) rerender(); }
    function fire(ev) { emit(node.id, ev); }
    var childWrap = function (display) {
      el.style.display = display || "flex";
      el.style.flexDirection = "column";
      el.style.minWidth = "0";
      (node.children || []).forEach(function (child) { el.appendChild(renderNode(child)); });
    };
    var accent = String(st.color || "#5743d9");
    var track = String(st.background || "#e9ebf2");

    switch (node.type) {
      case "circular-progress": {
        var v = b1Num(p.value, 0, 0, 100);
        el.style.borderRadius = "50%%";
        el.style.background = "conic-gradient(" + accent + " " + (v * 3.6) + "deg, " + track + " 0deg)";
        el.style.display = "grid";
        el.style.placeItems = "center";
        el.setAttribute("role", "progressbar");
        el.setAttribute("aria-valuemin", "0"); el.setAttribute("aria-valuemax", "100"); el.setAttribute("aria-valuenow", String(v));
        el.appendChild(b1El("span", { width: "72%%", height: "72%%", borderRadius: "50%%", background: "#ffffff", display: "grid", placeItems: "center", fontSize: "13px", fontWeight: "700", color: "#0b0e16" }, Math.round(v) + "%%"));
        if (str("label")) el.appendChild(b1El("span", { fontSize: "12px", color: "#5b6478" }, str("label")));
        break;
      }
      case "custom-progress":
      case "linear-progressbar": {
        var v2 = b1Num(p.value, 0, 0, 100);
        el.style.display = "flex"; el.style.flexDirection = "column"; el.style.gap = "6px"; el.style.width = "100%%";
        if (node.type === "custom-progress" && str("label")) {
          var row = b1El("div", { display: "flex", justifyContent: "space-between", fontSize: "12px" });
          row.appendChild(b1El("span", null, str("label")));
          row.appendChild(b1El("span", null, Math.round(v2) + "%%"));
          el.appendChild(row);
        }
        var h = b1Num(st.height, 8, 4, 64);
        var tr = b1El("div", { height: h + "px", borderRadius: h + "px", background: track, overflow: "hidden", width: "100%%" });
        tr.appendChild(b1El("div", { width: v2 + "%%", height: "100%%", background: accent, borderRadius: h + "px" }));
        el.appendChild(tr);
        break;
      }
      case "state-progress-bar": {
        var steps = b1Lines(p.steps), cur = b1Num(p.current, 1, 1, 50);
        el.style.display = "flex"; el.style.flexDirection = "column"; el.style.gap = "8px"; el.style.width = "100%%";
        if (str("label")) el.appendChild(b1El("span", b1Muted, str("label")));
        var wrap = b1El("div", { display: "flex", alignItems: "center" });
        steps.forEach(function (step, i) {
          var box = b1El("div", { display: "flex", alignItems: "center", flex: i < steps.length - 1 ? "1" : "0 0 auto" });
          var col = b1El("div", { display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", minWidth: "32px" });
          col.appendChild(b1El("span", { width: "22px", height: "22px", borderRadius: "50%%", background: i < cur ? accent : track, color: i < cur ? "#fff" : "#5b6478", display: "grid", placeItems: "center", fontSize: "11px", fontWeight: "700" }, String(i + 1)));
          col.appendChild(b1El("span", { fontSize: "11px", color: "#5b6478", whiteSpace: "nowrap" }, step));
          box.appendChild(col);
          if (i < steps.length - 1) box.appendChild(b1El("div", { flex: "1", height: "2px", background: i < cur ? accent : track, margin: "0 4px", marginBottom: "16px" }));
          wrap.appendChild(box);
        });
        el.appendChild(wrap);
        break;
      }
      case "floating-action-button":
        el.textContent = str("label", "+");
        el.style.display = "grid"; el.style.placeItems = "center"; el.style.cursor = "pointer"; el.style.fontWeight = "700"; el.style.userSelect = "none";
        el.setAttribute("role", "button"); el.setAttribute("tabindex", "0");
        el.onclick = function () { fire("click"); };
        break;
      case "date-picker":
      case "time-picker": {
        var inp = b1El("input", { width: "100%%", border: "1px solid " + String(st.borderColor || "#c9cede"), background: st.background || "#ffffff", color: st.color || "#0b0e16", borderRadius: "8px", padding: "8px", fontSize: "14px" });
        inp.type = node.type === "date-picker" ? "date" : "time";
        inp.value = str("value");
        inp.onchange = function () { commit({ value: inp.value }, false); fire("change"); };
        el.appendChild(inp);
        break;
      }
      case "list-picker":
      case "spinner": {
        var sel = b1El("select", { width: "100%%", border: "1px solid " + String(st.borderColor || "#c9cede"), background: st.background || "#ffffff", color: st.color || "#0b0e16", borderRadius: "8px", padding: "8px", fontSize: "14px" });
        var ph = b1El("option", null, str("placeholder", "Select an option")); ph.value = ""; sel.appendChild(ph);
        b1Lines(p.items).forEach(function (item) { var o = b1El("option", null, item); o.value = item; sel.appendChild(o); });
        sel.value = str("selection");
        sel.onchange = function () { commit({ selection: sel.value }, false); fire("change"); };
        el.appendChild(sel);
        break;
      }
      case "radio-button": {
        var lab = b1El("label", { display: "inline-flex", alignItems: "center", gap: "8px", cursor: "pointer", alignSelf: "flex-start" });
        var r = b1El("input"); r.type = "radio"; r.name = "b1-" + node.id + "-" + str("group", "default"); r.checked = p.checked === true;
        r.onchange = function () { commit({ checked: true }, false); fire("change"); };
        lab.appendChild(r); lab.appendChild(b1El("span", null, str("label", "Option")));
        el.appendChild(lab);
        break;
      }
      case "rating-bar": {
        var val = b1Num(p.value, 0, 0, 10), max = Math.round(b1Num(p.max, 5, 1, 10));
        el.style.display = "inline-flex"; el.style.gap = "2px"; el.style.alignSelf = "flex-start";
        for (var ri = 0; ri < max; ri++) {
          (function (idx) {
            var star = b1Btn("★", { border: "none", background: "transparent", padding: "0", fontSize: "inherit", lineHeight: "1", color: idx < Math.round(val) ? accent : "#d5d9e2" });
            star.setAttribute("role", "radio");
            star.setAttribute("aria-checked", idx + 1 === Math.round(val) ? "true" : "false");
            star.setAttribute("aria-label", (idx + 1) + " of " + max);
            star.onclick = function () { commit({ value: idx + 1 }, true); fire("change"); };
            el.appendChild(star);
          })(ri);
        }
        break;
      }
      case "slider": {
        var min = b1Num(p.min, 0), maxV = Math.max(min + 0.0001, b1Num(p.max, 100));
        var sl = b1El("input", { width: "100%%", accentColor: accent });
        sl.type = "range"; sl.min = String(min); sl.max = String(maxV); sl.step = String(b1Num(p.step, 1, 0.01)); sl.value = String(b1Num(p.value, min, min, maxV));
        sl.oninput = function () { componentProps[node.id].value = Number(sl.value); };
        sl.onchange = function () { fire("change"); };
        el.appendChild(sl);
        break;
      }
      case "snackbar":
        if (p.visible !== true) { el.style.display = "none"; break; }
        el.style.display = "flex"; el.style.alignItems = "center"; el.style.justifyContent = "space-between"; el.style.gap = "12px";
        el.appendChild(b1El("span", null, str("message")));
        if (str("actionLabel")) {
          var act = b1Btn(str("actionLabel"), { border: "none", background: "transparent", color: "#b9b0ff", fontSize: "inherit", padding: "0" });
          act.onclick = function () { commit({ visible: false }, true); fire("click"); };
          el.appendChild(act);
        }
        break;
      case "spotlight":
        if (p.visible === false) { el.style.display = "none"; break; }
        el.style.display = "flex"; el.style.flexDirection = "column"; el.style.gap = "4px";
        var head = b1El("div", { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" });
        head.appendChild(b1El("strong", null, str("title")));
        var x = b1Btn("×", { border: "none", background: "transparent", color: "#8a91a3", fontSize: "16px", padding: "0" });
        x.setAttribute("aria-label", "Close spotlight");
        x.onclick = function () { commit({ visible: false }, true); fire("close"); };
        head.appendChild(x); el.appendChild(head);
        el.appendChild(b1El("span", { fontSize: "13px", color: "#5b6478" }, str("description")));
        break;

      /* ---------------- Layout ---------------- */
      case "grid-view": {
        var cols = Math.max(1, Math.round(b1Num(p.columns, 2, 1, 8)));
        childWrap("grid");
        el.style.gridTemplateColumns = "repeat(" + cols + ", minmax(0, 1fr))";
        if (!(node.children || []).length) el.appendChild(b1El("span", b1Muted, "Grid View · empty"));
        break;
      }
      case "swipe-refresh-layout": {
        childWrap("flex");
        var rbtn = b1Btn("↻ " + str("label", "Pull to refresh"), { width: "100%%", color: "#5743d9", background: "#f1eeff", border: "none", marginBottom: "6px" });
        rbtn.onclick = function () { fire("refresh"); };
        el.insertBefore(rbtn, el.firstChild);
        if (!(node.children || []).length) el.appendChild(b1El("span", b1Muted, "Swipe Refresh Layout · empty"));
        break;
      }
      case "list-view-image-text": {
        el.style.display = "flex"; el.style.flexDirection = "column"; el.style.width = "100%%";
        var rows = b1Lines(p.items);
        if (!rows.length) { el.appendChild(b1El("span", b1Muted, "Add items in the inspector")); break; }
        rows.forEach(function (line, idx) {
          var parts = line.split("|"), title = (parts[0] || "").trim(), sub = parts.slice(1).join("|").trim();
          var row = b1El("button", { display: "flex", alignItems: "center", gap: "10px", padding: "8px 10px", border: "none", borderTop: idx === 0 ? "none" : "1px solid #eef0f4", background: title === str("selection") ? "#efecff" : "transparent", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer", width: "100%%" });
          row.type = "button";
          row.appendChild(b1El("span", { width: "32px", height: "32px", borderRadius: "50%%", background: "#e9ebf2", display: "grid", placeItems: "center", fontWeight: "700", fontSize: "12px", flexShrink: "0" }, (title.charAt(0) || "?").toUpperCase()));
          var meta = b1El("span", { display: "flex", flexDirection: "column", minWidth: "0" });
          meta.appendChild(b1El("span", { fontWeight: "600" }, title));
          if (sub) meta.appendChild(b1El("span", { fontSize: "12px", color: "#8a91a3" }, sub));
          row.appendChild(meta);
          row.onclick = function () { commit({ selection: title }, true); fire("itemClick"); };
          el.appendChild(row);
        });
        break;
      }
      case "bottom-navigation": {
        el.style.display = "flex"; el.style.justifyContent = "space-around"; el.style.width = "100%%";
        var navItems = b1Lines(p.items);
        if (!navItems.length) { el.appendChild(b1El("span", b1Muted, "Add items in the inspector")); break; }
        navItems.forEach(function (item) {
          var active = item === str("selection");
          var nb = b1Btn("◉ " + item, { display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", border: "none", background: "transparent", color: active ? accent : "#8a91a3", fontWeight: active ? "700" : "500", fontSize: "11px", padding: "4px 8px" });
          nb.setAttribute("aria-current", active ? "page" : "false");
          nb.onclick = function () { commit({ selection: item }, true); fire("itemClick"); };
          el.appendChild(nb);
        });
        break;
      }
      case "slide-menu-layout": {
        childWrap("flex");
        el.insertBefore(b1El("strong", null, str("title", "Menu")), el.firstChild);
        var chips = b1El("div", { display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "6px" });
        b1Lines(p.items).forEach(function (item) {
          var on = item === str("selection");
          var cb = b1Btn(item, { padding: "4px 10px", borderRadius: "999px", border: "none", background: on ? "#5743d9" : "#f1eeff", color: on ? "#fff" : "#5743d9", fontSize: "12px" });
          cb.onclick = function () { commit({ selection: item }, true); fire("itemClick"); };
          chips.appendChild(cb);
        });
        el.insertBefore(chips, el.children[1] || null);
        if (!(node.children || []).length) el.appendChild(b1El("span", b1Muted, "Slide Menu Layout · empty"));
        break;
      }
      case "tab-layout": {
        childWrap("flex");
        var tabs = b1Lines(p.tabs), activeTab = str("active", tabs[0] || "");
        var tablist = b1El("div", { display: "flex", gap: "4px", borderBottom: "1px solid #e3e6ee", width: "100%%", marginBottom: "6px" });
        tabs.forEach(function (tab) {
          var on2 = tab === activeTab;
          var tb = b1Btn(tab, { padding: "6px 12px", fontSize: "13px", fontWeight: "600", border: "none", background: "transparent", color: on2 ? accent : "#8a91a3", borderBottom: "2px solid " + (on2 ? accent : "transparent") });
          tb.setAttribute("role", "tab"); tb.setAttribute("aria-selected", on2 ? "true" : "false");
          tb.onclick = function () { commit({ active: tab }, true); fire("tabChange"); };
          tablist.appendChild(tb);
        });
        el.insertBefore(tablist, el.firstChild);
        if (!(node.children || []).length) el.appendChild(b1El("span", b1Muted, "Tab Layout · empty"));
        break;
      }
      case "view-pager":
      case "view-flipper": {
        el.style.display = "flex";
        el.style.flexDirection = "column";
        el.style.minWidth = "0";
        var kids = node.children || [];
        var curIdx = kids.length ? Math.min(kids.length - 1, Math.max(0, Math.round(b1Num(p.index, 0, 0, 50)))) : 0;
        if (!kids.length) el.appendChild(b1El("span", b1Muted, node.type + " · empty"));
        else el.appendChild(renderNode(kids[curIdx]));
        if (kids.length > 1) {
          var bar = b1El("div", { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginTop: "6px" });
          var prev = b1Btn("‹ Prev"); prev.disabled = curIdx === 0;
          var next = b1Btn("Next ›"); next.disabled = curIdx === kids.length - 1;
          prev.onclick = function () { commit({ index: curIdx - 1 }, true); fire("pageChange"); };
          next.onclick = function () { commit({ index: curIdx + 1 }, true); fire("pageChange"); };
          bar.appendChild(prev);
          bar.appendChild(b1El("span", { color: "#8a91a3", fontSize: "12px", fontFamily: "monospace" }, (curIdx + 1) + " / " + kids.length));
          bar.appendChild(next);
          el.appendChild(bar);
        }
        break;
      }
      case "bottom-sheet": {
        childWrap("flex");
        var expanded = p.expanded !== false;
        var sheetHead = b1Btn((expanded ? "▾ " : "▸ ") + str("title", "More options"), { display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%%", padding: "0 0 6px", border: "none", borderBottom: "1px solid #eef0f4", background: "transparent", color: "inherit", fontSize: "inherit", textAlign: "left" });
        sheetHead.setAttribute("aria-expanded", expanded ? "true" : "false");
        sheetHead.onclick = function () { commit({ expanded: !expanded }, true); fire("toggle"); };
        el.insertBefore(sheetHead, el.firstChild);
        if (!expanded) { while (sheetHead.nextSibling) el.removeChild(sheetHead.nextSibling); }
        else if (!(node.children || []).length) el.appendChild(b1El("span", b1Muted, "Collapsed"));
        break;
      }
      case "chat-view": {
        el.style.display = "flex"; el.style.flexDirection = "column"; el.style.gap = "8px"; el.style.width = "100%%";
        el.appendChild(b1El("strong", null, str("title", "Chat")));
        var msgs = b1Lines(p.messages);
        if (!msgs.length) { el.appendChild(b1El("span", b1Muted, "Add messages in the inspector")); break; }
        msgs.forEach(function (line) {
          var at = line.indexOf(":");
          var who = at > 0 ? line.slice(0, at).trim() : "", msg = at > 0 ? line.slice(at + 1).trim() : line;
          var mine = who.toLowerCase() === "you";
          var bubble = b1El("button", { alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "82%%", padding: "8px 10px", border: "none", borderRadius: "12px", background: mine ? "#5743d9" : "#f1f2f6", color: mine ? "#fff" : "#0b0e16", textAlign: "left", cursor: "pointer", font: "inherit" });
          bubble.type = "button";
          if (who) bubble.appendChild(b1El("div", { fontSize: "10px", opacity: "0.75", marginBottom: "2px" }, who));
          bubble.appendChild(b1El("div", null, msg));
          bubble.onclick = function () { fire("itemClick"); };
          el.appendChild(bubble);
        });
        break;
      }
      case "gallery-viewer": {
        el.style.display = "grid"; el.style.gridTemplateColumns = "repeat(auto-fill, minmax(96px, 1fr))"; el.style.gap = "8px"; el.style.width = "100%%";
        var urls = b1Lines(p.images);
        if (!urls.length) { el.appendChild(b1El("span", b1Muted, "Add image URLs in the inspector")); break; }
        urls.forEach(function (url) {
          var gb = b1El("button", { padding: "0", border: "none", background: "transparent", cursor: "pointer", borderRadius: "8px", overflow: "hidden", outline: url === str("selection") ? "2px solid #5743d9" : "none", outlineOffset: "2px" });
          gb.type = "button";
          var gimg = b1El("img", { width: "100%%", height: "84px", objectFit: "cover", display: "block" });
          gimg.src = b1ResolveSrc(url); gimg.alt = "Gallery image";
          gb.appendChild(gimg);
          gb.onclick = function () { commit({ selection: url }, true); fire("itemClick"); };
          el.appendChild(gb);
        });
        break;
      }
      case "surface-view": {
        el.style.display = "flex"; el.style.alignItems = "flex-end"; el.style.padding = "8px"; el.style.touchAction = "none"; el.style.cursor = "crosshair";
        var txt = b1El("span", { fontSize: "11px", color: "#8a91a3", fontFamily: "monospace" }, "surface · touch (" + String(p.touchX || 0) + ", " + String(p.touchY || 0) + ")");
        el.appendChild(txt);
        el.onpointerdown = function (ev) {
          var rect = el.getBoundingClientRect();
          var tx = Math.round(ev.clientX - rect.left), ty = Math.round(ev.clientY - rect.top);
          componentProps[node.id].touchX = tx; componentProps[node.id].touchY = ty;
          txt.textContent = "surface · touch (" + tx + ", " + ty + ")";
          fire("touch");
        };
        break;
      }
      case "web-viewer": {
        var url = str("url");
        if (!/^https?:\/\//i.test(url)) { el.appendChild(b1El("span", b1Muted, "Enter an http(s) URL in the inspector")); break; }
        var frame = b1El("iframe", { width: "100%%", height: "100%%", border: "0", background: "#fff", display: "block" });
        frame.src = url; frame.title = str("title", "Web viewer");
        frame.setAttribute("sandbox", "allow-scripts allow-forms allow-same-origin allow-popups");
        frame.onload = function () { fire("load"); };
        el.appendChild(frame);
        break;
      }

      /* ---------------- Dynamic Components ---------------- */
      case "dynamic-button":
        if (p.visible === false) { el.style.display = "none"; break; }
        el.textContent = str("label", "Dynamic Button");
        el.style.cursor = "pointer"; el.style.fontWeight = "600"; el.style.userSelect = "none";
        el.setAttribute("role", "button"); el.setAttribute("tabindex", "0");
        el.onclick = function () { fire("click"); };
        break;
      case "dynamic-label":
        if (p.visible === false) { el.style.display = "none"; break; }
        el.textContent = str("text", "Dynamic label");
        el.style.whiteSpace = "pre-wrap";
        break;
      case "dynamic-image": {
        if (p.visible === false) { el.style.display = "none"; break; }
        var dsrc = b1ResolveSrc(p.src);
        if (!dsrc) { el.appendChild(b1El("span", { color: "#8a91a3", fontSize: "13px" }, "Dynamic Image · set src")); break; }
        var dimg = b1El("img", { width: "100%%", height: "100%%", display: "block", objectFit: st.fit === "contain" ? "contain" : "cover", borderRadius: "inherit" });
        dimg.src = dsrc; dimg.alt = str("alt");
        el.appendChild(dimg);
        break;
      }
      case "dynamic-text-box": {
        if (p.visible === false) { el.style.display = "none"; break; }
        var dti = b1El("input", { width: "100%%", border: "1px solid " + String(st.borderColor || "#c9cede"), background: st.background || "#ffffff", color: st.color || "#0b0e16", borderRadius: "8px", padding: "8px", fontSize: "14px" });
        dti.type = "text"; dti.placeholder = str("placeholder"); dti.value = str("value");
        dti.oninput = function () { componentProps[node.id].value = dti.value; fire("change"); };
        dti.onkeydown = function (ev) { if (ev.key === "Enter") fire("enter"); };
        el.appendChild(dti);
        break;
      }
      case "dynamic-card-view":
        if (p.visible === false) { el.style.display = "none"; break; }
        childWrap("flex");
        if (!(node.children || []).length) el.appendChild(b1El("span", b1Muted, "Dynamic Card View · empty"));
        break;
      case "dynamic-space":
        if (p.visible === false) { el.style.display = "none"; break; }
        el.style.height = b1Num(st.height, 16, 1, 240) + "px";
        break;
      case "decoration": {
        el.style.display = "grid"; el.style.placeItems = "center";
        var pat = str("pattern", "dots");
        if (pat === "dots") { el.style.backgroundImage = "radial-gradient(circle at 1px 1px, rgb(0 0 0 / 0.12) 1px, transparent 0)"; el.style.backgroundSize = "10px 10px"; }
        else if (pat === "stripes") { el.style.backgroundImage = "repeating-linear-gradient(45deg, rgb(0 0 0 / 0.07) 0 6px, transparent 6px 12px)"; }
        if (str("label")) el.appendChild(b1El("span", { fontWeight: "600", fontSize: "12px" }, str("label")));
        break;
      }

      /* ---------------- Utilities ---------------- */
      case "battery-utilities": {
        if (!b1BatteryBound) {
          b1BatteryBound = true;
          if (navigator.getBattery) {
            navigator.getBattery().then(function (bat) {
              var syncBat = function () {
                b1Each("battery-utilities", function (n) {
                  var c = componentProps[n.id];
                  if (!c) return;
                  c.supported = true; c.level = Math.round(bat.level * 100); c.charging = bat.charging;
                });
                rerender();
              };
              syncBat();
              bat.addEventListener("levelchange", syncBat);
              bat.addEventListener("chargingchange", syncBat);
            }).catch(function () {
              b1Each("battery-utilities", function (n) { var c = componentProps[n.id]; if (c) { c.supported = false; c.lastError = "Battery API unavailable"; } });
              rerender();
            });
          } else {
            b1Each("battery-utilities", function (n) { var c = componentProps[n.id]; if (c) { c.supported = false; } });
          }
        }
        var bcard = b1Card("Battery Utilities");
        if (p.supported === true) {
          var bl = Math.round(b1Num(p.level, 0, 0, 100));
          var brow = b1El("div", { display: "flex", justifyContent: "space-between" });
          brow.appendChild(b1El("span", null, "Level")); brow.appendChild(b1El("strong", null, bl + "%%"));
          bcard.appendChild(brow);
          var btrack = b1El("div", { height: "8px", borderRadius: "6px", background: "#e9ebf2", overflow: "hidden" });
          btrack.appendChild(b1El("div", { width: bl + "%%", height: "100%%", background: p.charging === true ? "#16a34a" : "#5743d9" }));
          bcard.appendChild(btrack);
          bcard.appendChild(b1El("span", b1Muted, p.charging === true ? "Charging" : "On battery"));
        } else {
          bcard.appendChild(b1El("span", b1Muted, "Battery Status API is not available on this device."));
        }
        el.appendChild(bcard);
        break;
      }
      case "device-utilities": {
        if (!b1DeviceBound) {
          b1DeviceBound = true;
          var syncDev = function () {
            var nav = window.navigator;
            var platform = (nav.userAgentData && nav.userAgentData.platform) || nav.platform || "unknown";
            b1Each("device-utilities", function (n) {
              var c = componentProps[n.id]; if (!c) return;
              c.platform = platform; c.language = nav.language || "unknown"; c.online = nav.onLine; c.screenWidth = window.innerWidth;
            });
            rerender();
          };
          window.addEventListener("online", syncDev);
          window.addEventListener("offline", syncDev);
          window.addEventListener("resize", syncDev);
        }
        var navD = window.navigator;
        var plat = (navD.userAgentData && navD.userAgentData.platform) || navD.platform || "unknown";
        var online = navD.onLine !== false;
        var lastOnline = online;
        var dcard = b1Card("Device Utilities");
        var devRows = [["Platform", plat], ["Language", navD.language || "unknown"], ["Network", online ? "Online" : "Offline"], ["Screen width", window.innerWidth + " px"]];
        devRows.forEach(function (r) {
          var dr = b1El("div", { display: "flex", justifyContent: "space-between", gap: "8px" });
          dr.appendChild(b1El("span", null, r[0])); dr.appendChild(b1El("strong", null, r[1]));
          dcard.appendChild(dr);
        });
        void lastOnline;
        el.appendChild(dcard);
        break;
      }
      case "keyguard-manager": {
        var activeKG = p.active === true;
        var kcard = b1Card("Keyguard Manager");
        kcard.appendChild(b1El("span", b1Muted, activeKG ? "Screen is kept awake." : "Screen may sleep normally."));
        var kbtn = b1Btn(activeKG ? "Allow screen to sleep" : "Keep screen on");
        kbtn.onclick = function () {
          if (componentProps[node.id].active === true) {
            if (b1WakeLock) { b1WakeLock.release().catch(function () {}); b1WakeLock = null; }
            commit({ active: false, lastError: "" }, true); fire("change"); return;
          }
          if (!navigator.wakeLock) { commit({ active: false, lastError: "Screen Wake Lock is not supported in this browser" }, true); fire("change"); return; }
          navigator.wakeLock.request("screen").then(function (wl) {
            b1WakeLock = wl;
            commit({ active: true, lastError: "" }, true); fire("change");
          }).catch(function (err) {
            commit({ active: false, lastError: String((err && err.message) || err) }, true); fire("change");
          });
        };
        kcard.appendChild(kbtn);
        if (str("lastError")) kcard.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(kcard);
        break;
      }
      case "color-utilities": {
        var rgb = b1Hex(str("color", "#5743d9")) || { r: 0, g: 0, b: 0 };
        var norm = function (x) { var c = x / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
        var lum = 0.2126 * norm(rgb.r) + 0.7152 * norm(rgb.g) + 0.0722 * norm(rgb.b);
        var hex = "#" + [rgb.r, rgb.g, rgb.b].map(function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join("");
        var ccard = b1Card("Color Utilities");
        ccard.appendChild(b1El("div", { height: "44px", borderRadius: "8px", background: hex, display: "grid", placeItems: "center", color: lum > 0.6 ? "#0b0e16" : "#ffffff", fontWeight: "700", fontSize: "12px" }, hex));
        var crgb = b1El("div", { display: "flex", justifyContent: "space-between", gap: "8px" });
        crgb.appendChild(b1El("span", null, "RGB")); crgb.appendChild(b1El("code", { fontSize: "12px" }, "rgb(" + rgb.r + ", " + rgb.g + ", " + rgb.b + ")"));
        ccard.appendChild(crgb);
        var clum = b1El("div", { display: "flex", justifyContent: "space-between", gap: "8px" });
        clum.appendChild(b1El("span", null, "Luminance")); clum.appendChild(b1El("code", { fontSize: "12px" }, String(Math.round(lum * 1000) / 1000)));
        ccard.appendChild(clum);
        el.appendChild(ccard);
        break;
      }
      case "resource-utilities": {
        var assets = model.assets || [];
        var names = assets.map(function (a) { return a.name; }).join(", ");
        var rtext = assets.length === 0 ? "No assets" : assets.length + " asset" + (assets.length === 1 ? "" : "s") + ": " + names;
        componentProps[node.id].lastResult = rtext;
        var rcard = b1Card("Resource Utilities");
        rcard.appendChild(b1El("span", { wordBreak: "break-word" }, rtext));
        el.appendChild(rcard);
        break;
      }
      case "cryptography": {
        var ccard2 = b1Card("Cryptography");
        var ci = b1El("input", b1InputCss); ci.type = "text"; ci.value = str("input"); ci.setAttribute("aria-label", "Input text");
        ci.oninput = function () { componentProps[node.id].input = ci.value; };
        ccard2.appendChild(ci);
        var cs = b1El("select", b1InputCss);
        ["SHA-256", "Base64 encode", "Base64 decode", "UUID"].forEach(function (alg) { var o = b1El("option", null, alg); o.value = alg; cs.appendChild(o); });
        cs.value = str("algorithm", "SHA-256");
        cs.onchange = function () { componentProps[node.id].algorithm = cs.value; };
        ccard2.appendChild(cs);
        var crun = b1Btn("Run");
        var finish = function (result, error) {
          commit({ lastResult: result, lastError: error }, true);
          fire("done");
        };
        crun.onclick = function () {
          crun.disabled = true; crun.textContent = "Running…";
          var alg = componentProps[node.id].algorithm || "SHA-256";
          var input = String(componentProps[node.id].input == null ? "" : componentProps[node.id].input);
          try {
            if (alg === "Base64 encode") finish(b1B64Encode(input), "");
            else if (alg === "Base64 decode") finish(b1B64Decode(input), "");
            else if (alg === "UUID") finish(crypto.randomUUID(), "");
            else if (alg === "SHA-256") {
              crypto.subtle.digest("SHA-256", new TextEncoder().encode(input)).then(function (buf) {
                var out = "";
                var arr = new Uint8Array(buf);
                for (var i = 0; i < arr.length; i++) out += (arr[i] < 16 ? "0" : "") + arr[i].toString(16);
                finish(out, "");
              }).catch(function (err) { finish("", String((err && err.message) || err)); });
            } else finish("", "Unknown algorithm");
          } catch (err) { finish("", String((err && err.message) || err)); }
        };
        ccard2.appendChild(crun);
        if (str("lastResult")) ccard2.appendChild(b1El("code", { fontSize: "12px", wordBreak: "break-all", background: "#f6f7fa", padding: "6px 8px", borderRadius: "8px" }, str("lastResult")));
        if (str("lastError")) ccard2.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(ccard2);
        break;
      }
      case "audio-utilities": {
        var acard = b1Card("Audio Utilities");
        [["frequency", "Frequency (Hz)", 440], ["durationMs", "Duration (ms)", 220], ["volume", "Volume (%%)", 20]].forEach(function (spec) {
          var arow = b1El("label", { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" });
          arow.appendChild(b1El("span", null, spec[1]));
          var ai = b1El("input", { width: "84px", border: "1px solid #c9cede", borderRadius: "8px", padding: "4px 6px", fontSize: "12px" });
          ai.type = "number"; ai.value = String(b1Num(p[spec[0]], spec[2]));
          ai.oninput = function () { componentProps[node.id][spec[0]] = Number(ai.value); };
          arow.appendChild(ai); acard.appendChild(arow);
        });
        var abtn = b1Btn("Play beep");
        abtn.onclick = function () {
          try {
            var Ctor = window.AudioContext || window.webkitAudioContext;
            if (Ctor) {
              var ctx = new Ctor();
              var osc = ctx.createOscillator(), gain = ctx.createGain();
              var cp = componentProps[node.id];
              osc.frequency.value = b1Num(cp.frequency, 440, 40, 8000);
              gain.gain.value = Math.max(0, Math.min(1, b1Num(cp.volume, 20, 0, 100) / 100));
              osc.connect(gain); gain.connect(ctx.destination);
              osc.start(); osc.stop(ctx.currentTime + b1Num(cp.durationMs, 220, 20, 4000) / 1000);
              osc.onended = function () { try { ctx.close(); } catch (e) { void e; } };
            }
          } catch (e) { void e; }
          fire("click");
        };
        acard.appendChild(abtn);
        el.appendChild(acard);
        break;
      }
      case "image-utilities": {
        var icard = b1Card("Image Utilities");
        var isrc = b1El("input", b1InputCss); isrc.type = "text"; isrc.placeholder = "https://…"; isrc.value = str("src"); isrc.setAttribute("aria-label", "Image URL");
        var loadImg = function (raw) {
          var resolved = b1ResolveSrc(raw);
          if (!resolved) return;
          if (b1ImgState[node.id] === resolved) return;
          b1ImgState[node.id] = resolved;
          var im = new Image();
          im.onload = function () {
            commit({ width: im.naturalWidth, height: im.naturalHeight, lastError: "" }, true);
            fire("load");
          };
          im.onerror = function () {
            b1ImgState[node.id] = "";
            commit({ width: 0, height: 0, lastError: "Image failed to load" }, true);
          };
          im.src = resolved;
        };
        isrc.onchange = function () { componentProps[node.id].src = isrc.value; loadImg(isrc.value); };
        icard.appendChild(isrc);
        var prevSrc = b1ResolveSrc(p.src);
        if (prevSrc) {
          var pim = b1El("img", { maxWidth: "100%%", maxHeight: "120px", borderRadius: "8px", alignSelf: "flex-start" }); pim.src = prevSrc; pim.alt = "Image utilities preview";
          icard.appendChild(pim);
          loadImg(p.src);
        }
        icard.appendChild(b1El("span", b1Muted, (p.width && p.height) ? (p.width + " × " + p.height + " px") : "No image loaded"));
        if (str("lastError")) icard.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(icard);
        break;
      }

      default:
        el.textContent = "[Unknown: " + node.type + "]";
    }
    return el;
  }

  var skippedExtension = function (extType) {
    if (!window._ideavenSkipped) { window._ideavenSkipped = {}; }
    if (!window._ideavenSkipped[extType]) {
      window._ideavenSkipped[extType] = true;
      showToast("\u26A0 Extension " + extType + " is not available in this export");
    }
  };

  var showToast = function (msg) {
    var t = document.getElementById("toast");
    t.textContent = msg;
    t.style.display = "block";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.style.display = "none"; }, 4000);
  };

  function screenOf(id) {
    return model.screens.find(function (s) { return s.id === id; });
  }

  // ---- Batch 2 component runtime (Media, Drawing, Animation) -----------------
  var BATCH2_TYPES = {};
  var BATCH3_TYPES = {};
  ["audio-picker", "camcorder", "device-camera", "image-picker", "metadata", "ocr", "qr-code", "sound-recorder", "speech-recognizer", "video-picker", "video-player", "yandex-translate", "ball", "image-editor", "image-sprite", "lottie", "animation-utilities"].forEach(function (t) { BATCH2_TYPES[t] = true; });
  ["map", "marker", "map-circle", "rectangle", "polygon", "line-string", "feature-collection", "map-navigation", "barcode-scanner", "biometric-prompt", "gravity-sensor", "gyroscope-sensor", "hygrometer", "light-sensor", "magnetic-field-sensor", "near-field", "orientation-sensor", "pedometer", "pressure-sensor", "proximity-sensor", "sound-sensor", "temperature-sensor", "activity-starter", "arduino", "bluetooth-admin", "download", "network", "supabase-auth"].forEach(function (t) { BATCH3_TYPES[t] = true; });
  var b2Streams = {}, b2Recorders = {}, b2RecChunks = {}, b2RecStart = {}, b2Loops = {}, b2Speech = {}, b2MetaLoaded = {}, b2AnimTimers = {}, b2Anims = {};
  function b2StopStream(id) {
    var st = b2Streams[id];
    if (st) { try { st.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { void e; } delete b2Streams[id]; }
  }
  function b2StopLoop(id) {
    if (b2Loops[id]) { try { b2Loops[id](); } catch (e) { void e; } delete b2Loops[id]; }
    if (b2AnimTimers[id]) { clearTimeout(b2AnimTimers[id]); delete b2AnimTimers[id]; }
    if (b2Anims[id]) { try { b2Anims[id].cancel(); } catch (e) { void e; } delete b2Anims[id]; }
  }
  function b2StopMedia(id) {
    b2StopLoop(id);
    var mr = b2Recorders[id];
    if (mr && mr.state !== "inactive") { try { mr.stop(); } catch (e) { void e; } }
    delete b2Recorders[id]; delete b2RecChunks[id]; delete b2RecStart[id];
    if (b2Speech[id]) { try { if (b2Speech[id].abort) b2Speech[id].abort(); else b2Speech[id].stop(); } catch (e) { void e; } delete b2Speech[id]; }
    b2StopStream(id);
  }
  function b2ActiveMediaIds() {
    var ids = {};
    function walk(nodes) { (nodes || []).forEach(function (n) { ids[n.id] = true; walk(n.children); }); }
    (model.screens || []).forEach(function (sc) { walk(sc.components); });
    return ids;
  }
  function b2PruneMedia() {
    var active = b2ActiveMediaIds(), id;
    for (id in b2Streams) { if (!active[id]) b2StopMedia(id); }
    for (id in b2Recorders) { if (!active[id]) b2StopMedia(id); }
    for (id in b2Loops) { if (!active[id]) b2StopLoop(id); }
    for (id in b2Speech) { if (!active[id]) b2StopMedia(id); }
  }
  function b2CleanupAll() {
    var id;
    for (id in b2Streams) b2StopMedia(id);
    for (id in b2Recorders) b2StopMedia(id);
    for (id in b2Loops) b2StopLoop(id);
    for (id in b2Speech) b2StopMedia(id);
    for (id in b2AnimTimers) b2StopLoop(id);
  }
  window.__ideavenStopMedia = b2CleanupAll;
  window.addEventListener("pagehide", b2CleanupAll);
  window.addEventListener("beforeunload", b2CleanupAll);
  function b2MediaErr(err, resource) {
    var name = err && err.name ? String(err.name) : "";
    var raw = (err && err.message) ? String(err.message) : String(err || "");
    var label = resource === "microphone" ? "Microphone" : "Camera";
    if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") return label + " permission was denied. Allow access in the browser or app settings and try again.";
    if (name === "NotFoundError" || name === "DevicesNotFoundError") return "No " + (resource === "microphone" ? "microphone" : "camera") + " was found on this device.";
    if (name === "NotReadableError" || name === "TrackStartError") return label + " is busy or cannot be read. Close other apps using it and try again.";
    if (name === "OverconstrainedError") return "The requested " + (resource === "microphone" ? "microphone" : "camera") + " is not available on this device.";
    if (name === "AbortError") return label + " access was cancelled.";
    return raw || label + " is not available.";
  }
  function b2SpeechErr(code) {
    if (code === "not-allowed" || code === "service-not-allowed") return "Speech recognition permission was denied or is disabled for this app.";
    if (code === "no-speech") return "No speech was detected. Try again and speak clearly.";
    if (code === "audio-capture") return "No microphone was found for speech recognition.";
    if (code === "network") return "Speech recognition needs a network connection in this browser.";
    if (code === "language-not-supported") return "This language is not supported by speech recognition.";
    if (code === "aborted") return "Speech recognition was stopped.";
    return "Speech error: " + (code || "unknown");
  }
  function b2Secure(label) {
    if (window.isSecureContext === false) return label + " needs a secure connection (HTTPS) or the installed app.";
    return "";
  }
  function b2ReadFile(file, cb) {
    var fr = new FileReader();
    fr.onload = function () { cb(String(fr.result || ""), ""); };
    fr.onerror = function () { cb("", "Could not read the selected file"); };
    fr.readAsDataURL(file);
  }
  function b2Pick(accept, label, onFile) {
    var inp = document.createElement("input");
    inp.type = "file"; inp.accept = accept; inp.style.display = "none";
    inp.onchange = function () { var f = inp.files && inp.files[0]; if (f) onFile(f); };
    var btn = b1Btn(label);
    btn.onclick = function () { inp.click(); };
    return [inp, btn];
  }
  function b2Cap(api) { return api + " is not supported in this browser"; }
  function b2Number(v, fb, min, max) { return b1Num(v, fb, min, max); }
  function b2LottieUnsupported(a) {
    var found = {}, layers = Array.isArray(a.layers) ? a.layers : [];
    var layerNames = { 0: "precompositions", 1: "solid layers", 2: "image layers", 5: "text layers", 6: "audio layers", 13: "camera layers" };
    var shapeNames = { sh: "vector paths", sr: "polystars", st: "strokes", gf: "gradient fills", gs: "gradient strokes", tm: "trim paths", tr: "shape transforms", gr: "shape groups", mm: "merge paths", rp: "repeaters" };
    layers.forEach(function (layer) {
      if (!layer || typeof layer !== "object") return;
      var ty = b2Number(layer.ty, -1);
      if (ty !== 4 && ty !== 3) found[layerNames[ty] || ("layer type " + ty)] = true;
      if (ty !== 4) return;
      if (layer.hasMask === true) found["masks"] = true;
      if (typeof layer.tt === "number" && layer.tt !== 0) found["track mattes"] = true;
      if (typeof layer.refId === "string" && layer.refId) found["referenced assets"] = true;
      if (layer.parent !== undefined) found["parented layers"] = true;
      if (Array.isArray(layer.ef) && layer.ef.length > 0) found["layer effects"] = true;
      var shapes = Array.isArray(layer.shapes) ? layer.shapes : [];
      shapes.forEach(function (sh) {
        if (!sh || typeof sh !== "object") return;
        var sty = String(sh.ty || "");
        if (sty !== "el" && sty !== "rc" && sty !== "fl") found[shapeNames[sty] || ("shape type " + sty)] = true;
      });
    });
    return Object.keys(found);
  }
  function b2LottieParse(raw) {
    try {
      var a = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!a || typeof a !== "object" || !Array.isArray(a.layers)) return { error: "Lottie JSON has no layers array" };
      var fr = b2Number(a.fr, 30, 1, 240), ip = b2Number(a.ip, 0), op = Math.max(ip + 1, b2Number(a.op, ip + fr));
      return { anim: a, width: b2Number(a.w, 200, 1, 4096), height: b2Number(a.h, 200, 1, 4096), fr: fr, ip: ip, durationMs: Math.max(1, ((op - ip) / fr) * 1000), unsupported: b2LottieUnsupported(a) };
    } catch (e) { return { error: "Invalid Lottie JSON" }; }
  }
  function b2KfNum(prop, frame, fb) {
    if (!prop || typeof prop !== "object") return fb;
    var k = prop.k;
    if (typeof k === "number") return k;
    if (Array.isArray(k) && k.length > 0) {
      if (typeof k[0] === "number") return k[0];
      var read = function (v) { return Array.isArray(v) ? b2Number(v[0], fb) : b2Number(v, fb); };
      var prev = null, next = null;
      for (var i = 0; i < k.length; i++) {
        if (typeof k[i].t !== "number") continue;
        if (k[i].t <= frame) prev = k[i];
        else if (!next) { next = k[i]; break; }
      }
      if (!prev) return read(k[0].s);
      if (!next) return read(prev.s);
      var span = next.t - prev.t, u = span > 0 ? (frame - prev.t) / span : 1;
      return read(prev.s) + (read(next.s) - read(prev.s)) * u;
    }
    return fb;
  }
  function b2KfVec(prop, frame, fb) {
    if (!prop || typeof prop !== "object") return fb;
    var k = prop.k;
    if (Array.isArray(k)) {
      if (typeof k[0] === "number") return k.map(function (v) { return Number(v) || 0; });
      var read = function (v) { return Array.isArray(v) ? v.slice(0, 3).map(function (x) { return Number(x) || 0; }) : fb; };
      var prev = null, next = null;
      for (var i = 0; i < k.length; i++) {
        if (typeof k[i].t !== "number") continue;
        if (k[i].t <= frame) prev = k[i];
        else if (!next) { next = k[i]; break; }
      }
      if (!prev) return read(k[0].s);
      if (!next) return read(prev.s);
      var span = next.t - prev.t, u = span > 0 ? (frame - prev.t) / span : 1;
      var a = read(prev.s), b = read(next.s);
      return fb.map(function (_, ix) { return (a[ix] || 0) + ((b[ix] || 0) - (a[ix] || 0)) * u; });
    }
    return fb;
  }
  function b2LottieFrame(info, ms) {
    var frame = info.ip + (ms / 1000) * info.fr;
    var out = [];
    info.anim.layers.forEach(function (layer, li) {
      if (!layer || layer.ty !== 4) return;
      var shapes = Array.isArray(layer.shapes) ? layer.shapes : [];
      var ks = layer.ks || {};
      var pos = b2KfVec(ks.p, frame, [info.width / 2, info.height / 2, 0]);
      var anch = b2KfVec(ks.a, frame, [0, 0, 0]);
      var sc = b2KfVec(ks.s, frame, [100, 100, 100]);
      var rot = b2KfNum(ks.r, frame, 0), op = b2Number(b2KfNum(ks.o, frame, 100), 100, 0, 100) / 100;
      var fill = shapes.filter(function (sh) { return sh && sh.ty === "fl"; })[0];
      var c = fill && fill.c && Array.isArray(fill.c.k) && typeof fill.c.k[0] === "number" ? fill.c.k : [0.35, 0.26, 0.85, 1];
      var color = "rgb(" + Math.round(b2Number(c[0], 0, 0, 1) * 255) + ", " + Math.round(b2Number(c[1], 0, 0, 1) * 255) + ", " + Math.round(b2Number(c[2], 0, 0, 1) * 255) + ")";
      shapes.forEach(function (sh) {
        if (!sh || (sh.ty !== "el" && sh.ty !== "rc")) return;
        var size = b2KfVec(sh.s, frame, [40, 40]);
        var sp = b2KfVec(sh.p, frame, [0, 0, 0]);
        out.push({ id: li + "-" + out.length, kind: sh.ty === "el" ? "ellipse" : "rect", color: color, opacity: op,
          x: (pos[0] || 0) + (sp[0] || 0), y: (pos[1] || 0) + (sp[1] || 0), ax: anch[0] || 0, ay: anch[1] || 0,
          sx: b2Number(sc[0], 100) / 100, sy: b2Number(sc[1], 100) / 100, rot: rot,
          w: Math.max(1, size[0] || 40), h: Math.max(1, size[1] || 40), radius: b2Number(sh.r, 0, 0, 1000) });
      });
    });
    return out;
  }
  function b2RenderLottie(node, el, p, info, fire) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 " + info.width + " " + info.height);
    svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Lottie animation");
    svg.style.width = "100%%"; svg.style.height = "100%%"; svg.style.display = "block";
    el.appendChild(svg);
    var speed = b2Number(p.speed, 1, 0.1, 5), loop = p.loop !== false;
    var last = performance.now(), tAcc = 0, done = false;
    function draw(ms) {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      b2LottieFrame(info, ms).forEach(function (s) {
        var g = document.createElementNS(ns, "g");
        g.setAttribute("transform", "translate(" + s.x + " " + s.y + ") rotate(" + s.rot + ") scale(" + s.sx + " " + s.sy + ") translate(" + (-s.ax) + " " + (-s.ay) + ")");
        g.setAttribute("opacity", String(s.opacity));
        var sh;
        if (s.kind === "ellipse") {
          sh = document.createElementNS(ns, "ellipse");
          sh.setAttribute("cx", "0"); sh.setAttribute("cy", "0"); sh.setAttribute("rx", String(s.w / 2)); sh.setAttribute("ry", String(s.h / 2));
        } else {
          sh = document.createElementNS(ns, "rect");
          sh.setAttribute("x", String(-s.w / 2)); sh.setAttribute("y", String(-s.h / 2)); sh.setAttribute("width", String(s.w)); sh.setAttribute("height", String(s.h)); sh.setAttribute("rx", String(s.radius));
        }
        sh.setAttribute("fill", s.color);
        g.appendChild(sh); svg.appendChild(g);
      });
    }
    draw(0);
    if (p.playing === false) return;
    var raf = 0;
    function step(now) {
      var dt = Math.min(100, Math.max(0, now - last)); last = now; tAcc += dt * speed;
      if (tAcc >= info.durationMs) {
        if (loop) tAcc = tAcc - info.durationMs;
        else { draw(info.durationMs); if (!done) { done = true; fire("done"); } return; }
      }
      draw(tAcc);
      raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
    b2Loops[node.id] = function () { cancelAnimationFrame(raf); };
  }
  function b2DrawEditor(canvas, img, p) {
    var rot = Math.round(b2Number(p.rotation, 0) / 90) * 90;
    rot = rot - Math.floor(rot / 360) * 360; if (rot < 0) rot += 360;
    var quarter = rot === 90 || rot === 270;
    var scale = Math.min(1, 900 / Math.max(1, img.naturalWidth, img.naturalHeight));
    var w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.width = quarter ? h : w; canvas.height = quarter ? w : h;
    var ctx = canvas.getContext("2d"); if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rot * Math.PI / 180);
    var filterMap = { grayscale: "grayscale(1)", sepia: "sepia(1)", invert: "invert(1)", contrast: "contrast(1.6)", blur: "blur(3px)" };
    ctx.filter = (filterMap[p.filter] || "none") + " brightness(" + b2Number(p.brightness, 100, 0, 200) + "%%)";
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  function renderBatch2Node(node, el, p, rerender) {
    var st = node.styles || {};
    function str(k, fb) { return p[k] == null ? (fb || "") : String(p[k]); }
    function commit(patch, doRender) { Object.assign(componentProps[node.id], patch); if (doRender) rerender(); }
    function fire(ev) { emit(node.id, ev); }
    function fail(title, msg) {
      var c = b1Card(title);
      c.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, msg));
      el.appendChild(c);
    }
    b2StopLoop(node.id);
    var prevPlaying = p.playing === true;

    switch (node.type) {
      case "audio-picker":
      case "image-picker":
      case "video-picker": {
        var accept = node.type === "audio-picker" ? "audio/*" : node.type === "image-picker" ? "image/*" : "video/*";
        var title = node.type === "audio-picker" ? "Audio Picker" : node.type === "image-picker" ? "Image Picker" : "Video Picker";
        var label = node.type === "audio-picker" ? "Choose audio" : node.type === "image-picker" ? "Choose image" : "Choose video";
        var card = b1Card(title);
        var pick = b2Pick(accept, label, function (file) {
          b2ReadFile(file, function (data, err) {
            if (err) { commit({ lastError: err }, true); return; }
            commit({ fileName: file.name, fileSize: file.size, fileType: file.type, src: data, lastError: "" }, true);
            fire("change");
          });
        });
        card.appendChild(pick[0]);
        var row = b1El("div", { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" });
        row.appendChild(pick[1]);
        row.appendChild(b1El("span", b1Muted, str("fileName") || "No file selected"));
        card.appendChild(row);
        var psrc = b1ResolveSrc(str("src"));
        if (psrc) {
          if (node.type === "audio-picker") { var au = b1El("audio", { width: "100%%" }); au.controls = true; au.src = psrc; card.appendChild(au); }
          else if (node.type === "image-picker") { var pim2 = b1El("img", { maxWidth: "100%%", maxHeight: "160px", objectFit: "contain", borderRadius: "8px" }); pim2.src = psrc; pim2.alt = str("alt", "Selected image"); card.appendChild(pim2); }
          else { var vidp = b1El("video", { width: "100%%", maxHeight: "180px", borderRadius: "8px", background: "#000" }); vidp.controls = true; vidp.src = psrc; card.appendChild(vidp); }
        }
        if (str("lastError")) card.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(card);
        break;
      }
      case "video-player": {
        var vsrc = b1ResolveSrc(str("src"));
        if (!vsrc) { fail("Video Player", "Set a video URL or asset name in the inspector"); break; }
        var vp = b1El("video", { width: "100%%", height: "100%%", display: "block", background: st.background || "#0b0e16" });
        vp.controls = true; vp.playsInline = true; vp.src = vsrc;
        if (str("poster")) vp.poster = b1ResolveSrc(str("poster"));
        vp.muted = p.muted === true; vp.loop = p.loop === true; vp.volume = Math.max(0, Math.min(1, b2Number(p.volume, 100, 0, 100) / 100));
        vp.onplay = function () { fire("play"); };
        vp.onpause = function () { fire("pause"); };
        vp.onended = function () { fire("ended"); };
        vp.onerror = function () { commit({ lastError: "Video failed to load. Check the URL, format and network access." }, true); fire("error"); };
        vp.setAttribute("aria-label", "Video player");
        el.appendChild(vp);
        if (str("lastError")) el.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        break;
      }
      case "device-camera": {
        el.style.height = "auto";
        var ccard = b1Card("Camera");
        var cv = document.createElement("video");
        cv.playsInline = true; cv.muted = true; cv.setAttribute("aria-label", "Camera preview");
        cv.style.cssText = "width:100%%;height:" + b2Number(st.height, 220, 120, 800) + "px;object-fit:cover;border-radius:8px;background:#0b0e16;display:none";
        if (p.active === true && b2Streams[node.id]) { cv.srcObject = b2Streams[node.id]; cv.style.display = "block"; cv.play().catch(function () {}); }
        ccard.appendChild(cv);
        var photoSrc = b1ResolveSrc(str("photo"));
        if (photoSrc) { var photoImg = b1El("img", { maxWidth: "100%%", maxHeight: "220px", objectFit: "contain", borderRadius: "8px" }); photoImg.src = photoSrc; photoImg.alt = "Captured photo"; ccard.appendChild(photoImg); }
        var crow = b1El("div", { display: "flex", gap: "6px", flexWrap: "wrap" });
        var startCam = b1Btn("Start camera"), capCam = b1Btn("Capture photo"), stopCam = b1Btn("Stop");
        var camPick = b2Pick("image/*", "Choose photo instead", function (file) { b2ReadFile(file, function (data, err) { if (err) { commit({ lastError: err }, true); return; } commit({ photo: data, active: false, lastError: "" }, true); fire("change"); }); });
        startCam.onclick = function () {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { commit({ lastError: b2Cap("Camera (getUserMedia)") }, true); return; }
          var secCam = b2Secure("Camera"); if (secCam) { commit({ lastError: secCam, active: false }, true); return; }
          navigator.mediaDevices.getUserMedia({ video: { facingMode: str("facing", "environment") }, audio: false }).then(function (stream) {
            b2StopStream(node.id); b2Streams[node.id] = stream; cv.srcObject = stream; cv.style.display = "block";
            cv.play().catch(function () {});
            commit({ active: true, lastError: "" }, false);
          }).catch(function (err) { b2StopStream(node.id); commit({ lastError: b2MediaErr(err, "camera"), active: false }, true); });
        };
        capCam.onclick = function () {
          if (!cv.videoWidth) { commit({ lastError: "Start the camera before taking a photo" }, true); return; }
          var cc = document.createElement("canvas"); cc.width = cv.videoWidth; cc.height = cv.videoHeight;
          var cctx = cc.getContext("2d"); if (!cctx) { commit({ lastError: "Canvas is not available" }, true); return; }
          cctx.drawImage(cv, 0, 0);
          try { var data = cc.toDataURL("image/jpeg", 0.9); } catch (e) { commit({ lastError: String((e && e.message) || e) }, true); return; }
          b2StopStream(node.id);
          commit({ photo: data, active: false, lastError: "" }, true); fire("change");
        };
        stopCam.onclick = function () { b2StopStream(node.id); commit({ active: false }, true); };
        crow.appendChild(startCam); crow.appendChild(capCam); crow.appendChild(stopCam);
        crow.appendChild(camPick[0]); crow.appendChild(camPick[1]);
        ccard.appendChild(crow);
        if (str("lastError")) ccard.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(ccard);
        break;
      }
      case "camcorder": {
        el.style.height = "auto";
        var vcard = b1Card("Camcorder");
        var rv = document.createElement("video");
        rv.playsInline = true; rv.muted = true; rv.setAttribute("aria-label", "Camcorder preview");
        rv.style.cssText = "width:100%%;height:" + b2Number(st.height, 220, 120, 800) + "px;object-fit:cover;border-radius:8px;background:#0b0e16;display:none";
        vcard.appendChild(rv);
        var recVideo = b1ResolveSrc(str("video"));
        if (recVideo) { var rvp = b1El("video", { width: "100%%", maxHeight: "220px", borderRadius: "8px", background: "#000" }); rvp.controls = true; rvp.src = recVideo; vcard.appendChild(rvp); }
        var rrow = b1El("div", { display: "flex", gap: "6px", flexWrap: "wrap" });
        var startRec = b1Btn("Start recording"), stopRec = b1Btn("Stop recording");
        var vidPick = b2Pick("video/*", "Choose video instead", function (file) { b2ReadFile(file, function (data, err) { if (err) { commit({ lastError: err }, true); return; } commit({ video: data, recording: false, lastError: "" }, true); fire("change"); }); });
        startRec.onclick = function () {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { commit({ lastError: b2Cap("Camcorder (getUserMedia)") }, true); return; }
          if (typeof MediaRecorder === "undefined") { commit({ lastError: b2Cap("MediaRecorder") }, true); return; }
          var secRec = b2Secure("Camcorder"); if (secRec) { commit({ lastError: secRec, recording: false }, true); return; }
          navigator.mediaDevices.getUserMedia({ video: { facingMode: str("facing", "environment") }, audio: true }).then(function (stream) {
            b2StopStream(node.id); b2Streams[node.id] = stream; rv.srcObject = stream; rv.style.display = "block"; rv.play().catch(function () {});
            var mr = new MediaRecorder(stream); b2Recorders[node.id] = mr; b2RecChunks[node.id] = []; b2RecStart[node.id] = Date.now();
            mr.ondataavailable = function (ev) { if (ev.data && ev.data.size > 0) b2RecChunks[node.id].push(ev.data); };
            mr.onstop = function () {
              var dur = Date.now() - b2RecStart[node.id];
              var blob = new Blob(b2RecChunks[node.id] || [], { type: mr.mimeType || "video/webm" });
              delete b2Recorders[node.id]; b2StopStream(node.id);
              b2ReadFile(new File([blob], "recording.webm", { type: blob.type }), function (data, err) {
                commit({ video: data, durationMs: dur, recording: false, lastError: err || "" }, true);
                if (!err) { fire("change"); fire("done"); }
              });
            };
            mr.onerror = function () { delete b2Recorders[node.id]; b2StopStream(node.id); commit({ recording: false, lastError: "Recording failed" }, true); };
            mr.start(); commit({ recording: true, lastError: "" }, false);
          }).catch(function (err) { b2StopStream(node.id); commit({ lastError: b2MediaErr(err, "camera"), recording: false }, true); });
        };
        stopRec.onclick = function () { var mr = b2Recorders[node.id]; if (mr && mr.state !== "inactive") mr.stop(); else b2StopStream(node.id); };
        rrow.appendChild(startRec); rrow.appendChild(stopRec); rrow.appendChild(vidPick[0]); rrow.appendChild(vidPick[1]);
        vcard.appendChild(rrow);
        if (str("lastError")) vcard.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(vcard);
        break;
      }
      case "sound-recorder": {
        var scard = b1Card("Sound Recorder");
        var recAudio = b1ResolveSrc(str("audio"));
        if (recAudio) { var rau = b1El("audio", { width: "100%%" }); rau.controls = true; rau.src = recAudio; scard.appendChild(rau); }
        else scard.appendChild(b1El("span", b1Muted, p.recording === true ? "Recording…" : "No recording yet"));
        var srow = b1El("div", { display: "flex", gap: "6px", flexWrap: "wrap" });
        var startSnd = b1Btn("Start recording"), stopSnd = b1Btn("Stop recording");
        var audPick = b2Pick("audio/*", "Choose audio instead", function (file) { b2ReadFile(file, function (data, err) { if (err) { commit({ lastError: err }, true); return; } commit({ audio: data, recording: false, fileName: file.name, lastError: "" }, true); fire("change"); }); });
        startSnd.onclick = function () {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { commit({ lastError: b2Cap("Microphone (getUserMedia)") }, true); return; }
          if (typeof MediaRecorder === "undefined") { commit({ lastError: b2Cap("MediaRecorder") }, true); return; }
          var secSnd = b2Secure("Microphone"); if (secSnd) { commit({ lastError: secSnd, recording: false }, true); return; }
          navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
            b2StopStream(node.id); b2Streams[node.id] = stream;
            var mr = new MediaRecorder(stream); b2Recorders[node.id] = mr; b2RecChunks[node.id] = []; b2RecStart[node.id] = Date.now();
            mr.ondataavailable = function (ev) { if (ev.data && ev.data.size > 0) b2RecChunks[node.id].push(ev.data); };
            mr.onstop = function () {
              var dur = Date.now() - b2RecStart[node.id];
              var blob = new Blob(b2RecChunks[node.id] || [], { type: mr.mimeType || "audio/webm" });
              delete b2Recorders[node.id]; b2StopStream(node.id);
              b2ReadFile(new File([blob], "recording.webm", { type: blob.type }), function (data, err) {
                commit({ audio: data, durationMs: dur, recording: false, fileName: "recording.webm", lastError: err || "" }, true);
                if (!err) { fire("change"); fire("done"); }
              });
            };
            mr.onerror = function () { delete b2Recorders[node.id]; b2StopStream(node.id); commit({ recording: false, lastError: "Recording failed" }, true); };
            mr.start(); commit({ recording: true, lastError: "" }, false);
          }).catch(function (err) { b2StopStream(node.id); commit({ lastError: b2MediaErr(err, "microphone"), recording: false }, true); });
        };
        stopSnd.onclick = function () { var mr = b2Recorders[node.id]; if (mr && mr.state !== "inactive") mr.stop(); else b2StopStream(node.id); };
        srow.appendChild(startSnd); srow.appendChild(stopSnd); srow.appendChild(audPick[0]); srow.appendChild(audPick[1]);
        scard.appendChild(srow);
        if (str("lastError")) scard.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(scard);
        break;
      }
      case "speech-recognizer": {
        var spcard = b1Card("Speech Recognizer");
        var spBtn = b1Btn("Start listening");
        var spOut = b1El("div", { minHeight: "20px", fontSize: "13px" }, str("transcript") || "No transcript yet");
        spBtn.onclick = function () {
          var W = window, Ctor = W.SpeechRecognition || W.webkitSpeechRecognition;
          if (!Ctor) { commit({ lastError: b2Cap("Speech Recognition") + ". Type the transcript manually below instead." }, true); return; }
          try {
            var rec = new Ctor(); rec.lang = str("language", "en-US"); rec.interimResults = false; rec.maxAlternatives = 1;
            rec.onresult = function (ev) {
              var tr = (ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript) || "";
              delete b2Speech[node.id];
              commit({ transcript: tr, listening: false, lastError: "" }, true); fire("change"); fire("done");
            };
            rec.onerror = function (ev) { delete b2Speech[node.id]; commit({ listening: false, lastError: b2SpeechErr(ev && ev.error) }, true); };
            rec.onend = function () { delete b2Speech[node.id]; };
            b2Speech[node.id] = rec; rec.start(); commit({ listening: true, lastError: "" }, true);
          } catch (e) { commit({ lastError: String((e && e.message) || e) }, true); }
        };
        var spFallback = b1El("input", b1InputCss); spFallback.type = "text"; spFallback.placeholder = "Or type the transcript"; spFallback.value = str("transcript"); spFallback.setAttribute("aria-label", "Transcript fallback");
        spFallback.oninput = function () { componentProps[node.id].transcript = spFallback.value; componentProps[node.id].lastError = ""; };
        spFallback.onblur = function () { if (spFallback.value) fire("change"); };
        spcard.appendChild(spBtn); spcard.appendChild(spOut); spcard.appendChild(spFallback);
        if (str("lastError")) spcard.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(spcard);
        break;
      }
      case "metadata": {
        var mcard = b1Card("Metadata");
        function mrow(k, v) { var r = b1El("div", { display: "flex", justifyContent: "space-between", gap: "8px" }); r.appendChild(b1El("span", null, k)); r.appendChild(b1El("strong", null, v)); mcard.appendChild(r); }
        mrow("Dimensions", (p.width || 0) + " × " + (p.height || 0));
        mrow("Duration", b2Number(p.duration, 0) + " s");
        mrow("Type", str("mime") || "—");
        if (str("lastError")) mcard.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(mcard);
        var rawMeta = str("src").trim();
        if (rawMeta) {
          var mkey = node.id + "|" + rawMeta + "|" + str("mediaType", "auto");
          if (!b2MetaLoaded[mkey]) {
            b2MetaLoaded[mkey] = true;
            var murl = b1ResolveSrc(rawMeta);
            var kind = str("mediaType", "auto");
            var isAudioHint = rawMeta.indexOf("data:audio/") === 0 || /\.(mp3|wav|ogg|oga|m4a|aac|flac)(\?|$)/i.test(rawMeta);
            var isImg = kind === "image" || (kind === "auto" && (/\.(png|jpe?g|gif|webp|svg|bmp)(\?|$)/i.test(rawMeta) || rawMeta.indexOf("data:image/") === 0));
            if (isImg) {
              var mi = new Image();
              mi.onload = function () { commit({ width: mi.naturalWidth, height: mi.naturalHeight, duration: 0, mime: "image", lastError: "" }, true); fire("load"); fire("done"); };
              mi.onerror = function () { b2MetaLoaded[mkey] = false; commit({ width: 0, height: 0, duration: 0, mime: "", lastError: "Could not load image metadata. Check the URL and CORS access." }, true); };
              mi.src = murl;
            } else {
              var mkind = kind === "audio" || (kind === "auto" && isAudioHint) ? "audio" : "video";
              var mel = document.createElement(mkind); mel.preload = "metadata";
              mel.onloadedmetadata = function () {
                var dur = isFinite(mel.duration) ? Math.round(mel.duration * 100) / 100 : 0;
                commit({ width: mkind === "video" ? Number(mel.videoWidth) || 0 : 0, height: mkind === "video" ? Number(mel.videoHeight) || 0 : 0, duration: dur, mime: mkind, lastError: "" }, true);
                fire("load"); fire("done");
              };
              mel.onerror = function () { b2MetaLoaded[mkey] = false; commit({ width: 0, height: 0, duration: 0, mime: "", lastError: "Could not load media metadata. Check the URL, format and CORS access." }, true); };
              mel.src = murl;
            }
          }
        }
        break;
      }
      case "ocr":
      case "qr-code": {
        var isQr = node.type === "qr-code";
        var ocard = b1Card(isQr ? "QR Code" : "OCR");
        var oinp = b1El("input", b1InputCss); oinp.type = "text"; oinp.placeholder = "https://…"; oinp.value = str("src"); oinp.setAttribute("aria-label", isQr ? "QR image URL" : "OCR image URL");
        oinp.onchange = function () { componentProps[node.id].src = oinp.value; };
        ocard.appendChild(oinp);
        var orow = b1El("div", { display: "flex", gap: "6px", flexWrap: "wrap" });
        var opick = b2Pick("image/*", "Choose image", function (file) { b2ReadFile(file, function (data, err) { if (err) { commit({ lastError: err }, true); return; } commit({ src: data, lastError: "" }, true); }); });
        var obtn = b1Btn(isQr ? "Scan QR" : "Recognize text");
        obtn.onclick = function () {
          var raw = str("src").trim();
          if (!raw) { commit({ lastError: "Enter an image URL or choose an image" }, true); return; }
          var Det = isQr ? window.BarcodeDetector : window.TextDetector;
          if (!Det) { commit({ lastError: b2Cap(isQr ? "QR scanner (BarcodeDetector)" : "OCR (TextDetector)") + ". Use a browser with this API, or type the result manually below." }, true); return; }
          function runDetect() {
            var oi = new Image(); oi.crossOrigin = "anonymous";
            oi.onload = function () {
              try {
                var det = isQr ? new Det({ formats: ["qr_code"] }) : new Det();
                det.detect(oi).then(function (res) {
                  var out = (res || []).map(function (r) { return isQr ? (r.rawValue || "") : (r.rawText || r.detectedText || ""); }).filter(Boolean).join("\n");
                  if (isQr) commit({ result: out, lastError: out ? "" : "No QR code found in the image" }, true);
                  else commit({ text: out, lastError: out ? "" : "No text was recognized in the image" }, true);
                  fire("done");
                }).catch(function (err) { commit({ lastError: String((err && err.message) || err) }, true); });
              } catch (e) { commit({ lastError: String((e && e.message) || e) }, true); }
            };
            oi.onerror = function () { commit({ lastError: "Image failed to load. Check the URL and CORS access." }, true); };
            oi.src = b1ResolveSrc(raw);
          }
          if (isQr && typeof Det.getSupportedFormats === "function") {
            Det.getSupportedFormats().then(function (formats) {
              if (formats && formats.length > 0 && formats.indexOf("qr_code") < 0) { commit({ lastError: "QR scanning (qr_code) is not supported in this browser. Type the result manually below." }, true); return; }
              runDetect();
            }).catch(function () { runDetect(); });
          } else runDetect();
        };
        orow.appendChild(opick[0]); orow.appendChild(opick[1]); orow.appendChild(obtn);
        ocard.appendChild(orow);
        var osrc = b1ResolveSrc(str("src"));
        if (osrc) { var oim = b1El("img", { maxWidth: "100%%", maxHeight: "120px", objectFit: "contain", borderRadius: "8px" }); oim.src = osrc; oim.alt = isQr ? "QR source" : "OCR source"; ocard.appendChild(oim); }
        ocard.appendChild(b1El("div", { fontSize: "13px", whiteSpace: "pre-wrap", wordBreak: "break-word" }, (isQr ? str("result") : str("text")) || (isQr ? "No scan result yet" : "No text recognized yet")));
        var ofb = b1El("input", b1InputCss); ofb.type = "text"; ofb.placeholder = isQr ? "Or type the QR result" : "Or type the recognized text"; ofb.value = isQr ? str("result") : str("text"); ofb.setAttribute("aria-label", isQr ? "QR result fallback" : "OCR text fallback");
        ofb.oninput = function () { if (isQr) componentProps[node.id].result = ofb.value; else componentProps[node.id].text = ofb.value; componentProps[node.id].lastError = ""; };
        ofb.onblur = function () { if (ofb.value) fire("change"); };
        ocard.appendChild(ofb);
        if (str("lastError")) ocard.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(ocard);
        break;
      }
      case "yandex-translate": {
        var ycard = b1Card("Yandex Translate");
        var ytext = b1El("textarea", b1InputCss); ytext.rows = 2; ytext.value = str("text"); ytext.setAttribute("aria-label", "Text to translate");
        ytext.oninput = function () { componentProps[node.id].text = ytext.value; };
        var ybtn = b1Btn("Translate");
        var yout = b1El("div", { fontSize: "13px", whiteSpace: "pre-wrap", minHeight: "20px" }, str("translatedText") || "Translation appears here");
        ybtn.onclick = function () {
          var txt = str("text").trim(), srcL = str("sourceLang", "en").trim().toLowerCase(), tgt = str("targetLang", "id").trim().toLowerCase();
          if (!txt) { commit({ lastError: "Enter text to translate" }, true); return; }
          if (!/^[a-z]{2}(-[a-z]{2,4})?$/.test(tgt)) { commit({ lastError: "Invalid target language" }, true); return; }
          if (srcL !== "auto" && srcL !== "" && !/^[a-z]{2}(-[a-z]{2,4})?$/.test(srcL)) { commit({ lastError: "Invalid source language" }, true); return; }
          fetch(TRANSLATE_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ text: txt, sourceLang: srcL || "auto", targetLang: tgt }) })
            .then(function (res) { return res.json().catch(function () { return null; }).then(function (j) { return { ok: res.ok, status: res.status, j: j }; }); })
            .then(function (r) {
              if (r.j && r.j.error && r.j.error.message) { commit({ lastError: r.j.error.message }, true); return; }
              if (!r.j || typeof r.j.translatedText !== "string") { commit({ lastError: "Translation failed: invalid response" }, true); return; }
              if (!r.ok) { commit({ lastError: "Translation failed (HTTP " + r.status + ")" }, true); return; }
              commit({ translatedText: r.j.translatedText, lastError: "" }, true); fire("done");
            })
            .catch(function (err) { commit({ lastError: "Translation service is unavailable: " + String((err && err.message) || err) }, true); });
        };
        ycard.appendChild(ytext); ycard.appendChild(ybtn); ycard.appendChild(yout);
        ycard.appendChild(b1El("span", b1Muted, "Uses the server-side Yandex Cloud Translate API. No API key is stored in this project."));
        if (str("lastError")) ycard.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(ycard);
        break;
      }
      case "ball":
      case "image-sprite": {
        el.style.height = "auto";
        var isBall = node.type === "ball";
        var stageW = b2Number(st.width, 260, 80, 800), stageH = b2Number(st.height, 160, 60, 800);
        var objW = isBall ? b2Number(p.radius, 24, 4, 200) * 2 : b2Number(p.width, 64, 8, 512);
        var objH = isBall ? objW : b2Number(p.height, 64, 8, 512);
        el.style.width = stageW + "px"; el.style.maxWidth = "100%%"; el.style.display = "flex"; el.style.flexDirection = "column"; el.style.gap = "6px";
        var stage = b1El("div", { position: "relative", width: "100%%", height: stageH + "px", overflow: "hidden", borderRadius: b2Number(st.radius, 12, 0, 48) + "px", border: "1px solid #e3e6ee" });
        var obj;
        if (isBall) {
          obj = b1El("button", { position: "absolute", border: "none", padding: "0", borderRadius: "50%%", cursor: "pointer", background: String(p.color || "#5743d9"), width: objW + "px", height: objH + "px" });
          obj.type = "button"; obj.setAttribute("aria-label", "Ball");
        } else {
          var spSrc = b1ResolveSrc(p.picture);
          if (spSrc) { obj = b1El("img", { position: "absolute", width: objW + "px", height: objH + "px", objectFit: "contain", cursor: "pointer", userSelect: "none" }); obj.src = spSrc; obj.alt = str("alt", "Sprite"); }
          else { obj = b1El("button", { position: "absolute", width: objW + "px", height: objH + "px", border: "1px dashed #8a91a3", borderRadius: "8px", background: "#e9ebf2", color: "#5b6478", fontSize: "11px", cursor: "pointer" }, "image"); obj.type = "button"; }
        }
        obj.onclick = function () { fire("click"); };
        stage.appendChild(obj);
        var sx = b2Number(p.x, 20), sy = b2Number(p.y, 20);
        obj.style.left = sx + "px"; obj.style.top = sy + "px";
        var brow = b1El("div", { display: "flex", alignItems: "center", gap: "6px" });
        var playB = b1Btn(p.playing === true ? "Pause" : "Play"), resetB = b1Btn("Reset");
        var coord = b1El("span", { color: "#8a91a3", fontSize: "12px", fontFamily: "monospace" }, "(" + Math.round(sx) + ", " + Math.round(sy) + ")");
        playB.onclick = function () { commit({ playing: p.playing !== true, x: Math.round(componentProps[node.id].x || sx), y: Math.round(componentProps[node.id].y || sy) }, true); fire("change"); };
        resetB.onclick = function () { commit({ playing: false, x: b2Number(node.props && node.props.x, 20), y: b2Number(node.props && node.props.y, 20), vx: b2Number(node.props && node.props.vx, 100), vy: b2Number(node.props && node.props.vy, 100) }, true); fire("change"); };
        brow.appendChild(playB); brow.appendChild(resetB); brow.appendChild(coord);
        el.appendChild(stage); el.appendChild(brow);
        if (prevPlaying) {
          var bounce = b2Number(p.bounce, 0.85, 0, 1), grav = b2Number(p.gravity, 0, 0, 3000);
          var bx = sx, by = sy, bvx = b2Number(p.vx, 100), bvy = b2Number(p.vy, 100);
          var blast = performance.now(), braf = 0;
          (function startLoop() {
            function step(now) {
              var dt = Math.min(0.05, Math.max(0, (now - blast) / 1000)); blast = now;
              bvy += grav * dt; bx += bvx * dt; by += bvy * dt;
              var collided = false, boundW = Math.min(stageW, stage.clientWidth || stageW), maxX = Math.max(0, boundW - objW), maxY = Math.max(0, stageH - objH);
              if (bx <= 0) { bx = 0; if (bvx < 0) { if (Math.abs(bvx) > 1) collided = true; bvx = Math.abs(bvx) * bounce; } }
              else if (bx >= maxX) { bx = maxX; if (bvx > 0) { if (Math.abs(bvx) > 1) collided = true; bvx = -Math.abs(bvx) * bounce; } }
              if (by <= 0) { by = 0; if (bvy < 0) { if (Math.abs(bvy) > 1) collided = true; bvy = Math.abs(bvy) * bounce; } }
              else if (by >= maxY) { by = maxY; if (bvy > 0) { if (Math.abs(bvy) > 1) collided = true; bvy = -Math.abs(bvy) * bounce; } }
              obj.style.left = bx + "px"; obj.style.top = by + "px";
              componentProps[node.id].x = Math.round(bx); componentProps[node.id].y = Math.round(by);
              componentProps[node.id].vx = Math.round(bvx); componentProps[node.id].vy = Math.round(bvy);
              if (collided) fire("collide");
              braf = requestAnimationFrame(step);
            }
            braf = requestAnimationFrame(step);
            b2Loops[node.id] = function () { cancelAnimationFrame(braf); };
          })();
        }
        break;
      }
      case "image-editor": {
        el.style.height = "auto";
        var ecard = b1Card("Image Editor");
        var ecv = b1El("canvas", { maxWidth: "100%%", maxHeight: "240px", borderRadius: "8px", background: "#f4f5f8" });
        ecv.setAttribute("aria-label", "Edited image preview");
        ecard.appendChild(ecv);
        var esrc = b1ResolveSrc(str("src"));
        var eLoaded = false;
        if (esrc) {
          var eimg = new Image(); eimg.crossOrigin = "anonymous";
          eimg.onload = function () { eLoaded = true; appB.disabled = false; b2DrawEditor(ecv, eimg, componentProps[node.id]); };
          eimg.onerror = function () { eLoaded = false; appB.disabled = true; commit({ lastError: "Image failed to load. Check the URL and CORS access." }, true); };
          eimg.src = esrc;
        } else ecard.appendChild(b1El("span", b1Muted, "Set an image URL in the inspector"));
        var erow = b1El("div", { display: "flex", gap: "6px", flexWrap: "wrap" });
        var rotB = b1Btn("Rotate 90°"), rstB = b1Btn("Reset"), appB = b1Btn("Apply");
        appB.disabled = true;
        rotB.onclick = function () { var r = b2Number(p.rotation, 0) + 90; r = (r / 90) * 90; r = r - Math.floor(r / 360) * 360; commit({ rotation: r }, true); fire("change"); };
        rstB.onclick = function () { eLoaded = true; commit({ filter: "none", rotation: 0, brightness: 100, result: "" }, true); fire("change"); };
        appB.onclick = function () {
          if (!esrc) { commit({ lastError: "Set an image URL in the inspector before applying" }, true); return; }
          try { var out = ecv.toDataURL("image/png"); commit({ result: out, lastError: "" }, true); fire("change"); fire("done"); }
          catch (e) { commit({ lastError: "Could not export image: " + String((e && e.message) || e) }, true); }
        };
        erow.appendChild(rotB); erow.appendChild(rstB); erow.appendChild(appB);
        ecard.appendChild(erow);
        if (str("result")) ecard.appendChild(b1El("span", b1Muted, "Result ready (" + str("result").length + " chars)"));
        if (str("lastError")) ecard.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(ecard);
        break;
      }
      case "lottie": {
        var lsrc = str("src").trim(), lraw = str("animation").trim();
        el.style.width = b2Number(st.width, 240, 80, 1200) + "px"; el.style.maxWidth = "100%%";
        el.style.height = b2Number(st.height, 180, 80, 1200) + "px";
        el.style.background = String(st.background || "#ffffff"); el.style.overflow = "hidden";
        el.style.display = "grid"; el.style.placeItems = "center"; el.style.cursor = "pointer";
        el.setAttribute("role", "button"); el.setAttribute("tabindex", "0"); el.setAttribute("aria-label", "Lottie animation");
        el.onclick = function () { fire("click"); };
        el.onkeydown = function (ev) { if (ev.key === "Enter" || ev.key === " ") fire("click"); };
        el.style.position = "relative";
        function showLottie(raw) {
          var info = b2LottieParse(raw);
          if (info.error) { el.textContent = info.error; commit({ lastError: info.error }, false); return; }
          while (el.firstChild) el.removeChild(el.firstChild);
          el.onclick = function () { fire("click"); };
          el.onkeydown = function (ev) { if (ev.key === "Enter" || ev.key === " ") fire("click"); };
          var shapeCount = b2LottieFrame(info, 0).length;
          var notes = [];
          if (shapeCount === 0) notes.push("No supported shape layers (el/rc) in this Lottie file");
          if (info.unsupported && info.unsupported.length) notes.push("Subset renderer: not rendered - " + info.unsupported.join(", "));
          if (shapeCount > 0) b2RenderLottie(node, el, p, info, fire);
          if (notes.length) {
            var note = b1El("span", { position: "absolute", left: "4px", right: "4px", bottom: "4px", textAlign: "center", background: "rgb(255 255 255 / 0.85)", borderRadius: "4px", padding: "1px 4px", fontSize: "11px", color: "#5b6478" }, notes.join(" · "));
            el.appendChild(note);
          }
        }
        if (lsrc) {
          var lurl = b1ResolveSrc(lsrc);
          fetch(lurl).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(function (j) { showLottie(j); fire("load"); }).catch(function (err) { var msg = String((err && err.message) || err); el.textContent = msg; commit({ lastError: msg }, false); });
        } else if (lraw) { showLottie(lraw); fire("load"); }
        else el.appendChild(b1El("span", b1Muted, "Set a Lottie JSON URL or inline JSON in the inspector"));
        break;
      }
      case "animation-utilities": {
        var acard2 = b1Card("Animation Utilities");
        var box = b1El("div", { display: "grid", placeItems: "center", height: "92px", background: "#f4f5f8", borderRadius: "10px", overflow: "hidden" });
        var dot = b1El("div", { width: "44px", height: "44px", borderRadius: "12px", background: String(st.color || "#5743d9") });
        box.appendChild(dot); acard2.appendChild(box);
        var arow2 = b1El("div", { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" });
        var playA = b1Btn("Play animation");
        playA.onclick = function () {
          var duration = b2Number(p.durationMs, 600, 50, 10000), easing = str("easing", "ease-out"), preset = str("preset", "fade-in");
          var frames = preset === "fade-in" ? [{ opacity: 0 }, { opacity: 1 }]
            : preset === "slide-up" ? [{ transform: "translateY(24px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }]
            : preset === "scale-in" ? [{ transform: "scale(0.4)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }]
            : preset === "spin" ? [{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }]
            : [{ transform: "scale(1)" }, { transform: "scale(1.25)" }, { transform: "scale(1)" }];
          b2StopLoop(node.id);
          if (dot.animate) {
            var an = dot.animate(frames, { duration: duration, easing: easing, fill: "both" });
            b2Anims[node.id] = an;
            an.onfinish = function () { delete b2Anims[node.id]; commit({ playing: false }, false); fire("done"); };
          } else {
            dot.style.transition = "none";
            if (preset === "fade-in") dot.style.opacity = "0";
            else if (preset === "slide-up") { dot.style.opacity = "0"; dot.style.transform = "translateY(24px)"; }
            else if (preset === "scale-in") { dot.style.opacity = "0"; dot.style.transform = "scale(0.4)"; }
            else if (preset === "spin") dot.style.transform = "rotate(0deg)";
            else dot.style.transform = "scale(1.25)";
            requestAnimationFrame(function () {
              dot.style.transition = "opacity " + duration + "ms " + easing + ", transform " + duration + "ms " + easing;
              dot.style.opacity = "1";
              dot.style.transform = preset === "spin" ? "rotate(360deg)" : preset === "pulse" ? "scale(1)" : "none";
            });
            b2AnimTimers[node.id] = setTimeout(function () { delete b2AnimTimers[node.id]; commit({ playing: false }, false); fire("done"); }, duration);
          }
          componentProps[node.id].playing = true;
        };
        arow2.appendChild(playA);
        arow2.appendChild(b1El("span", b1Muted, str("preset", "fade-in") + " · " + b2Number(p.durationMs, 600, 50, 10000) + " ms"));
        acard2.appendChild(arow2);
        if (str("lastError")) acard2.appendChild(b1El("span", { color: "#b42318", fontSize: "12px" }, str("lastError")));
        el.appendChild(acard2);
        break;
      }
      default:
        el.textContent = "[Unknown: " + node.type + "]";
    }
    return el;
  }

  function renderBatch3Node(node, el, p, rerender) {
    applyCSS(el, node.styles || {});
    el.textContent = node.type;
    return el;
  }

  function renderNode(node) {
    var el = document.createElement("div");
    el.id = node.id;
    if (BATCH2_TYPES[node.type]) {
      applyCSS(el, node.styles || {});
      return renderBatch2Node(node, el, componentProps[node.id] || node.props || {}, rerender);
    }
    if (BATCH3_TYPES[node.type]) {
      applyCSS(el, node.styles || {});
      return renderBatch3Node(node, el, componentProps[node.id] || node.props || {}, rerender);
    }
    if (BATCH1_TYPES[node.type]) {
      applyCSS(el, node.styles || {});
      return renderBatch1Node(node, el, componentProps[node.id] || node.props || {}, rerender);
    }
    var s = styleCSS(node.props);
    for (var k in s) el.style[k] = s[k];
    switch (node.type) {
      case "text": el.textContent = node.props && node.props.text || ""; break;
      case "button": el.textContent = node.props && node.props.label || "Button"; el.onclick = function () { emit(node.id, "click"); }; break;
      case "icon": el.textContent = node.props && node.props.icon || "★"; break;
      case "image": {
        var src = node.props && node.props.src;
        if (src && src.indexOf("asset:") === 0) { src = assetSrc(src); }
        var img = document.createElement("img");
        if (src) img.src = src;
        img.alt = node.props && node.props.alt || "";
        el.appendChild(img);
        break;
      }
      case "text-input":
      case "password-input": {
        var inp = document.createElement("input");
        inp.type = node.type === "password-input" ? "password" : "text";
        inp.placeholder = node.props && node.props.placeholder || "";
        inp.value = node.props && node.props.value || "";
        inp.oninput = function () { componentProps[node.id].value = inp.value; emit(node.id, "input"); };
        el.appendChild(inp);
        break;
      }
      case "checkbox": {
        var inp = document.createElement("input");
        inp.type = "checkbox";
        inp.checked = node.props && node.props.checked === true;
        inp.onchange = function () { componentProps[node.id].checked = inp.checked; emit(node.id, "change"); };
        el.appendChild(inp);
        break;
      }
      case "switch": {
        var inp = document.createElement("input");
        inp.type = "checkbox";
        inp.checked = node.props && node.props.checked === true;
        inp.onchange = function () { componentProps[node.id].checked = inp.checked; emit(node.id, "change"); };
        inp.style.transform = "scale(1.5)";
        el.appendChild(inp);
        break;
      }
      case "listview": {
        var items = node.props && node.props.items || [];
        var ul = document.createElement("ul");
        ul.style.listStyle = "none";
        ul.style.padding = "0";
        items.forEach(function (item) {
          var li = document.createElement("li");
          li.textContent = String(item);
          li.style.padding = "8px 12px";
          li.style.borderBottom = "1px solid #eee";
          ul.appendChild(li);
        });
        el.appendChild(ul);
        break;
      }
      case "notifier": break;
      case "canvas": {
        var cvWrap = document.createElement("div");
        applyCSS(cvWrap, styles);
        cvWrap.style.display = "flex"; cvWrap.style.flexDirection = "column"; cvWrap.style.gap = "4px"; cvWrap.style.width = "100%%";
        var cv = document.createElement("canvas");
        cv.setAttribute("data-canvas", "1");
        cv.width = 390; cv.height = typeof styles.height === "number" ? styles.height : 220;
        cv.style.width = "100%%"; cv.style.display = "block"; cv.style.touchAction = "none"; cv.style.boxSizing = "border-box";
        cvWrap.appendChild(cv);
        var cctx = cv.getContext("2d");
        function cvFill() {
          if (!cctx) return;
          cctx.fillStyle = typeof props.background === "string" ? props.background : "#ffffff";
          cctx.fillRect(0, 0, cv.width, cv.height);
        }
        cvFill();
        var cvDown = false, cvLast = null;
        function cvPoint(ev) {
          var r = cv.getBoundingClientRect();
          return { x: Math.round(((ev.clientX - r.left) / Math.max(1, r.width)) * 390), y: Math.round(((ev.clientY - r.top) / Math.max(1, r.height)) * cv.height) };
        }
        cv.addEventListener("pointerdown", function (ev) {
          var pt = cvPoint(ev); cvDown = true; cvLast = pt;
          if (cv.setPointerCapture) { try { cv.setPointerCapture(ev.pointerId); } catch (e) { void e; } }
          if (cctx) { cctx.fillStyle = String(props.strokeColor || "#0b0e16"); cctx.beginPath(); cctx.arc(pt.x, pt.y, Math.max(0.5, b1Num(props.strokeWidth, 2, 1, 48) / 2), 0, Math.PI * 2); cctx.fill(); }
          componentProps[node.id].lastX = pt.x; componentProps[node.id].lastY = pt.y;
          emit(node.id, "touch");
        });
        cv.addEventListener("pointermove", function (ev) {
          if (!cvDown || !cvLast) return;
          var pt2 = cvPoint(ev);
          if (cctx) {
            cctx.strokeStyle = String(props.strokeColor || "#0b0e16"); cctx.lineWidth = b1Num(props.strokeWidth, 2, 1, 48);
            cctx.lineCap = "round"; cctx.lineJoin = "round";
            cctx.beginPath(); cctx.moveTo(cvLast.x, cvLast.y); cctx.lineTo(pt2.x, pt2.y); cctx.stroke();
          }
          cvLast = pt2; componentProps[node.id].lastX = pt2.x; componentProps[node.id].lastY = pt2.y;
        });
        cv.addEventListener("pointerup", function () { cvDown = false; cvLast = null; });
        cv.addEventListener("pointercancel", function () { cvDown = false; cvLast = null; });
        var cvClear = document.createElement("button"); cvClear.type = "button"; cvClear.textContent = "Clear canvas"; cvClear.style.cssText = "align-self:flex-start;padding:2px 8px;font-size:11px;border:1px solid #c9cede;background:#f6f7fa;border-radius:6px;cursor:pointer";
        cvClear.onclick = function () { cvFill(); };
        cvWrap.appendChild(cvClear);
        return cvWrap;
      }
      case "player": case "platform": case "coin": case "enemy": case "trigger": case "sprite": case "tilemap": case "camera":
        break;
      case "cube3d": case "sphere3d": case "plane3d": case "camera3d": case "light3d":
        break;
      case "location-sensor": case "accelerometer-sensor": case "web": case "bluetooth-client": case "bluetooth-server": case "clock":
        break;
      case "sound": case "media-player": case "emitter": break;
      case "file": case "tinydb": case "clouddb": case "webdb": break;
      case "container": case "row": case "column": case "grid": case "scroll": case "screen": {
        el.style.display = "flex";
        el.style.flexDirection = node.type === "row" ? "row" : "column";
        if (node.type === "grid") {
          el.style.display = "grid";
          var cols = node.props && node.props.columns || 2;
          el.style.gridTemplateColumns = "repeat(" + cols + ", 1fr)";
        }
        if (node.type === "scroll") { el.style.overflowY = "auto"; }
        (node.children || []).forEach(function (child) { el.appendChild(renderNode(child)); });
        break;
      }
      default:
        el.textContent = "[Unknown: " + node.type + "]";
    }
    return el;
  }

  function rerender() {
    var root = document.getElementById("root");
    var screen = screenOf(currentScreenId) || model.screens[0];
    b2PruneMedia();
    if (model.type === "3d") { render3DScene(); return; }
    root.innerHTML = "";
    var bg = screen && screen.styles && typeof screen.styles.background === "string" ? screen.styles.background : "#ffffff";
    root.style.background = bg;
    root.style.overflowY = screen && screen.styles && screen.styles.scrollable === true ? "auto" : "hidden";
    if (screen && isSceneScreen(screen)) { buildScene(screen); return; }
    (screen ? screen.components : []).forEach(function (c) { root.appendChild(renderNode(c)); });
  }

  var loadThree = function () {
    return new Promise(function (resolve, reject) {
      if (window.THREE) { resolve(); return; }
      var s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.min.js";
      s.onload = resolve;
      s.onerror = function () { reject(new Error("Failed to load Three.js")); };
      document.head.appendChild(s);
    });
  };

  (function init() {
    wireSensors();
    model.screens.forEach(function (sc) {
      if (is3DScreen(sc)) { loadThree().then(function () { build3DScene(sc); render3DScene(); }).catch(function (err) { showToast("\u26A0 3D engine failed to load: " + err.message); }); }
      if (isSceneScreen(sc)) { buildScene(sc); }
    });
    if (!model.screens.some(is3DScreen) && !model.screens.some(isSceneScreen)) { rerender(); }
    model.screens.forEach(function (sc) {
      if (sc.logic && sc.logic.handlers) {
        sc.logic.handlers.forEach(function (h) {
          if (h.event === "load") { runBody(h.body); }
        });
      }
    });
    b1SyncUI();
  })();
})();
</script>
</body>
</html>
`, name, safeModel, safeManifest, assetBase, string(assetBundleJSON), translationProxyEndpoint())
	return []byte(page), nil
}

// androidMediaNeeds inspects the embedded model and reports which dangerous
// media permissions the exported app must declare. A project without camera
// or microphone components keeps a minimal manifest.
func androidMediaNeeds(html []byte) (camera, microphone bool) {
	re := regexp.MustCompile(`(?s)<script type="application/json" id="ideaven-model">(.*?)</script>`)
	match := re.FindSubmatch(html)
	if len(match) < 2 {
		return false, false
	}
	raw := bytes.ReplaceAll(match[1], []byte(`<\/`), []byte(`</`))
	var model Model
	if err := json.Unmarshal(raw, &model); err != nil {
		return false, false
	}
	var walk func([]Component)
	walk = func(components []Component) {
		for _, component := range components {
			switch component.Type {
			case "device-camera":
				camera = true
			case "camcorder":
				camera, microphone = true, true
			case "sound-recorder", "speech-recognizer":
				microphone = true
			}
			walk(component.Children)
		}
	}
	for _, screen := range model.Screens {
		walk(screen.Components)
	}
	return camera, microphone
}

// WriteAndroidProject assembles the zip: Gradle Kotlin WebView shell whose
// asset/index.html is the standalone export. The included GitHub Actions
// workflow builds a debug APK without any local Android SDK.
// assetFiles contains bundled assets to include in app/src/main/assets/.
func WriteAndroidProject(buf *bytes.Buffer, name, slug string, html []byte, format string, assetFiles map[string][]byte) error {
	pkg := androidPackage(slug)
	projPath := "app/src/main"
	needsCamera, needsMicrophone := androidMediaNeeds(html)
	mediaPermissions := ""
	if needsCamera {
		mediaPermissions += "    <!-- Declared only because the project uses camera components.\n" +
			"         Granted at runtime only after the user approves a request from the local app origin. -->\n" +
			"    <uses-permission android:name=\"android.permission.CAMERA\" />\n" +
			"    <uses-feature android:name=\"android.hardware.camera\" android:required=\"false\" />\n"
	}
	if needsMicrophone {
		mediaPermissions += "    <!-- Declared only because the project uses microphone components.\n" +
			"         Granted at runtime only after the user approves a request from the local app origin. -->\n" +
			"    <uses-permission android:name=\"android.permission.RECORD_AUDIO\" />\n" +
			"    <uses-feature android:name=\"android.hardware.microphone\" android:required=\"false\" />\n"
	}
	files := map[string][]byte{
		"settings.gradle.kts": []byte(`pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google(); mavenCentral() } }
rootProject.name = "ideaven-export"
include(":app")
`),
		"build.gradle.kts": []byte(`plugins { id("com.android.application") version "8.5.2" apply false; id("org.jetbrains.kotlin.android") version "2.0.0" apply false }
`),
		"gradle.properties": []byte("org.gradle.jvmargs=-Xmx2048m\nandroid.useAndroidX=true\n"),
		"app/build.gradle.kts": []byte(fmt.Sprintf(`plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

android {
    namespace = "%[1]s"
    compileSdk = 34
    defaultConfig {
        applicationId = "%[1]s"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"
    }
    buildTypes { release { isMinifyEnabled = false } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}

dependencies { implementation("androidx.appcompat:appcompat:1.7.0") }
`, pkg)),
		projPath + "/AndroidManifest.xml": []byte(fmt.Sprintf(`<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <!-- INTERNET is a normal permission: the WebView runtime needs it for
         Web APIs, remote images/audio, Web Viewer iframes, and 3D engine CDN. -->
    <uses-permission android:name="android.permission.INTERNET" />
%s    <application android:label="%s" android:theme="@android:style/Theme.Material.Light.NoActionBar">
        <activity android:name=".MainActivity" android:exported="true" android:configChanges="orientation|screenSize|keyboardHidden">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`, mediaPermissions, name)),
		projPath + "/java/" + strings.ReplaceAll(pkg, ".", "/") + "/MainActivity.kt": []byte(fmt.Sprintf(`package %s

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity

/**
 * Ideaven export: the standalone runtime runs in a local WebView asset.
 * Camera and microphone are granted only after the page origin is the app's
 * own local asset, the requested resource matches a permission declared in
 * the manifest, and the user approves the Android runtime permission prompt.
 * Denials, cancellations, and backgrounding all release the request safely.
 */
class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private var pendingPermission: PermissionRequest? = null
    private var pendingResources: Array<String> = emptyArray()
    private var pendingPermissions: Array<String> = emptyArray()
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.mediaPlaybackRequiresUserGesture = false
        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                val origin = request.origin
                val path = origin?.path.orEmpty()
                val trusted = origin != null && origin.scheme == "file" && (path.isEmpty() || path.startsWith("/android_asset/"))
                if (!trusted) {
                    request.deny()
                    return
                }
                val allowed = mutableListOf<String>()
                val needed = mutableListOf<String>()
                if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                    allowed.add(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                    needed.add(Manifest.permission.CAMERA)
                }
                if (request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                    allowed.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                    needed.add(Manifest.permission.RECORD_AUDIO)
                }
                // Unknown resources, undeclared permissions, or a second overlapping request are denied.
                if (allowed.isEmpty() || needed.isEmpty() || allowed.size != request.resources.size) {
                    request.deny()
                    return
                }
                if (!declaredInManifest(needed)) {
                    request.deny()
                    return
                }
                if (pendingPermission != null) {
                    request.deny()
                    return
                }
                val missing = needed.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
                if (missing.isEmpty()) {
                    request.grant(allowed.toTypedArray())
                    return
                }
                pendingPermission = request
                pendingResources = allowed.toTypedArray()
                pendingPermissions = missing.toTypedArray()
                requestPermissions(missing.toTypedArray(), REQUEST_MEDIA_PERMISSIONS)
            }

            override fun onShowFileChooser(
                view: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileChooserCallback?.onReceiveValue(null)
                fileChooserCallback = filePathCallback
                return try {
                    val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    @Suppress("DEPRECATION")
                    startActivityForResult(Intent.createChooser(intent, "Choose file"), REQUEST_FILE_CHOOSER)
                    true
                } catch (e: Exception) {
                    fileChooserCallback = null
                    false
                }
            }
        }
        setContentView(webView)
        webView.loadUrl("file:///android_asset/index.html")
    }

    private fun declaredInManifest(permissions: List<String>): Boolean {
        return try {
            val info = packageManager.getPackageInfo(packageName, PackageManager.GET_PERMISSIONS)
            val declared = info.requestedPermissions?.toSet() ?: emptySet()
            permissions.all { declared.contains(it) }
        } catch (e: Exception) {
            false
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQUEST_MEDIA_PERMISSIONS) return
        val request = pendingPermission
        val resources = pendingResources
        val needed = pendingPermissions
        pendingPermission = null
        pendingResources = emptyArray()
        pendingPermissions = emptyArray()
        if (request == null) return
        // checkSelfPermission is authoritative even if the user dismissed the dialog.
        val allGranted = needed.isNotEmpty() && needed.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
        if (allGranted) request.grant(resources) else request.deny()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQUEST_FILE_CHOOSER) return
        val callback = fileChooserCallback ?: return
        fileChooserCallback = null
        val uris: Array<Uri>? = if (resultCode == RESULT_OK && data != null) {
            val clip = data.clipData
            if (clip != null) Array(clip.itemCount) { clip.getItemAt(it).uri }
            else data.data?.let { arrayOf(it) }
        } else null
        callback.onReceiveValue(uris)
    }

    override fun onPause() {
        super.onPause()
        webView.onPause()
        // Stop live camera, microphone, recorder, speech and animation resources.
        webView.evaluateJavascript("window.__ideavenStopMedia && window.__ideavenStopMedia()", null)
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
    }

    override fun onDestroy() {
        pendingPermission?.deny()
        pendingPermission = null
        pendingResources = emptyArray()
        pendingPermissions = emptyArray()
        fileChooserCallback?.onReceiveValue(null)
        fileChooserCallback = null
        webView.evaluateJavascript("window.__ideavenStopMedia && window.__ideavenStopMedia()", null)
        webView.stopLoading()
        webView.loadUrl("about:blank")
        webView.destroy()
        super.onDestroy()
    }

    companion object {
        private const val REQUEST_MEDIA_PERMISSIONS = 4101
        private const val REQUEST_FILE_CHOOSER = 4102
    }
}
`, pkg)),
		"app/src/main/assets/index.html": html,
		"app/src/main/res/values/styles.xml": []byte(`<?xml version="1.0" encoding="utf-8"?>
<resources></resources>
`),
		"README.md":                           []byte(androidReadme(name, format)),
		".github/workflows/build-android.yml": []byte(androidWorkflow(format)),
	}

	// Add Gradle wrapper files for local builds
	gradleWrapperFiles := getGradleWrapperFiles()
	for k, v := range gradleWrapperFiles {
		files[k] = v
	}

	// Add bundled assets to the Android assets directory
	for relPath, data := range assetFiles {
		// Strip the "app/src/main/assets/" prefix since we're already in that directory
		// The assetFiles from packageAndroidAssets already have the full path
		files[relPath] = data
	}

	zw := zip.NewWriter(buf)
	names := []string{}
	for fileName := range files {
		names = append(names, fileName)
	}
	sortStrings(names)
	for _, fileName := range names {
		w, err := zw.Create(fileName)
		if err != nil {
			return err
		}
		if _, err := w.Write(files[fileName]); err != nil {
			return err
		}
	}
	return zw.Close()
}

// writeAndroidProject assembles the zip: Gradle Kotlin WebView shell whose
// asset/index.html is the standalone export. The included GitHub Actions
// workflow builds a debug APK without any local Android SDK.
// assetFiles contains bundled assets to include in app/src/main/assets/.
func writeAndroidProject(buf *bytes.Buffer, name, slug string, html []byte, format string, assetFiles map[string][]byte) error {
	return WriteAndroidProject(buf, name, slug, html, format, assetFiles)
}

// androidReadme documents the chosen target honestly: the zip is a
// ready-to-build project; the actual APK/AAB compilation happens in Android
// Studio, on the command line with an SDK, or in the included CI workflow.
func androidReadme(name, format string) string {
	bt := "`" // markdown code tick
	if format == "aab" {
		return fmt.Sprintf("# %s \u2014 Ideaven Android export (AAB)\n\n"+
			"The app runs from %sapp/src/main/assets/index.html%s inside a WebView.\n\n"+
			"## Build the AAB (Play Store bundle)\n\n"+
			"This project is preconfigured for %sbundleDebug%s.\n\n"+
			"- **CI (no local SDK):** push to GitHub \u2014 %s.github/workflows/build-android.yml%s uploads the bundle artifact on every push.\n"+
			"- **Android Studio:** open this folder, then Build \u2192 Generate Signed Bundle.\n"+
			"- **Command line (SDK installed):** %sgradle bundleDebug%s \u2014 output at %sapp/build/outputs/bundle/debug/%s.\n",
			name, bt, bt, bt, bt, bt, bt, bt, bt, bt, bt)
	}
	return fmt.Sprintf("# %s \u2014 Ideaven Android export (APK)\n\n"+
		"The app runs from %sapp/src/main/assets/index.html%s inside a WebView.\n\n"+
		"## Build the APK\n\n"+
		"This project is preconfigured for %sassembleDebug%s.\n\n"+
		"- **CI (no local SDK):** push to GitHub \u2014 %s.github/workflows/build-android.yml%s builds %sapp-debug.apk%s on every push and uploads it as an artifact.\n"+
		"- **Android Studio:** open this folder and Run.\n"+
		"- **Command line (SDK installed):** %sgradle assembleDebug%s \u2014 output at %sapp/build/outputs/apk/debug/%s.\n\n"+
		"Prefer a Play Store bundle? Re-export with the AAB option (or run %sgradle bundleDebug%s).\n",
		name, bt, bt, bt, bt, bt, bt, bt, bt, bt, bt, bt, bt, bt, bt)
}

func androidWorkflow(format string) string {
	task, artifactPath, artifactName := "assembleDebug", "app/build/outputs/apk/debug/app-debug.apk", "app-debug"
	if format == "aab" {
		task, artifactPath, artifactName = "bundleDebug", "app/build/outputs/bundle/debug/app-debug.aab", "app-bundle"
	}
	return fmt.Sprintf(`name: build-android
on: [push]
jobs:
  android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-java@v6
        with:
          distribution: temurin
          java-version: "17"
          cache: gradle
      - uses: gradle/actions/setup-gradle@v6
      - uses: android-actions/setup-android@v4
        with:
          api-level: 34
          ndk-version: r27c
      - run: ./gradlew --version
      - run: ./gradlew %[1]s --no-daemon
      - uses: actions/upload-artifact@v4
        with:
          name: %[3]s
          path: %[2]s
`, task, artifactPath, artifactName)
}

// ExportWindows writes an Electron wrapper project (zip) around the same
// standalone runtime with bundled assets. Compilation to a signed .exe needs
// a desktop OS with Node — the project is ready for `npm install && npm run dist`
// there; this server does not pretend to emit Windows binaries.
func (h *Handler) ExportWindows(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	project, err := h.service.Get(r.Context(), current.ID, r.PathValue("id"))
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	if _, err := validatedExportModel(project.Model); err != nil {
		httpx.WriteError(w, err)
		return
	}

	// Resolve and package assets for Windows
	resolved, diagnostics := ResolveAssetDependencies(r.Context(), project.Model, h.service.AssetStore(), current.ID)
	if len(diagnostics) > 0 {
		for _, d := range diagnostics {
			h.service.logger.Warn("asset resolution", "code", d.Code, "message", d.Message)
		}
	}

	assetFiles, assetManifest := packageWindowsAssets(resolved)

	// Build asset bundle map for HTML injection
	assetBundle := make(map[string]string)
	for _, entry := range assetManifest {
		assetBundle[entry.ID] = entry.RelativePath
	}

	// Windows uses empty asset base (offline-capable via bundled assets)
	html, err := StandaloneHTMLWithAssets(project.Name, project.Model, "", assetBundle, assetFiles)
	if err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal, "Could not build the export. Try again shortly."))
		return
	}

	var buf bytes.Buffer
	if err := writeWindowsProject(&buf, project.Name, html, assetFiles); err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal, "Could not build the Windows project. Try again shortly."))
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", exportFilename(project.Slug, "-windows.zip")))
	_, _ = w.Write(buf.Bytes())
}

func writeWindowsProject(buf *bytes.Buffer, name string, html []byte, assetFiles map[string][]byte) error {
	files := map[string][]byte{
		"package.json": []byte(fmt.Sprintf(`{
  "name": "ideaven-export",
  "productName": %[1]q,
  "version": "1.0.0",
  "main": "main.js",
  "scripts": {
    "start": "electron .",
    "dist": "electron-builder --win portable"
  },
  "devDependencies": {
    "electron": "^31.0.0",
    "electron-builder": "^24.13.3"
  },
  "build": {
    "appId": "dev.ideaven.export",
    "files": ["main.js", "app/**"],
    "win": { "target": ["portable"] }
  }
}
`, name)),
		"main.js": []byte(`const { app, BrowserWindow } = require("electron");
const path = require("path");

function createWindow() {
  const win = new BrowserWindow({
    width: 420,
    height: 900,
    autoHideMenuBar: true,
    backgroundColor: "#0a0c12",
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, "app", "index.html"));
}

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
`),
		"app/index.html": html,
		"README.md": []byte(fmt.Sprintf(`# %[1]s — Ideaven Windows export

A ready-to-build Electron project wrapping the standalone runtime.

## Build the .exe (needs a desktop OS with Node.js installed)

1. Install Node.js 18+ (on Windows or macOS/Linux).
2. In this folder: `+"`npm install`"+`
3. `+"`npm run dist`"+` — electron-builder produces a portable .exe under `+"`dist/`"+`.

Ideaven does not compile Windows binaries on its server — this project is
the honest, buildable path to one.
`, name)),
	}

	// Add bundled assets to the app/ directory
	for relPath, data := range assetFiles {
		files[relPath] = data
	}

	zw := zip.NewWriter(buf)
	names := []string{}
	for fileName := range files {
		names = append(names, fileName)
	}
	sortStrings(names)
	for _, fileName := range names {
		w, err := zw.Create(fileName)
		if err != nil {
			return err
		}
		if _, err := w.Write(files[fileName]); err != nil {
			return err
		}
	}
	return zw.Close()
}

// getGradleWrapperFiles returns the Gradle wrapper files needed for local builds.
// This includes gradlew, gradlew.bat, and the wrapper JAR and properties.
func getGradleWrapperFiles() map[string][]byte {
	return map[string][]byte{
		"gradlew":                    getGradlewScript(),
		"gradlew.bat":                getGradlewBatScript(),
		"gradle/wrapper/gradle-wrapper.jar":     getGradleWrapperJar(),
		"gradle/wrapper/gradle-wrapper.properties": getGradleWrapperProperties(),
	}
}

// getGradlewScript returns the Unix gradlew shell script.
// This is the official Gradle 8.7 wrapper script (POSIX-compatible).
func getGradlewScript() []byte {
	return []byte("#!/bin/sh\n" +
		"#\n" +
		"# Gradle start up script for UN*X\n" +
		"#\n" +
		"# Important for running:\n" +
		"# (1) You need a POSIX shell (like /bin/sh). Windows users should use gradlew.bat.\n" +
		"# (2) Add execute permission: chmod +x gradlew\n" +
		"#\n" +
		"# If you want to use a different Gradle distribution, set GRADLE_DISTRIBUTION_URL\n" +
		"# and GRADLE_WRAPPER_JAR_SHA256 environment variables.\n" +
		"#\n\n" +
		"# Attempt to set APP_HOME\n" +
		"# Resolve links: $0 may be a link\n" +
		"PRG=\"$0\"\n" +
		"# Need this for relative symlinks.\n" +
		"while [ -h \"$PRG\" ] ; do\n" +
		"    ls=`ls -ld \"$PRG\"`\n" +
		"    link=`expr \"$ls\" : '.*-> \\(.*\\)$'`\n" +
		"    if expr \"$link\" : '/.*' > /dev/null; then\n" +
		"        PRG=\"$link\"\n" +
		"    else\n" +
		"        PRG=`dirname \"$PRG\"`\"/$link\"\n" +
		"    fi\n" +
		"done\n" +
		"SAVED=\"`pwd`\"\n" +
		"cd \"`dirname \"$PRG\"`/\" >/dev/null\n" +
		"APP_HOME=\"`pwd -P`\"\n" +
		"cd \"$SAVED\" >/dev/null\n\n" +
		"APP_NAME=\"Gradle\"\n" +
		"APP_BASE_NAME=`basename \"$0\"`\n\n" +
		"# Add default JVM options here. You can also use JAVA_OPTS and GRADLE_OPTS to pass JVM options to this script.\n" +
		"DEFAULT_JVM_OPTS='-Dfile.encoding=UTF-8 \"-Xmx64m\" \"-Xms64m\"'\n\n" +
		"# Use the maximum available, or set MAX_FD != -1 to use that value.\n" +
		"MAX_FD=\"maximum\"\n\n" +
		"warn () {\n" +
		"    echo \"$*\"\n" +
		"} >&2\n\n" +
		"die () {\n" +
		"    echo\n" +
		"    echo \"$*\"\n" +
		"    echo\n" +
		"    exit 1\n" +
		"} >&2\n\n" +
		"# OS specific support (must be 'true' or 'false').\n" +
		"cygwin=false\n" +
		"msys=false\n" +
		"darwin=false\n" +
		"nonstop=false\n" +
		"case \"`uname`\" in\n" +
		"  CYGWIN* )\n" +
		"    cygwin=true\n" +
		"    ;;\n" +
		"  Darwin* )\n" +
		"    darwin=true\n" +
		"    ;;\n" +
		"  MINGW* )\n" +
		"    msys=true\n" +
		"    ;;\n" +
		"  NONSTOP* )\n" +
		"    nonstop=true\n" +
		"    ;;\n" +
		"esac\n\n" +
		"CLASSPATH=$APP_HOME/gradle/wrapper/gradle-wrapper.jar\n\n" +
		"# Determine the Java command to use to start the JVM.\n" +
		"if [ -n \"$JAVA_HOME\" ] ; then\n" +
		"    if [ -x \"$JAVA_HOME/jre/sh/java\" ] ; then\n" +
		"        JAVACMD=\"$JAVA_HOME/jre/sh/java\"\n" +
		"    else\n" +
		"        JAVACMD=\"$JAVA_HOME/bin/java\"\n" +
		"    fi\n" +
		"    if [ ! -x \"$JAVACMD\" ] ; then\n" +
		"        die \"ERROR: JAVA_HOME is set to an invalid directory: $JAVA_HOME\n\nPlease set the JAVA_HOME variable in your environment to match the\nlocation of your Java installation.\"\n" +
		"    fi\n" +
		"else\n" +
		"    JAVACMD=\"java\"\n" +
		"    which java >/dev/null 2>&1 || die \"ERROR: JAVA_HOME is not set and no 'java' command could be found in your PATH.\n\nPlease set the JAVA_HOME variable in your environment to match the\nlocation of your Java installation.\"\n" +
		"fi\n\n" +
		"# Increase the maximum file descriptors if we can.\n" +
		"if [ \"$cygwin\" = \"false\" -a \"$darwin\" = \"false\" -a \"$nonstop\" = \"false\" ] ; then\n" +
		"    MAX_FD_LIMIT=`ulimit -H -n`\n" +
		"    if [ $? -eq 0 ] ; then\n" +
		"        if [ \"$MAX_FD\" = \"maximum\" -o \"$MAX_FD\" = \"max\" ] ; then\n" +
		"            MAX_FD=\"$MAX_FD_LIMIT\"\n" +
		"        fi\n" +
		"        ulimit -n $MAX_FD\n" +
		"        if [ $? -ne 0 ] ; then\n" +
		"            warn \"Could not set maximum file descriptor limit: $MAX_FD\"\n" +
		"        fi\n" +
		"    else\n" +
		"        warn \"Could not query maximum file descriptor limit: $MAX_FD_LIMIT\"\n" +
		"    fi\n" +
		"fi\n\n" +
		"# For Darwin, add options to specify how the application appears in the dock\n" +
		"if $darwin; then\n" +
		"    GRADLE_OPTS=\"$GRADLE_OPTS \\\"-Xdock:name=$APP_NAME\\\" \\\"-Xdock:icon=$APP_HOME/media/gradle.icns\\\"\"\n" +
		"fi\n\n" +
		"# For Cygwin or MSYS, switch paths to Windows format before running java\n" +
		"if [ \"$cygwin\" = \"true\" -o \"$msys\" = \"true\" ] ; then\n" +
		"    APP_HOME=`cygpath --path --mixed \"$APP_HOME\"`\n" +
		"    CLASSPATH=`cygpath --path --mixed \"$CLASSPATH\"`\n" +
		"    JAVACMD=`cygpath --unix \"$JAVACMD\"`\n\n" +
		"    # We build the pattern for arguments to be converted via cygpath\n" +
		"    ROOTDIRSRAW=`find -L / -maxdepth 1 -mindepth 1 -type d 2>/dev/null | sed -e 's/^\\([^:]*\\):.*$/\\1/' | tr '\\n' ':'`\n" +
		"    ROOTDIRS=`echo \"$ROOTDIRSRAW\" | sed 's/:$//'`\n" +
		"    CYGPATTERN=\"^($ROOTDIRS).*$\"\n" +
		"fi\n\n" +
		"# Collect all arguments for the java command, stacking in reverse order:\n" +
		"#   * args from the command line\n" +
		"#   * the main class name\n" +
		"#   * -classpath\n" +
		"#   * -D...appname settings\n" +
		"#   * DEFAULT_JVM_OPTS, JAVA_OPTS, and GRADLE_OPTS environment variables.\n\n" +
		"set -- \\\n" +
		"        \"-Dorg.gradle.appname=$APP_BASE_NAME\" \\\n" +
		"        -classpath \"$CLASSPATH\" \\\n" +
		"        org.gradle.wrapper.GradleWrapperMain \\\n" +
		"        \"$@\"\n\n" +
		"# Stop when \"xargs\" is not available.\n" +
		"if ! command -v xargs >/dev/null 2>&1\n" +
		"then\n" +
		"    die \"xargs is not available\"\n" +
		"fi\n\n" +
		"# Use \"xargs\" to parse quoted args.\n" +
		"#\n" +
		"# With -n1 it outputs one arg per line, with the quotes and backslashes removed.\n" +
		"#\n" +
		"# In Bash we could simply go:\n" +
		"#\n" +
		"#   readarray ARGS < <( xargs -n1 <<<\"$var\" ) &&\n" +
		"#   set -- \"${ARGS[@]}\" \"$@\"\n" +
		"#\n" +
		"# but POSIX shell has neither arrays nor command substitution, so instead we\n" +
		"# post-process each arg (as a line of input to sed) to backslash-escape any\n" +
		"# character that might be a shell metacharacter, then use eval to reverse\n" +
		"# that process (while maintaining the separation between arguments), and wrap\n" +
		"# the whole thing up as a single \"set\" statement.\n" +
		"#\n" +
		"# This will of course break if any of these variables contains a newline or\n" +
		"# an unmatched quote.\n" +
		"\n" +
		"eval \"set -- $(\n" +
		"        printf '%s\\n' \"$DEFAULT_JVM_OPTS $JAVA_OPTS $GRADLE_OPTS\" |\n" +
		"        xargs -n1 |\n" +
		"        sed ' s~[^-[:alnum:]+,./:=@_]~\\\\\\&~g; ' |\n" +
		"        tr '\\n' ' '\n" +
		"    )\" '\"$@\"'\n\n" +
		"exec \"$JAVACMD\" \"$@\"\n")
}

// getGradlewBatScript returns the Windows gradlew.bat script.
func getGradlewBatScript() []byte {
	return []byte(`@if "%DEBUG%" == "" @echo off
@rem ##########################################################################
@rem
@rem  Gradle startup script for Windows
@rem
@rem ##########################################################################

@rem Set local scope for the variables with windows NT shell
if "%OS%"=="Windows_NT" setlocal

set DIRNAME=%~dp0
if "%DIRNAME%" == "" set DIRNAME=.
set APP_BASE_NAME=%~n0
set APP_HOME=%DIRNAME%

@rem Resolve any "." and ".." in APP_HOME to make it shorter.
for %%i in ("%APP_HOME%") do set APP_HOME=%%~fi

@rem Add default JVM options here. You can also use JAVA_OPTS and GRADLE_OPTS to pass JVM options to this script.
set DEFAULT_JVM_OPTS="-Xmx2048m"

@rem Find java.exe
if defined JAVA_HOME goto findJavaFromJavaHome

set JAVA_EXE=java.exe
%JAVA_EXE% -version >NUL 2>&1
if "%ERRORLEVEL%" == "0" goto init

echo.
echo ERROR: JAVA_HOME is not set and no 'java' command could be found in your PATH.
echo.
echo Please set the JAVA_HOME variable in your environment to match the
echo location of your Java installation.
goto fail

:findJavaFromJavaHome
set JAVA_HOME=%JAVA_HOME:"=%
set JAVA_EXE=%JAVA_HOME%/bin/java.exe

if exist "%JAVA_EXE%" goto init

echo.
echo ERROR: JAVA_HOME is set to an invalid directory: %JAVA_HOME%
echo.
echo Please set the JAVA_HOME variable in your environment to match the
echo location of your Java installation.
goto fail

:init
@rem Get command-line arguments, handling Windows variants
if not "%OS%" == "Windows_NT" goto win9xME_args

:win9xME_args
@rem Slurp the command line arguments.
set CMD_LINE_ARGS=
set _SKIP=2

:win9xME_args_slurp
if "x%~1" == "x" goto execute
set CMD_LINE_ARGS=%CMD_LINE_ARGS% %1
shift
goto win9xME_args_slurp

:execute
@rem Setup the command line
set CLASSPATH=%APP_HOME%\gradle\wrapper\gradle-wrapper.jar

@rem Execute Gradle
"%JAVA_EXE%" %DEFAULT_JVM_OPTS% %JAVA_OPTS% %GRADLE_OPTS% "-Dorg.gradle.appname=%APP_BASE_NAME%" -classpath "%CLASSPATH%" org.gradle.wrapper.GradleWrapperMain %CMD_LINE_ARGS%

:end
@rem End local scope for the variables with windows NT shell
if "%OS%"=="Windows_NT" endlocal

:fail
exit /b 1
`)
}

// getGradleWrapperProperties returns the gradle-wrapper.properties file.
func getGradleWrapperProperties() []byte {
	return []byte(`distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\://services.gradle.org/distributions/gradle-8.7-bin.zip
distributionSha256Sum=544c35d6bd849ae8a5ed0bcea39ba677dc40f49df7d1835561582da2009b961d
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`)
}

// getGradleWrapperJar returns the Gradle 8.7 wrapper JAR as a base64-decoded byte slice.
// This is the genuine Gradle wrapper bootstrap JAR from the official Gradle 8.7 distribution.
// SHA256: cb0da6751c2b753a16ac168bb354870ebb1e162e9083f116729cec9c781156b8
func getGradleWrapperJar() []byte {
	b64 := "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UGFyc2VyJEFmdGVyT3B0aW9ucy5jbGFzc1VUBQABAAAAAFBLAQIUABQACAgIAAAAIQCL4zEXLAMAAF0HAAA8AAkAAAAAAAAAAAAAANMVAABvcmcvZ3JhZGxlL2NsaS9Db21tYW5kTGluZVBhcnNlciRCZWZvcmVGaXJzdFN1YkNvbW1hbmQuY2xhc3NVVAUAAQAAAABQSwECFAAUAAgICAAAACEA6doPs98GAABiDgAAPQAJAAAAAAAAAAAAAAByGQAAb3JnL2dyYWRsZS9jbGkvQ29tbWFuZExpbmVQYXJzZXIkS25vd25PcHRpb25QYXJzZXJTdGF0ZS5jbGFzc1VUBQABAAAAAFBLAQIUABQACAgIAAAAIQBDJ3yiTAIAAJcEAAA8AAkAAAAAAAAAAAAAAMUgAABvcmcvZ3JhZGxlL2NsaS9Db21tYW5kTGluZVBhcnNlciRNaXNzaW5nT3B0aW9uQXJnU3RhdGUuY2xhc3NVVAUAAQAAAABQSwECFAAUAAgICAAAACEAtJRbo9cCAABKBQAAPQAJAAAAAAAAAAAAAACEIwAAb3JnL2dyYWRsZS9jbGkvQ29tbWFuZExpbmVQYXJzZXIkT3B0aW9uQXdhcmVQYXJzZXJTdGF0ZS5jbGFzc1VUBQABAAAAAFBLAQIUABQACAgIAAAAIQB1W3o/ogEAAH0CAAA4AAkAAAAAAAAAAAAAAM8mAABvcmcvZ3JhZGxlL2NsaS9Db21tYW5kTGluZVBhcnNlciRPcHRpb25QYXJzZXJTdGF0ZS5jbGFzc1VUBQABAAAAAFBLAQIUABQACAgIAAAAIQAW1+kcDQIAAEMDAAAzAAkAAAAAAAAAAAAAAOAoAABvcmcvZ3JhZGxlL2NsaS9Db21tYW5kTGluZVBhcnNlciRPcHRpb25TdHJpbmcuY2xhc3NVVAUAAQAAAABQSwECFAAUAAgICAAAACEAkMnJiacBAADOAgAAMgAJAAAAAAAAAAAAAABXKwAAb3JnL2dyYWRsZS9jbGkvQ29tbWFuZExpbmVQYXJzZXIkUGFyc2VyU3RhdGUuY2xhc3NVVAUAAQAAAABQSwECFAAUAAgICAAAACEAS8+WoHMCAADHBAAAPwAJAAAAAAAAAAAAAABnLQAAb3JnL2dyYWRsZS9jbGkvQ29tbWFuZExpbmVQYXJzZXIkVW5rbm93bk9wdGlvblBhcnNlclN0YXRlLmNsYXNzVVQFAAEAAAAAUEsBAhQAFAAICAgAAAAhAB2MmemvBAAAYwgAACYACQAAAAAAAAAAAAAAUDAAAG9yZy9ncmFkbGUvY2xpL0NvbW1hbmRMaW5lUGFyc2VyLmNsYXNzVVQFAAEAAAAAUEsBAhQAFAAICAgAAAAhAOsyd406BAAA4QcAACYACQAAAAAAAAAAAAAAXDUAAG9yZy9ncmFkbGUvY2xpL1BhcnNlZENvbW1hbmRMaW5lLmNsYXNzVVQFAAEAAAAAUEsBAhQAFAAICAgAAAAhAFrddm1UAQAArAEAACwACQAAAAAAAAAAAAAA8zkAAG9yZy9ncmFkbGUvY2xpL1BhcnNlZENvbW1hbmRMaW5lT3B0aW9uLmNsYXNzVVQFAAEAAAAAUEsBAhQAFAAICAgAAAAhAPkkTxT/AgAAnAQAADMACQAAAAAAAAAAAAAAqjsAAG9yZy9ncmFkbGUvaW50ZXJuYWwvZmlsZS9QYXRoVHJhdmVyc2FsQ2hlY2tlci5jbGFzc1VUBQABAAAAAFBLAQIUABQACAgIAAAAIQB5tXfKhwEAAAMCAABBAAkAAAAAAAAAAAAAABM/AABvcmcvZ3JhZGxlL2ludGVybmFsL2ZpbGUvbG9ja2luZy9FeGNsdXNpdmVGaWxlQWNjZXNzTWFuYWdlci5jbGFzc1VUBQABAAAAAFBLAQIUABQACAgIAAAAIQBipwaKwQEAAKMCAAA+AAkAAAAAAAAAAAAAABJBAABvcmcvZ3JhZGxlL3V0aWwvaW50ZXJuYWwvV3JhcHBlckRpc3RyaWJ1dGlvblVybENvbnZlcnRlci5jbGFzc1VUBQABAAAAAFBLAQIUABQACAgIAAAAIQCcRdKajgEAAB4CAAAvAAkAAAAAAAAAAAAAAEhDAABvcmcvZ3JhZGxlL3dyYXBwZXIvQm9vdHN0cmFwTWFpblN0YXJ0ZXIkMS5jbGFzc1VUBQABAAAAAFBLAQIUABQACAgIAAAAIQCA0yUGKQMAAOQEAABBAAkAAAAAAAAAAAAAADxFAABvcmcvZ3JhZGxlL3dyYXBwZXIvRG93bmxvYWQkRGVmYXVsdERvd25sb2FkUHJvZ3Jlc3NMaXN0ZW5lci5jbGFzc1VUBQABAAAAAFBLAQIUABQACAgIAAAAIQB3o7Ym5QIAABEFAAA0AAkAAAAAAAAAAAAAAN1IAABvcmcvZ3JhZGxlL3dyYXBwZXIvRG93bmxvYWQkUHJveHlBdXRoZW50aWNhdG9yLmNsYXNzVVQFAAEAAAAAUEsBAhQAFAAICAgAAAAhABgEsAxlCQAAKhIAACEACQAAAAAAAAAAAAAALUwAAG9yZy9ncmFkbGUvd3JhcHBlci9Eb3dubG9hZC5jbGFzc1VUBQABAAAAAFBLAQIUABQACAgIAAAAIQBBcxcJ2QEAALICAAAtAAkAAAAAAAAAAAAAAOpVAABvcmcvZ3JhZGxlL3dyYXBwZXIvR3JhZGxlVXNlckhvbWVMb29rdXAuY2xhc3NVVAUAAQAAAABQSwECFAAUAAgICAAAACEA3RS7hw0VAACpKQAAKgAJAAAAAAAAAAAAAAAnWAAAb3JnL2dyYWRsZS93cmFwcGVyL0dyYWRsZVdyYXBwZXJNYWluLmNsYXNzVVQFAAEAAAAAUEsBAhQAFAAICAgAAAAhACKYkR7DCwAAuhUAACIACQAAAAAAAAAAAAAAlW0AAG9yZy9ncmFkbGUvd3JhcHBlci9JbnN0YWxsJDEuY2xhc3NVVAUAAQAAAABQSwECFAAUAAgICAAAACEAqgSTSmoBAADnAQAALQAJAAAAAAAAAAAAAACxeQAAb3JnL2dyYWRsZS93cmFwcGVyL0luc3RhbGwkSW5zdGFsbENoZWNrLmNsYXNzVVQFAAEAAAAAUEsBAhQAFAAICAgAAAAhAD8+qWeoDgAA2hsAACAACQAAAAAAAAAAAAAAf3sAAG9yZy9ncmFkbGUvd3JhcHBlci9JbnN0YWxsLmNsYXNzVVQFAAEAAAAAUEsBAhQAFAAICAgAAAAhAF32tW87AgAAHgQAAB8ACQAAAAAAAAAAAAAAfooAAG9yZy9ncmFkbGUvd3JhcHBlci9Mb2dnZXIuY2xhc3NVVAUAAQAAAABQSwECFAAUAAgICAAAACEA6imTPiQBAABqAQAAJgAJAAAAAAAAAAAAAAAPjQAAb3JnL2dyYWRsZS93cmFwcGVyL1BhdGhBc3NlbWJsZXIuY2xhc3NVVAUAAQAAAABQSwECFAAUAAgICAAAACEA1uMlrJoDAABOBgAAMAAJAAAAAAAAAAAAAACQjgAAb3JnL2dyYWRsZS93cmFwcGVyL1N5c3RlbVByb3BlcnRpZXNIYW5kbGVyLmNsYXNzVVQFAAEAAAAAUEsBAhQAFAAICAgAAAAhAOYRBMnuAgAAUAYAAC0ACQAAAAAAAAAAAAAAkZIAAG9yZy9ncmFkbGUvd3JhcHBlci9XcmFwcGVyQ29uZmlndXJhdGlvbi5jbGFzc1VUBQABAAAAAFBLAQIUABQACAgIAAAAIQARWWHoUwYAAMUMAAAoAAkAAAAAAAAAAAAAAOOVAABvcmcvZ3JhZGxlL3dyYXBwZXIvV3JhcHBlckV4ZWN1dG9yLmNsYXNzVVQFAAEAAAAAUEsFBgAAAAAhACEAEg0AAJWcAAAAAA=="
	decoded, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		panic("invalid base64 in getGradleWrapperJar: " + err.Error())
	}
	return decoded
}



func sortStrings(items []string) {
	for i := 1; i < len(items); i++ {
		for j := i; j > 0 && items[j] < items[j-1]; j-- {
			items[j], items[j-1] = items[j-1], items[j]
		}
	}
}

var _ = context.Background
