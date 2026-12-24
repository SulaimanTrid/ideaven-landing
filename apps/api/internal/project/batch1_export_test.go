package project

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

var batch1Types = []string{
	// UI (14)
	"circular-progress", "custom-progress", "date-picker", "floating-action-button",
	"linear-progressbar", "list-picker", "radio-button", "rating-bar", "slider",
	"snackbar", "spinner", "spotlight", "state-progress-bar", "time-picker",
	// Layout (13)
	"grid-view", "swipe-refresh-layout", "list-view-image-text", "bottom-navigation",
	"slide-menu-layout", "tab-layout", "view-pager", "view-flipper", "bottom-sheet",
	"chat-view", "gallery-viewer", "surface-view", "web-viewer",
	// Dynamic Components (6)
	"dynamic-button", "dynamic-label", "dynamic-image", "dynamic-text-box",
	"dynamic-card-view", "dynamic-space",
	// Utilities (9 live)
	"battery-utilities", "device-utilities", "keyguard-manager", "color-utilities",
	"resource-utilities", "cryptography", "audio-utilities", "image-utilities", "decoration",
}

func TestBatch1TypesAreBuiltinForExport(t *testing.T) {
	if len(batch1Types) != 42 {
		t.Fatalf("expected 42 Batch 1 types, got %d", len(batch1Types))
	}
	for _, typ := range batch1Types {
		if !builtinComponentTypes[typ] {
			t.Errorf("batch1 type %q missing from builtinComponentTypes", typ)
		}
	}
	for _, typ := range []string{"card", "spacer", "table", "h-scroll", "v-scroll", "divider", "text-to-speech"} {
		if !builtinComponentTypes[typ] {
			t.Errorf("existing live type %q missing from builtinComponentTypes", typ)
		}
	}
}

func TestBatch1StandaloneHTMLIncludesRuntimeAndProps(t *testing.T) {
	components := make([]Component, 0, len(batch1Types)+1)
	for _, typ := range batch1Types {
		props := map[string]any{}
		switch typ {
		case "dynamic-label":
			props["text"] = "Batch 1 label"
		case "circular-progress":
			props["value"] = 42
		case "slider":
			props = map[string]any{"value": 25, "min": 0, "max": 100, "step": 5}
		case "cryptography":
			props = map[string]any{"input": "hello", "algorithm": "SHA-256"}
		}
		components = append(components, Component{ID: "c-" + typ, Type: typ, Props: props, Styles: map[string]any{"color": "#5743d9"}})
	}
	// Container with a child to prove nested Batch 1 rendering survives export.
	components = append(components, Component{
		ID: "c-grid", Type: "grid-view", Props: map[string]any{"columns": 2},
		Children: []Component{{ID: "c-grid-label", Type: "dynamic-label", Props: map[string]any{"text": "Child"}}},
	})

	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{{
			ID:         "screen-home",
			Name:       "Home",
			Components: components,
			Logic: &Logic{Handlers: []EventHandler{{
				ID:          "h-b1",
				ComponentID: strPtr("c-dynamic-button"),
				Event:       "click",
				Body: []Block{{
					ID: "b-b1", Kind: "statement", Type: "set-property",
					Inputs: map[string]any{"componentId": "c-dynamic-label", "property": "text"},
					Slots: map[string]*Block{"value": {
						ID: "b-b1-val", Kind: "expression", Type: "text", Inputs: map[string]any{"value": "Updated"},
					}},
				}},
			}}},
		}},
		Navigation: Navigation{StartScreenID: "screen-home"},
		Variables:  []Variable{},
		Assets:     []Asset{},
	}
	modelJSON, err := json.Marshal(model)
	if err != nil {
		t.Fatalf("marshal model: %v", err)
	}

	html, err := StandaloneHTMLWithAssets("Batch 1 App", modelJSON, "", map[string]string{}, map[string][]byte{})
	if err != nil {
		t.Fatalf("StandaloneHTMLWithAssets failed: %v", err)
	}
	htmlStr := string(html)

	for _, needle := range []string{
		"var BATCH1_TYPES = {};",
		"function renderBatch1Node(node, el, p, rerender)",
		"function b1SyncUI()",
		"if (BATCH1_TYPES[node.type])",
	} {
		if !strings.Contains(htmlStr, needle) {
			t.Errorf("exported HTML missing %q", needle)
		}
	}
	for _, typ := range batch1Types {
		if !strings.Contains(htmlStr, `case "`+typ+`"`) {
			t.Errorf("exported HTML missing renderer case for %q", typ)
		}
	}
	if !strings.Contains(htmlStr, `"Batch 1 label"`) {
		t.Error("exported HTML does not preserve dynamic-label props")
	}
	if !strings.Contains(htmlStr, `"columns":2`) {
		t.Error("exported HTML does not preserve grid-view props")
	}

	// Optional JS syntax check when node is available on the build machine.
	if nodePath, lookErr := exec.LookPath("node"); lookErr == nil {
		scriptRe := regexp.MustCompile(`(?s)<script>\s*\(function \(\) \{.*?</script>`)
		script := scriptRe.FindString(htmlStr)
		if script == "" {
			t.Fatal("could not locate runtime script in exported HTML")
		}
		script = strings.TrimSuffix(strings.TrimPrefix(script, "<script>"), "</script>")
		jsPath := filepath.Join(t.TempDir(), "runtime.js")
		if writeErr := os.WriteFile(jsPath, []byte(script), 0o600); writeErr != nil {
			t.Fatalf("write runtime js: %v", writeErr)
		}
		out, checkErr := exec.Command(nodePath, "--check", jsPath).CombinedOutput()
		if checkErr != nil {
			t.Fatalf("exported runtime JS is not valid JavaScript: %v\n%s", checkErr, string(out))
		}
	}
}
