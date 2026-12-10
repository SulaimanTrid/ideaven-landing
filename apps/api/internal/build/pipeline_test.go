package build

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

// capture is a test Emitter that records states and logs.
type capture struct {
	states []State
	logs   []Entry
}

func (c *capture) Log(e Entry)   { c.logs = append(c.logs, e) }
func (c *capture) State(s State) { c.states = append(c.states, s) }

func (c *capture) codes() []string {
	var out []string
	for _, l := range c.logs {
		if l.Code != "" {
			out = append(out, l.Code)
		}
	}
	return out
}

func (c *capture) hasCode(code string) bool {
	for _, s := range c.codes() {
		if s == code {
			return true
		}
	}
	return false
}

func blocklyApp() Request {
	ws := map[string]any{
		"blocks": map[string]any{
			"languageVersion": 0,
			"blocks": []any{
				map[string]any{
					"type": "ideaven_on_start",
					"inputs": map[string]any{
						"DO": map[string]any{
							"block": map[string]any{
								"type":   "ideaven_set_text",
								"fields": map[string]any{"COMPONENT": "appTitle", "TEXT": "Hi"},
							},
						},
					},
				},
			},
		},
	}
	raw, _ := json.Marshal(ws)
	return Request{
		ProjectID:        "p1",
		Origin:           "blockly",
		BlocklyWorkspace: raw,
		Files: []File{
			{Path: "main.js", Content: "Ideaven.onStart(() => {\n  Ideaven.setText('appTitle', 'Hi');\n});\n"},
		},
	}
}

// Scenario 1: Blockly-generated sample builds successfully.
func TestScenarioBlocklySuccess(t *testing.T) {
	c := &capture{}
	res := NewPipeline().Run(context.Background(), blocklyApp(), c)
	if !res.OK || res.State != StateSuccess {
		t.Fatalf("state=%s ok=%v, want success", res.State, res.OK)
	}
	if res.Checksum == "" || res.Size == 0 {
		t.Fatal("missing artifact checksum/size")
	}
	// Log entries carry the required structured fields.
	for _, l := range c.logs {
		if l.Timestamp == "" || l.BuildID == "" || l.ProjectID != "p1" || l.Stage == "" || l.Severity == "" {
			t.Fatalf("log entry missing structured fields: %+v", l)
		}
	}
	// Terminal state reached exactly once.
	if got := countState(c.states, StateSuccess); got != 1 {
		t.Fatalf("success emitted %d times", got)
	}
}

// Scenario 2: conventionally written source builds successfully.
func TestScenarioManualSuccess(t *testing.T) {
	c := &capture{}
	res := NewPipeline().Run(context.Background(), Request{
		ProjectID: "p2",
		Origin:    "manual",
		Files: []File{
			{Path: "src/app.ts", Content: "import { onStart } from '@ideaven/runtime';\nonStart(() => {\n  console.log('ready');\n});\n"},
		},
		Dependencies: []string{"@ideaven/runtime"},
	}, c)
	if !res.OK || res.State != StateSuccess {
		t.Fatalf("state=%s ok=%v, want success", res.State, res.OK)
	}
}

// Scenario 3: an intentional syntax error fails source validation.
func TestScenarioSyntaxError(t *testing.T) {
	c := &capture{}
	res := NewPipeline().Run(context.Background(), Request{
		ProjectID: "p3",
		Origin:    "manual",
		Files:     []File{{Path: "bad.js", Content: "Ideaven.onStart(() => {\n  broken(\n"}},
	}, c)
	if res.OK || res.State != StateFailed {
		t.Fatalf("state=%s ok=%v, want failed", res.State, res.OK)
	}
	if !c.hasCode(CodeInvalidSource) {
		t.Fatalf("missing %s in %v", CodeInvalidSource, c.codes())
	}
}

// Scenario 4a: a non-allowlisted dependency is rejected.
func TestScenarioMissingDependencyRejected(t *testing.T) {
	c := &capture{}
	res := NewPipeline().Run(context.Background(), Request{
		ProjectID: "p4",
		Origin:    "manual",
		Files:     []File{{Path: "a.js", Content: "import x from 'left-pad';\n"}},
	}, c)
	if res.OK || res.State != StateFailed {
		t.Fatalf("state=%s ok=%v, want failed", res.State, res.OK)
	}
	if !c.hasCode(CodeDependencyRejected) {
		t.Fatalf("missing %s in %v", CodeDependencyRejected, c.codes())
	}
}

// Scenario 4b: a local import to a missing file reports a missing dependency.
func TestScenarioMissingLocalFile(t *testing.T) {
	c := &capture{}
	res := NewPipeline().Run(context.Background(), Request{
		ProjectID: "p4b",
		Origin:    "manual",
		Files:     []File{{Path: "a.js", Content: "import './nope';\n"}},
	}, c)
	if res.OK || res.State != StateFailed {
		t.Fatalf("state=%s ok=%v, want failed", res.State, res.OK)
	}
	found := false
	for _, i := range res.Issues {
		if i.Code == CodeMissingDependency {
			found = true
		}
	}
	if !found {
		t.Fatalf("missing %s in issues %+v", CodeMissingDependency, res.Issues)
	}
}

// Scenario 5: a cancelled build ends cancelled, never success.
func TestScenarioCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	c := &capture{}
	res := NewPipeline().Run(ctx, blocklyApp(), c)
	if res.State != StateCancelled || res.OK {
		t.Fatalf("state=%s ok=%v, want cancelled", res.State, res.OK)
	}
	if c.hasCode(CodeCompileFailed) || res.OK {
		t.Fatal("cancelled build must not report compile success")
	}
}

// Timeout produces a cancelled run with the timeout code.
func TestScenarioTimeout(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Nanosecond)
	defer cancel()
	// Wait for the context to be cancelled deterministically.
	<-ctx.Done()
	c := &capture{}
	res := NewPipeline().Run(ctx, blocklyApp(), c)
	if res.State != StateCancelled {
		t.Fatalf("state=%s, want cancelled", res.State)
	}
}

// The state machine rejects contradictory transitions.
func TestStateMachineRejectsContradiction(t *testing.T) {
	if CanTransition(StateSuccess, StateCompiling) {
		t.Fatal("success → compiling must be illegal")
	}
	if !CanTransition(StateVerifying, StateSuccess) {
		t.Fatal("verifying → success must be legal")
	}
	var from State = StateSuccess
	c := &capture{}
	if transition(context.Background(), &from, StateCompiling, "b", "p", c) {
		t.Fatal("illegal transition was accepted")
	}
	if from != StateSuccess {
		t.Fatalf("state changed to %s after rejected transition", from)
	}
}

// Packaging is deterministic and tamper-evident.
func TestPackageDeterministicAndVerified(t *testing.T) {
	req := blocklyApp()
	a1, err := Package(req, "build-1")
	if err != nil {
		t.Fatal(err)
	}
	a2, err := Package(req, "build-1")
	if err != nil {
		t.Fatal(err)
	}
	if a1.Checksum != a2.Checksum {
		t.Fatal("packaging is not deterministic")
	}
	if err := Verify(a1); err != nil {
		t.Fatalf("verify failed: %v", err)
	}
	a1.Data[0] ^= 0xff
	if err := Verify(a1); err == nil {
		t.Fatal("tampered artifact passed verification")
	}
}

// Unsupported extension blocks are flagged as warnings.
func TestUnsupportedBlockWarns(t *testing.T) {
	ws, _ := json.Marshal(map[string]any{
		"blocks": map[string]any{"blocks": []any{map[string]any{"type": "ext:foo_bar"}}},
	})
	c := &capture{}
	res := NewPipeline().Run(context.Background(), Request{
		ProjectID: "p5", Origin: "blockly", BlocklyWorkspace: ws,
		Files: []File{{Path: "main.js", Content: "// generated\n"}},
	}, c)
	if !res.OK {
		t.Fatalf("unsupported block should warn, not fail: %+v", res.Issues)
	}
	if !c.hasCode(CodeUnsupportedBlock) {
		t.Fatalf("missing %s warning", CodeUnsupportedBlock)
	}
}

// Malformed Blockly workspace JSON fails validation without panicking.
func TestMalformedBlocklyRejected(t *testing.T) {
	c := &capture{}
	res := NewPipeline().Run(context.Background(), Request{
		ProjectID: "p6", Origin: "blockly",
		BlocklyWorkspace: json.RawMessage(`{ not valid json `),
		Files:            []File{{Path: "main.js", Content: "// x\n"}},
	}, c)
	if res.OK || res.State != StateFailed {
		t.Fatalf("state=%s ok=%v, want failed", res.State, res.OK)
	}
	if !c.hasCode(CodeInvalidBlockly) {
		t.Fatalf("missing %s in %v", CodeInvalidBlockly, c.codes())
	}
}

// An empty project (no files, no workspace) fails structure validation.
func TestEmptyProjectRejected(t *testing.T) {
	c := &capture{}
	res := NewPipeline().Run(context.Background(), Request{ProjectID: "p7"}, c)
	if res.OK || res.State != StateFailed {
		t.Fatalf("state=%s ok=%v, want failed", res.State, res.OK)
	}
	if !c.hasCode(CodeInvalidStructure) {
		t.Fatalf("missing %s", CodeInvalidStructure)
	}
}

// A large but valid workspace builds without resource exhaustion (bounded pass).
func TestLargeWorkspaceBuilds(t *testing.T) {
	var blocks []any
	for i := 0; i < 2000; i++ {
		blocks = append(blocks, map[string]any{"type": "ideaven_change_score"})
	}
	ws, _ := json.Marshal(map[string]any{"blocks": map[string]any{"blocks": blocks}})
	c := &capture{}
	res := NewPipeline().Run(context.Background(), Request{
		ProjectID: "p8", Origin: "blockly", BlocklyWorkspace: ws,
		Files: []File{{Path: "main.js", Content: "Ideaven.changeScore(1);\n"}},
	}, c)
	if !res.OK {
		t.Fatalf("large valid workspace failed: %+v", res.Issues)
	}
}

func countState(states []State, want State) int {
	n := 0
	for _, s := range states {
		if s == want {
			n++
		}
	}
	return n
}

var _ = strings.TrimSpace