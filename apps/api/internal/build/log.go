package build

import (
	"fmt"
	"time"
)

// Severity levels for a log entry.
const (
	SeverityInfo  = "info"
	SeverityWarn  = "warn"
	SeverityError = "error"
)

// Structured error codes (stable identifiers, not prose).
const (
	CodeInvalidStructure    = "INVALID_STRUCTURE"
	CodeInvalidBlockly      = "INVALID_BLOCKLY_WORKSPACE"
	CodeInvalidSource       = "INVALID_SOURCE"
	CodeUnsupportedBlock    = "UNSUPPORTED_BLOCK"
	CodeInvalidImport       = "INVALID_IMPORT"
	CodeMissingDependency   = "MISSING_DEPENDENCY"
	CodeDependencyRejected  = "DEPENDENCY_REJECTED"
	CodeCompileFailed       = "COMPILE_FAILED"
	CodePackageFailed       = "PACKAGE_FAILED"
	CodeVerifyFailed        = "VERIFY_FAILED"
	CodeTimeout             = "BUILD_TIMEOUT"
	CodeCancelled           = "BUILD_CANCELLED"
	CodeInternal            = "INTERNAL_ERROR"
)

// Entry is one structured log line. It carries everything a beginner needs
// (a human message) and everything a developer needs (stage, severity, error
// code, build/project id, timestamp).
type Entry struct {
	Timestamp string `json:"ts"`
	BuildID   string `json:"buildId"`
	ProjectID string `json:"projectId"`
	Stage     State  `json:"stage"`
	Severity  string `json:"severity"`
	Code      string `json:"code,omitempty"`
	Message   string `json:"message"`
}

// Emitter receives structured log entries and state transitions during a run.
type Emitter interface {
	Log(Entry)
	State(State)
}

// base builds an Entry stamped with the run identity and time.
func base(buildID, projectID string, stage State, severity, code, message string) Entry {
	return Entry{
		Timestamp: time.Now().UTC().Format(time.RFC3339Nano),
		BuildID:   buildID,
		ProjectID: projectID,
		Stage:     stage,
		Severity:  severity,
		Code:      code,
		Message:   message,
	}
}

func info(buildID, projectID string, stage State, message string) Entry {
	return base(buildID, projectID, stage, SeverityInfo, "", message)
}

func warn(buildID, projectID string, stage State, code, message string) Entry {
	return base(buildID, projectID, stage, SeverityWarn, code, message)
}

func fail(buildID, projectID string, stage State, code, message string) Entry {
	return base(buildID, projectID, stage, SeverityError, code, message)
}

// humanizeCode maps a stable code to a beginner-facing explanation (EN).
// Indonesian equivalents are provided by the web layer's i18n; the code is the
// stable key both languages translate.
func humanizeCode(code string) string {
	switch code {
	case CodeInvalidStructure:
		return "The project structure is incomplete."
	case CodeInvalidBlockly:
		return "The Blockly workspace data is not valid."
	case CodeInvalidSource:
		return "Some source files contain errors."
	case CodeUnsupportedBlock:
		return "A block cannot be turned into code yet."
	case CodeInvalidImport:
		return "An import points outside the project."
	case CodeMissingDependency:
		return "A required package is not available."
	case CodeDependencyRejected:
		return "A requested package is not allowed."
	case CodeCompileFailed:
		return "Compilation did not pass."
	case CodePackageFailed:
		return "The build could not be packaged."
	case CodeVerifyFailed:
		return "The artifact failed verification."
	case CodeTimeout:
		return "The build took too long and was stopped."
	case CodeCancelled:
		return "The build was cancelled."
	default:
		return "Something went wrong."
	}
}

var _ = fmt.Sprintf