// Package build is IDEAVEN's project build pipeline: the state machine,
// source validation, safe dependency resolution, packaging, verification, and
// structured logging that every project build (Blockly-generated or
// conventional source) runs through. It never executes untrusted code and
// never shells out — compilation is structural analysis (extsrc), the same
// honest rule the extension build worker uses.
package build

import "fmt"

// State is one step of the build state machine. idle is the client-side state
// before a run starts; the pipeline itself begins at validating.
type State string

const (
	StateIdle                State = "idle"
	StateValidating          State = "validating"
	StateSourceValidation    State = "source-validation"
	StateResolvingDeps       State = "resolving-dependencies"
	StateCompiling           State = "compiling"
	StatePackaging           State = "packaging"
	StateVerifying           State = "verifying"
	StateSuccess             State = "success"
	StateFailed              State = "failed"
	StateCancelled           State = "cancelled"
)

// terminal reports whether the state ends a run (no further transitions).
func (s State) terminal() bool {
	return s == StateSuccess || s == StateFailed || s == StateCancelled
}

// allowedTransitions is the ONLY legal transition graph. A transition not in
// this map is a programming error and is rejected — the pipeline can never
// enter a contradictory state (e.g. success → compiling).
var allowedTransitions = map[State][]State{
	StateIdle:             {StateValidating, StateCancelled},
	StateValidating:       {StateSourceValidation, StateFailed, StateCancelled},
	StateSourceValidation: {StateResolvingDeps, StateFailed, StateCancelled},
	StateResolvingDeps:    {StateCompiling, StateFailed, StateCancelled},
	StateCompiling:        {StatePackaging, StateFailed, StateCancelled},
	StatePackaging:        {StateVerifying, StateFailed, StateCancelled},
	StateVerifying:        {StateSuccess, StateFailed, StateCancelled},
	StateSuccess:          {},
	StateFailed:           {},
	StateCancelled:        {},
}

// CanTransition reports whether from → to is a legal transition.
func CanTransition(from, to State) bool {
	for _, s := range allowedTransitions[from] {
		if s == to {
			return true
		}
	}
	return false
}

// ErrInvalidTransition is returned when a transition is not allowed.
type ErrInvalidTransition struct {
	From, To State
}

func (e *ErrInvalidTransition) Error() string {
	return fmt.Sprintf("build: invalid state transition %q → %q", e.From, e.To)
}

// AllStates lists every state in pipeline order (idle first).
func AllStates() []State {
	return []State{
		StateIdle, StateValidating, StateSourceValidation, StateResolvingDeps,
		StateCompiling, StatePackaging, StateVerifying, StateSuccess,
		StateFailed, StateCancelled,
	}
}