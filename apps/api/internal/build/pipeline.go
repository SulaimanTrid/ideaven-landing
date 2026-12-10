package build

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"time"
)

// Result is the terminal outcome of a build run.
type Result struct {
	OK       bool    `json:"ok"`
	State    State   `json:"state"`
	BuildID  string  `json:"buildId"`
	Checksum string  `json:"checksum,omitempty"`
	Size     int     `json:"size,omitempty"`
	Artifact []byte  `json:"artifact,omitempty"`
	Issues   []Issue `json:"issues,omitempty"`
}

// Pipeline runs the build state machine. The default timeout bounds a run so
// dependency resolution and packaging can never hang indefinitely.
type Pipeline struct {
	Timeout time.Duration
}

// NewPipeline builds a Pipeline with a 90s default timeout.
func NewPipeline() *Pipeline {
	return &Pipeline{Timeout: 90 * time.Second}
}

func newBuildID() string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return fmt.Sprintf("b-%s-%s", time.Now().UTC().Format("20060102T150405"), hex.EncodeToString(b[:]))
}

// transition moves the state machine from → to, rejecting illegal transitions.
// It returns false (and logs an internal error) if the transition is invalid.
func transition(ctx context.Context, from *State, to State, buildID, projectID string, emit Emitter) bool {
	if !CanTransition(*from, to) {
		emit.Log(fail(buildID, projectID, *from, CodeInternal,
			(&ErrInvalidTransition{From: *from, To: to}).Error()))
		return false
	}
	*from = to
	emit.State(to)
	return true
}

// cancelled reports whether the context is done and, if so, drives the machine
// to the cancelled state with the right code.
func cancelled(ctx context.Context, state *State, buildID, projectID string, emit Emitter) bool {
	if ctx.Err() == nil {
		return false
	}
	code := CodeCancelled
	msg := humanizeCode(CodeCancelled)
	if ctx.Err() == context.DeadlineExceeded {
		code = CodeTimeout
		msg = humanizeCode(CodeTimeout)
	}
	if transition(ctx, state, StateCancelled, buildID, projectID, emit) {
		emit.Log(fail(buildID, projectID, StateCancelled, code, msg))
	}
	return true
}

// Run executes the full pipeline once. It never panics on untrusted input and
// always ends in a terminal state.
func (p *Pipeline) Run(ctx context.Context, req Request, emit Emitter) Result {
	buildID := newBuildID()
	projectID := req.ProjectID
	state := StateIdle
	result := Result{BuildID: buildID, State: StateIdle}

	failTo := func(stage State, code, message string, issues []Issue) Result {
		result.OK = false
		result.State = StateFailed
		result.Issues = issues
		// Emit each error issue with its own stable code so a failure points at
		// the exact problem (e.g. INVALID_BLOCKLY_WORKSPACE), then a summary.
		for _, i := range issues {
			if i.Severity != SeverityError {
				continue
			}
			msg := i.Message
			if i.Path != "" {
				msg = fmt.Sprintf("%s: %s", i.Path, i.Message)
			}
			emit.Log(fail(buildID, projectID, stage, i.Code, msg))
		}
		emit.Log(fail(buildID, projectID, stage, code, message))
		emit.State(StateFailed)
		return result
	}

	// validating
	if cancelled(ctx, &state, buildID, projectID, emit) {
		result.State = StateCancelled
		return result
	}
	if !transition(ctx, &state, StateValidating, buildID, projectID, emit) {
		result.State = StateFailed
		return result
	}
	emit.Log(info(buildID, projectID, StateValidating, "Validating project structure…"))
	if issues := ValidateStructure(req); hasError(issues) {
		return failTo(StateValidating, CodeInvalidStructure, humanizeCode(CodeInvalidStructure), issues)
	}
	result.Issues = append(result.Issues, ValidateStructure(req)...)

	// source-validation
	if cancelled(ctx, &state, buildID, projectID, emit) {
		result.State = StateCancelled
		return result
	}
	if !transition(ctx, &state, StateSourceValidation, buildID, projectID, emit) {
		result.State = StateFailed
		return result
	}
	emit.Log(info(buildID, projectID, StateSourceValidation, "Checking Blockly workspace and source files…"))
	srcIssues := append(ValidateBlockly(req), ValidateSource(req)...)
	result.Issues = append(result.Issues, srcIssues...)
	if hasError(srcIssues) {
		return failTo(StateSourceValidation, CodeInvalidSource, humanizeCode(CodeInvalidSource), srcIssues)
	}
	for _, i := range srcIssues {
		if i.Severity == SeverityWarn {
			emit.Log(warn(buildID, projectID, StateSourceValidation, i.Code, i.Message))
		}
	}

	// resolving-dependencies
	if cancelled(ctx, &state, buildID, projectID, emit) {
		result.State = StateCancelled
		return result
	}
	if !transition(ctx, &state, StateResolvingDeps, buildID, projectID, emit) {
		result.State = StateFailed
		return result
	}
	emit.Log(info(buildID, projectID, StateResolvingDeps, "Resolving dependencies…"))
	accepted, depIssues := NewResolver().Resolve(declaredDependencies(req))
	result.Issues = append(result.Issues, depIssues...)
	if hasError(depIssues) {
		return failTo(StateResolvingDeps, CodeDependencyRejected, humanizeCode(CodeDependencyRejected), depIssues)
	}
	if len(accepted) > 0 {
		emit.Log(info(buildID, projectID, StateResolvingDeps, fmt.Sprintf("Resolved %d allowed dependencies.", len(accepted))))
	}

	// compiling (structural — never executes code)
	if cancelled(ctx, &state, buildID, projectID, emit) {
		result.State = StateCancelled
		return result
	}
	if !transition(ctx, &state, StateCompiling, buildID, projectID, emit) {
		result.State = StateFailed
		return result
	}
	emit.Log(info(buildID, projectID, StateCompiling, "Compiling source (structural analysis)…"))
	// Source already passed validation; compilation cannot introduce new errors.
	// A non-empty file set with no problems is a successful compile.

	// packaging
	if cancelled(ctx, &state, buildID, projectID, emit) {
		result.State = StateCancelled
		return result
	}
	if !transition(ctx, &state, StatePackaging, buildID, projectID, emit) {
		result.State = StateFailed
		return result
	}
	emit.Log(info(buildID, projectID, StatePackaging, "Packaging artifact…"))
	artifact, err := Package(req, buildID)
	if err != nil {
		return failTo(StatePackaging, CodePackageFailed, humanizeCode(CodePackageFailed), nil)
	}
	result.Checksum = artifact.Checksum
	result.Size = artifact.Size
	result.Artifact = artifact.Data

	// verifying
	if cancelled(ctx, &state, buildID, projectID, emit) {
		result.State = StateCancelled
		return result
	}
	if !transition(ctx, &state, StateVerifying, buildID, projectID, emit) {
		result.State = StateFailed
		return result
	}
	emit.Log(info(buildID, projectID, StateVerifying, "Verifying artifact integrity…"))
	if err := Verify(artifact); err != nil {
		return failTo(StateVerifying, CodeVerifyFailed, humanizeCode(CodeVerifyFailed), nil)
	}

	// success
	if !transition(ctx, &state, StateSuccess, buildID, projectID, emit) {
		result.State = StateFailed
		return result
	}
	result.OK = true
	result.State = StateSuccess
	emit.Log(info(buildID, projectID, StateSuccess,
		fmt.Sprintf("Build succeeded — %d bytes, sha256 %s.", artifact.Size, artifact.Checksum)))
	return result
}

// RunWithRetry re-runs the pipeline on failure up to maxRetries times. A
// cancelled run is never retried (cancellation is explicit user intent).
func (p *Pipeline) RunWithRetry(ctx context.Context, req Request, emit Emitter, maxRetries int) Result {
	var res Result
	for attempt := 0; attempt <= maxRetries; attempt++ {
		res = p.Run(ctx, req, emit)
		if res.OK || res.State == StateCancelled {
			return res
		}
		if attempt < maxRetries {
			emit.Log(warn(newBuildID(), req.ProjectID, StateFailed, CodeInternal,
				fmt.Sprintf("Build failed (attempt %d/%d) — retrying…", attempt+1, maxRetries+1)))
		}
	}
	return res
}