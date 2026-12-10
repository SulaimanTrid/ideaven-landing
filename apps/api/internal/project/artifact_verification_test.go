package project

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"regexp"
	"strings"
	"testing"
)

// TestArtifactVerification_EndToEnd verifies the complete artifact generation
// flow with a real asset store (using in-memory mock).
func TestArtifactVerification_EndToEnd(t *testing.T) {
	mockStore := NewMockAssetStore()

	// Add test assets
	pngData := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0, 0, 13, 'I', 'H', 'D', 'R', 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89, 0, 0, 0, 10, 'I', 'D', 'A', 'T', 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0, 0, 0, 0, 'I', 'E', 'N', 'D', 0xae, 0x42, 0x60, 0x82}
	wavData := []byte{0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45} // Minimal WAV header
	mockStore.AddAsset("img1", "logo.png", "image/png", pngData)
	mockStore.AddAsset("audio1", "jump.wav", "audio/wav", wavData)

	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Screens: []Screen{
			{
				ID:   "s1",
				Name: "Screen 1",
				Components: []Component{
					{ID: "c1", Type: "image", Props: map[string]any{"src": "asset:img1"}},
					{ID: "c2", Type: "button", Props: map[string]any{"label": "Play", "onClick": "asset:audio1"}},
				},
				Logic: &Logic{
					Handlers: []EventHandler{
						{
							ID:   "h1",
							Event: "click",
							ComponentID: strPtr("c2"),
							Body: []Block{
								{ID: "b1", Kind: "statement", Type: "play-sound", Inputs: map[string]any{"sound": "asset:audio1"}},
							},
						},
					},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "s1"},
		Assets: []Asset{
			{ID: "img1", Kind: "image", Name: "logo.png"},
			{ID: "audio1", Kind: "audio", Name: "jump.wav"},
		},
	}

	modelJSON, _ := json.Marshal(model)

	// Test 1: Web export - verify HTML with embedded assets
	t.Run("WebExport", func(t *testing.T) {
		resolved, diagnostics := ResolveAssetDependencies(context.Background(), modelJSON, mockStore, "owner1")
		if len(diagnostics) > 0 {
			t.Fatalf("unexpected diagnostics: %v", diagnostics)
		}

		assetFiles, assetManifest := packageWebAssets(resolved)
		assetBundle := make(map[string]string)
		for _, entry := range assetManifest {
			assetBundle[entry.ID] = entry.RelativePath
		}

		html, err := StandaloneHTMLWithAssets("Test App", modelJSON, "https://example.com", assetBundle, assetFiles)
		if err != nil {
			t.Fatalf("StandaloneHTMLWithAssets failed: %v", err)
		}

		htmlStr := string(html)

		// Verify HTML structure
		if !strings.Contains(htmlStr, "<!DOCTYPE html>") {
			t.Fatal("missing DOCTYPE")
		}
		if !strings.Contains(htmlStr, "ASSET_BUNDLE") {
			t.Fatal("missing ASSET_BUNDLE")
		}

		// Extract and verify ASSET_BUNDLE
		bundleRe := regexp.MustCompile(`var ASSET_BUNDLE = ({.*?});`)
		match := bundleRe.FindStringSubmatch(htmlStr)
		if match == nil {
			t.Fatal("ASSET_BUNDLE not found")
		}

		var bundle map[string]string
		if err := json.Unmarshal([]byte(match[1]), &bundle); err != nil {
			t.Fatalf("failed to parse ASSET_BUNDLE: %v", err)
		}

		if len(bundle) != 2 {
			t.Fatalf("expected 2 assets in bundle, got %d", len(bundle))
		}

		// Verify each asset in bundle
		for assetID, dataURL := range bundle {
			if !strings.HasPrefix(dataURL, "data:") {
				t.Errorf("asset %s: data URL missing data: prefix", assetID)
			}
			if !strings.Contains(dataURL, ";base64,") {
				t.Errorf("asset %s: data URL missing base64", assetID)
			}

			// Decode and verify
			parts := strings.Split(dataURL, ";base64,")
			if len(parts) != 2 {
				t.Errorf("asset %s: invalid data URL format", assetID)
				continue
			}
			mime := strings.TrimPrefix(parts[0], "data:")
			encoded := parts[1]
			decoded, err := base64.StdEncoding.DecodeString(encoded)
			if err != nil {
				t.Errorf("asset %s: failed to decode base64: %v", assetID, err)
				continue
			}

			// Verify against original
			if assetID == "img1" {
				if mime != "image/png" {
					t.Errorf("img1 MIME: got %s, want image/png", mime)
				}
				if !bytes.Equal(decoded, pngData) {
					t.Errorf("img1 data mismatch")
				}
			} else if assetID == "audio1" {
				// Note: http.DetectContentType may not detect WAV from minimal header
				if !bytes.Equal(decoded, wavData) {
					t.Errorf("audio1 data mismatch")
				}
			}
		}

		// Verify manifest has assetDetails
		manifestRe := regexp.MustCompile(`<script type="application/json" id="ideaven-manifest">(.*?)</script>`)
		manifestMatch := manifestRe.FindStringSubmatch(htmlStr)
		if manifestMatch != nil {
			manifestJSON := strings.ReplaceAll(manifestMatch[1], `<\/`, `</`)
			var manifest map[string]any
			json.Unmarshal([]byte(manifestJSON), &manifest)
			if assetDetails, ok := manifest["assetDetails"].([]any); ok {
				if len(assetDetails) != 2 {
					t.Errorf("manifest assetDetails count: got %d, want 2", len(assetDetails))
				}
				for _, detail := range assetDetails {
					d := detail.(map[string]any)
					t.Logf("Manifest asset: %s, path: %s, sha256: %s, refCount: %v", d["id"], d["relativePath"], d["sha256"], d["refCount"])
				}
			}
		}
	})

	// Test 2: Android export - verify ZIP with assets
	t.Run("AndroidExport", func(t *testing.T) {
		resolved, _ := ResolveAssetDependencies(context.Background(), modelJSON, mockStore, "owner1")
		assetFiles, assetManifest := packageAndroidAssets(resolved)

		assetBundle := make(map[string]string)
		for _, entry := range assetManifest {
			assetBundle[entry.ID] = entry.RelativePath
		}

		html, _ := StandaloneHTMLWithAssets("Test App", modelJSON, "", assetBundle, assetFiles)

		var buf bytes.Buffer
		err := writeAndroidProject(&buf, "Test App", "test-app", html, "apk", assetFiles)
		if err != nil {
			t.Fatalf("writeAndroidProject failed: %v", err)
		}

		zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
		if err != nil {
			t.Fatalf("not a valid zip: %v", err)
		}

		// Verify structure
		names := map[string]bool{}
		assetFilesInZip := map[string][]byte{}
		for _, f := range zr.File {
			names[f.Name] = true
			if strings.HasPrefix(f.Name, "app/src/main/assets/") && f.Name != "app/src/main/assets/index.html" {
				rc, _ := f.Open()
				data := make([]byte, f.UncompressedSize64)
				rc.Read(data)
				rc.Close()
				assetFilesInZip[f.Name] = data
			}
		}

		// Check required files
		for _, want := range []string{"app/src/main/assets/index.html", "app/build.gradle.kts", "README.md"} {
			if !names[want] {
				t.Errorf("missing required file: %s", want)
			}
		}

		// Check asset files
		if len(assetFilesInZip) != 2 {
			t.Errorf("expected 2 asset files in zip, got %d", len(assetFilesInZip))
		}

		for name, data := range assetFilesInZip {
			t.Logf("Android asset: %s (%d bytes)", name, len(data))
			// Verify content matches
			if strings.Contains(name, "img1") {
				if !bytes.Equal(data, pngData) {
					t.Errorf("asset data mismatch for %s", name)
				}
			} else if strings.Contains(name, "audio1") {
				if !bytes.Equal(data, wavData) {
					t.Errorf("asset data mismatch for %s", name)
				}
			}
		}

		// Verify index.html has ASSET_BUNDLE
		for _, f := range zr.File {
			if f.Name == "app/src/main/assets/index.html" {
				rc, _ := f.Open()
				data := make([]byte, f.UncompressedSize64)
				rc.Read(data)
				rc.Close()
				htmlStr := string(data)
				if !strings.Contains(htmlStr, "ASSET_BUNDLE") {
					t.Error("Android index.html missing ASSET_BUNDLE")
				}
				break
			}
		}
	})

	// Test 3: Windows export - verify ZIP with assets
	t.Run("WindowsExport", func(t *testing.T) {
		resolved, _ := ResolveAssetDependencies(context.Background(), modelJSON, mockStore, "owner1")
		assetFiles, assetManifest := packageWindowsAssets(resolved)

		assetBundle := make(map[string]string)
		for _, entry := range assetManifest {
			assetBundle[entry.ID] = entry.RelativePath
		}

		html, _ := StandaloneHTMLWithAssets("Test App", modelJSON, "", assetBundle, assetFiles)

		var buf bytes.Buffer
		err := writeWindowsProject(&buf, "Test App", html, assetFiles)
		if err != nil {
			t.Fatalf("writeWindowsProject failed: %v", err)
		}

		zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
		if err != nil {
			t.Fatalf("not a valid zip: %v", err)
		}

		names := map[string]bool{}
		assetFilesInZip := map[string][]byte{}
		for _, f := range zr.File {
			names[f.Name] = true
			if strings.HasPrefix(f.Name, "app/") && f.Name != "app/index.html" {
				rc, _ := f.Open()
				data := make([]byte, f.UncompressedSize64)
				rc.Read(data)
				rc.Close()
				assetFilesInZip[f.Name] = data
			}
		}

		// Check required files
		for _, want := range []string{"package.json", "main.js", "app/index.html", "README.md"} {
			if !names[want] {
				t.Errorf("missing required file: %s", want)
			}
		}

		// Check asset files
		if len(assetFilesInZip) != 2 {
			t.Errorf("expected 2 asset files in zip, got %d", len(assetFilesInZip))
		}

		for name, data := range assetFilesInZip {
			t.Logf("Windows asset: %s (%d bytes)", name, len(data))
			if strings.Contains(name, "img1") {
				if !bytes.Equal(data, pngData) {
					t.Errorf("asset data mismatch for %s", name)
				}
			} else if strings.Contains(name, "audio1") {
				if !bytes.Equal(data, wavData) {
					t.Errorf("asset data mismatch for %s", name)
				}
			}
		}

		// Verify index.html has ASSET_BUNDLE
		for _, f := range zr.File {
			if f.Name == "app/index.html" {
				rc, _ := f.Open()
				data := make([]byte, f.UncompressedSize64)
				rc.Read(data)
				rc.Close()
				htmlStr := string(data)
				if !strings.Contains(htmlStr, "ASSET_BUNDLE") {
					t.Error("Windows index.html missing ASSET_BUNDLE")
				}
				break
			}
		}
	})

	// Test 4: SHA256 verification
	t.Run("SHA256Verification", func(t *testing.T) {
		resolved, _ := ResolveAssetDependencies(context.Background(), modelJSON, mockStore, "owner1")

		// Verify manifest SHA256 (computed in packageWebAssets)
		_, manifest := packageWebAssets(resolved)
		for _, entry := range manifest {
			dep := resolved[entry.ID]
			expectedSHA := sha256.Sum256(dep.Data)
			expectedHex := hex.EncodeToString(expectedSHA[:])

			if entry.SHA256 != expectedHex {
				t.Errorf("manifest entry %s: SHA256 mismatch: got %s, want %s", entry.ID, entry.SHA256, expectedHex)
			}
		}
	})

	// Test 5: Asset reference counts
	t.Run("ReferenceCounts", func(t *testing.T) {
		resolved, _ := ResolveAssetDependencies(context.Background(), modelJSON, mockStore, "owner1")

		// img1: referenced in 1 component (c1)
		if resolved["img1"].RefCount != 1 {
			t.Errorf("img1 ref count: got %d, want 1", resolved["img1"].RefCount)
		}

		// audio1: referenced in 1 component (c2 onClick) + 1 block (play-sound) = 2
		if resolved["audio1"].RefCount != 2 {
			t.Errorf("audio1 ref count: got %d, want 2", resolved["audio1"].RefCount)
		}
	})
}

// TestArtifactVerification_MissingAssetBehavior verifies behavior when
// assets are missing from the store.
func TestArtifactVerification_MissingAssetBehavior(t *testing.T) {
	mockStore := NewMockAssetStore()
	mockStore.AddAsset("img1", "logo.png", "image/png", []byte("png data"))

	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Screens: []Screen{
			{
				ID:   "s1",
				Name: "Screen 1",
				Components: []Component{
					{ID: "c1", Type: "image", Props: map[string]any{"src": "asset:img1"}},
					{ID: "c2", Type: "image", Props: map[string]any{"src": "asset:missing"}},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "s1"},
		Assets: []Asset{
			{ID: "img1", Kind: "image", Name: "logo.png"},
			{ID: "missing", Kind: "image", Name: "missing.png"},
		},
	}

	modelJSON, _ := json.Marshal(model)
	resolved, diagnostics := ResolveAssetDependencies(context.Background(), modelJSON, mockStore, "owner1")

	// Should have resolved img1
	if len(resolved) != 1 {
		t.Fatalf("expected 1 resolved asset, got %d", len(resolved))
	}

	// Should have diagnostic for missing asset
	found := false
	for _, d := range diagnostics {
		if d.Code == "ASSET_NOT_FOUND" && strings.Contains(d.Message, "missing") {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("expected ASSET_NOT_FOUND diagnostic for missing asset, got: %v", diagnostics)
	}

	// Verify packaging still works with partial assets
	assetFiles, assetManifest := packageWebAssets(resolved)
	if len(assetFiles) != 1 {
		t.Errorf("expected 1 file in package, got %d", len(assetFiles))
	}
	if len(assetManifest) != 1 {
		t.Errorf("expected 1 manifest entry, got %d", len(assetManifest))
	}
}

// TestArtifactVerification_MaxAssets verifies behavior with maximum
// number of assets (50).
func TestArtifactVerification_MaxAssets(t *testing.T) {
	mockStore := NewMockAssetStore()
	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Screens: []Screen{
			{
				ID:   "s1",
				Name: "Screen 1",
				Components: []Component{},
			},
		},
		Navigation: Navigation{StartScreenID: "s1"},
		Assets:     make([]Asset, 50),
	}

	for i := 0; i < 50; i++ {
		id := "asset" + string(rune('a'+i%26)) + string(rune('0'+i/26))
		name := "asset" + string(rune('a'+i%26)) + string(rune('0'+i/26)) + ".png"
		mockStore.AddAsset(id, name, "image/png", []byte("data"))
		model.Assets[i] = Asset{ID: id, Kind: "image", Name: name}
		model.Screens[0].Components = append(model.Screens[0].Components, Component{
			ID: "c" + string(rune('a'+i%26)) + string(rune('0'+i/26)), Type: "image", Props: map[string]any{"src": "asset:" + id},
		})
	}

	modelJSON, _ := json.Marshal(model)
	resolved, diagnostics := ResolveAssetDependencies(context.Background(), modelJSON, mockStore, "owner1")

	if len(resolved) != 50 {
		t.Fatalf("expected 50 resolved assets, got %d", len(resolved))
	}
	if len(diagnostics) > 0 {
		t.Fatalf("unexpected diagnostics: %v", diagnostics)
	}

	assetFiles, manifest := packageWebAssets(resolved)
	if len(assetFiles) != 50 {
		t.Fatalf("expected 50 files, got %d", len(assetFiles))
	}
	if len(manifest) != 50 {
		t.Fatalf("expected 50 manifest entries, got %d", len(manifest))
	}

	// Verify all have unique paths
	paths := make(map[string]bool)
	for _, entry := range manifest {
		if paths[entry.RelativePath] {
			t.Errorf("duplicate path: %s", entry.RelativePath)
		}
		paths[entry.RelativePath] = true
	}
	if len(paths) != 50 {
		t.Errorf("expected 50 unique paths, got %d", len(paths))
	}
}

// TestArtifactVerification_LargeAsset verifies behavior with assets
// at the 2MB size limit.
func TestArtifactVerification_LargeAsset(t *testing.T) {
	mockStore := NewMockAssetStore()
	largeData := bytes.Repeat([]byte("x"), 2*1024*1024) // 2MB
	mockStore.AddAsset("large1", "large.png", "image/png", largeData)

	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Screens: []Screen{
			{
				ID:   "s1",
				Name: "Screen 1",
				Components: []Component{
					{ID: "c1", Type: "image", Props: map[string]any{"src": "asset:large1"}},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "s1"},
		Assets: []Asset{
			{ID: "large1", Kind: "image", Name: "large.png"},
		},
	}

	modelJSON, _ := json.Marshal(model)
	resolved, diagnostics := ResolveAssetDependencies(context.Background(), modelJSON, mockStore, "owner1")

	if len(resolved) != 1 {
		t.Fatalf("expected 1 resolved asset, got %d", len(resolved))
	}
	if len(diagnostics) > 0 {
		t.Fatalf("unexpected diagnostics: %v", diagnostics)
	}

	dep := resolved["large1"]
	if dep.Size != 2*1024*1024 {
		t.Errorf("asset size: got %d, want 2MB", dep.Size)
	}

	assetFiles, manifest := packageWebAssets(resolved)
	entry := manifest[0]
	if entry.Size != 2*1024*1024 {
		t.Errorf("manifest size: got %d, want 2MB", entry.Size)
	}
	if len(assetFiles[entry.RelativePath]) != 2*1024*1024 {
		t.Errorf("file data size: got %d, want 2MB", len(assetFiles[entry.RelativePath]))
	}

	// Verify HTML generation works with large asset
	assetBundle := make(map[string]string)
	assetBundle[entry.ID] = entry.RelativePath

	html, err := StandaloneHTMLWithAssets("Test App", modelJSON, "https://example.com", assetBundle, assetFiles)
	if err != nil {
		t.Fatalf("StandaloneHTMLWithAssets failed: %v", err)
	}

	htmlStr := string(html)
	// Check for any data URL (MIME type may vary based on content detection)
	if !strings.Contains(htmlStr, "data:") || !strings.Contains(htmlStr, ";base64,") {
		t.Error("large asset not embedded in HTML")
	}

	// Check HTML size is reasonable (base64 adds ~33% overhead)
	baseSize := 2 * 1024 * 1024
	expectedMinSize := int(float64(baseSize) * 1.33)
	if len(htmlStr) < expectedMinSize {
		t.Errorf("HTML size too small: %d, expected at least %d", len(htmlStr), expectedMinSize)
	}
}

// TestArtifactVerification_SpecialCharactersInFilename verifies
// that filenames with special characters are handled correctly.
func TestArtifactVerification_SpecialCharactersInFilename(t *testing.T) {
	mockStore := NewMockAssetStore()
	mockStore.AddAsset("img1", "my image (1).png", "image/png", []byte("png data"))
	mockStore.AddAsset("img2", "file@#$%.png", "image/png", []byte("png data"))
	mockStore.AddAsset("img3", "ünicödé.png", "image/png", []byte("png data"))

	model := Model{
		SchemaVersion: ModelSchemaVersion,
		Revision:      1,
		Type:          TypeApp,
		Screens: []Screen{
			{
				ID:   "s1",
				Name: "Screen 1",
				Components: []Component{
					{ID: "c1", Type: "image", Props: map[string]any{"src": "asset:img1"}},
					{ID: "c2", Type: "image", Props: map[string]any{"src": "asset:img2"}},
					{ID: "c3", Type: "image", Props: map[string]any{"src": "asset:img3"}},
				},
			},
		},
		Navigation: Navigation{StartScreenID: "s1"},
		Assets: []Asset{
			{ID: "img1", Kind: "image", Name: "my image (1).png"},
			{ID: "img2", Kind: "image", Name: "file@#$%.png"},
			{ID: "img3", Kind: "image", Name: "ünicödé.png"},
		},
	}

	modelJSON, _ := json.Marshal(model)
	resolved, _ := ResolveAssetDependencies(context.Background(), modelJSON, mockStore, "owner1")
	assetFiles, manifest := packageWebAssets(resolved)

	// Check all assets are included
	if len(assetFiles) != 3 {
		t.Fatalf("expected 3 files, got %d", len(assetFiles))
	}

	// Check paths are sanitized
	for _, entry := range manifest {
		if strings.Contains(entry.RelativePath, "..") {
			t.Errorf("path contains traversal: %s", entry.RelativePath)
		}
		if strings.Contains(entry.RelativePath, "/") && !strings.HasPrefix(entry.RelativePath, "assets/") {
			t.Errorf("path contains unexpected slash: %s", entry.RelativePath)
		}
		if strings.Contains(entry.RelativePath, "@") || strings.Contains(entry.RelativePath, "#") || strings.Contains(entry.RelativePath, "$") || strings.Contains(entry.RelativePath, "%") {
			t.Errorf("path contains special chars: %s", entry.RelativePath)
		}
		t.Logf("Sanitized path: %s -> %s", entry.OriginalName, entry.RelativePath)
	}
}