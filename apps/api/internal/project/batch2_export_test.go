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

var batch2Types = []string{
	// Media (12)
	"audio-picker", "camcorder", "device-camera", "image-picker", "metadata", "ocr", "qr-code",
	"sound-recorder", "speech-recognizer", "video-picker", "video-player", "yandex-translate",
	// Drawing and Animation (4)
	"ball", "image-editor", "image-sprite", "lottie",
	// Animation Utilities (1)
	"animation-utilities",
}

func TestBatch2TypesAreBuiltinForExport(t *testing.T) {
	if len(batch2Types) != 17 {
		t.Fatalf("expected 17 Batch 2 types, got %d", len(batch2Types))
	}
	for _, typ := range batch2Types {
		if !builtinComponentTypes[typ] {
			t.Errorf("batch2 type %q missing from builtinComponentTypes", typ)
		}
	}
	// Camera (game scene entity) and device-camera coexist as distinct types.
	if !builtinComponentTypes["camera"] || !builtinComponentTypes["device-camera"] {
		t.Error("expected both camera (scene entity) and device-camera (media component) in builtinComponentTypes")
	}
}

func TestBatch2StandaloneHTMLIncludesRuntimeAndProps(t *testing.T) {
	components := make([]Component, 0, len(batch2Types)+2)
	for _, typ := range batch2Types {
		props := map[string]any{}
		switch typ {
		case "video-player":
			props = map[string]any{"src": "https://example.com/clip.mp4", "volume": 70, "muted": false, "loop": true}
		case "yandex-translate":
			// A legacy apiKey must never survive into the export.
			props = map[string]any{"text": "Hello", "sourceLang": "en", "targetLang": "id", "apiKey": "legacy-secret-key"}
		case "ball":
			props = map[string]any{"x": 12, "y": 24, "vx": 100, "vy": 80, "radius": 18, "playing": true}
		case "image-editor":
			props = map[string]any{"filter": "sepia", "rotation": 90, "brightness": 120}
		case "lottie":
			props = map[string]any{"animation": `{"fr":30,"ip":0,"op":30,"w":100,"h":100,"layers":[]}`, "speed": 2, "loop": false}
		}
		components = append(components, Component{ID: "c-" + typ, Type: typ, Props: props, Styles: map[string]any{"width": 300, "height": 180, "radius": 12}})
	}
	// Canvas drawing surface and an event handler from collided -> set-property.
	components = append(components, Component{
		ID: "c-canvas", Type: "canvas",
		Props:  map[string]any{"background": "#ffffff", "strokeColor": "#ff0000", "strokeWidth": 4},
		Styles: map[string]any{"height": 200},
	})
	components = append(components, Component{ID: "c-label", Type: "dynamic-label", Props: map[string]any{"text": "Start"}})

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
				ID:          "h-b2",
				ComponentID: strPtr("c-ball"),
				Event:       "collide",
				Body: []Block{{
					ID: "b-b2", Kind: "statement", Type: "set-property",
					Inputs: map[string]any{"componentId": "c-label", "property": "text"},
					Slots: map[string]*Block{"value": {
						ID: "b-b2-val", Kind: "expression", Type: "text", Inputs: map[string]any{"value": "Bounce"},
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

	html, err := StandaloneHTMLWithAssets("Batch 2 App", modelJSON, "", map[string]string{}, map[string][]byte{})
	if err != nil {
		t.Fatalf("StandaloneHTMLWithAssets failed: %v", err)
	}
	htmlStr := string(html)

	for _, needle := range []string{
		"var BATCH2_TYPES = {};",
		"function renderBatch2Node(node, el, p, rerender)",
		"function b2LottieParse(raw)",
		"function b2RenderLottie(node, el, p, info, fire)",
		"function b2DrawEditor(canvas, img, p)",
		"if (BATCH2_TYPES[node.type])",
		"function b2StopStream(id)",
		"function b2StopLoop(id)",
		"function b2CleanupAll()",
		"function b2PruneMedia()",
		"function b2MediaErr(err, resource)",
		"window.__ideavenStopMedia = b2CleanupAll",
		"var TRANSLATE_ENDPOINT =",
		"Subset renderer: not rendered -",
		"Clear canvas",
		"pointermove",
		"BarcodeDetector",
		"TextDetector",
	} {
		if !strings.Contains(htmlStr, needle) {
			t.Errorf("exported HTML missing %q", needle)
		}
	}
	for _, typ := range batch2Types {
		if !strings.Contains(htmlStr, `case "`+typ+`"`) {
			t.Errorf("exported HTML missing renderer case for %q", typ)
		}
	}
	for _, needle := range []string{
		`"src":"https://example.com/clip.mp4"`,
		`"animation":"{\"fr\":30`,
		`"strokeColor":"#ff0000"`,
		`"event":"collide"`,
	} {
		if !strings.Contains(htmlStr, needle) {
			t.Errorf("exported HTML does not preserve model data %q", needle)
		}
	}
	if strings.Contains(htmlStr, "legacy-secret-key") || strings.Contains(htmlStr, `"apiKey"`) {
		t.Error("exported HTML must not contain legacy Yandex API keys")
	}
	if strings.Contains(htmlStr, "translate.yandex.net") {
		t.Error("exported HTML must call the server proxy, not Yandex directly")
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

func TestBatch2AndroidManifestPermsRemainMinimal(t *testing.T) {
	model := InitialModel(TypeApp)
	modelJSON, err := json.Marshal(model)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	html, err := StandaloneHTMLWithAssets("Batch 2 App", modelJSON, "", map[string]string{}, map[string][]byte{})
	if err != nil {
		t.Fatalf("html: %v", err)
	}
	var buf bytes.Buffer
	if err := WriteAndroidProject(&buf, "Batch 2 App", "batch2-app", html, "apk", nil); err != nil {
		t.Fatalf("WriteAndroidProject: %v", err)
	}
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatalf("zip: %v", err)
	}
	var manifest string
	for _, f := range zr.File {
		if f.Name == "app/src/main/AndroidManifest.xml" {
			rc, openErr := f.Open()
			if openErr != nil {
				t.Fatalf("open manifest: %v", openErr)
			}
			b, readErr := io.ReadAll(rc)
			_ = rc.Close()
			if readErr != nil {
				t.Fatalf("read manifest: %v", readErr)
			}
			manifest = string(b)
		}
	}
	if manifest == "" {
		t.Fatal("AndroidManifest.xml not found in Android export zip")
	}
	if !strings.Contains(manifest, "android.permission.INTERNET") {
		t.Error("manifest must keep INTERNET for WebView media/translate requests")
	}
	for _, perm := range []string{"android.permission.CAMERA", "android.permission.RECORD_AUDIO", "android.permission.ACCESS_FINE_LOCATION"} {
		if strings.Contains(manifest, perm) {
			t.Errorf("manifest must not declare %s until a verified native permission bridge exists", perm)
		}
	}
}
