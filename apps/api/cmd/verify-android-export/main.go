package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"strings"

	"archive/zip"
	"crypto/sha256"

	"ideaven/apps/api/internal/project"
)

// Test fixture: a minimal valid IDEAVEN project model with two screens,
// valid start screen, supported UI components, blockly logic, and one asset.
const testModelJSON = `{
	"schemaVersion": 1,
	"type": "app",
	"name": "Test Export Project",
	"slug": "test-export-project",
	"navigation": {"startScreenId": "screen1"},
	"screens": [
		{
			"id": "screen1",
			"components": [
				{
					"id": "comp1",
					"type": "text",
					"props": {"text": "Welcome Screen"}
				},
				{
					"id": "comp2",
					"type": "button",
					"props": {"text": "Go to Screen 2"}
				},
				{
					"id": "comp3",
					"type": "image",
					"props": {"source": "asset:test-image"}
				}
			]
		},
		{
			"id": "screen2",
			"components": [
				{
					"id": "comp4",
					"type": "text",
					"props": {"text": "Second Screen"}
				},
				{
					"id": "comp5",
					"type": "button",
					"props": {"text": "Back"}
				}
			]
		}
	],
	"assets": [
		{
			"id": "test-image",
			"name": "test-image.png",
			"kind": "image",
			"mime": "image/png"
		}
	],
	"variables": []
}`

// A tiny 1x1 transparent PNG for the test asset
const testImageBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

// mockAssetStore implements project.AssetMediaSource for testing
type mockAssetStore struct {
	assets map[string]project.AssetBytes
}

func newMockAssetStore() *mockAssetStore {
	return &mockAssetStore{assets: make(map[string]project.AssetBytes)}
}

func (m *mockAssetStore) AddAsset(id, name, mime string, data []byte) {
	m.assets[id] = project.AssetBytes{Name: name, MIME: mime, Data: data}
}

func (m *mockAssetStore) ProjectMediaList(ctx context.Context, projectID string) ([]project.AssetRef, error) {
	refs := make([]project.AssetRef, 0, len(m.assets))
	for id, a := range m.assets {
		refs = append(refs, project.AssetRef{ID: id, Name: a.Name, MIME: a.MIME, Size: len(a.Data)})
	}
	return refs, nil
}

func (m *mockAssetStore) ProjectMediaData(ctx context.Context, ownerID, id string) (project.AssetBytes, error) {
	if a, ok := m.assets[id]; ok {
		return a, nil
	}
	return project.AssetBytes{}, project.ErrNotFound
}

func main() {
	log.Println("=== IDEAVEN Android Export Verification ===")

	// 1. Generate the HTML using StandaloneHTMLWithAssets
	log.Println("Generating standalone HTML with assets...")
	testImageData, err := base64.StdEncoding.DecodeString(testImageBase64)
	if err != nil {
		log.Fatalf("Failed to decode test image: %v", err)
	}

	assetBundle := map[string]string{
		"test-image": "assets/test-image.png",
	}
	assetFiles := map[string][]byte{
		"assets/test-image.png": testImageData,
	}

	html, err := project.StandaloneHTMLWithAssets(
		"Test Export Project",
		[]byte(testModelJSON),
		"", // empty asset base for offline-capable export
		assetBundle,
		assetFiles,
	)
	if err != nil {
		log.Fatalf("StandaloneHTMLWithAssets failed: %v", err)
	}
	log.Printf("Generated HTML size: %d bytes", len(html))

	// 2. Package assets for Android using the production function
	log.Println("Packaging Android assets...")
	mockStore := newMockAssetStore()
	mockStore.AddAsset("test-image", "test-image.png", "image/png", testImageData)

	resolved, _ := project.ResolveAssetDependencies(
		context.Background(),
		[]byte(testModelJSON),
		mockStore,
		"test-owner",
	)
	androidAssetFiles, _ := project.PackageAndroidAssets(resolved)
	log.Printf("Packaged %d Android assets", len(androidAssetFiles))

	// 3. Generate the Android project ZIP using production WriteAndroidProject
	log.Println("Generating Android project ZIP via WriteAndroidProject...")
	var buf bytes.Buffer
	err = project.WriteAndroidProject(&buf, "Test Export Project", "test-export-project", html, "apk", androidAssetFiles)
	if err != nil {
		log.Fatalf("WriteAndroidProject failed: %v", err)
	}
	log.Printf("Generated Android project ZIP: %d bytes", buf.Len())

	// 4. Extract the generated project. When OUTPUT_DIR is set (CI), the
	// project is preserved at $OUTPUT_DIR/android-project so the workflow's
	// Gradle step can build the debug APK from it; otherwise a scratch
	// temp dir is used and removed on exit.
	outputDir := os.Getenv("OUTPUT_DIR")
	preserveProject := outputDir != ""
	var tmpDir string
	if preserveProject {
		if err := os.MkdirAll(outputDir, 0755); err != nil {
			log.Fatalf("Failed to create output dir: %v", err)
		}
		tmpDir = filepath.Join(outputDir, "android-project")
		if err := os.RemoveAll(tmpDir); err != nil {
			log.Fatalf("Failed to clear preserved project dir: %v", err)
		}
		if err := os.MkdirAll(tmpDir, 0755); err != nil {
			log.Fatalf("Failed to create preserved project dir: %v", err)
		}
		log.Printf("Extracting generated project to (preserved for CI Gradle build): %s", tmpDir)
	} else {
		tmpDir, err = os.MkdirTemp("", "ideaven-android-*")
		if err != nil {
			log.Fatalf("Failed to create temp dir: %v", err)
		}
		defer os.RemoveAll(tmpDir)
		log.Printf("Extracting to: %s", tmpDir)
	}

	if err := extractZip(bytes.NewReader(buf.Bytes()), int64(buf.Len()), tmpDir); err != nil {
		log.Fatalf("Failed to extract ZIP: %v", err)
	}

	// 5. Verify the generated project structure
	log.Println("Verifying project structure...")
	if err := verifyProjectStructure(tmpDir); err != nil {
		log.Fatalf("Project structure verification failed: %v", err)
	}

	// 6. Verify the embedded Gradle Wrapper JAR
	log.Println("Verifying Gradle Wrapper JAR...")
	if err := verifyWrapperJar(tmpDir); err != nil {
		log.Fatalf("Wrapper JAR verification failed: %v", err)
	}

	// 7. Verify gradle-wrapper.properties
	log.Println("Verifying gradle-wrapper.properties...")
	if err := verifyWrapperProperties(tmpDir); err != nil {
		log.Fatalf("Wrapper properties verification failed: %v", err)
	}

	// 8. Run gradlew --version (verify script is correct)
	log.Println("Verifying gradlew script...")
	if err := verifyGradlewScript(tmpDir); err != nil {
		log.Fatalf("gradlew script verification failed: %v", err)
	}

	// 9. The Gradle debug build itself is executed by the CI workflow
	// (./gradlew assembleDebug in the preserved project); this tool only
	// generates and verifies the project ZIP. Locally there is no
	// Java/Android SDK requirement to run this verifier.
	log.Println("Gradle build is executed by CI against the extracted project (requires Java 17 + Android SDK)")

	// 10. If an APK was built inside the extracted project ahead of time,
	// verify it and copy it to OUTPUT_DIR. In CI the APK appears only
	// after this tool exits, so CI verifies the workflow-built APK itself
	// (apkanalyzer application ID + bundled-asset SHA256).
	apkPath := filepath.Join(tmpDir, "app", "build", "outputs", "apk", "debug", "app-debug.apk")
	log.Println("Checking for generated APK...")
	apkInfo, err := verifyAPK(apkPath)
	if err != nil {
		// In local env without Java/SDK, the APK won't exist yet - that's expected
		if os.IsNotExist(err) {
			log.Printf("  APK not yet built (expected in local env without Java/SDK)")
			log.Printf("  CI will execute ./gradlew assembleDebug --no-daemon to generate it")
		} else {
			log.Fatalf("APK verification failed: %v", err)
		}
	} else {
		// 11. Copy APK to a known location for GitHub Actions artifact upload
		destDir := outputDir
		if destDir == "" {
			destDir = "."
		}
		destPath := filepath.Join(destDir, "app-debug.apk")
		if err := copyFile(apkPath, destPath); err != nil {
			log.Fatalf("Failed to copy APK to output: %v", err)
		}
		log.Printf("APK copied to: %s", destPath)

		// Print summary for CI
		fmt.Println("\n=== BUILD SUMMARY ===")
		fmt.Printf("APK Path: %s\n", destPath)
		fmt.Printf("APK Size: %d bytes\n", apkInfo.size)
		fmt.Printf("APK SHA256: %s\n", apkInfo.sha256)
		fmt.Printf("Application ID: %s (expected; verified by CI via apkanalyzer)\n", "dev.ideaven.export.testexportproject")
		fmt.Printf("Gradle Version: %s\n", apkInfo.gradleVersion)
		fmt.Printf("AGP Version: 8.5.2\n")
		fmt.Printf("JDK Version: 17\n")
		fmt.Printf("Android SDK: API 34\n")
		fmt.Println("=== BUILD SUCCESSFUL ===")
	}
}

func extractZip(reader *bytes.Reader, size int64, dest string) error {
	zr, err := zip.NewReader(reader, size)
	if err != nil {
		return err
	}
	for _, f := range zr.File {
		fpath := filepath.Join(dest, f.Name)
		if f.FileInfo().IsDir() {
			os.MkdirAll(fpath, 0755)
			continue
		}
		if err := os.MkdirAll(filepath.Dir(fpath), 0755); err != nil {
			return err
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		outFile, err := os.Create(fpath)
		if err != nil {
			rc.Close()
			return err
		}
		_, err = io.Copy(outFile, rc)
		rc.Close()
		outFile.Close()
		if err != nil {
			return err
		}
		// Make gradlew executable
		if f.Name == "gradlew" {
			os.Chmod(fpath, 0755)
		}
	}
	return nil
}

func verifyProjectStructure(root string) error {
	required := []string{
		"settings.gradle.kts",
		"build.gradle.kts",
		"gradle.properties",
		"app/build.gradle.kts",
		"app/src/main/AndroidManifest.xml",
		"app/src/main/java/dev/ideaven/export/testexportproject/MainActivity.kt",
		"app/src/main/assets/index.html",
		// packageAndroidAssets prefixes the first 8 chars of the asset ID
		// ("test-image" -> "test-ima") to the original filename. AGP then
		// packages this file into the APK as assets/test-ima-test-image.png.
		"app/src/main/assets/test-ima-test-image.png",
		"app/src/main/res/values/styles.xml",
		"README.md",
		".github/workflows/build-android.yml",
		"gradlew",
		"gradlew.bat",
		"gradle/wrapper/gradle-wrapper.jar",
		"gradle/wrapper/gradle-wrapper.properties",
	}
	for _, req := range required {
		path := filepath.Join(root, req)
		if _, err := os.Stat(path); os.IsNotExist(err) {
			return fmt.Errorf("missing required file: %s", req)
		}
		log.Printf("  Found: %s", req)
	}
	return nil
}

func verifyWrapperJar(root string) error {
	jarPath := filepath.Join(root, "gradle", "wrapper", "gradle-wrapper.jar")
	data, err := os.ReadFile(jarPath)
	if err != nil {
		return err
	}
	log.Printf("  Wrapper JAR size: %d bytes", len(data))

	// Verify SHA256
	hash := sha256.Sum256(data)
	actualSHA256 := hex.EncodeToString(hash[:])
	expectedSHA256 := "cb0da6751c2b753a16ac168bb354870ebb1e162e9083f116729cec9c781156b8"
	log.Printf("  SHA256: %s", actualSHA256)
	if actualSHA256 != expectedSHA256 {
		return fmt.Errorf("SHA256 mismatch: expected %s, got %s", expectedSHA256, actualSHA256)
	}
	log.Printf("  SHA256 matches official Gradle 8.7 wrapper JAR!")

	// Verify it's a valid ZIP with expected entries
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return fmt.Errorf("not a valid ZIP: %v", err)
	}
	foundManifest := false
	foundMain := false
	for _, f := range zr.File {
		if f.Name == "META-INF/MANIFEST.MF" {
			foundManifest = true
		}
		if f.Name == "org/gradle/wrapper/GradleWrapperMain.class" {
			foundMain = true
		}
	}
	if !foundManifest {
		return fmt.Errorf("missing META-INF/MANIFEST.MF")
	}
	if !foundMain {
		return fmt.Errorf("missing org/gradle/wrapper/GradleWrapperMain.class")
	}
	log.Printf("  Contains expected JAR entries")
	return nil
}

func verifyWrapperProperties(root string) error {
	propsPath := filepath.Join(root, "gradle", "wrapper", "gradle-wrapper.properties")
	data, err := os.ReadFile(propsPath)
	if err != nil {
		return err
	}
	content := string(data)
	log.Printf("  Properties content:\n%s", content)

	// Verify Gradle 8.7
	if !strings.Contains(content, "gradle-8.7-bin.zip") {
		return fmt.Errorf("not using gradle-8.7-bin.zip")
	}
	// Verify distributionSha256Sum
	expectedDistSHA256 := "194717442575a6f96e1c1befa2c30e9a4fc90f701d7aee33eb879b79e7ff05c0"
	if !strings.Contains(content, expectedDistSHA256) {
		return fmt.Errorf("missing or incorrect distributionSha256Sum")
	}
	log.Printf("  Uses Gradle 8.7 with correct distribution checksum")
	return nil
}

func verifyGradlewScript(root string) error {
	gradlewPath := filepath.Join(root, "gradlew")
	data, err := os.ReadFile(gradlewPath)
	if err != nil {
		return err
	}
	content := string(data)
	if !strings.HasPrefix(content, "#!/bin/sh") {
		return fmt.Errorf("gradlew missing shebang")
	}
	if !strings.Contains(content, "org.gradle.wrapper.GradleWrapperMain") {
		return fmt.Errorf("gradlew doesn't invoke GradleWrapperMain")
	}
	log.Printf("  gradlew script verified (requires Java 17 to execute)")
	return nil
}

type apkInfo struct {
	size          int64
	sha256        string
	gradleVersion string
}

func verifyAPK(apkPath string) (apkInfo, error) {
	info := apkInfo{}
	if _, err := os.Stat(apkPath); os.IsNotExist(err) {
		return info, err
	}

	// Get file info
	fi, err := os.Stat(apkPath)
	if err != nil {
		return info, err
	}
	info.size = fi.Size()
	if info.size == 0 {
		return info, fmt.Errorf("APK is empty")
	}

	// Calculate SHA256
	data, err := os.ReadFile(apkPath)
	if err != nil {
		return info, err
	}
	hash := sha256.Sum256(data)
	info.sha256 = hex.EncodeToString(hash[:])

	// Try to extract application ID from APK (it's a ZIP)
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return info, fmt.Errorf("APK is not a valid ZIP: %v", err)
	}

	// Look for AndroidManifest.xml in the APK. The application ID is NOT
	// parsed here: APK manifests are binary XML, so grepping for a
	// package attribute is unreliable. CI verifies the application ID
	// authoritatively via `apkanalyzer manifest application-id`.
	foundManifest := false
	for _, f := range zr.File {
		if f.Name == "AndroidManifest.xml" {
			foundManifest = true
			break
		}
	}
	if !foundManifest {
		return info, fmt.Errorf("APK missing AndroidManifest.xml")
	}

	// The required bundled fixture asset must be present in the APK under
	// its exact packaged path, byte-for-byte identical to the fixture PNG.
	expectedAsset := "assets/test-ima-test-image.png"
	fixtureData, err := base64.StdEncoding.DecodeString(testImageBase64)
	if err != nil {
		return info, fmt.Errorf("failed to decode fixture PNG: %v", err)
	}
	expectedHash := sha256.Sum256(fixtureData)
	expectedSHA256 := hex.EncodeToString(expectedHash[:])
	foundAsset := false
	for _, f := range zr.File {
		if f.Name == expectedAsset {
			foundAsset = true
			rc, err := f.Open()
			if err != nil {
				return info, err
			}
			assetData, err := io.ReadAll(rc)
			rc.Close()
			if err != nil {
				return info, err
			}
			actualHash := sha256.Sum256(assetData)
			actualSHA256 := hex.EncodeToString(actualHash[:])
			if actualSHA256 != expectedSHA256 {
				return info, fmt.Errorf("bundled asset %s SHA256 mismatch: fixture %s, APK %s", expectedAsset, expectedSHA256, actualSHA256)
			}
			log.Printf("  Bundled asset %s verified (SHA256 %s)", expectedAsset, actualSHA256)
			break
		}
	}
	if !foundAsset {
		return info, fmt.Errorf("APK missing required bundled asset %s", expectedAsset)
	}

	return info, nil
}

func copyFile(src, dst string) error {
	data, err := os.ReadFile(src)
	if err != nil {
		return err
	}
	return os.WriteFile(dst, data, 0644)
}
