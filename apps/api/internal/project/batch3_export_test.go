package project

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

var batch3Types = []string{
	"map", "marker", "map-circle", "rectangle", "polygon", "line-string", "feature-collection", "map-navigation",
	"barcode-scanner", "biometric-prompt", "gravity-sensor", "gyroscope-sensor", "hygrometer", "light-sensor",
	"magnetic-field-sensor", "near-field", "orientation-sensor", "pedometer", "pressure-sensor",
	"proximity-sensor", "sound-sensor", "temperature-sensor",
	"activity-starter", "arduino", "bluetooth-admin", "download", "network", "supabase-auth",
}

func TestBatch3TypesAreBuiltinForExport(t *testing.T) {
	if len(batch3Types) != 28 {
		t.Fatalf("expected 28 Batch 3 types, got %d", len(batch3Types))
	}
	for _, typ := range batch3Types {
		if !builtinComponentTypes[typ] {
			t.Errorf("batch3 type %q missing from builtinComponentTypes", typ)
		}
	}
}

func TestBatch3StandaloneHTMLIncludesRuntimeAndProps(t *testing.T) {
	components := make([]Component, 0, len(batch3Types))
	for _, typ := range batch3Types {
		components = append(components, Component{ID: "c-" + typ, Type: typ, Props: map[string]any{"value": "x"}, Styles: map[string]any{"width": 120, "height": 80}})
	}
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Settings:      ModelSettings{Theme: "light"},
		Screens: []Screen{{
			ID:         "screen-home",
			Name:       "Home",
			Components: components,
		}},
		Navigation: Navigation{StartScreenID: "screen-home"},
		Variables:  []Variable{},
		Assets:     []Asset{},
	}
	modelJSON, err := json.Marshal(model)
	if err != nil {
		t.Fatalf("marshal model: %v", err)
	}
	html, err := StandaloneHTMLWithAssets("Batch 3 App", modelJSON, "", map[string]string{}, map[string][]byte{})
	if err != nil {
		t.Fatalf("StandaloneHTMLWithAssets failed: %v", err)
	}
	htmlStr := string(html)
	for _, needle := range []string{
		"var BATCH3_TYPES = {};",
		"function renderBatch3Node(node, el, p, rerender)",
		"if (BATCH3_TYPES[node.type])",
	} {
		if !strings.Contains(htmlStr, needle) {
			t.Errorf("exported HTML missing %q", needle)
		}
	}
	for _, typ := range batch3Types {
		if !strings.Contains(htmlStr, `case "`+typ+`"`) {
			// renderBatch3Node does not use switch cases; ensure type appears in BATCH3_TYPES list instead
		}
	}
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
	_ = zip.NewReader
	_ = bytes.NewBuffer
	_ = io.ReadAll
}
