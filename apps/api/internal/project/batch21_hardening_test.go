package project

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"strings"
	"testing"
)

func readAndroidZipFile(t *testing.T, data []byte, name string) string {
	t.Helper()
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatalf("zip: %v", err)
	}
	for _, f := range zr.File {
		if f.Name != name {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			t.Fatalf("open %s: %v", name, err)
		}
		b, err := io.ReadAll(rc)
		_ = rc.Close()
		if err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		return string(b)
	}
	t.Fatalf("%s not found in Android export zip", name)
	return ""
}

func batch21HTML(t *testing.T, components []Component) []byte {
	t.Helper()
	model := InitialModel(TypeApp)
	model.Screens[0].Components = components
	modelJSON, err := json.Marshal(model)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	html, err := StandaloneHTMLWithAssets("Batch 2.1 App", modelJSON, "", map[string]string{}, map[string][]byte{})
	if err != nil {
		t.Fatalf("StandaloneHTMLWithAssets: %v", err)
	}
	return html
}

func TestBatch21MediaManifestDeclaresOnlyNeededPermissions(t *testing.T) {
	// Camera component: CAMERA but not RECORD_AUDIO.
	html := batch21HTML(t, []Component{{ID: "cam", Type: "device-camera", Props: map[string]any{}}})
	var buf bytes.Buffer
	if err := WriteAndroidProject(&buf, "Cam App", "cam-app", html, "apk", nil); err != nil {
		t.Fatalf("WriteAndroidProject: %v", err)
	}
	manifest := readAndroidZipFile(t, buf.Bytes(), "app/src/main/AndroidManifest.xml")
	if !strings.Contains(manifest, `android.permission.CAMERA`) {
		t.Error("camera project must declare CAMERA")
	}
	if strings.Contains(manifest, `android.permission.RECORD_AUDIO`) {
		t.Error("camera-only project must not declare RECORD_AUDIO")
	}
	if !strings.Contains(manifest, `android:required="false"`) {
		t.Error("camera hardware feature must be optional")
	}

	// Audio-only project: RECORD_AUDIO but not CAMERA.
	html = batch21HTML(t, []Component{{ID: "rec", Type: "sound-recorder", Props: map[string]any{}}})
	buf.Reset()
	if err := WriteAndroidProject(&buf, "Rec App", "rec-app", html, "apk", nil); err != nil {
		t.Fatalf("WriteAndroidProject: %v", err)
	}
	manifest = readAndroidZipFile(t, buf.Bytes(), "app/src/main/AndroidManifest.xml")
	if !strings.Contains(manifest, `android.permission.RECORD_AUDIO`) {
		t.Error("audio project must declare RECORD_AUDIO")
	}
	if strings.Contains(manifest, `android.permission.CAMERA`) {
		t.Error("audio-only project must not declare CAMERA")
	}

	// Camcorder: both CAMERA and RECORD_AUDIO.
	html = batch21HTML(t, []Component{{ID: "vid", Type: "camcorder", Props: map[string]any{}}})
	buf.Reset()
	if err := WriteAndroidProject(&buf, "Vid App", "vid-app", html, "apk", nil); err != nil {
		t.Fatalf("WriteAndroidProject: %v", err)
	}
	manifest = readAndroidZipFile(t, buf.Bytes(), "app/src/main/AndroidManifest.xml")
	if !strings.Contains(manifest, `android.permission.CAMERA`) || !strings.Contains(manifest, `android.permission.RECORD_AUDIO`) {
		t.Error("camcorder project must declare CAMERA and RECORD_AUDIO")
	}
}

func TestBatch21MainActivityUsesSafeWebChromeClientPermissionFlow(t *testing.T) {
	html := batch21HTML(t, []Component{
		{ID: "cam", Type: "device-camera", Props: map[string]any{}},
		{ID: "rec", Type: "sound-recorder", Props: map[string]any{}},
	})
	var buf bytes.Buffer
	if err := WriteAndroidProject(&buf, "Media App", "media-app", html, "apk", nil); err != nil {
		t.Fatalf("WriteAndroidProject: %v", err)
	}
	activity := readAndroidZipFile(t, buf.Bytes(), "app/src/main/java/dev/ideaven/export/mediaapp/MainActivity.kt")
	for _, needle := range []string{
		"webView.webChromeClient = object : WebChromeClient()",
		"override fun onPermissionRequest(request: PermissionRequest)",
		"request.origin",
		"origin.scheme == \"file\"",
		"path.startsWith(\"/android_asset/\")",
		"PermissionRequest.RESOURCE_VIDEO_CAPTURE",
		"PermissionRequest.RESOURCE_AUDIO_CAPTURE",
		"Manifest.permission.CAMERA",
		"Manifest.permission.RECORD_AUDIO",
		"declaredInManifest(needed)",
		"request.grant(allowed.toTypedArray())",
		"request.deny()",
		"requestPermissions(missing.toTypedArray(), REQUEST_MEDIA_PERMISSIONS)",
		"override fun onRequestPermissionsResult",
		"if (allGranted) request.grant(resources) else request.deny()",
		"override fun onShowFileChooser",
		"override fun onActivityResult",
		"window.__ideavenStopMedia && window.__ideavenStopMedia()",
		"override fun onDestroy()",
		"webView.destroy()",
	} {
		if !strings.Contains(activity, needle) {
			t.Errorf("MainActivity.kt missing %q", needle)
		}
	}
	// Nothing grants permissions on startup or automatically.
	if strings.Contains(activity, "request.grant(request.resources)") {
		t.Error("MainActivity must not auto-grant every requested resource")
	}
}

func TestBatch21TranslateKeyIsStrippedFromModelAndExport(t *testing.T) {
	model := InitialModel(TypeApp)
	model.Screens[0].Components = []Component{{
		ID: "tr", Type: "yandex-translate",
		Props: map[string]any{"text": "Hello", "sourceLang": "en", "targetLang": "id", "apiKey": "server-secret-should-not-leak"},
	}}
	StripModelSecrets(&model)
	if _, ok := model.Screens[0].Components[0].Props["apiKey"]; ok {
		t.Fatal("StripModelSecrets did not remove apiKey")
	}

	raw, _ := json.Marshal(InitialModel(TypeApp))
	var doc map[string]any
	_ = json.Unmarshal(raw, &doc)
	doc["screens"].([]any)[0].(map[string]any)["components"] = []any{
		map[string]any{"id": "tr", "type": "yandex-translate", "props": map[string]any{"text": "Hi", "apiKey": "legacy-secret"}},
	}
	withKey, _ := json.Marshal(doc)
	sanitized := SanitizeModelSecretsJSON(withKey)
	if bytes.Contains(sanitized, []byte("legacy-secret")) || bytes.Contains(sanitized, []byte(`"apiKey"`)) {
		t.Fatalf("SanitizeModelSecretsJSON left credentials in model: %s", sanitized)
	}
	if !bytes.Contains(sanitized, []byte(`"text":"Hi"`)) {
		t.Fatalf("SanitizeModelSecretsJSON dropped ordinary props: %s", sanitized)
	}

	html := batch21HTML(t, []Component{{
		ID: "tr", Type: "yandex-translate",
		Props: map[string]any{"text": "Hello", "sourceLang": "en", "targetLang": "id", "apiKey": "export-secret-should-not-leak"},
	}})
	if bytes.Contains(html, []byte("export-secret-should-not-leak")) {
		t.Fatal("exported HTML leaked the Yandex API key")
	}
	for _, needle := range []string{
		`fetch(TRANSLATE_ENDPOINT, { method: "POST"`,
		`No API key is stored in this project.`,
	} {
		if !strings.Contains(string(html), needle) {
			t.Errorf("exported HTML missing translate proxy marker %q", needle)
		}
	}
	if strings.Contains(string(html), "translate.yandex.net") {
		t.Error("exported HTML must not call Yandex directly")
	}
}
