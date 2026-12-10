package build

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"sort"
	"time"
)

// Artifact is a packaged, integrity-checked build output.
type Artifact struct {
	Data     []byte            `json:"data"`
	Checksum string            `json:"checksum"`
	Size     int               `json:"size"`
	Metadata map[string]string `json:"metadata"`
}

// fixedModTime makes the zip reproducible: every entry carries the same
// timestamp so identical inputs yield byte-identical archives.
var fixedModTime = time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)

// Package builds a deterministic zip artifact from the request and stamps it
// with build metadata. The artifact checksum is SHA-256 over the archive.
func Package(req Request, buildID string) (Artifact, error) {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)

	// Sort file paths for deterministic ordering.
	files := make([]File, len(req.Files))
	copy(files, req.Files)
	sort.Slice(files, func(i, j int) bool { return files[i].Path < files[j].Path })

	writeEntry := func(name string, body []byte) error {
		hdr := &zip.FileHeader{Name: name, Method: zip.Deflate, Modified: fixedModTime}
		w, err := zw.CreateHeader(hdr)
		if err != nil {
			return err
		}
		_, err = w.Write(body)
		return err
	}

	for _, f := range files {
		if err := writeEntry(f.Path, []byte(f.Content)); err != nil {
			return Artifact{}, fmt.Errorf("package: write %s: %w", f.Path, err)
		}
	}

	meta := map[string]string{
		"buildId":   buildID,
		"projectId": req.ProjectID,
		"origin":    req.Origin,
		"generator": "ideaven-build/1",
	}
	if len(req.BlocklyWorkspace) > 0 {
		if err := writeEntry("workspace.blockly.json", req.BlocklyWorkspace); err != nil {
			return Artifact{}, fmt.Errorf("package: write workspace: %w", err)
		}
		meta["hasBlocklyWorkspace"] = "true"
	}
	metaJSON, _ := json.MarshalIndent(meta, "", "  ")
	if err := writeEntry("build.json", metaJSON); err != nil {
		return Artifact{}, fmt.Errorf("package: write metadata: %w", err)
	}

	if err := zw.Close(); err != nil {
		return Artifact{}, fmt.Errorf("package: finalize zip: %w", err)
	}

	data := buf.Bytes()
	sum := sha256.Sum256(data)
	return Artifact{
		Data:     data,
		Checksum: hex.EncodeToString(sum[:]),
		Size:     len(data),
		Metadata: meta,
	}, nil
}

// Verify re-checks an artifact's integrity: the checksum must match the bytes
// and the archive must reopen with its metadata and files intact.
func Verify(a Artifact) error {
	sum := sha256.Sum256(a.Data)
	if hex.EncodeToString(sum[:]) != a.Checksum {
		return fmt.Errorf("verify: checksum mismatch")
	}
	zr, err := zip.NewReader(bytes.NewReader(a.Data), int64(len(a.Data)))
	if err != nil {
		return fmt.Errorf("verify: open zip: %w", err)
	}
	hasMeta := false
	for _, f := range zr.File {
		if f.Name == "build.json" {
			hasMeta = true
		}
	}
	if !hasMeta {
		return fmt.Errorf("verify: build.json metadata missing")
	}
	return nil
}