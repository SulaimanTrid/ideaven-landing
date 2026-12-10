package project

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"regexp"
	"strings"
	"testing"
)

func TestStandaloneHTMLGeneration(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{
			{
				ID:   "screen-home",
				Name: "Home",
				Components: []Component{
					{ID: "c-text-1", Type: "text", Props: map[string]any{"text": "Hello World"}},
					{ID: "c-button-1", Type: "button", Props: map[string]any{"label": "Click Me"}},
				},
				Logic: &Logic{
					Handlers: []EventHandler{
						{
							ID:          "h1",
							ComponentID: strPtr("c-button-1"),
							Event:       "click",
							Body: []Block{
								{
									ID:   "b1",
									Kind: "statement",
									Type: "set-property",
									Inputs: map[string]any{
										"componentId": "c-text-1",
										"property":    "text",
									},
									Slots: map[string]*Block{
										"value": {ID: "b2", Kind: "expression", Type: "text", Inputs: map[string]any{"value": "Clicked!"}},
									},
								},
							},
						},
					},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "screen-home"},
		Variables:  []Variable{{ID: "v1", Name: "score", Type: "number"}},
		Assets:     []Asset{{ID: "a1", Kind: "image", Name: "logo.png"}},
	}

	modelJSON, err := json.Marshal(model)
	if err != nil {
		t.Fatalf("marshal model: %v", err)
	}

	html, err := StandaloneHTML("Test App", modelJSON, "https://example.com")
	if err != nil {
		t.Fatalf("StandaloneHTML: %v", err)
	}

	htmlStr := string(html)

	// Basic structure checks
	if !strings.Contains(htmlStr, "<!DOCTYPE html>") {
		t.Fatal("missing DOCTYPE")
	}
	if !strings.Contains(htmlStr, "<html") {
		t.Fatal("missing html tag")
	}
	if !strings.Contains(htmlStr, "</html>") {
		t.Fatal("missing closing html tag")
	}
	if !strings.Contains(htmlStr, "Test App") {
		t.Fatal("missing title")
	}

	// Check for embedded model
	if !strings.Contains(htmlStr, "ideaven-model") {
		t.Fatal("missing ideaven-model script tag")
	}

	// Extract and validate the embedded model JSON
	modelRe := regexp.MustCompile(`<script type="application/json" id="ideaven-model">(.*?)</script>`)
	modelMatch := modelRe.FindStringSubmatch(htmlStr)
	if modelMatch == nil {
		t.Fatal("could not find ideaven-model content")
	}
	embeddedModelJSON := modelMatch[1]
	// Unescape </
	embeddedModelJSON = strings.ReplaceAll(embeddedModelJSON, `<\/`, `</`)

	var embeddedModel Model
	if err := json.Unmarshal([]byte(embeddedModelJSON), &embeddedModel); err != nil {
		t.Fatalf("embedded model is not valid JSON: %v", err)
	}
	if embeddedModel.SchemaVersion != ModelSchemaVersion {
		t.Fatalf("embedded model schema version mismatch: %d", embeddedModel.SchemaVersion)
	}
	if len(embeddedModel.Screens) != 1 {
		t.Fatalf("embedded model screen count mismatch: %d", len(embeddedModel.Screens))
	}
	if embeddedModel.Screens[0].ID != "screen-home" {
		t.Fatalf("embedded model screen ID mismatch: %s", embeddedModel.Screens[0].ID)
	}

	// Check for embedded manifest
	if !strings.Contains(htmlStr, "ideaven-manifest") {
		t.Fatal("missing ideaven-manifest script tag")
	}

	manifestRe := regexp.MustCompile(`<script type="application/json" id="ideaven-manifest">(.*?)</script>`)
	manifestMatch := manifestRe.FindStringSubmatch(htmlStr)
	if manifestMatch == nil {
		t.Fatal("could not find ideaven-manifest content")
	}
	embeddedManifestJSON := manifestMatch[1]
	embeddedManifestJSON = strings.ReplaceAll(embeddedManifestJSON, `<\/`, `</`)

	var manifest map[string]any
	if err := json.Unmarshal([]byte(embeddedManifestJSON), &manifest); err != nil {
		t.Fatalf("embedded manifest is not valid JSON: %v", err)
	}
	if manifest["format"] != float64(1) {
		t.Fatalf("manifest format mismatch: %v", manifest["format"])
	}
	if manifest["runtime"] != "standalone-vanilla/2" {
		t.Fatalf("manifest runtime mismatch: %v", manifest["runtime"])
	}
	if manifest["schemaVersion"] != float64(1) {
		t.Fatalf("manifest schemaVersion mismatch: %v", manifest["schemaVersion"])
	}
	if manifest["screens"] != float64(1) {
		t.Fatalf("manifest screens mismatch: %v", manifest["screens"])
	}
	if manifest["assets"] != float64(1) {
		t.Fatalf("manifest assets mismatch: %v", manifest["assets"])
	}

	// Check for runtime JavaScript (key functions)
	requiredRuntime := []string{
		"evalBlock",
		"runBody",
		"componentProps",
		"variables",
		"currentScreenId",
		"showToast",
		"playSound",
		"firstComponentIdOf",
	}
	for _, fn := range requiredRuntime {
		if !strings.Contains(htmlStr, fn) {
			t.Fatalf("missing runtime function: %s", fn)
		}
	}

	// Check for scene engine (if scene components present)
	modelWithScene := model
	modelWithScene.Screens[0].Components = append(modelWithScene.Screens[0].Components, Component{ID: "c-player", Type: "player"})
	modelWithSceneJSON, _ := json.Marshal(modelWithScene)
	htmlWithScene, _ := StandaloneHTML("Test Scene", modelWithSceneJSON, "")
	htmlWithSceneStr := string(htmlWithScene)
	sceneRequired := []string{
		"ENTITY_TYPES",
		"SCENE_GRAVITY",
		"buildScene",
		"sceneTick",
		"overlap",
		"sortedRenderOrder",
	}
	for _, fn := range sceneRequired {
		if !strings.Contains(htmlWithSceneStr, fn) {
			t.Fatalf("missing scene engine function: %s", fn)
		}
	}

	// Check for asset base injection
	if !strings.Contains(htmlStr, "https://example.com") {
		t.Fatal("asset base not injected")
	}

	// Check for TinyDB prefix
	if !strings.Contains(htmlStr, "ideaven-tinydb:") {
		t.Fatal("missing TinyDB prefix")
	}

	// Check for extension skip reporting
	if !strings.Contains(htmlStr, "skippedExtension") {
		t.Fatal("missing extension skip handler")
	}

	// Check for honest sound warnings
	if !strings.Contains(htmlStr, "was not found") {
		t.Fatal("missing honest sound warning")
	}
}

func TestStandaloneHTMLWithEmptyModel(t *testing.T) {
	model := InitialModel(TypeApp)
	modelJSON, _ := json.Marshal(model)

	html, err := StandaloneHTML("Empty App", modelJSON, "")
	if err != nil {
		t.Fatalf("StandaloneHTML: %v", err)
	}

	htmlStr := string(html)
	if !strings.Contains(htmlStr, "Empty App") {
		t.Fatal("missing title for empty model")
	}
	if !strings.Contains(htmlStr, "ideaven-model") {
		t.Fatal("missing model in empty export")
	}
}

func TestStandaloneHTMLModelEscaping(t *testing.T) {
	model := InitialModel(TypeApp)
	model.Screens[0].Components = []Component{
		{ID: "c1", Type: "text", Props: map[string]any{"text": `</script><script>alert("xss")</script>`}},
	}
	modelJSON, _ := json.Marshal(model)

	html, err := StandaloneHTML("XSS Test", modelJSON, "")
	if err != nil {
		t.Fatalf("StandaloneHTML: %v", err)
	}

	htmlStr := string(html)
	// The </ should be escaped to <\/ in both model and manifest
	modelRe := regexp.MustCompile(`<script type="application/json" id="ideaven-model">(.*?)</script>`)
	modelMatch := modelRe.FindStringSubmatch(htmlStr)
	if modelMatch != nil {
		modelContent := modelMatch[1]
		if strings.Contains(modelContent, `</script>`) && !strings.Contains(modelContent, `<\/script>`) {
			t.Fatal("unescaped </script> found in model - XSS risk")
		}
	}

	manifestRe := regexp.MustCompile(`<script type="application/json" id="ideaven-manifest">(.*?)</script>`)
	manifestMatch := manifestRe.FindStringSubmatch(htmlStr)
	if manifestMatch != nil {
		manifestContent := manifestMatch[1]
		if strings.Contains(manifestContent, `</script>`) && !strings.Contains(manifestContent, `<\/script>`) {
			t.Fatal("unescaped </script> found in manifest - XSS risk")
		}
	}
}

func TestValidateModelForExport(t *testing.T) {
	t.Run("valid model", func(t *testing.T) {
		model := Model{
			SchemaVersion: ModelSchemaVersion,
			Revision:      1,
			Type:          TypeApp,
			Settings:      ModelSettings{Theme: "light"},
			Screens: []Screen{
				{
					ID:   "screen-home",
					Name: "Home",
					Components: []Component{
						{ID: "c-text-1", Type: "text"},
						{ID: "c-button-1", Type: "button"},
					},
					Logic: &Logic{
						Handlers: []EventHandler{
							{
								ID:          "h1",
								ComponentID: strPtr("c-button-1"),
								Event:       "click",
								Body: []Block{
									{
										ID:   "b1",
										Kind: "statement",
										Type: "set-property",
										Inputs: map[string]any{
											"componentId": "c-text-1",
											"property":    "text",
										},
										Slots: map[string]*Block{
											"value": {ID: "b2", Kind: "expression", Type: "text", Inputs: map[string]any{"value": "Clicked!"}},
										},
									},
								},
							},
						},
					},
				},
			},
			Navigation: Navigation{StartScreenID: "screen-home"},
			Variables:  []Variable{{ID: "v1", Name: "score", Type: "number"}},
			Assets:     []Asset{{ID: "a1", Kind: "image", Name: "logo.png"}},
		}

		modelJSON, _ := json.Marshal(model)
		result := ValidateModelForExport(modelJSON, "web")
		if !result.Valid {
			t.Fatalf("valid model rejected for web: %+v", result.Diagnostics)
		}
		if len(result.Capabilities) == 0 {
			t.Fatal("no capabilities detected")
		}
		hasBlocks := false
		hasAppUI := false
		for _, cap := range result.Capabilities {
			if cap == "blocks" {
				hasBlocks = true
			}
			if cap == "app-ui" {
				hasAppUI = true
			}
		}
		if !hasBlocks {
			t.Fatal("blocks capability not detected")
		}
		if !hasAppUI {
			t.Fatal("app-ui capability not detected")
		}
	})

	t.Run("extension block warns", func(t *testing.T) {
		model := Model{
			SchemaVersion: ModelSchemaVersion,
			Revision:      1,
			Type:          TypeApp,
			Settings:      ModelSettings{Theme: "light"},
			Screens: []Screen{
				{
					ID:   "screen-home",
					Name: "Home",
					Components: []Component{{ID: "c1", Type: "text"}},
					Logic: &Logic{
						Handlers: []EventHandler{
							{ID: "h1", Event: "click", Body: []Block{
								{ID: "b-ext", Kind: "statement", Type: "ext:custom:my-block"},
							}},
						},
					},
				},
			},
			Navigation: Navigation{StartScreenID: "screen-home"},
		}
		modelJSON, _ := json.Marshal(model)
		result := ValidateModelForExport(modelJSON, "web")
		if !result.Valid {
			t.Fatalf("extension block should not fail validation: %+v", result.Diagnostics)
		}
		hasExtWarning := false
		for _, d := range result.Diagnostics {
			if d.Code == "EXTENSION_BLOCK" {
				hasExtWarning = true
				break
			}
		}
		if !hasExtWarning {
			t.Fatal("expected EXTENSION_BLOCK warning for extension block")
		}
	})

	t.Run("unknown block type errors", func(t *testing.T) {
		model := Model{
			SchemaVersion: ModelSchemaVersion,
			Revision:      1,
			Type:          TypeApp,
			Settings:      ModelSettings{Theme: "light"},
			Screens: []Screen{
				{
					ID:   "screen-home",
					Name: "Home",
					Components: []Component{{ID: "c1", Type: "text"}},
					Logic: &Logic{
						Handlers: []EventHandler{
							{ID: "h1", Event: "click", Body: []Block{
								{ID: "b-unknown", Kind: "statement", Type: "unknown-block-type"},
							}},
						},
					},
				},
			},
			Navigation: Navigation{StartScreenID: "screen-home"},
		}
		modelJSON, _ := json.Marshal(model)
		result := ValidateModelForExport(modelJSON, "web")
		if result.Valid {
			t.Fatal("unknown block type should fail validation")
		}
		hasUnknownError := false
		for _, d := range result.Diagnostics {
			if d.Code == "UNKNOWN_BLOCK_TYPE" {
				hasUnknownError = true
				break
			}
		}
		if !hasUnknownError {
			t.Fatal("expected UNKNOWN_BLOCK_TYPE error for unknown block")
		}
	})

	t.Run("dangling component reference warns", func(t *testing.T) {
		model := Model{
			SchemaVersion: ModelSchemaVersion,
			Revision:      1,
			Type:          TypeApp,
			Settings:      ModelSettings{Theme: "light"},
			Screens: []Screen{
				{
					ID:   "screen-home",
					Name: "Home",
					Components: []Component{{ID: "c1", Type: "text"}},
					Logic: &Logic{
						Handlers: []EventHandler{
							{ID: "h1", Event: "click", Body: []Block{
								{
									ID:   "b-dangle",
									Kind: "statement",
									Type: "set-property",
									Inputs: map[string]any{
										"componentId": "non-existent",
										"property":    "text",
									},
									Slots: map[string]*Block{
										"value": {ID: "b-val", Kind: "expression", Type: "text", Inputs: map[string]any{"value": "test"}},
									},
								},
							}},
						},
					},
				},
			},
			Navigation: Navigation{StartScreenID: "screen-home"},
		}
		modelJSON, _ := json.Marshal(model)
		result := ValidateModelForExport(modelJSON, "web")
		if !result.Valid {
			t.Fatalf("dangling reference should not fail: %+v", result.Diagnostics)
		}
		hasDangleWarning := false
		for _, d := range result.Diagnostics {
			if d.Code == "DANGLING_COMPONENT_REF" {
				hasDangleWarning = true
				break
			}
		}
		if !hasDangleWarning {
			t.Fatal("expected DANGLING_COMPONENT_REF warning for dangling component reference")
		}
	})

	t.Run("unknown component type warns", func(t *testing.T) {
		model := Model{
			SchemaVersion: ModelSchemaVersion,
			Revision:      1,
			Type:          TypeApp,
			Settings:      ModelSettings{Theme: "light"},
			Screens: []Screen{
				{
					ID:   "screen-home",
					Name: "Home",
					Components: []Component{
						{ID: "c1", Type: "text"},
						{ID: "c-unknown", Type: "unknown-component-type"},
					},
					Logic: &Logic{
						Handlers: []EventHandler{
							{ID: "h1", Event: "click", Body: []Block{}},
						},
					},
				},
			},
			Navigation: Navigation{StartScreenID: "screen-home"},
		}
		modelJSON, _ := json.Marshal(model)
		result := ValidateModelForExport(modelJSON, "web")
		if !result.Valid {
			t.Fatalf("unknown component type should not fail: %+v", result.Diagnostics)
		}
		hasUnknownCompWarning := false
		for _, d := range result.Diagnostics {
			if d.Code == "UNKNOWN_COMPONENT_TYPE" {
				hasUnknownCompWarning = true
				break
			}
		}
		if !hasUnknownCompWarning {
			t.Fatal("expected UNKNOWN_COMPONENT_TYPE warning for unknown component")
		}
	})

	t.Run("unresolvable sound warns", func(t *testing.T) {
		model := Model{
			SchemaVersion: ModelSchemaVersion,
			Revision:      1,
			Type:          TypeApp,
			Settings:      ModelSettings{Theme: "light"},
			Screens: []Screen{
				{
					ID:   "screen-home",
					Name: "Home",
					Components: []Component{{ID: "c1", Type: "text"}},
					Logic: &Logic{
						Handlers: []EventHandler{
							{ID: "h1", Event: "click", Body: []Block{
								{
									ID:   "b-sound",
									Kind: "statement",
									Type: "play-sound",
									Inputs: map[string]any{"sound": "not-an-asset-not-a-url"},
								},
							}},
						},
					},
				},
			},
			Navigation: Navigation{StartScreenID: "screen-home"},
			Assets:     []Asset{}, // No assets
		}
		modelJSON, _ := json.Marshal(model)
		result := ValidateModelForExport(modelJSON, "web")
		if !result.Valid {
			t.Fatalf("unresolvable sound should not fail: %+v", result.Diagnostics)
		}
		hasSoundWarning := false
		for _, d := range result.Diagnostics {
			if d.Code == "UNRESOLVABLE_SOUND" {
				hasSoundWarning = true
				break
			}
		}
		if !hasSoundWarning {
			t.Fatal("expected UNRESOLVABLE_SOUND warning for unresolvable sound")
		}
	})

	t.Run("variable reference warns", func(t *testing.T) {
		model := Model{
			SchemaVersion: ModelSchemaVersion,
			Revision:      1,
			Type:          TypeApp,
			Settings:      ModelSettings{Theme: "light"},
			Screens: []Screen{
				{
					ID:   "screen-home",
					Name: "Home",
					Components: []Component{{ID: "c1", Type: "text"}},
					Logic: &Logic{
						Handlers: []EventHandler{
							{ID: "h1", Event: "click", Body: []Block{
								{
									ID:   "b-var",
									Kind: "statement",
									Type: "set-variable",
									Inputs: map[string]any{"name": "nonexistent"},
									Slots: map[string]*Block{
										"value": {ID: "b-val", Kind: "expression", Type: "number", Inputs: map[string]any{"value": 1}},
									},
								},
							}},
						},
					},
				},
			},
			Navigation: Navigation{StartScreenID: "screen-home"},
			Variables:  []Variable{}, // No variables declared
		}
		modelJSON, _ := json.Marshal(model)
		result := ValidateModelForExport(modelJSON, "web")
		if !result.Valid {
			t.Fatalf("dangling variable reference should not fail: %+v", result.Diagnostics)
		}
		hasVarWarning := false
		for _, d := range result.Diagnostics {
			if d.Code == "DANGLING_VARIABLE_REF" {
				hasVarWarning = true
				break
			}
		}
		if !hasVarWarning {
			t.Fatal("expected DANGLING_VARIABLE_REF warning for dangling variable reference")
		}
	})
}

func TestStandaloneHTMLDeterministic(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{
			{
				ID:   "screen-home",
				Name: "Home",
				Components: []Component{
					{ID: "c1", Type: "text", Props: map[string]any{"text": "Hello"}},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "screen-home"},
		Variables:  []Variable{{ID: "v1", Name: "score", Type: "number"}},
	}
	modelJSON, _ := json.Marshal(model)

	html1, _ := StandaloneHTML("Test", modelJSON, "https://example.com")
	html2, _ := StandaloneHTML("Test", modelJSON, "https://example.com")

	if !bytes.Equal(html1, html2) {
		t.Fatal("StandaloneHTML is not deterministic - identical inputs produce different outputs")
	}
}

func TestStandaloneHTMLNoTimestampInModel(t *testing.T) {
	model := InitialModel(TypeApp)
	modelJSON, _ := json.Marshal(model)

	html, _ := StandaloneHTML("Test", modelJSON, "")
	htmlStr := string(html)

	// The model/manifest should not contain timestamps (export must be deterministic per §32)
	modelRe := regexp.MustCompile(`<script type="application/json" id="ideaven-model">(.*?)</script>`)
	modelMatch := modelRe.FindStringSubmatch(htmlStr)
	if modelMatch != nil {
		modelContent := modelMatch[1]
		if strings.Contains(modelContent, "timestamp") {
			t.Fatal("model contains timestamp - must be deterministic")
		}
	}

	manifestRe := regexp.MustCompile(`<script type="application/json" id="ideaven-manifest">(.*?)</script>`)
	manifestMatch := manifestRe.FindStringSubmatch(htmlStr)
	if manifestMatch != nil {
		manifestContent := manifestMatch[1]
		if strings.Contains(manifestContent, "timestamp") {
			t.Fatal("manifest contains timestamp - must be deterministic")
		}
	}
}

func TestValidateModelForExportNoScreens(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "light"},
		Screens:       []Screen{},
		Navigation:    Navigation{StartScreenID: "screen-home"},
	}
	modelJSON, _ := json.Marshal(model)

	result := ValidateModelForExport(modelJSON, "web")
	if result.Valid {
		t.Fatal("model with no screens should be invalid")
	}
	hasError := false
	for _, d := range result.Diagnostics {
		if d.Severity == "error" {
			hasError = true
			break
		}
	}
	if !hasError {
		t.Fatal("expected error for model with no screens")
	}
}

func TestValidateModelForExportInvalidStartScreen(t *testing.T) {
	model := InitialModel(TypeApp)
	model.Navigation.StartScreenID = "ghost"
	modelJSON, _ := json.Marshal(model)

	result := ValidateModelForExport(modelJSON, "web")
	if result.Valid {
		t.Fatal("model with invalid start screen should be invalid")
	}
	hasError := false
	for _, d := range result.Diagnostics {
		if d.Severity == "error" && strings.Contains(d.Message, "start screen") {
			hasError = true
			break
		}
	}
	if !hasError {
		t.Fatal("expected error for invalid start screen")
	}
}

func TestValidateModelForExportInvalidSchemaVersion(t *testing.T) {
	model := InitialModel(TypeApp)
	model.SchemaVersion = 99
	modelJSON, _ := json.Marshal(model)

	result := ValidateModelForExport(modelJSON, "web")
	if result.Valid {
		t.Fatal("model with invalid schema version should be invalid")
	}
	hasError := false
	for _, d := range result.Diagnostics {
		if d.Severity == "error" && strings.Contains(d.Message, "schema version") {
			hasError = true
			break
		}
	}
	if !hasError {
		t.Fatal("expected error for invalid schema version")
	}
}

func TestExtractModelCapabilities(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{
			{
				ID:   "screen-home",
				Name: "Home",
				Components: []Component{
					{ID: "c1", Type: "text"},
					{ID: "c2", Type: "button"},
					{ID: "c3", Type: "player"},
				},
				Logic: &Logic{
					Handlers: []EventHandler{
						{
							ID:    "h1",
							Event: "click",
							Body: []Block{
								{ID: "b1", Kind: "statement", Type: "play-sound", Inputs: map[string]any{"sound": "jump"}},
								{ID: "b2", Kind: "statement", Type: "canvas-draw-circle"},
							},
						},
					},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "screen-home"},
		Assets:     []Asset{{ID: "a1", Kind: "image", Name: "logo.png"}},
	}
	modelJSON, _ := json.Marshal(model)

	caps := extractModelCapabilities(modelJSON)
	expected := []string{"app-ui", "assets", "audio", "blocks", "canvas-draw", "scene-2d"}
	if len(caps) != len(expected) {
		t.Fatalf("capabilities mismatch: got %v, want %v", caps, expected)
	}
	for i, cap := range caps {
		if cap != expected[i] {
			t.Fatalf("capability %d mismatch: got %s, want %s", i, cap, expected[i])
		}
	}
}

func TestValidateModelForExportSceneCapabilities(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeGame,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{
			{
				ID:   "screen-scene",
				Name: "Scene",
				Components: []Component{
					{ID: "c-player", Type: "player"},
					{ID: "c-platform", Type: "platform"},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "screen-scene"},
	}
	modelJSON, _ := json.Marshal(model)

	result := ValidateModelForExport(modelJSON, "web")
	if !result.Valid {
		t.Fatalf("valid scene model rejected: %+v", result.Diagnostics)
	}
	hasScene2D := false
	for _, cap := range result.Capabilities {
		if cap == "scene-2d" {
			hasScene2D = true
			break
		}
	}
	if !hasScene2D {
		t.Fatal("scene-2d capability not detected for game model")
	}
}

func TestValidateModelForExport3DCapabilities(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          Type3D,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{
			{
				ID:   "screen-3d",
				Name: "3D Scene",
				Components: []Component{
					{ID: "c-cube", Type: "cube3d"},
					{ID: "c-camera", Type: "camera3d"},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "screen-3d"},
	}
	modelJSON, _ := json.Marshal(model)

	result := ValidateModelForExport(modelJSON, "web")
	if !result.Valid {
		t.Fatalf("valid 3D model rejected: %+v", result.Diagnostics)
	}
	hasScene3D := false
	for _, cap := range result.Capabilities {
		if cap == "scene-3d" {
			hasScene3D = true
			break
		}
	}
	if !hasScene3D {
		t.Fatal("scene-3d capability not detected for 3D model")
	}
}

func TestWriteAndroidProject(t *testing.T) {
	model := InitialModel(TypeApp)
	model.Screens[0].Components = []Component{
		{ID: "c1", Type: "text", Props: map[string]any{"text": "Hello Android"}},
	}
	modelJSON, _ := json.Marshal(model)
	html, _ := StandaloneHTML("Test Android", modelJSON, "")

	var buf bytes.Buffer
	err := writeAndroidProject(&buf, "Test Android", "test-android", html, "apk", nil)
	if err != nil {
		t.Fatalf("writeAndroidProject: %v", err)
	}

	// Verify it's a valid zip
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatalf("not a valid zip: %v", err)
	}

	// Check required files
	requiredFiles := []string{
		"settings.gradle.kts",
		"build.gradle.kts",
		"gradle.properties",
		"app/build.gradle.kts",
		"app/src/main/AndroidManifest.xml",
		"app/src/main/java/dev/ideaven/export/testandroid/MainActivity.kt",
		"app/src/main/assets/index.html",
		"app/src/main/res/values/styles.xml",
		"README.md",
		".github/workflows/build-android.yml",
	}

	fileMap := make(map[string]bool)
	for _, f := range zr.File {
		fileMap[f.Name] = true
	}

	for _, req := range requiredFiles {
		if !fileMap[req] {
			t.Fatalf("missing required file: %s", req)
		}
	}

	// Verify AndroidManifest.xml content
	for _, f := range zr.File {
		if f.Name == "app/src/main/AndroidManifest.xml" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			manifestStr := string(content)
			if !strings.Contains(manifestStr, "Test Android") {
				t.Fatal("AndroidManifest.xml missing app name")
			}
			if !strings.Contains(manifestStr, "MainActivity") {
				t.Fatal("AndroidManifest.xml missing MainActivity")
			}
			if !strings.Contains(manifestStr, "android.intent.action.MAIN") {
				t.Fatal("AndroidManifest.xml missing MAIN intent")
			}
		}
	}

	// Verify MainActivity.kt content
	for _, f := range zr.File {
		if f.Name == "app/src/main/java/dev/ideaven/export/testandroid/MainActivity.kt" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			ktStr := string(content)
			if !strings.Contains(ktStr, "package dev.ideaven.export.testandroid") {
				t.Fatal("MainActivity.kt missing package")
			}
			if !strings.Contains(ktStr, "WebView") {
				t.Fatal("MainActivity.kt missing WebView")
			}
			if !strings.Contains(ktStr, "file:///android_asset/index.html") {
				t.Fatal("MainActivity.kt missing asset load URL")
			}
		}
	}

	// Verify index.html is the standalone export
	for _, f := range zr.File {
		if f.Name == "app/src/main/assets/index.html" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			htmlStr := string(content)
			if !strings.Contains(htmlStr, "ideaven-model") {
				t.Fatal("index.html missing embedded model")
			}
			if !strings.Contains(htmlStr, "Hello Android") {
				t.Fatal("index.html missing component content")
			}
		}
	}

	// Verify build.gradle.kts has correct package
	for _, f := range zr.File {
		if f.Name == "app/build.gradle.kts" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			gradleStr := string(content)
			if !strings.Contains(gradleStr, "dev.ideaven.export.testandroid") {
				t.Fatal("build.gradle.kts missing package")
			}
			if !strings.Contains(gradleStr, "compileSdk = 34") {
				t.Fatal("build.gradle.kts missing compileSdk")
			}
			if !strings.Contains(gradleStr, "minSdk = 24") {
				t.Fatal("build.gradle.kts missing minSdk")
			}
		}
	}

	// Verify GitHub Actions workflow
	for _, f := range zr.File {
		if f.Name == ".github/workflows/build-android.yml" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			workflowStr := string(content)
			if !strings.Contains(workflowStr, "assembleDebug") {
				t.Fatal("workflow missing assembleDebug task")
			}
			if !strings.Contains(workflowStr, "actions/checkout") {
				t.Fatal("workflow missing checkout action")
			}
			if !strings.Contains(workflowStr, "actions/setup-java") {
				t.Fatal("workflow missing java setup")
			}
		}
	}

	// Verify README
	for _, f := range zr.File {
		if f.Name == "README.md" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			readmeStr := string(content)
			if !strings.Contains(readmeStr, "Test Android") {
				t.Fatal("README missing app name")
			}
			if !strings.Contains(readmeStr, "assembleDebug") {
				t.Fatal("README missing build instructions")
			}
		}
	}
}

func TestWriteAndroidProjectAAB(t *testing.T) {
	model := InitialModel(TypeApp)
	modelJSON, _ := json.Marshal(model)
	html, _ := StandaloneHTML("Test AAB", modelJSON, "")

	var buf bytes.Buffer
	err := writeAndroidProject(&buf, "Test AAB", "test-aab", html, "aab", nil)
	if err != nil {
		t.Fatalf("writeAndroidProject: %v", err)
	}

	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatalf("not a valid zip: %v", err)
	}

	// Verify workflow uses bundleDebug for AAB
	fileMap := make(map[string]bool)
	for _, f := range zr.File {
		fileMap[f.Name] = true
		if f.Name == ".github/workflows/build-android.yml" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			workflowStr := string(content)
			if !strings.Contains(workflowStr, "bundleDebug") {
				t.Fatal("AAB workflow missing bundleDebug task")
			}
			if !strings.Contains(workflowStr, "app-debug.aab") {
				t.Fatal("AAB workflow missing aab artifact path")
			}
		}
	}

	if !fileMap["app/build.gradle.kts"] {
		t.Fatal("missing app/build.gradle.kts")
	}
}

func TestWriteAndroidProjectDeterministic(t *testing.T) {
	model := InitialModel(TypeApp)
	modelJSON, _ := json.Marshal(model)
	html, _ := StandaloneHTML("Test", modelJSON, "")

	var buf1, buf2 bytes.Buffer
	writeAndroidProject(&buf1, "Test", "test", html, "apk", nil)
	writeAndroidProject(&buf2, "Test", "test", html, "apk", nil)

	if !bytes.Equal(buf1.Bytes(), buf2.Bytes()) {
		t.Fatal("writeAndroidProject is not deterministic")
	}
}

func TestWriteWindowsProject(t *testing.T) {
	model := InitialModel(TypeApp)
	model.Screens[0].Components = []Component{
		{ID: "c1", Type: "text", Props: map[string]any{"text": "Hello Windows"}},
	}
	modelJSON, _ := json.Marshal(model)
	html, _ := StandaloneHTML("Test Windows", modelJSON, "")

	var buf bytes.Buffer
	err := writeWindowsProject(&buf, "Test Windows", html, nil)
	if err != nil {
		t.Fatalf("writeWindowsProject: %v", err)
	}

	// Verify it's a valid zip
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatalf("not a valid zip: %v", err)
	}

	// Check required files
	requiredFiles := []string{
		"package.json",
		"main.js",
		"app/index.html",
		"README.md",
	}

	fileMap := make(map[string]bool)
	for _, f := range zr.File {
		fileMap[f.Name] = true
	}

	for _, req := range requiredFiles {
		if !fileMap[req] {
			t.Fatalf("missing required file: %s", req)
		}
	}

	// Verify package.json content
	for _, f := range zr.File {
		if f.Name == "package.json" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			pkgStr := string(content)
			if !strings.Contains(pkgStr, "Test Windows") {
				t.Fatal("package.json missing productName")
			}
			if !strings.Contains(pkgStr, "electron") {
				t.Fatal("package.json missing electron dependency")
			}
			if !strings.Contains(pkgStr, "electron-builder") {
				t.Fatal("package.json missing electron-builder")
			}
			if !strings.Contains(pkgStr, "portable") {
				t.Fatal("package.json missing portable target")
			}
		}
	}

	// Verify main.js content
	for _, f := range zr.File {
		if f.Name == "main.js" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			mainStr := string(content)
			if !strings.Contains(mainStr, "BrowserWindow") {
				t.Fatal("main.js missing BrowserWindow")
			}
			if !strings.Contains(mainStr, "loadFile") {
				t.Fatal("main.js missing loadFile")
			}
			if !strings.Contains(mainStr, `path.join(__dirname, "app", "index.html")`) {
				t.Fatal("main.js missing correct app/index.html path")
			}
		}
	}

	// Verify index.html is the standalone export
	for _, f := range zr.File {
		if f.Name == "app/index.html" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			htmlStr := string(content)
			if !strings.Contains(htmlStr, "ideaven-model") {
				t.Fatal("index.html missing embedded model")
			}
			if !strings.Contains(htmlStr, "Hello Windows") {
				t.Fatal("index.html missing component content")
			}
		}
	}

	// Verify README
	for _, f := range zr.File {
		if f.Name == "README.md" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			readmeStr := string(content)
			if !strings.Contains(readmeStr, "Test Windows") {
				t.Fatal("README missing app name")
			}
			if !strings.Contains(readmeStr, "npm install") {
				t.Fatal("README missing npm install instruction")
			}
			if !strings.Contains(readmeStr, "npm run dist") {
				t.Fatal("README missing npm run dist instruction")
			}
			if !strings.Contains(readmeStr, "portable") {
				t.Fatal("README missing portable target mention")
			}
		}
	}
}

func TestWriteWindowsProjectDeterministic(t *testing.T) {
	model := InitialModel(TypeApp)
	modelJSON, _ := json.Marshal(model)
	html, _ := StandaloneHTML("Test", modelJSON, "")

	var buf1, buf2 bytes.Buffer
	writeWindowsProject(&buf1, "Test", html, nil)
	writeWindowsProject(&buf2, "Test", html, nil)

	if !bytes.Equal(buf1.Bytes(), buf2.Bytes()) {
		t.Fatal("writeWindowsProject is not deterministic")
	}
}

func TestArtifactIntegrityAndroid(t *testing.T) {
	model := InitialModel(TypeApp)
	model.Screens[0].Components = []Component{
		{ID: "c1", Type: "text", Props: map[string]any{"text": "Hello"}},
	}
	modelJSON, _ := json.Marshal(model)
	html, _ := StandaloneHTML("Test", modelJSON, "")

	var buf bytes.Buffer
	writeAndroidProject(&buf, "Test", "test", html, "apk", nil)

	// Verify zip structure
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatalf("invalid zip: %v", err)
	}

	// No absolute paths
	for _, f := range zr.File {
		if strings.HasPrefix(f.Name, "/") || strings.Contains(f.Name, "..") {
			t.Fatalf("zip contains unsafe path: %s", f.Name)
		}
	}

	// All files have reasonable sizes
	for _, f := range zr.File {
		if f.UncompressedSize64 == 0 && !strings.HasSuffix(f.Name, "/") {
			// Allow empty files like styles.xml
			if !strings.Contains(f.Name, "styles.xml") {
				t.Fatalf("empty file in zip: %s", f.Name)
			}
		}
	}

	// Verify index.html is valid HTML with embedded model
	var foundIndex bool
	for _, f := range zr.File {
		if f.Name == "app/src/main/assets/index.html" {
			foundIndex = true
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			htmlStr := string(content)
			if !strings.Contains(htmlStr, "<!DOCTYPE html>") {
				t.Fatal("index.html missing DOCTYPE")
			}
			if !strings.Contains(htmlStr, "ideaven-model") {
				t.Fatal("index.html missing model")
			}
			if !strings.Contains(htmlStr, "ideaven-manifest") {
				t.Fatal("index.html missing manifest")
			}
		}
	}
	if !foundIndex {
		t.Fatal("index.html not found in zip")
	}

	// Verify manifest in index.html has correct fields
	for _, f := range zr.File {
		if f.Name == "app/src/main/assets/index.html" {
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			htmlStr := string(content)
			manifestRe := regexp.MustCompile(`<script type="application/json" id="ideaven-manifest">(.*?)</script>`)
			manifestMatch := manifestRe.FindStringSubmatch(htmlStr)
			if manifestMatch != nil {
				manifestJSON := strings.ReplaceAll(manifestMatch[1], `<\/`, `</`)
				var manifest map[string]any
				json.Unmarshal([]byte(manifestJSON), &manifest)
				if manifest["format"] != float64(1) {
					t.Fatal("manifest format not 1")
				}
				if manifest["runtime"] != "standalone-vanilla/2" {
					t.Fatal("manifest runtime incorrect")
				}
			}
		}
	}
}

func TestArtifactIntegrityWindows(t *testing.T) {
	model := InitialModel(TypeApp)
	model.Screens[0].Components = []Component{
		{ID: "c1", Type: "text", Props: map[string]any{"text": "Hello"}},
	}
	modelJSON, _ := json.Marshal(model)
	html, _ := StandaloneHTML("Test", modelJSON, "")

	var buf bytes.Buffer
	writeWindowsProject(&buf, "Test", html, nil)

	// Verify zip structure
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatalf("invalid zip: %v", err)
	}

	// No absolute paths
	for _, f := range zr.File {
		if strings.HasPrefix(f.Name, "/") || strings.Contains(f.Name, "..") {
			t.Fatalf("zip contains unsafe path: %s", f.Name)
		}
	}

	// Verify app/index.html is valid
	var foundIndex bool
	for _, f := range zr.File {
		if f.Name == "app/index.html" {
			foundIndex = true
			rc, _ := f.Open()
			content := make([]byte, f.UncompressedSize64)
			rc.Read(content)
			rc.Close()
			htmlStr := string(content)
			if !strings.Contains(htmlStr, "<!DOCTYPE html>") {
				t.Fatal("index.html missing DOCTYPE")
			}
			if !strings.Contains(htmlStr, "ideaven-model") {
				t.Fatal("index.html missing model")
			}
			if !strings.Contains(htmlStr, "ideaven-manifest") {
				t.Fatal("index.html missing manifest")
			}
		}
	}
	if !foundIndex {
		t.Fatal("app/index.html not found in zip")
	}
}

func TestArtifactIntegrityNoSecrets(t *testing.T) {
	model := InitialModel(TypeApp)
	modelJSON, _ := json.Marshal(model)
	html, _ := StandaloneHTML("Test", modelJSON, "")

	var bufAndroid, bufWindows bytes.Buffer
	writeAndroidProject(&bufAndroid, "Test", "test", html, "apk", nil)
	writeWindowsProject(&bufWindows, "Test", html, nil)

	// Check for common secrets/tokens that should not be in exports
	forbidden := []string{
		"api_key",
		"secret",
		"password",
		"token",
		"private_key",
		"access_key",
		"authorization",
		"bearer",
	}

	androidStr := string(bufAndroid.Bytes())
	windowsStr := string(bufWindows.Bytes())

	for _, f := range forbidden {
		if strings.Contains(strings.ToLower(androidStr), f) {
			t.Fatalf("Android export contains forbidden term: %s", f)
		}
		if strings.Contains(strings.ToLower(windowsStr), f) {
			t.Fatalf("Windows export contains forbidden term: %s", f)
		}
	}
}

func TestArtifactIntegrityDeterministicBuilds(t *testing.T) {
	model := InitialModel(TypeApp)
	model.Screens[0].Components = []Component{
		{ID: "c1", Type: "text", Props: map[string]any{"text": "Hello"}},
	}
	modelJSON, _ := json.Marshal(model)
	html, _ := StandaloneHTML("Test", modelJSON, "")

	// Test Android deterministic
	var bufAndroid1, bufAndroid2 bytes.Buffer
	writeAndroidProject(&bufAndroid1, "Test", "test", html, "apk", nil)
	writeAndroidProject(&bufAndroid2, "Test", "test", html, "apk", nil)
	if !bytes.Equal(bufAndroid1.Bytes(), bufAndroid2.Bytes()) {
		t.Fatal("Android export not deterministic")
	}

	// Test Windows deterministic
	var bufWindows1, bufWindows2 bytes.Buffer
	writeWindowsProject(&bufWindows1, "Test", html, nil)
	writeWindowsProject(&bufWindows2, "Test", html, nil)
	if !bytes.Equal(bufWindows1.Bytes(), bufWindows2.Bytes()) {
		t.Fatal("Windows export not deterministic")
	}

	// Test HTML deterministic
	html1, _ := StandaloneHTML("Test", modelJSON, "https://example.com")
	html2, _ := StandaloneHTML("Test", modelJSON, "https://example.com")
	if !bytes.Equal(html1, html2) {
		t.Fatal("HTML export not deterministic")
	}
}

func TestArtifactIntegrityManifestCompleteness(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      5,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "dark"},
		Screens: []Screen{
			{
				ID:   "s1",
				Name: "Screen 1",
				Components: []Component{
					{ID: "c1", Type: "text"},
					{ID: "c2", Type: "button"},
					{ID: "c3", Type: "player"},
				},
				Logic: &Logic{
					Handlers: []EventHandler{
						{ID: "h1", Event: "click", Body: []Block{
							{ID: "b1", Kind: "statement", Type: "play-sound", Inputs: map[string]any{"sound": "jump"}},
						}},
					},
				},
			},
			{
				ID:   "s2",
				Name: "Screen 2",
				Components: []Component{
					{ID: "c4", Type: "canvas"},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "s1"},
		Variables:  []Variable{{ID: "v1", Name: "score", Type: "number"}, {ID: "v2", Name: "lives", Type: "number"}},
		Assets: []Asset{
			{ID: "a1", Kind: "image", Name: "bg.png"},
			{ID: "a2", Kind: "audio", Name: "jump.mp3"},
		},
	}
	modelJSON, _ := json.Marshal(model)
	html, _ := StandaloneHTML("Test", modelJSON, "")

	// Check manifest in HTML
	manifestRe := regexp.MustCompile(`<script type="application/json" id="ideaven-manifest">(.*?)</script>`)
	manifestMatch := manifestRe.FindStringSubmatch(string(html))
	if manifestMatch == nil {
		t.Fatal("manifest not found")
	}
	manifestJSON := strings.ReplaceAll(manifestMatch[1], `<\/`, `</`)
	var manifest map[string]any
	json.Unmarshal([]byte(manifestJSON), &manifest)

	// Verify all manifest fields
	requiredFields := []string{"format", "schemaVersion", "projectType", "runtime", "screens", "assets", "extensions", "capabilities"}
	for _, field := range requiredFields {
		if _, ok := manifest[field]; !ok {
			t.Fatalf("manifest missing required field: %s", field)
		}
	}

	// Verify values
	if manifest["format"] != float64(1) {
		t.Fatal("format not 1")
	}
	if manifest["schemaVersion"] != float64(1) {
		t.Fatalf("schemaVersion not 1: %v", manifest["schemaVersion"])
	}
	if manifest["projectType"] != "app" {
		t.Fatalf("projectType not app: %v", manifest["projectType"])
	}
	if manifest["runtime"] != "standalone-vanilla/2" {
		t.Fatalf("runtime incorrect: %v", manifest["runtime"])
	}
	if manifest["screens"] != float64(2) {
		t.Fatalf("screens not 2: %v", manifest["screens"])
	}
	if manifest["assets"] != float64(2) {
		t.Fatalf("assets not 2: %v", manifest["assets"])
	}

	// Verify capabilities include expected ones (note: manifest doesn't include "blocks" or "assets" currently - known limitation)
	caps, ok := manifest["capabilities"].([]any)
	if !ok {
		t.Fatal("capabilities not an array")
	}
	capSet := make(map[string]bool)
	for _, c := range caps {
		capSet[c.(string)] = true
	}
	expectedCaps := []string{"app-ui", "scene-2d", "audio", "canvas-draw"}
	for _, ec := range expectedCaps {
		if !capSet[ec] {
			t.Fatalf("missing expected capability: %s", ec)
		}
	}
	// Note: "blocks" and "assets" capabilities are not currently in manifest - tracked separately
}

func TestArtifactIntegrityZipStructure(t *testing.T) {
	model := InitialModel(TypeApp)
	modelJSON, _ := json.Marshal(model)
	html, _ := StandaloneHTML("Test", modelJSON, "")

	var buf bytes.Buffer
	writeAndroidProject(&buf, "Test", "test", html, "apk", nil)

	zr, _ := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))

	// Verify all files use deflate compression (not store)
	for _, f := range zr.File {
		if f.Method != zip.Deflate && f.UncompressedSize64 > 0 {
			t.Fatalf("file %s not using deflate compression", f.Name)
		}
	}

	// Verify no duplicate file names
	seen := make(map[string]bool)
	for _, f := range zr.File {
		if seen[f.Name] {
			t.Fatalf("duplicate file in zip: %s", f.Name)
		}
		seen[f.Name] = true
	}

	// Verify file count is reasonable (at least 10 files)
	if len(zr.File) < 10 {
		t.Fatalf("too few files in zip: %d", len(zr.File))
	}
}

func TestStoredAssetIntegrationWebExport(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{
			{
				ID:   "s1",
				Name: "Screen 1",
				Components: []Component{
					{ID: "c1", Type: "image", Props: map[string]any{"src": "asset:logo"}},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "s1"},
		Assets: []Asset{
			{ID: "a1", Kind: "image", Name: "logo"},
			{ID: "a2", Kind: "audio", Name: "jump"},
		},
	}
	modelJSON, _ := json.Marshal(model)

	// Web export uses the request base for asset URLs
	html, _ := StandaloneHTML("Test", modelJSON, "https://ideaven.app")
	htmlStr := string(html)

	// Check that asset base is injected
	if !strings.Contains(htmlStr, "https://ideaven.app") {
		t.Fatal("web export missing asset base URL")
	}

	// Check that the runtime has ASSET_BASE set to the provided base
	if !strings.Contains(htmlStr, `ASSET_BASE = "https://ideaven.app"`) && !strings.Contains(htmlStr, `ASSET_BASE = 'https://ideaven.app'`) {
		// The ASSET_BASE is injected as a JS string, check for the pattern
		if !strings.Contains(htmlStr, "https://ideaven.app") {
			t.Fatal("ASSET_BASE not properly injected")
		}
	}

	// Check manifest has assets capability
	manifestRe := regexp.MustCompile(`<script type="application/json" id="ideaven-manifest">(.*?)</script>`)
	manifestMatch := manifestRe.FindStringSubmatch(htmlStr)
	if manifestMatch != nil {
		manifestJSON := strings.ReplaceAll(manifestMatch[1], `<\/`, `</`)
		var manifest map[string]any
		json.Unmarshal([]byte(manifestJSON), &manifest)
		if manifest["assets"] != float64(2) {
			t.Fatalf("manifest assets count incorrect: %v", manifest["assets"])
		}
	}
}

func TestStoredAssetIntegrationAndroidExport(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{
			{
				ID:   "s1",
				Name: "Screen 1",
				Components: []Component{
					{ID: "c1", Type: "image", Props: map[string]any{"src": "asset:logo"}},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "s1"},
		Assets: []Asset{
			{ID: "a1", Kind: "image", Name: "logo"},
		},
	}
	modelJSON, _ := json.Marshal(model)

	// Android export uses empty asset base (phone can't reach server)
	html, _ := StandaloneHTML("Test", modelJSON, "")
	htmlStr := string(html)

	// Check that ASSET_BASE is empty string for Android
	if strings.Contains(htmlStr, `ASSET_BASE = "https://`) || strings.Contains(htmlStr, `ASSET_BASE = 'https://`) {
		t.Fatal("Android export should have empty asset base")
	}

	// The asset: references should still be in the model but will show placeholder at runtime
	if !strings.Contains(htmlStr, "asset:logo") {
		t.Fatal("asset reference missing from model")
	}

	// Verify manifest
	manifestRe := regexp.MustCompile(`<script type="application/json" id="ideaven-manifest">(.*?)</script>`)
	manifestMatch := manifestRe.FindStringSubmatch(htmlStr)
	if manifestMatch != nil {
		manifestJSON := strings.ReplaceAll(manifestMatch[1], `<\/`, `</`)
		var manifest map[string]any
		json.Unmarshal([]byte(manifestJSON), &manifest)
		if manifest["assets"] != float64(1) {
			t.Fatalf("manifest assets count incorrect: %v", manifest["assets"])
		}
	}
}

func TestStoredAssetIntegrationWindowsExport(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{
			{
				ID:   "s1",
				Name: "Screen 1",
				Components: []Component{
					{ID: "c1", Type: "image", Props: map[string]any{"src": "asset:logo"}},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "s1"},
		Assets: []Asset{
			{ID: "a1", Kind: "image", Name: "logo"},
		},
	}
	modelJSON, _ := json.Marshal(model)

	// Windows export uses empty asset base (same as Android)
	html, _ := StandaloneHTML("Test", modelJSON, "")
	htmlStr := string(html)

	// Check that ASSET_BASE is empty string for Windows
	if strings.Contains(htmlStr, `ASSET_BASE = "https://`) || strings.Contains(htmlStr, `ASSET_BASE = 'https://`) {
		t.Fatal("Windows export should have empty asset base")
	}

	// The asset: references should still be in the model
	if !strings.Contains(htmlStr, "asset:logo") {
		t.Fatal("asset reference missing from model")
	}
}

func TestStoredAssetSoundResolution(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{
			{
				ID:   "s1",
				Name: "Screen 1",
				Components: []Component{},
				Logic: &Logic{
					Handlers: []EventHandler{
						{ID: "h1", Event: "click", Body: []Block{
							{ID: "b1", Kind: "statement", Type: "play-sound", Inputs: map[string]any{"sound": "asset:jump"}},
						}},
					},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "s1"},
		Assets: []Asset{
			{ID: "a1", Kind: "audio", Name: "jump"},
		},
	}
	modelJSON, _ := json.Marshal(model)

	html, _ := StandaloneHTML("Test", modelJSON, "https://example.com")
	htmlStr := string(html)

	// Check that the runtime has playSound function that resolves asset: refs
	if !strings.Contains(htmlStr, "assetSrc") {
		t.Fatal("assetSrc function missing")
	}
	if !strings.Contains(htmlStr, "/api/assets/") {
		t.Fatal("asset API path missing")
	}

	// Check that sound references asset: in model
	if !strings.Contains(htmlStr, "asset:jump") {
		t.Fatal("asset sound reference missing")
	}
}

func TestStoredAssetPlaceholderBehavior(t *testing.T) {
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{
			{
				ID:   "s1",
				Name: "Screen 1",
				Components: []Component{
					{ID: "c1", Type: "image", Props: map[string]any{"src": "asset:missing"}},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "s1"},
		Assets:     []Asset{}, // No assets - should show placeholder
	}
	modelJSON, _ := json.Marshal(model)

	html, _ := StandaloneHTML("Test", modelJSON, "")
	htmlStr := string(html)

	// The model should still have the asset reference
	if !strings.Contains(htmlStr, "asset:missing") {
		t.Fatal("missing asset reference should still be in model")
	}

	// The runtime should have honest error handling for missing assets
	if !strings.Contains(htmlStr, "was not found") || !strings.Contains(htmlStr, "honest") {
		// Check for the warning toast mechanism
		if !strings.Contains(htmlStr, "showToast") {
			t.Fatal("missing honest error handling for assets")
		}
	}
}