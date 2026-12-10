package project

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"time"

	"ideaven/apps/api/internal/build"
	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/user"
)

// AndroidBuildHandler handles the Android APK/AAB build endpoint.
type AndroidBuildHandler struct {
	service   *Service
	builder   *build.AndroidBuilder
	buildStore *BuildArtifactStore
	auth      Authenticator
	cookie    config.CookieConfig
}

// currentUser resolves the session cookie to a user or a 401.
func (h *AndroidBuildHandler) currentUser(r *http.Request) (*user.User, error) {
	cookie, err := r.Cookie(h.cookie.Name)
	if err != nil || cookie.Value == "" {
		return nil, httpx.Errorf(http.StatusUnauthorized, httpx.CodeUnauthorized, "Sign in to continue.")
	}
	found, err := h.auth.Authenticate(r.Context(), cookie.Value)
	if err != nil {
		return nil, toHTTPX(err)
	}
	return found, nil
}

// NewAndroidBuildHandler creates a new Android build handler.
func NewAndroidBuildHandler(service *Service, builder *build.AndroidBuilder, buildStore *BuildArtifactStore, auth Authenticator, cookie config.CookieConfig) *AndroidBuildHandler {
	return &AndroidBuildHandler{
		service:    service,
		builder:    builder,
		buildStore: buildStore,
		auth:       auth,
		cookie:     cookie,
	}
}

// BuildAndroidRequest is the request body for starting an Android build.
type BuildAndroidRequest struct {
	BuildType     string                  `json:"buildType"` // "debug", "release-apk", "release-aab"
	SigningConfig *build.AndroidSigningConfig `json:"signingConfig,omitempty"`
	TimeoutSeconds int                    `json:"timeoutSeconds,omitempty"`
}

// BuildAndroidResponse is the response for the Android build.
type BuildAndroidResponse struct {
	BuildID     string `json:"buildId"`
	Status      string `json:"status"`
	ArtifactURL string `json:"artifactUrl,omitempty"`
	Checksum    string `json:"checksum,omitempty"`
	Size        int    `json:"size,omitempty"`
	Error       string `json:"error,omitempty"`
}

// BuildAndroid handles POST /api/projects/{id}/build/android
// Starts an Android APK/AAB build and returns the result.
func (h *AndroidBuildHandler) BuildAndroid(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	projectID := r.PathValue("id")
	project, err := h.service.Get(r.Context(), current.ID, projectID)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	var req BuildAndroidRequest
	if err := httpx.DecodeJSON(w, r, &req, 16<<10); err != nil {
		httpx.WriteError(w, err)
		return
	}

	// Validate build type
	validBuildTypes := map[string]bool{
		"debug":       true,
		"release-apk": true,
		"release-aab": true,
	}
	if !validBuildTypes[req.BuildType] {
		httpx.WriteError(w, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation,
			"Invalid build type. Must be one of: debug, release-apk, release-aab"))
		return
	}

	// For release builds, signing config is required
	if req.BuildType != "debug" && req.SigningConfig == nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusBadRequest, httpx.CodeValidation,
			"Signing configuration is required for release builds"))
		return
	}

	// Validate project model for export
	if _, err := validatedExportModel(project.Model); err != nil {
		httpx.WriteError(w, err)
		return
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

	// Generate standalone HTML with bundled assets
	html, err := StandaloneHTMLWithAssets(project.Name, project.Model, "", assetBundle, assetFiles)
	if err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal,
			"Could not build the export HTML. Try again shortly."))
		return
	}

	// Generate the Android project ZIP
	var buf bytes.Buffer
	if err := writeAndroidProject(&buf, project.Name, project.Slug, html, req.BuildType, assetFiles); err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal,
			"Could not build the Android project. Try again shortly."))
		return
	}

	// Set up build configuration
	timeout := 5 * time.Minute
	if req.TimeoutSeconds > 0 {
		timeout = time.Duration(req.TimeoutSeconds) * time.Second
	}
	if timeout > 30*time.Minute {
		timeout = 30 * time.Minute
	}

	buildConfig := build.AndroidBuildConfig{
		ProjectID:   project.ID,
		ProjectName: project.Name,
		Slug:        project.Slug,
		ModelJSON:   project.Model,
		AssetFiles:  assetFiles,
		BuildType:   req.BuildType,
		SigningConfig: req.SigningConfig,
		Timeout:     timeout,
		ProjectZip:  buf.Bytes(),
	}

	// Run the build
	ctx, cancel := context.WithTimeout(r.Context(), timeout+30*time.Second)
	defer cancel()

	result := h.builder.BuildAndroidProject(ctx, buildConfig)

	// Store build record
	buildRecord := BuildRecord{
		BuildID:    result.BuildID,
		Origin:     "android-build",
		Status:     map[bool]string{true: "success", false: "failed"}[result.OK],
		Checksum:   result.Checksum,
		Size:       result.Size,
		Error:      result.Error,
		FailedStep: result.Error,
		CreatedAt:  time.Now().UTC().Add(-time.Duration(result.DurationMs) * time.Millisecond),
		FinishedAt: time.Now().UTC(),
	}
	_ = h.service.AddBuild(r.Context(), current.ID, project.ID, buildRecord)

	// Store artifact if successful
	var artifactURL string
	if result.OK && len(result.Artifact) > 0 {
		artifactID, err := h.buildStore.StoreArtifact(r.Context(), current.ID, project.ID, result.BuildID, result.Artifact, result.Checksum, result.BuildType)
		if err == nil {
			artifactURL = fmt.Sprintf("/api/projects/%s/builds/%s/artifact/%s", project.ID, result.BuildID, artifactID)
		}
	}

	response := BuildAndroidResponse{
		BuildID:     result.BuildID,
		Status:      map[bool]string{true: "success", false: "failed"}[result.OK],
		ArtifactURL: artifactURL,
		Checksum:    result.Checksum,
		Size:        result.Size,
		Error:       result.Error,
	}

	httpx.WriteJSON(w, http.StatusOK, response)
}

// GetAndroidBuildStatus handles GET /api/projects/{id}/builds/android/{buildId}
func (h *AndroidBuildHandler) GetAndroidBuildStatus(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	projectID := r.PathValue("id")
	buildID := r.PathValue("buildId")

	// Verify ownership
	_, err = h.service.Get(r.Context(), current.ID, projectID)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	// Get build record
	builds, err := h.service.ListBuilds(r.Context(), current.ID, projectID)
	if err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusInternalServerError, httpx.CodeInternal, "Could not fetch build history"))
		return
	}

	var buildRecord *BuildRecord
	for _, b := range builds {
		if b.BuildID == buildID {
			buildRecord = &b
			break
		}
	}

	if buildRecord == nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusNotFound, httpx.CodeNotFound, "Build not found"))
		return
	}

	// Check if artifact exists
	artifactURL := ""
	if buildRecord.Status == "success" && buildRecord.Checksum != "" {
		artifactURL = fmt.Sprintf("/api/projects/%s/builds/%s/artifact", projectID, buildID)
	}

	response := BuildAndroidResponse{
		BuildID:     buildRecord.BuildID,
		Status:      buildRecord.Status,
		ArtifactURL: artifactURL,
		Checksum:    buildRecord.Checksum,
		Size:        buildRecord.Size,
		Error:       buildRecord.Error,
	}

	httpx.WriteJSON(w, http.StatusOK, response)
}

// DownloadAndroidArtifact handles GET /api/projects/{id}/builds/{buildId}/artifact
func (h *AndroidBuildHandler) DownloadAndroidArtifact(w http.ResponseWriter, r *http.Request) {
	current, err := h.currentUser(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	projectID := r.PathValue("id")
	buildID := r.PathValue("buildId")
	artifactID := r.PathValue("artifactId")

	// Verify ownership
	_, err = h.service.Get(r.Context(), current.ID, projectID)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	// Retrieve artifact
	artifact, err := h.buildStore.GetArtifact(r.Context(), current.ID, projectID, buildID, artifactID)
	if err != nil {
		httpx.WriteError(w, httpx.Errorf(http.StatusNotFound, httpx.CodeNotFound, "Artifact not found"))
		return
	}

	// Determine content type based on build type
	contentType := "application/vnd.android.package-archive"
	if artifact.Metadata["buildType"] == "release-aab" {
		contentType = "application/x-android-app-bundle"
	}

	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", artifact.Filename))
	w.Header().Set("X-Checksum-SHA256", artifact.Checksum)
	w.Header().Set("X-Artifact-Size", fmt.Sprintf("%d", artifact.Size))
	_, _ = w.Write(artifact.Data)
}