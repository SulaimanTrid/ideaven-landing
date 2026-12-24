package project

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"strings"
	"testing"
)

func TestConvertBlocklyOnEventPreservesEvent(t *testing.T) {
	textBlock := map[string]any{"type": "text", "id": "text-1", "fields": map[string]any{"TEXT": "Tab changed"}}
	setBlock := map[string]any{
		"type": "ideaven_set_text", "id": "set-1",
		"fields": map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"},
		"inputs": map[string]any{"VALUE": map[string]any{"shadow": textBlock}},
	}
	evtBlock := map[string]any{
		"type": "ideaven_on_event", "id": "evt-1",
		"fields": map[string]any{"COMPONENT": "tabs-1", "EVENT": "tabChange"},
		"next":   map[string]any{"block": setBlock},
	}
	workspace, err := json.Marshal(map[string]any{
		"blocks":    map[string]any{"evt-1": evtBlock, "set-1": setBlock, "text-1": textBlock},
		"variables": []any{}, "version": 1,
	})
	if err != nil {
		t.Fatalf("marshal workspace: %v", err)
	}
	model := Model{}
	logic, diagnostics := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Fatalf("expected 1 handler, got %d", len(logic.Handlers))
	}
	handler := logic.Handlers[0]
	if handler.Event != "tabChange" {
		t.Errorf("expected event tabChange, got %q", handler.Event)
	}
	if handler.ComponentID == nil || *handler.ComponentID != "tabs-1" {
		t.Errorf("expected component tabs-1, got %v", handler.ComponentID)
	}
	if len(handler.Body) != 1 {
		t.Errorf("expected 1 body statement, got %d", len(handler.Body))
	}
	for _, d := range diagnostics {
		if d.Severity == "error" {
			t.Errorf("unexpected error diagnostic: %s %s", d.Code, d.Message)
		}
	}
}

func TestConvertBlocklyOnEventScreenEventHasNoComponent(t *testing.T) {
	workspace := []byte(`{"blocks":{"evt-1":{"type":"ideaven_on_event","id":"evt-1","fields":{"COMPONENT":"leftover","EVENT":"initialize"},"next":null}},"variables":[],"version":1}`)
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, Model{}, "screen-1")
	if len(logic.Handlers) != 1 {
		t.Fatalf("expected 1 handler, got %d", len(logic.Handlers))
	}
	if logic.Handlers[0].Event != "initialize" {
		t.Errorf("expected initialize, got %q", logic.Handlers[0].Event)
	}
	if logic.Handlers[0].ComponentID != nil {
		t.Errorf("expected nil component for initialize, got %v", *logic.Handlers[0].ComponentID)
	}
	// The event block must not be treated as a parked statement.
	if len(logic.Parked) != 0 {
		t.Errorf("expected no parked blocks, got %d", len(logic.Parked))
	}
}

func TestWriteAndroidProjectDeclaresInternetPermission(t *testing.T) {
	model := InitialModel(TypeApp)
	modelJSON, err := json.Marshal(model)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	html, err := StandaloneHTMLWithAssets("Net App", modelJSON, "", map[string]string{}, map[string][]byte{})
	if err != nil {
		t.Fatalf("html: %v", err)
	}
	var buf bytes.Buffer
	if err := WriteAndroidProject(&buf, "Net App", "net-app", html, "apk", nil); err != nil {
		t.Fatalf("WriteAndroidProject: %v", err)
	}
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatalf("zip: %v", err)
	}
	found := false
	for _, f := range zr.File {
		if f.Name != "app/src/main/AndroidManifest.xml" {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			t.Fatalf("open manifest: %v", err)
		}
		data, _ := io.ReadAll(rc)
		rc.Close()
		manifest := string(data)
		if !strings.Contains(manifest, `<uses-permission android:name="android.permission.INTERNET" />`) {
			t.Errorf("AndroidManifest.xml missing INTERNET permission:\n%s", manifest)
		}
		found = true
	}
	if !found {
		t.Fatal("AndroidManifest.xml not found in Android project")
	}
}
