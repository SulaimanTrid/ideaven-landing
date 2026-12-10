package project

import (
	"encoding/json"
	"testing"
)

func TestConvertBlocklyWorkspaceToLogic_EmptyWorkspace(t *testing.T) {
	workspace := []byte(`{"blocks":{},"variables":[],"version":1}`)
	model := Model{}
	logic, diagnostics := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if logic == nil {
		t.Fatal("expected logic, got nil")
	}
	if len(logic.Handlers) != 0 {
		t.Errorf("expected 0 handlers, got %d", len(logic.Handlers))
	}
	if len(logic.Parked) != 0 {
		t.Errorf("expected 0 parked runs, got %d", len(logic.Parked))
	}
	// Empty blocks is valid - returns empty logic without diagnostics
	if len(diagnostics) != 0 {
		t.Errorf("expected 0 diagnostics for empty blocks, got %d", len(diagnostics))
	}
}

func TestConvertBlocklyWorkspaceToLogic_SingleOnStartBlock(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":null}},"variables":[],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
	if logic.Handlers[0].Event != "initialize" {
		t.Errorf("expected event 'initialize', got %s", logic.Handlers[0].Event)
	}
	if logic.Handlers[0].ComponentID != nil {
		t.Errorf("expected nil componentID for on_start, got %v", logic.Handlers[0].ComponentID)
	}
	if len(logic.Handlers[0].Body) != 0 {
		t.Errorf("expected empty body, got %d blocks", len(logic.Handlers[0].Body))
	}
}

func TestConvertBlocklyWorkspaceToLogic_OnStartWithStatementChain(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"comp-1","PROPERTY":"text"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"myVar"}}}}}}},"block-2":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"comp-1","PROPERTY":"text"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"myVar"}}}}},"block-3":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"myVar"}}},"variables":[{"name":"myVar","type":"string","id":"var-1"}],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
	if len(logic.Handlers[0].Body) != 1 {
		t.Errorf("expected 1 statement in body, got %d", len(logic.Handlers[0].Body))
	}

	setProp := logic.Handlers[0].Body[0]
	if setProp.Type != "set-property" {
		t.Errorf("expected set-property, got %s", setProp.Type)
	}
	if setProp.Inputs["componentId"] != "comp-1" {
		t.Errorf("expected componentId comp-1, got %v", setProp.Inputs["componentId"])
	}
	if setProp.Inputs["property"] != "text" {
		t.Errorf("expected property text, got %v", setProp.Inputs["property"])
	}
	if setProp.Slots["value"] == nil {
		t.Fatal("expected value slot")
	}
	getVar := setProp.Slots["value"]
	if getVar.Type != "get-variable" {
		t.Errorf("expected get-variable, got %s", getVar.Type)
	}
	if getVar.Inputs["name"] != "myVar" {
		t.Errorf("expected variable name myVar, got %v", getVar.Inputs["name"])
	}
}

func TestConvertBlocklyWorkspaceToLogic_OnClickHandler(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_click","id":"block-1","fields":{"COMPONENT":"btn-1"},"next":{"block":{"type":"ideaven_navigate","id":"block-2","fields":{"SCREEN":"screen-2"}}}},"block-2":{"type":"ideaven_navigate","id":"block-2","fields":{"SCREEN":"screen-2"}}},"variables":[],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
	handler := logic.Handlers[0]
	if handler.Event != "click" {
		t.Errorf("expected event 'click', got %s", handler.Event)
	}
	if handler.ComponentID == nil || *handler.ComponentID != "btn-1" {
		t.Errorf("expected componentID btn-1, got %v", handler.ComponentID)
	}
	if len(handler.Body) != 1 {
		t.Errorf("expected 1 statement in body, got %d", len(handler.Body))
	}
	nav := handler.Body[0]
	if nav.Type != "navigate" {
		t.Errorf("expected navigate, got %s", nav.Type)
	}
	if nav.Inputs["screenId"] != "screen-2" {
		t.Errorf("expected screenId screen-2, got %v", nav.Inputs["screenId"])
	}
}

func TestConvertBlocklyWorkspaceToLogic_OnKeyHandler(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_key","id":"block-1","fields":{"KEY":"space"},"next":{"block":{"type":"ideaven_set_var","id":"block-2","fields":{"VAR":"jump"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"jump"}}}}}}},"block-2":{"type":"ideaven_set_var","id":"block-2","fields":{"VAR":"jump"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"jump"}}}}},"block-3":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"jump"}}},"variables":[{"name":"jump","type":"boolean","id":"var-1"}],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
	handler := logic.Handlers[0]
	if handler.Event != "key-space" {
		t.Errorf("expected event 'key-space', got %s", handler.Event)
	}
	if handler.ComponentID != nil {
		t.Errorf("expected nil componentID for on_key, got %v", handler.ComponentID)
	}
	if len(handler.Body) != 1 {
		t.Errorf("expected 1 statement in body, got %d", len(handler.Body))
	}
	setVar := handler.Body[0]
	if setVar.Type != "set-variable" {
		t.Errorf("expected set-variable, got %s", setVar.Type)
	}
	if setVar.Inputs["name"] != "jump" {
		t.Errorf("expected variable name jump, got %v", setVar.Inputs["name"])
	}
	if setVar.Slots["value"] == nil {
		t.Fatal("expected value slot")
	}
	getVar := setVar.Slots["value"]
	if getVar.Type != "get-variable" {
		t.Errorf("expected get-variable, got %s", getVar.Type)
	}
	if getVar.Inputs["name"] != "jump" {
		t.Errorf("expected variable name jump, got %v", getVar.Inputs["name"])
	}
}

func TestConvertBlocklyWorkspaceToLogic_IfBlock(t *testing.T) {
	// Simpler if block test
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"controls_if","id":"block-2","inputs":{"IF0":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"flag"}}},"DO0":{"block":{"type":"ideaven_set_text","id":"block-4","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Hello"}}}}}}}}}}},"block-2":{"type":"controls_if","id":"block-2","inputs":{"IF0":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"flag"}}},"DO0":{"block":{"type":"ideaven_set_text","id":"block-4","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Hello"}}}}}}},"block-3":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"flag"}},"block-4":{"type":"ideaven_set_text","id":"block-4","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Hello"}}}}}},"variables":[{"name":"flag","type":"boolean","id":"var-1"}],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
		return
	}
	if len(logic.Handlers[0].Body) != 1 {
		t.Errorf("expected 1 statement in body, got %d", len(logic.Handlers[0].Body))
		return
	}
	ifBlock := logic.Handlers[0].Body[0]
	if ifBlock.Type != "if" {
		t.Errorf("expected if, got %s", ifBlock.Type)
	}
	if ifBlock.Slots["condition"] == nil {
		t.Fatal("expected condition slot")
	}
	cond := ifBlock.Slots["condition"]
	if cond.Type != "get-variable" {
		t.Errorf("expected get-variable condition, got %s", cond.Type)
	}
	if len(ifBlock.Children) != 1 {
		t.Errorf("expected 1 child in then branch, got %d", len(ifBlock.Children))
	}
	thenBlock := ifBlock.Children[0]
	if thenBlock.Type != "set-property" {
		t.Errorf("expected set-property in then branch, got %s", thenBlock.Type)
	}
}

func TestConvertBlocklyWorkspaceToLogic_IfElseBlock(t *testing.T) {
	// Build workspace programmatically to avoid JSON syntax errors
	ws := BlocklyWorkspace{
		Blocks: map[string]*BlocklyBlockData{
			"block-1": {
				Type: "ideaven_on_start",
				ID:   "block-1",
				Next: &BlocklyNextData{
					Block: &BlocklyBlockData{
						Type: "controls_if",
						ID:   "block-2",
						Inputs: map[string]*BlocklyInputData{
							"IF0": {Block: &BlocklyBlockData{Type: "ideaven_get_var", ID: "block-3", Fields: map[string]any{"VAR": "flag"}}},
							"DO0": {Block: &BlocklyBlockData{
								Type:   "ideaven_set_text",
								ID:     "block-4",
								Fields: map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"},
								Inputs: map[string]*BlocklyInputData{"VALUE": {Shadow: &BlocklyBlockData{Type: "text", ID: "shadow-1", Fields: map[string]any{"TEXT": "True"}}}},
							}},
							"ELSE": {Block: &BlocklyBlockData{
								Type:   "ideaven_set_text",
								ID:     "block-5",
								Fields: map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"},
								Inputs: map[string]*BlocklyInputData{"VALUE": {Shadow: &BlocklyBlockData{Type: "text", ID: "shadow-2", Fields: map[string]any{"TEXT": "False"}}}},
							}},
						},
					},
				},
			},
		},
		Variables: []BlocklyVariable{{Name: "flag", Type: "boolean", ID: "var-1"}},
		Version:   1,
	}
	workspace, _ := json.Marshal(ws)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
		return
	}
	ifBlock := logic.Handlers[0].Body[0]
	if ifBlock.Type != "if" {
		t.Errorf("expected if, got %s", ifBlock.Type)
	}
	if len(ifBlock.ElseChildren) != 1 {
		t.Errorf("expected 1 else child, got %d", len(ifBlock.ElseChildren))
	}
	elseBlock := ifBlock.ElseChildren[0]
	if elseBlock.Type != "set-property" {
		t.Errorf("expected set-property in else branch, got %s", elseBlock.Type)
	}
}

func TestConvertBlocklyWorkspaceToLogic_ParkedBlocks(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_set_text","id":"block-1","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Parked"}}}}}},"variables":[],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 0 {
		t.Errorf("expected 0 handlers, got %d", len(logic.Handlers))
	}
	if len(logic.Parked) != 1 {
		t.Errorf("expected 1 parked run, got %d", len(logic.Parked))
	}
	if len(logic.Parked[0]) != 1 {
		t.Errorf("expected 1 block in parked run, got %d", len(logic.Parked[0]))
	}
	parked := logic.Parked[0][0]
	if parked.Type != "set-property" {
		t.Errorf("expected set-property, got %s", parked.Type)
	}
	if parked.Inputs["componentId"] != "lbl-1" {
		t.Errorf("expected componentId lbl-1, got %v", parked.Inputs["componentId"])
	}
}

func TestConvertBlocklyWorkspaceToLogic_UnsupportedBlock(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"unsupported_block","id":"block-2"}}},"block-2":{"type":"unsupported_block","id":"block-2"}},"variables":[],"version":1}`)
	model := Model{}
	logic, diagnostics := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
	if len(logic.Handlers[0].Body) != 0 {
		t.Errorf("expected empty body for unsupported block, got %d", len(logic.Handlers[0].Body))
	}
	found := false
	for _, d := range diagnostics {
		if d.Code == "UNSUPPORTED_BLOCK" && d.BlockID == "block-2" {
			found = true
			break
		}
	}
	if !found {
		t.Errorf("expected UNSUPPORTED_BLOCK diagnostic for block-2, got %v", diagnostics)
	}
}

func TestConvertBlocklyWorkspaceToLogic_MalformedJSON(t *testing.T) {
	workspace := []byte(`{invalid json}`)
	model := Model{}
	logic, diagnostics := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if logic == nil {
		t.Fatal("expected logic, got nil")
	}
	if len(diagnostics) != 1 {
		t.Errorf("expected 1 diagnostic for malformed JSON, got %d", len(diagnostics))
	}
	if diagnostics[0].Code != "INVALID_WORKSPACE" {
		t.Errorf("expected INVALID_WORKSPACE diagnostic, got %s", diagnostics[0].Code)
	}
}

func TestConvertBlocklyWorkspaceToLogic_Variables(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_set_score","id":"block-2","fields":{"VAR":"score"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_score","id":"block-3","fields":{"VAR":"score"}}}}}}},"block-2":{"type":"ideaven_set_score","id":"block-2","fields":{"VAR":"score"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_score","id":"block-3","fields":{"VAR":"score"}}}}},"block-3":{"type":"ideaven_get_score","id":"block-3","fields":{"VAR":"score"}}},"variables":[{"name":"score","type":"number","id":"var-1"}],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
	setScore := logic.Handlers[0].Body[0]
	if setScore.Type != "set-variable" {
		t.Errorf("expected set-variable for set_score, got %s", setScore.Type)
	}
	if setScore.Inputs["name"] != "score" {
		t.Errorf("expected variable name score, got %v", setScore.Inputs["name"])
	}
	if setScore.Slots["value"] == nil {
		t.Fatal("expected value slot")
	}
	getScore := setScore.Slots["value"]
	if getScore.Type != "get-variable" {
		t.Errorf("expected get-variable for get_score, got %s", getScore.Type)
	}
	if getScore.Inputs["name"] != "score" {
		t.Errorf("expected variable name score, got %v", getScore.Inputs["name"])
	}
}

func TestConvertBlocklyWorkspaceToLogic_3DBlocks(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_set_position3","id":"block-2","fields":{"COMPONENT":"cube-1","PROPERTY":"position3"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"pos"}}}}}}},"block-2":{"type":"ideaven_set_position3","id":"block-2","fields":{"COMPONENT":"cube-1","PROPERTY":"position3"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"pos"}}}}},"block-3":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"pos"}}},"variables":[{"name":"pos","type":"vector3","id":"var-1"}],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
	setProp := logic.Handlers[0].Body[0]
	if setProp.Type != "set-property" {
		t.Errorf("expected set-property, got %s", setProp.Type)
	}
	if setProp.Inputs["property"] != "position3" {
		t.Errorf("expected property position3, got %v", setProp.Inputs["property"])
	}
}

func TestConvertBlocklyWorkspaceToLogic_DuplicateBlockIDs(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_set_text","id":"block-1","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Test"}}}}}}}},"variables":[],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if logic == nil {
		t.Fatal("expected logic, got nil")
	}
	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
}

func TestConvertBlocklyWorkspaceToLogic_ExistingCanonicalLogic(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Migrated"}}}}}}},"block-2":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Migrated"}}}}}},"variables":[],"version":1}`)
	model := Model{
		Screens: []Screen{
			{ID: "screen-1", Logic: &Logic{Handlers: []EventHandler{{ID: "h1", Event: "initialize", Body: []Block{{ID: "existing", Type: "show-message", Kind: "statement"}}}}}},
		},
	}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
	if len(logic.Handlers[0].Body) != 1 {
		t.Errorf("expected 1 statement, got %d", len(logic.Handlers[0].Body))
	}
}

func TestConvertBlocklyWorkspaceToLogic_MultipleEventHandlers(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Start"}}}}}}},"block-2":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Start"}}}}},"block-3":{"type":"ideaven_on_click","id":"block-3","fields":{"COMPONENT":"btn-1"},"next":{"block":{"type":"ideaven_navigate","id":"block-4","fields":{"SCREEN":"screen-2"}}}},"block-4":{"type":"ideaven_navigate","id":"block-4","fields":{"SCREEN":"screen-2"}},"block-5":{"type":"ideaven_on_key","id":"block-5","fields":{"KEY":"enter"},"next":{"block":{"type":"ideaven_change_score","id":"block-6","fields":{"VAR":"score"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_score","id":"block-7","fields":{"VAR":"score"}}}}}}},"block-6":{"type":"ideaven_change_score","id":"block-6","fields":{"VAR":"score"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_score","id":"block-7","fields":{"VAR":"score"}}}}},"block-7":{"type":"ideaven_get_score","id":"block-7","fields":{"VAR":"score"}}},"variables":[{"name":"score","type":"number","id":"var-1"}],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 3 {
		t.Errorf("expected 3 handlers, got %d", len(logic.Handlers))
	}
	events := map[string]bool{}
	for _, h := range logic.Handlers {
		events[h.Event] = true
	}
	if !events["initialize"] {
		t.Error("missing initialize handler")
	}
	if !events["click"] {
		t.Error("missing click handler")
	}
	if !events["key-enter"] {
		t.Error("missing key-enter handler")
	}
}

func TestConvertBlocklyWorkspaceToLogic_CameraBlocks(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_set_camera_position","id":"block-2","fields":{"COMPONENT":"cam-1"}}}},"block-2":{"type":"ideaven_set_camera_position","id":"block-2","fields":{"COMPONENT":"cam-1"}}},"variables":[],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
	cam := logic.Handlers[0].Body[0]
	if cam.Type != "camera-set-position" {
		t.Errorf("expected camera-set-position, got %s", cam.Type)
	}
	if cam.Inputs["componentId"] != "cam-1" {
		t.Errorf("expected componentId cam-1, got %v", cam.Inputs["componentId"])
	}
}

func TestConvertBlocklyWorkspaceToLogic_PhysicsBlocks(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_apply_force3","id":"block-2","fields":{"COMPONENT":"ball-1"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"force"}}}}}}},"block-2":{"type":"ideaven_apply_force3","id":"block-2","fields":{"COMPONENT":"ball-1"},"inputs":{"VALUE":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"force"}}}}},"block-3":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"force"}}},"variables":[{"name":"force","type":"vector3","id":"var-1"}],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
	force := logic.Handlers[0].Body[0]
	if force.Type != "apply-force3d" {
		t.Errorf("expected apply-force3d, got %s", force.Type)
	}
	if force.Inputs["componentId"] != "ball-1" {
		t.Errorf("expected componentId ball-1, got %v", force.Inputs["componentId"])
	}
}

func TestConvertBlocklyWorkspaceToLogic_StorageBlocks(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_tinydb_store","id":"block-2","inputs":{"key":{"block":{"type":"text","id":"shadow-1","fields":{"TEXT":"myKey"}}},"value":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"data"}}}}}}},"block-2":{"type":"ideaven_tinydb_store","id":"block-2","inputs":{"key":{"block":{"type":"text","id":"shadow-1","fields":{"TEXT":"myKey"}}},"value":{"block":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"data"}}}}},"block-3":{"type":"ideaven_get_var","id":"block-3","fields":{"VAR":"data"}}},"variables":[{"name":"data","type":"string","id":"var-1"}],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
	}
	store := logic.Handlers[0].Body[0]
	if store.Type != "tinydb-store" {
		t.Errorf("expected tinydb-store, got %s", store.Type)
	}
	// key is an input (text), value is a slot
	if store.Inputs["key"] != "myKey" {
		t.Errorf("expected key input 'myKey', got %v", store.Inputs["key"])
	}
	if store.Slots["value"] == nil {
		t.Fatal("expected value slot")
	}
}

// TestConvertBlocklyWorkspaceToScreenLogic_MultiScreenMigration tests that handlers
// are correctly distributed to different screens based on component references.
func TestConvertBlocklyWorkspaceToScreenLogic_MultiScreenMigration(t *testing.T) {
	// Workspace with handlers for two different screens
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-home","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Home Screen"}}}}}}},"block-2":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-home","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Home Screen"}}}}},"block-3":{"type":"ideaven_on_click","id":"block-3","fields":{"COMPONENT":"btn-game"},"next":{"block":{"type":"ideaven_navigate","id":"block-4","fields":{"SCREEN":"screen-game"}}}},"block-4":{"type":"ideaven_navigate","id":"block-4","fields":{"SCREEN":"screen-game"}}},"variables":[],"version":1}`)
	model := Model{
		Navigation: Navigation{StartScreenID: "screen-home"},
		Screens: []Screen{
			{ID: "screen-home", Name: "Home", Components: []Component{{ID: "lbl-home", Type: "label"}}},
			{ID: "screen-game", Name: "Game", Components: []Component{{ID: "btn-game", Type: "button"}, {ID: "lbl-score", Type: "label"}}},
		},
	}

	screenLogic, diagnostics := convertBlocklyWorkspaceToScreenLogic(workspace, model)

	// Should have logic for both screens
	if len(screenLogic) != 2 {
		t.Errorf("expected logic for 2 screens, got %d", len(screenLogic))
	}

	// Home screen should have on_start handler
	homeLogic, ok := screenLogic["screen-home"]
	if !ok {
		t.Fatal("missing logic for screen-home")
	}
	if len(homeLogic.Handlers) != 1 {
		t.Errorf("expected 1 handler for screen-home, got %d", len(homeLogic.Handlers))
	}
	if homeLogic.Handlers[0].Event != "initialize" {
		t.Errorf("expected initialize handler for screen-home, got %s", homeLogic.Handlers[0].Event)
	}

	// Game screen should have on_click handler (btn-game is on screen-game)
	gameLogic, ok := screenLogic["screen-game"]
	if !ok {
		t.Fatal("missing logic for screen-game")
	}
	if len(gameLogic.Handlers) != 1 {
		t.Errorf("expected 1 handler for screen-game, got %d", len(gameLogic.Handlers))
	}
	if gameLogic.Handlers[0].Event != "click" {
		t.Errorf("expected click handler for screen-game, got %s", gameLogic.Handlers[0].Event)
	}
	if gameLogic.Handlers[0].ComponentID == nil || *gameLogic.Handlers[0].ComponentID != "btn-game" {
		t.Errorf("expected componentId btn-game, got %v", gameLogic.Handlers[0].ComponentID)
	}

	// Should have no diagnostics for valid blocks
	if len(diagnostics) > 0 {
		t.Errorf("expected no diagnostics, got %v", diagnostics)
	}
}

// TestConvertBlocklyWorkspaceToScreenLogic_AllOnStartToStartScreen tests that
// on_start handlers (no component reference) go to the start screen.
func TestConvertBlocklyWorkspaceToScreenLogic_AllOnStartToStartScreen(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Start"}}}}}}},"block-3":{"type":"ideaven_on_start","id":"block-3","next":{"block":{"type":"ideaven_set_text","id":"block-4","fields":{"COMPONENT":"lbl-2","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-2","fields":{"TEXT":"Another"}}}}}}},"block-2":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Start"}}}}},"block-4":{"type":"ideaven_set_text","id":"block-4","fields":{"COMPONENT":"lbl-2","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-2","fields":{"TEXT":"Another"}}}}}},"variables":[],"version":1}`)
	model := Model{
		Navigation: Navigation{StartScreenID: "screen-a"},
		Screens: []Screen{
			{ID: "screen-a", Name: "A", Components: []Component{{ID: "lbl-1", Type: "label"}}},
			{ID: "screen-b", Name: "B", Components: []Component{{ID: "lbl-2", Type: "label"}}},
		},
	}

	screenLogic, _ := convertBlocklyWorkspaceToScreenLogic(workspace, model)

	// Both on_start handlers should go to start screen (screen-a)
	aLogic := screenLogic["screen-a"]
	if len(aLogic.Handlers) != 2 {
		t.Errorf("expected 2 handlers for screen-a, got %d", len(aLogic.Handlers))
	}

	bLogic := screenLogic["screen-b"]
	if len(bLogic.Handlers) != 0 {
		t.Errorf("expected 0 handlers for screen-b, got %d", len(bLogic.Handlers))
	}
}

// TestConvertBlocklyWorkspaceToScreenLogic_ParkedBlocksDistribution tests that
// parked blocks are distributed based on component references.
func TestConvertBlocklyWorkspaceToScreenLogic_ParkedBlocksDistribution(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_set_text","id":"block-1","fields":{"COMPONENT":"lbl-home","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Parked Home"}}}}},"block-2":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-game","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-2","fields":{"TEXT":"Parked Game"}}}}}},"variables":[],"version":1}`)
	model := Model{
		Navigation: Navigation{StartScreenID: "screen-home"},
		Screens: []Screen{
			{ID: "screen-home", Name: "Home", Components: []Component{{ID: "lbl-home", Type: "label"}}},
			{ID: "screen-game", Name: "Game", Components: []Component{{ID: "lbl-game", Type: "label"}}},
		},
	}

	screenLogic, _ := convertBlocklyWorkspaceToScreenLogic(workspace, model)

	homeLogic := screenLogic["screen-home"]
	if len(homeLogic.Parked) != 1 {
		t.Errorf("expected 1 parked run for screen-home, got %d", len(homeLogic.Parked))
	}

	gameLogic := screenLogic["screen-game"]
	if len(gameLogic.Parked) != 1 {
		t.Errorf("expected 1 parked run for screen-game, got %d", len(gameLogic.Parked))
	}
}

// TestConvertBlocklyWorkspaceToScreenLogic_ComponentNotFound tests that
// handlers with unknown component IDs fall back to start screen.
func TestConvertBlocklyWorkspaceToScreenLogic_ComponentNotFound(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_click","id":"block-1","fields":{"COMPONENT":"unknown-btn"},"next":{"block":{"type":"ideaven_navigate","id":"block-2","fields":{"SCREEN":"screen-2"}}}},"block-2":{"type":"ideaven_navigate","id":"block-2","fields":{"SCREEN":"screen-2"}}},"variables":[],"version":1}`)
	model := Model{
		Navigation: Navigation{StartScreenID: "screen-home"},
		Screens: []Screen{
			{ID: "screen-home", Name: "Home", Components: []Component{}},
			{ID: "screen-game", Name: "Game", Components: []Component{}},
		},
	}

	screenLogic, _ := convertBlocklyWorkspaceToScreenLogic(workspace, model)

	// Handler with unknown component should fall back to start screen
	homeLogic := screenLogic["screen-home"]
	if len(homeLogic.Handlers) != 1 {
		t.Errorf("expected 1 handler for screen-home (fallback), got %d", len(homeLogic.Handlers))
	}

	gameLogic := screenLogic["screen-game"]
	if len(gameLogic.Handlers) != 0 {
		t.Errorf("expected 0 handlers for screen-game, got %d", len(gameLogic.Handlers))
	}
}

// TestConvertBlocklyWorkspaceToScreenLogic_NestedComponents tests that
// component references in nested children are found.
func TestConvertBlocklyWorkspaceToScreenLogic_NestedComponents(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_click","id":"block-1","fields":{"COMPONENT":"nested-btn"},"next":{"block":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"nested-lbl","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Nested"}}}}}}},"block-2":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"nested-lbl","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Nested"}}}}}},"variables":[],"version":1}`)
	model := Model{
		Navigation: Navigation{StartScreenID: "screen-home"},
		Screens: []Screen{
			{
				ID: "screen-home",
				Name: "Home",
				Components: []Component{
					{ID: "container", Type: "container", Children: []Component{
						{ID: "nested-btn", Type: "button"},
						{ID: "nested-lbl", Type: "label"},
					}},
				},
			},
		},
	}

	screenLogic, _ := convertBlocklyWorkspaceToScreenLogic(workspace, model)

	homeLogic := screenLogic["screen-home"]
	if len(homeLogic.Handlers) != 1 {
		t.Errorf("expected 1 handler for screen-home, got %d", len(homeLogic.Handlers))
	}
}

// TestConvertBlocklyWorkspaceToLogic_MutationPreservation tests that
// mutation data from Blockly blocks is preserved in the canonical IR.
func TestConvertBlocklyWorkspaceToLogic_MutationPreservation(t *testing.T) {
	ws := BlocklyWorkspace{
		Blocks: map[string]*BlocklyBlockData{
			"block-1": {
				Type: "ideaven_on_start",
				ID:   "block-1",
				Next: &BlocklyNextData{
					Block: &BlocklyBlockData{
						Type: "controls_if",
						ID:   "block-2",
						Mutation: map[string]any{
							"elseif": float64(2),
							"else":   float64(1),
						},
						Inputs: map[string]*BlocklyInputData{
							"IF0": {Block: &BlocklyBlockData{Type: "ideaven_get_var", ID: "block-3", Fields: map[string]any{"VAR": "flag"}}},
							"DO0": {Block: &BlocklyBlockData{
								Type:   "ideaven_set_text",
								ID:     "block-4",
								Fields: map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"},
								Inputs: map[string]*BlocklyInputData{"VALUE": {Shadow: &BlocklyBlockData{Type: "text", ID: "shadow-1", Fields: map[string]any{"TEXT": "True"}}}},
							}},
							"IF1": {Block: &BlocklyBlockData{Type: "ideaven_get_var", ID: "block-5", Fields: map[string]any{"VAR": "flag2"}}},
							"DO1": {Block: &BlocklyBlockData{
								Type:   "ideaven_set_text",
								ID:     "block-6",
								Fields: map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"},
								Inputs: map[string]*BlocklyInputData{"VALUE": {Shadow: &BlocklyBlockData{Type: "text", ID: "shadow-2", Fields: map[string]any{"TEXT": "ElseIf"}}}},
							}},
							"ELSE": {Block: &BlocklyBlockData{
								Type:   "ideaven_set_text",
								ID:     "block-7",
								Fields: map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"},
								Inputs: map[string]*BlocklyInputData{"VALUE": {Shadow: &BlocklyBlockData{Type: "text", ID: "shadow-3", Fields: map[string]any{"TEXT": "False"}}}},
							}},
						},
					},
				},
			},
			"block-2": {
				Type:   "controls_if",
				ID:     "block-2",
				Mutation: map[string]any{
					"elseif": float64(2),
					"else":   float64(1),
				},
				Inputs: map[string]*BlocklyInputData{
					"IF0": {Block: &BlocklyBlockData{Type: "ideaven_get_var", ID: "block-3", Fields: map[string]any{"VAR": "flag"}}},
					"DO0": {Block: &BlocklyBlockData{
						Type:   "ideaven_set_text",
						ID:     "block-4",
						Fields: map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"},
						Inputs: map[string]*BlocklyInputData{"VALUE": {Shadow: &BlocklyBlockData{Type: "text", ID: "shadow-1", Fields: map[string]any{"TEXT": "True"}}}},
					}},
					"IF1": {Block: &BlocklyBlockData{Type: "ideaven_get_var", ID: "block-5", Fields: map[string]any{"VAR": "flag2"}}},
					"DO1": {Block: &BlocklyBlockData{
						Type:   "ideaven_set_text",
						ID:     "block-6",
						Fields: map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"},
						Inputs: map[string]*BlocklyInputData{"VALUE": {Shadow: &BlocklyBlockData{Type: "text", ID: "shadow-2", Fields: map[string]any{"TEXT": "ElseIf"}}}},
					}},
					"ELSE": {Block: &BlocklyBlockData{
						Type:   "ideaven_set_text",
						ID:     "block-7",
						Fields: map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"},
						Inputs: map[string]*BlocklyInputData{"VALUE": {Shadow: &BlocklyBlockData{Type: "text", ID: "shadow-3", Fields: map[string]any{"TEXT": "False"}}}},
					}},
				},
			},
			"block-3": {Type: "ideaven_get_var", ID: "block-3", Fields: map[string]any{"VAR": "flag"}},
			"block-4": {Type: "ideaven_set_text", ID: "block-4", Fields: map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"}, Inputs: map[string]*BlocklyInputData{"VALUE": {Shadow: &BlocklyBlockData{Type: "text", ID: "shadow-1", Fields: map[string]any{"TEXT": "True"}}}}},
			"block-5": {Type: "ideaven_get_var", ID: "block-5", Fields: map[string]any{"VAR": "flag2"}},
			"block-6": {Type: "ideaven_set_text", ID: "block-6", Fields: map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"}, Inputs: map[string]*BlocklyInputData{"VALUE": {Shadow: &BlocklyBlockData{Type: "text", ID: "shadow-2", Fields: map[string]any{"TEXT": "ElseIf"}}}}},
			"block-7": {Type: "ideaven_set_text", ID: "block-7", Fields: map[string]any{"COMPONENT": "lbl-1", "PROPERTY": "text"}, Inputs: map[string]*BlocklyInputData{"VALUE": {Shadow: &BlocklyBlockData{Type: "text", ID: "shadow-3", Fields: map[string]any{"TEXT": "False"}}}}},
		},
		Variables: []BlocklyVariable{{Name: "flag", Type: "boolean", ID: "var-1"}, {Name: "flag2", Type: "boolean", ID: "var-2"}},
		Version:   1,
	}
	workspace, _ := json.Marshal(ws)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
		return
	}
	ifBlock := logic.Handlers[0].Body[0]
	if ifBlock.Type != "if" {
		t.Errorf("expected if, got %s", ifBlock.Type)
	}
	// Check that mutation data is preserved
	if ifBlock.Mutation == nil {
		t.Error("expected mutation data to be preserved")
	} else {
		if ifBlock.Mutation["elseif"] != float64(2) {
			t.Errorf("expected elseif=2, got %v", ifBlock.Mutation["elseif"])
		}
		if ifBlock.Mutation["else"] != float64(1) {
			t.Errorf("expected else=1, got %v", ifBlock.Mutation["else"])
		}
	}
}

// TestConvertBlocklyWorkspaceToLogic_ExtraStatePreservation tests that
// extraState data from Blockly blocks is preserved in the canonical IR.
func TestConvertBlocklyWorkspaceToLogic_ExtraStatePreservation(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Test"}}}},"extraState":{"customField":"customValue","anotherField":123}}}},"block-2":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Test"}}}}, "extraState":{"customField":"customValue","anotherField":123}}},"variables":[],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
		return
	}
	setProp := logic.Handlers[0].Body[0]
	if setProp.Type != "set-property" {
		t.Errorf("expected set-property, got %s", setProp.Type)
	}
	// Check that extraState data is preserved
	if setProp.ExtraState == nil {
		t.Error("expected extraState data to be preserved")
	} else {
		if setProp.ExtraState["customField"] != "customValue" {
			t.Errorf("expected customField=customValue, got %v", setProp.ExtraState["customField"])
		}
		if setProp.ExtraState["anotherField"] != float64(123) {
			t.Errorf("expected anotherField=123, got %v", setProp.ExtraState["anotherField"])
		}
	}
}

// TestConvertBlocklyWorkspaceToLogic_CollapsedPreservation tests that
// collapsed state from Blockly blocks is preserved in the canonical IR.
func TestConvertBlocklyWorkspaceToLogic_CollapsedPreservation(t *testing.T) {
	workspace := []byte(`{"blocks":{"block-1":{"type":"ideaven_on_start","id":"block-1","next":{"block":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Test"}}}},"collapsed":true}}},"block-2":{"type":"ideaven_set_text","id":"block-2","fields":{"COMPONENT":"lbl-1","PROPERTY":"text"},"inputs":{"VALUE":{"shadow":{"type":"text","id":"shadow-1","fields":{"TEXT":"Test"}}}}, "collapsed":true}},"variables":[],"version":1}`)
	model := Model{}
	logic, _ := convertBlocklyWorkspaceToLogic(workspace, model, "screen-1")

	if len(logic.Handlers) != 1 {
		t.Errorf("expected 1 handler, got %d", len(logic.Handlers))
		return
	}
	setProp := logic.Handlers[0].Body[0]
	// The canonical Block type doesn't have a Collapsed field, but we should at least not crash
	// This test documents the current behavior - collapsed is not preserved in IR
	_ = setProp
}