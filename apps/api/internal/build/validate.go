package build

import (
	"encoding/json"
	"regexp"
	"strings"

	"ideaven/apps/api/internal/extsrc"
)

// File is one authored source file in the project (path relative to root).
type File struct {
	Path    string `json:"path"`
	Content string `json:"content"`
}

// Request is everything the pipeline needs to build one project. It is
// transport-agnostic so it can come from the API, a test, or a worker.
type Request struct {
	ProjectID        string            `json:"projectId"`
	Origin           string            `json:"origin"` // blockly | manual | ai
	Files            []File            `json:"files"`
	BlocklyWorkspace json.RawMessage   `json:"blocklyWorkspace,omitempty"`
	Dependencies     []string          `json:"dependencies,omitempty"`
}

// Issue is one validation finding.
type Issue struct {
	Stage    State  `json:"stage"`
	Severity string `json:"severity"`
	Code     string `json:"code"`
	Message  string `json:"message"`
	Path     string `json:"path,omitempty"`
	Line     int    `json:"line,omitempty"`
}

// hasError reports whether any issue is error severity.
func hasError(issues []Issue) bool {
	for _, i := range issues {
		if i.Severity == SeverityError {
			return true
		}
	}
	return false
}

var (
	importFromRe = regexp.MustCompile(`(?m)\bimport\b[^;]*?\bfrom\s*['"]([^'"]+)['"]`)
	importBareRe = regexp.MustCompile(`(?m)\bimport\s*['"]([^'"]+)['"]`)
	requireRe    = regexp.MustCompile(`\brequire\(\s*['"]([^'"]+)['"]\s*\)`)
	safePathRe   = regexp.MustCompile(`^[A-Za-z0-9_./-]+$`)
)

// builtinModules are the runtime-provided specifiers a project may import
// without declaring a dependency.
var builtinModules = map[string]bool{
	"react": true, "react-dom": true, "@ideaven/runtime": true,
}

// ValidateStructure checks the project skeleton and file paths.
func ValidateStructure(req Request) []Issue {
	var issues []Issue
	if len(req.Files) == 0 && len(req.BlocklyWorkspace) == 0 {
		issues = append(issues, Issue{
			Stage: StateValidating, Severity: SeverityError, Code: CodeInvalidStructure,
			Message: "The project has no source files or Blockly workspace to build.",
		})
	}
	seen := map[string]bool{}
	for _, f := range req.Files {
		if f.Path == "" || !safePathRe.MatchString(f.Path) || strings.Contains(f.Path, "..") {
			issues = append(issues, Issue{
				Stage: StateValidating, Severity: SeverityError, Code: CodeInvalidStructure,
				Message: "A file path is missing or unsafe.", Path: f.Path,
			})
			continue
		}
		if seen[f.Path] {
			issues = append(issues, Issue{
				Stage: StateValidating, Severity: SeverityError, Code: CodeInvalidStructure,
				Message: "Two files share the same path.", Path: f.Path,
			})
		}
		seen[f.Path] = true
	}
	return issues
}

// ValidateBlockly checks the Blockly workspace document and reports
// unsupported (extension) blocks as warnings.
func ValidateBlockly(req Request) []Issue {
	if len(req.BlocklyWorkspace) == 0 {
		return nil
	}
	var issues []Issue
	var doc map[string]any
	if err := json.Unmarshal(req.BlocklyWorkspace, &doc); err != nil {
		return append(issues, Issue{
			Stage: StateSourceValidation, Severity: SeverityError, Code: CodeInvalidBlockly,
			Message: "The Blockly workspace is not valid JSON.",
		})
	}
	if _, ok := doc["blocks"]; !ok {
		issues = append(issues, Issue{
			Stage: StateSourceValidation, Severity: SeverityError, Code: CodeInvalidBlockly,
			Message: `The Blockly workspace has no "blocks" section.`,
		})
		return issues
	}
	issues = append(issues, walkBlocklyBlocks(doc["blocks"])...)
	return issues
}

// walkBlocklyBlocks recursively flags extension blocks (type "ext:*") that
// have no generator and would be silently skipped.
func walkBlocklyBlocks(node any) []Issue {
	var issues []Issue
	switch n := node.(type) {
	case map[string]any:
		if t, ok := n["type"].(string); ok && strings.HasPrefix(t, "ext:") {
			issues = append(issues, Issue{
				Stage: StateSourceValidation, Severity: SeverityWarn, Code: CodeUnsupportedBlock,
				Message: "A block from a disabled or missing extension cannot be generated.",
			})
		}
		for _, v := range n {
			issues = append(issues, walkBlocklyBlocks(v)...)
		}
	case []any:
		for _, v := range n {
			issues = append(issues, walkBlocklyBlocks(v)...)
		}
	}
	return issues
}

// ValidateSource runs structural analysis over every authored file (Blockly
// generated code and conventional source alike) and checks imports.
func ValidateSource(req Request) []Issue {
	var issues []Issue
	paths := map[string]bool{}
	for _, f := range req.Files {
		paths[f.Path] = true
	}
	for _, f := range req.Files {
		for _, p := range extsrc.AnalyzeJS(f.Content) {
			sev := SeverityError
			issues = append(issues, Issue{
				Stage: StateSourceValidation, Severity: sev, Code: CodeInvalidSource,
				Message: p.Message, Path: f.Path, Line: p.Line,
			})
		}
		issues = append(issues, validateImports(f, paths)...)
	}
	return issues
}

// validateImports extracts import specifiers and validates each.
func validateImports(f File, paths map[string]bool) []Issue {
	var issues []Issue
	check := func(spec string) {
		switch {
		case strings.HasPrefix(spec, "http://") || strings.HasPrefix(spec, "https://") || strings.HasPrefix(spec, "//"):
			issues = append(issues, Issue{
				Stage: StateSourceValidation, Severity: SeverityError, Code: CodeInvalidImport,
				Message: "Remote imports are not allowed in a project build.", Path: f.Path,
			})
		case strings.HasPrefix(spec, ".") || strings.HasPrefix(spec, "/"):
			// Local import: must resolve to a packaged file.
			clean := strings.TrimPrefix(spec, "./")
			if !paths[clean] && !paths[clean+".ts"] && !paths[clean+".js"] {
				issues = append(issues, Issue{
					Stage: StateResolvingDeps, Severity: SeverityError, Code: CodeMissingDependency,
					Message: "A local import points to a file that is not in the project.", Path: f.Path,
				})
			}
		default:
			// Bare specifier: a dependency, checked in the resolve stage.
		}
	}
	for _, m := range importFromRe.FindAllStringSubmatch(f.Content, -1) {
		check(m[1])
	}
	for _, m := range importBareRe.FindAllStringSubmatch(f.Content, -1) {
		check(m[1])
	}
	for _, m := range requireRe.FindAllStringSubmatch(f.Content, -1) {
		check(m[1])
	}
	return issues
}

// declaredDependencies returns the set of bare specifiers requested by the
// project plus those declared explicitly on the request.
func declaredDependencies(req Request) map[string]bool {
	deps := map[string]bool{}
	for _, d := range req.Dependencies {
		deps[d] = true
	}
	for _, f := range req.Files {
		specs := [][]string{}
		specs = append(specs, importFromRe.FindAllStringSubmatch(f.Content, -1)...)
		specs = append(specs, importBareRe.FindAllStringSubmatch(f.Content, -1)...)
		specs = append(specs, requireRe.FindAllStringSubmatch(f.Content, -1)...)
		for _, m := range specs {
			spec := m[1]
			if strings.HasPrefix(spec, ".") || strings.HasPrefix(spec, "/") ||
				strings.HasPrefix(spec, "http") || strings.HasPrefix(spec, "//") {
				continue
			}
			deps[spec] = true
		}
	}
	return deps
}