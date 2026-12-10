package build

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

// AndroidBuildConfig holds the configuration for an Android build.
type AndroidBuildConfig struct {
	ProjectID      string
	ProjectName    string
	Slug           string
	ModelJSON      []byte
	AssetFiles     map[string][]byte
	BuildType      string // "debug", "release-apk", "release-aab"
	SigningConfig  *AndroidSigningConfig
	Timeout        time.Duration
	WorkDir        string // temporary workspace directory
	ProjectZip     []byte // pre-generated Android project ZIP
}

// AndroidSigningConfig holds the signing configuration for release builds.
type AndroidSigningConfig struct {
	KeystorePath   string
	KeystorePass   string
	KeyAlias       string
	KeyPass        string
	StoreType      string // "jks" or "pkcs12"
}

// AndroidBuildResult holds the result of an Android build.
type AndroidBuildResult struct {
	OK         bool
	Artifact   []byte
	Checksum   string
	Size       int
	BuildType  string
	Error      string
	Issues     []Issue
	BuildID    string
	DurationMs int64
}

// AndroidBuilder handles Android Gradle builds.
type AndroidBuilder struct {
	JavaHome      string
	AndroidHome   string
	GradleVersion string
}

// NewAndroidBuilder creates a new AndroidBuilder with environment detection.
func NewAndroidBuilder() *AndroidBuilder {
	return &AndroidBuilder{
		JavaHome:      os.Getenv("JAVA_HOME"),
		AndroidHome:   os.Getenv("ANDROID_HOME"),
		GradleVersion: "8.5",
	}
}

// DetectToolchain validates that the required build tools are available.
func (b *AndroidBuilder) DetectToolchain() (bool, []string) {
	var missing []string

	if b.JavaHome == "" {
		// Try to find java in PATH
		if _, err := exec.LookPath("java"); err != nil {
			missing = append(missing, "Java (JAVA_HOME or java in PATH)")
		}
	}

	if b.AndroidHome == "" {
		// Try common locations
		home := os.Getenv("HOME")
		if home == "" {
			home = os.Getenv("USERPROFILE")
		}
		commonPaths := []string{
			filepath.Join(home, "Android", "Sdk"),
			filepath.Join(home, "Library", "Android", "sdk"),
			"/opt/android-sdk",
			"C:\\Android\\Sdk",
		}
		found := false
		for _, p := range commonPaths {
			if _, err := os.Stat(filepath.Join(p, "platform-tools", "adb")); err == nil {
				b.AndroidHome = p
				found = true
				break
			}
		}
		if !found {
			missing = append(missing, "Android SDK (ANDROID_HOME)")
		}
	}

	// Check for Gradle wrapper or system Gradle
	if _, err := exec.LookPath("gradle"); err != nil {
		// Gradle wrapper will be used from the project
	}

	return len(missing) == 0, missing
}

// BuildAndroidProject extracts the Android project ZIP and runs Gradle to build APK/AAB.
func (b *AndroidBuilder) BuildAndroidProject(ctx context.Context, config AndroidBuildConfig) AndroidBuildResult {
	startTime := time.Now()
	buildID := fmt.Sprintf("android-%s-%d", config.Slug, startTime.Unix())

	result := AndroidBuildResult{
		BuildID:   buildID,
		BuildType: config.BuildType,
	}

	// Create temporary workspace
	workDir := config.WorkDir
	if workDir == "" {
		var err error
		workDir, err = os.MkdirTemp("", "ideaven-android-build-*")
		if err != nil {
			result.Error = fmt.Sprintf("failed to create temp dir: %v", err)
			return result
		}
		defer os.RemoveAll(workDir)
	}

	// Extract the Android project ZIP
	if len(config.ProjectZip) == 0 {
		result.Error = "no project ZIP provided"
		return result
	}
	if err := extractZip(bytes.NewReader(config.ProjectZip), workDir); err != nil {
		result.Error = fmt.Sprintf("failed to extract project: %v", err)
		return result
	}

	// Determine the project directory (should be the extracted root)
	projectDir := workDir

	// Verify Gradle wrapper exists
	gradlewPath := filepath.Join(projectDir, "gradlew")
	if _, err := os.Stat(gradlewPath); err != nil {
		result.Error = "gradlew not found in extracted project"
		return result
	}

	// Make gradlew executable
	if err := os.Chmod(gradlewPath, 0755); err != nil {
		result.Error = fmt.Sprintf("failed to make gradlew executable: %v", err)
		return result
	}

	// Configure signing for release builds
	if config.BuildType != "debug" && config.SigningConfig != nil {
		if err := configureSigning(projectDir, config.SigningConfig); err != nil {
			result.Error = fmt.Sprintf("failed to configure signing: %v", err)
			return result
		}
	}

	// Determine Gradle task
	var gradleTask string
	var expectedArtifactPath string
	switch config.BuildType {
	case "debug":
		gradleTask = "assembleDebug"
		expectedArtifactPath = filepath.Join(projectDir, "app", "build", "outputs", "apk", "debug", "app-debug.apk")
	case "release-apk":
		gradleTask = "assembleRelease"
		expectedArtifactPath = filepath.Join(projectDir, "app", "build", "outputs", "apk", "release", "app-release.apk")
	case "release-aab":
		gradleTask = "bundleRelease"
		expectedArtifactPath = filepath.Join(projectDir, "app", "build", "outputs", "bundle", "release", "app-release.aab")
	default:
		result.Error = fmt.Sprintf("unknown build type: %s", config.BuildType)
		return result
	}

	// Run Gradle build
	buildCtx, cancel := context.WithTimeout(ctx, config.Timeout)
	defer cancel()

	// Use gradlew.bat on Windows, ./gradlew on Unix
	gradlewCmd := "./gradlew"
	if runtime.GOOS == "windows" {
		gradlewCmd = "gradlew.bat"
	}

	cmd := exec.CommandContext(buildCtx, gradlewCmd, gradleTask, "--no-daemon", "--stacktrace")
	cmd.Dir = projectDir
	cmd.Env = append(os.Environ(),
		"JAVA_HOME="+b.JavaHome,
		"ANDROID_HOME="+b.AndroidHome,
		"GRADLE_OPTS=-Xmx2048m -Dorg.gradle.jvmargs=-Xmx2048m",
	)

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		result.Error = fmt.Sprintf("Gradle build failed: %v\nSTDOUT:\n%s\nSTDERR:\n%s", err, stdout.String(), stderr.String())
		return result
	}

	// Verify artifact exists
	artifactData, err := os.ReadFile(expectedArtifactPath)
	if err != nil {
		result.Error = fmt.Sprintf("artifact not found at %s: %v", expectedArtifactPath, err)
		return result
	}

	// Verify artifact integrity
	sum := sha256.Sum256(artifactData)
	checksum := hex.EncodeToString(sum[:])

	// Basic APK/AAB validation
	if !validateAndroidArtifact(artifactData, config.BuildType) {
		result.Error = "artifact validation failed: not a valid APK/AAB"
		return result
	}

	result.OK = true
	result.Artifact = artifactData
	result.Checksum = checksum
	result.Size = len(artifactData)
	result.DurationMs = time.Since(startTime).Milliseconds()

	return result
}

// extractZip extracts a ZIP archive to the destination directory with path traversal protection.
func extractZip(reader io.ReaderAt, dest string) error {
	// Get size for zip.NewReader
	var size int64
	if s, ok := reader.(interface{ Size() int64 }); ok {
		size = s.Size()
	} else if seeker, ok := reader.(io.Seeker); ok {
		pos, _ := seeker.Seek(0, io.SeekCurrent)
		size, _ = seeker.Seek(0, io.SeekEnd)
		seeker.Seek(pos, io.SeekStart)
	} else {
		return fmt.Errorf("reader does not support size or seek")
	}

	zr, err := zip.NewReader(reader, size)
	if err != nil {
		return fmt.Errorf("invalid zip: %w", err)
	}

	for _, f := range zr.File {
		// Path traversal protection
		targetPath := filepath.Join(dest, f.Name)
		if !strings.HasPrefix(targetPath, filepath.Clean(dest)+string(os.PathSeparator)) && targetPath != filepath.Clean(dest) {
			return fmt.Errorf("path traversal attempt: %s", f.Name)
		}

		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(targetPath, f.Mode()); err != nil {
				return err
			}
			continue
		}

		// Create parent directories
		if err := os.MkdirAll(filepath.Dir(targetPath), 0755); err != nil {
			return err
		}

		rc, err := f.Open()
		if err != nil {
			return err
		}

		outFile, err := os.OpenFile(targetPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, f.Mode())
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
	}

	return nil
}

// configureSigning adds signing configuration to the app/build.gradle.kts.
func configureSigning(projectDir string, config *AndroidSigningConfig) error {
	buildGradlePath := filepath.Join(projectDir, "app", "build.gradle.kts")
	content, err := os.ReadFile(buildGradlePath)
	if err != nil {
		return err
	}

	// Add signing config before the closing brace of android block
	signingConfig := fmt.Sprintf(`
    signingConfigs {
        create("release") {
            storeFile = file("%s")
            storePassword = "%s"
            keyAlias = "%s"
            keyPassword = "%s"
            storeType = "%s"
        }
    }
    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = false
        }
    }
`, config.KeystorePath, config.KeystorePass, config.KeyAlias, config.KeyPass, config.StoreType)

	// Find the android block and insert signing config
	androidBlockEnd := strings.LastIndex(string(content), "}")
	if androidBlockEnd == -1 {
		return fmt.Errorf("could not find android block end")
	}

	newContent := string(content[:androidBlockEnd]) + signingConfig + string(content[androidBlockEnd:])
	return os.WriteFile(buildGradlePath, []byte(newContent), 0644)
}

// validateAndroidArtifact performs basic validation of the built artifact.
func validateAndroidArtifact(data []byte, buildType string) bool {
	if len(data) < 4 {
		return false
	}

	// Check ZIP signature (APK and AAB are ZIP-based)
	if data[0] == 0x50 && data[1] == 0x4B { // "PK"
		// Valid ZIP structure
		return true
	}

	return false
}

// AndroidBuildRequest represents a request to build an Android project.
type AndroidBuildRequest struct {
	ProjectID     string
	OwnerID       string
	BuildType     string // "debug", "release-apk", "release-aab"
	SigningConfig *AndroidSigningConfig
	Timeout       time.Duration
}

// AndroidBuildResponse represents the response from an Android build.
type AndroidBuildResponse struct {
	BuildID     string
	Status      string
	ArtifactURL string // for download
	Checksum    string
	Size        int
	Error       string
}