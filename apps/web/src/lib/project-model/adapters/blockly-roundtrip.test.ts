import { describe, it, expect } from "vitest";
import {
  convertBlocklyWorkspaceToIR,
  convertIRToBlocklyWorkspace,
  BlocklyToIRResult,
  IRToBlocklyResult,
  BlocklyWorkspaceSerialization,
  BlocklyBlockData,
} from "@/lib/project-model/adapters/blockly-adapter";
import type { ProjectModel, ProjectModelScreen, ProjectModelComponent, ProjectModelLogic, ProjectModelHandler, ProjectModelBlock } from "@/types/project";

function createMinimalModel(): ProjectModel {
  return {
    schemaVersion: 1,
    revision: 1,
    type: "app",
    settings: { theme: "light" },
    screens: [{ id: "screen-home", name: "Home", components: [] }],
    navigation: { startScreenId: "screen-home" },
    variables: [],
    assets: [],
  };
}

function createModelWithComponents(components: ProjectModelComponent[]): ProjectModel {
  return {
    ...createMinimalModel(),
    screens: [{ id: "screen-home", name: "Home", components }],
  };
}

function createEmptyBlocklyWorkspace(): BlocklyWorkspaceSerialization {
  return { blocks: {}, variables: [], version: 1 };
}

function createOnStartBlock(id: string = "block-1"): BlocklyBlockData {
  return {
    type: "ideaven_on_start",
    id,
    fields: {},
    inputs: {},
    next: null,
    x: 100,
    y: 100,
    collapsed: false,
  };
}

function createOnClickBlock(id: string = "block-1", componentId: string = "comp-btn-1"): BlocklyBlockData {
  return {
    type: "ideaven_on_click",
    id,
    fields: { COMPONENT: componentId },
    inputs: {},
    next: null,
    x: 100,
    y: 100,
    collapsed: false,
  };
}

function createSetPropertyBlock(id: string = "block-1", componentId: string = "comp-text-1", property: string = "text", value: string = "Hello"): BlocklyBlockData {
  return {
    type: "ideaven_set_text",
    id,
    fields: { COMPONENT: componentId, PROPERTY: property },
    inputs: {
      VALUE: { block: { type: "text", id: `${id}-value`, fields: { VALUE: value }, inputs: {}, next: null } }
    },
    next: null,
    x: 100,
    y: 200,
    collapsed: false,
  };
}

function createSetVariableBlock(id: string = "block-1", varName: string = "score", value: number = 10): BlocklyBlockData {
  return {
    type: "ideaven_set_score",
    id,
    fields: { VAR: varName },
    inputs: {
      VALUE: { block: { type: "math_number", id: `${id}-value`, fields: { NUM: value }, inputs: {}, next: null } }
    },
    next: null,
    x: 100,
    y: 200,
    collapsed: false,
  };
}

function createNavigateBlock(id: string = "block-1", screenId: string = "screen-other"): BlocklyBlockData {
  return {
    type: "ideaven_navigate",
    id,
    fields: { SCREEN: screenId },
    inputs: {},
    next: null,
    x: 100,
    y: 200,
    collapsed: false,
  };
}

function createIfBlock(id: string = "if-1"): BlocklyBlockData {
  return {
    type: "controls_if",
    id,
    fields: {},
    inputs: {
      IF0: { block: { type: "logic_boolean", id: `${id}-cond`, fields: { BOOL: "TRUE" }, inputs: {}, next: null } },
      DO0: { block: createSetPropertyBlock(`${id}-then`, "comp-text-1", "text", "then") },
      ELSE: { block: createSetPropertyBlock(`${id}-else`, "comp-text-1", "text", "else") },
    },
    next: null,
    x: 100,
    y: 200,
    collapsed: false,
  };
}

function createBlocklyWorkspace(blocks: BlocklyBlockData[]): BlocklyWorkspaceSerialization {
  const blockMap: Record<string, BlocklyBlockData> = {};
  for (const block of blocks) {
    blockMap[block.id] = block;
  }
  return { blocks: blockMap, variables: [], version: 1 };
}

describe("Blockly Adapter - Round-trip Conversion", () => {
  describe("Blockly → IR → Blockly", () => {
    it("preserves empty workspace", () => {
      const workspace = createEmptyBlocklyWorkspace();
      const model = createMinimalModel();

      const irResult = convertBlocklyWorkspaceToIR(workspace, model, "screen-home");
      expect(irResult.logic.handlers).toHaveLength(0);
      expect(irResult.diagnostics.filter(d => d.severity === "error")).toHaveLength(0);

      const backResult = convertIRToBlocklyWorkspace(
        { ...model, screens: model.screens.map(s => s.id === "screen-home" ? { ...s, logic: irResult.logic } : s) },
        "screen-home"
      );

      expect(backResult.workspaceJson.blocks).toEqual({});
      expect(backResult.diagnostics.filter(d => d.severity === "error")).toHaveLength(0);
    });

    it("converts on-start handler round-trip", () => {
      const workspace = createBlocklyWorkspace([createOnStartBlock()]);
      const model = createMinimalModel();

      const irResult = convertBlocklyWorkspaceToIR(workspace, model, "screen-home");
      expect(irResult.logic.handlers).toHaveLength(1);
      expect(irResult.logic.handlers[0]!.event).toBe("initialize");
      expect(irResult.logic.handlers[0]!.componentId).toBeNull();

      const backResult = convertIRToBlocklyWorkspace(
        { ...model, screens: model.screens.map(s => s.id === "screen-home" ? { id: s.id, name: s.name, components: s.components, logic: irResult.logic } : s) },
        "screen-home"
      );

      const blocks = backResult.workspaceJson.blocks as Record<string, BlocklyBlockData>;
      const eventBlocks = Object.values(blocks).filter(b => b.type === "ideaven_on_start");
      expect(eventBlocks).toHaveLength(1);
    });

    it("converts on-click handler with component reference round-trip", () => {
      const model = createModelWithComponents([
        { id: "comp-btn-1", type: "button", props: { label: "Click" } },
      ]);
      const workspace = createBlocklyWorkspace([createOnClickBlock()]);

      const irResult = convertBlocklyWorkspaceToIR(workspace, model, "screen-home");
      expect(irResult.logic.handlers).toHaveLength(1);
      expect(irResult.logic.handlers[0]!.event).toBe("click");
      expect(irResult.logic.handlers[0]!.componentId).toBe("comp-btn-1");

      const backResult = convertIRToBlocklyWorkspace(
        { ...model, screens: model.screens.map(s => s.id === "screen-home" ? { id: s.id, name: s.name, components: s.components, logic: irResult.logic } : s) },
        "screen-home"
      );

      const blocks = backResult.workspaceJson.blocks as Record<string, BlocklyBlockData>;
      const eventBlocks = Object.values(blocks).filter(b => b.type === "ideaven_on_click");
      expect(eventBlocks).toHaveLength(1);
      expect(eventBlocks[0]!.fields?.COMPONENT).toBe("comp-btn-1");
    });

    it("converts set-property block round-trip", () => {
      const model = createModelWithComponents([
        { id: "comp-text-1", type: "text", props: { text: "Original" } },
        { id: "comp-btn-1", type: "button", props: { label: "Click" } },
      ]);
      const workspace = createBlocklyWorkspace([
        createOnClickBlock("evt-1", "comp-btn-1"),
        createSetPropertyBlock("block-1", "comp-text-1", "text", "Clicked!"),
      ]);
      // Link the blocks
      (workspace.blocks["evt-1"] as BlocklyBlockData).next = { block: workspace.blocks["block-1"] as BlocklyBlockData };

      const irResult = convertBlocklyWorkspaceToIR(workspace, model, "screen-home");
      expect(irResult.logic.handlers).toHaveLength(1);
      expect(irResult.logic.handlers[0]!.body).toHaveLength(1);
      const setPropBlock = irResult.logic.handlers[0]!.body[0]!;
      expect(setPropBlock.type).toBe("set-property");
      expect(setPropBlock.inputs?.componentId).toBe("comp-text-1");
      expect(setPropBlock.inputs?.property).toBe("text");

      const backResult = convertIRToBlocklyWorkspace(
        { ...model, screens: model.screens.map(s => s.id === "screen-home" ? { id: s.id, name: s.name, components: s.components, logic: irResult.logic } : s) },
        "screen-home"
      );

      const blocks = backResult.workspaceJson.blocks as Record<string, BlocklyBlockData>;
      const setPropBlocks = Object.values(blocks).filter(b => b.type === "ideaven_set_text");
      expect(setPropBlocks.length).toBeGreaterThanOrEqual(1);
    });

    it("converts set-variable block round-trip", () => {
      const model = {
        ...createMinimalModel(),
        variables: [{ id: "var-score", name: "score", type: "number" }],
      };
      const workspace = createBlocklyWorkspace([
        createOnStartBlock("evt-1"),
        createSetVariableBlock("block-1", "score", 10),
      ]);
      (workspace.blocks["evt-1"] as BlocklyBlockData).next = { block: workspace.blocks["block-1"] as BlocklyBlockData };

      const irResult = convertBlocklyWorkspaceToIR(workspace, model, "screen-home");
      expect(irResult.logic.handlers).toHaveLength(1);
      expect(irResult.logic.handlers[0]!.body).toHaveLength(1);
      const setVarBlock = irResult.logic.handlers[0]!.body[0]!;
      expect(setVarBlock.type).toBe("set-variable");

      const backResult = convertIRToBlocklyWorkspace(
        { ...model, screens: model.screens.map(s => s.id === "screen-home" ? { id: s.id, name: s.name, components: s.components, logic: irResult.logic } : s) },
        "screen-home"
      );

      const blocks = backResult.workspaceJson.blocks as Record<string, BlocklyBlockData>;
      const setVarBlocks = Object.values(blocks).filter(b => b.type === "ideaven_set_score");
      expect(setVarBlocks.length).toBeGreaterThanOrEqual(1);
    });

    it("converts navigate block round-trip", () => {
      const model = {
        ...createMinimalModel(),
        screens: [
          { id: "screen-home", name: "Home", components: [] },
          { id: "screen-other", name: "Other", components: [] },
        ],
      };
      const workspace = createBlocklyWorkspace([
        createOnStartBlock("evt-1"),
        createNavigateBlock("block-1", "screen-other"),
      ]);
      (workspace.blocks["evt-1"] as BlocklyBlockData).next = { block: workspace.blocks["block-1"] as BlocklyBlockData };

      const irResult = convertBlocklyWorkspaceToIR(workspace, model, "screen-home");
      expect(irResult.logic.handlers).toHaveLength(1);
      expect(irResult.logic.handlers[0]!.body).toHaveLength(1);
      const navBlock = irResult.logic.handlers[0]!.body[0]!;
      expect(navBlock.type).toBe("navigate");
      expect(navBlock.inputs?.screenId).toBe("screen-other");

      const backResult = convertIRToBlocklyWorkspace(
        { ...model, screens: model.screens.map(s => s.id === "screen-home" ? { id: s.id, name: s.name, components: s.components, logic: irResult.logic } : s) },
        "screen-home"
      );

      const blocks = backResult.workspaceJson.blocks as Record<string, BlocklyBlockData>;
      const navBlocks = Object.values(blocks).filter(b => b.type === "ideaven_navigate");
      expect(navBlocks.length).toBeGreaterThanOrEqual(1);
    });

    it("converts if/else block round-trip", () => {
      const model = createModelWithComponents([
        { id: "comp-text-1", type: "text", props: { text: "Original" } },
        { id: "comp-btn-1", type: "button", props: { label: "Click" } },
      ]);
      const workspace = createBlocklyWorkspace([
        createOnClickBlock("evt-1", "comp-btn-1"),
        createIfBlock("if-1"),
      ]);
      (workspace.blocks["evt-1"] as BlocklyBlockData).next = { block: workspace.blocks["if-1"] as BlocklyBlockData };

      const irResult = convertBlocklyWorkspaceToIR(workspace, model, "screen-home");
      expect(irResult.logic.handlers).toHaveLength(1);
      expect(irResult.logic.handlers[0]!.body).toHaveLength(1);
      const ifBlock = irResult.logic.handlers[0]!.body[0]!;
      expect(ifBlock.type).toBe("if");
      expect(ifBlock.children).toBeDefined();
      expect(ifBlock.elseChildren).toBeDefined();

      const backResult = convertIRToBlocklyWorkspace(
        { ...model, screens: model.screens.map(s => s.id === "screen-home" ? { id: s.id, name: s.name, components: s.components, logic: irResult.logic } : s) },
        "screen-home"
      );

      const blocks = backResult.workspaceJson.blocks as Record<string, BlocklyBlockData>;
      const ifBlocks = Object.values(blocks).filter(b => b.type === "controls_if");
      expect(ifBlocks.length).toBeGreaterThanOrEqual(1);
    });

    it("preserves parked blocks", () => {
      const workspace = createBlocklyWorkspace([
        createOnStartBlock("evt-1"),
        createSetPropertyBlock("parked-1", "comp-text-1", "text", "Parked"),
      ]);
      // parked-1 is not connected to any event handler

      const irResult = convertBlocklyWorkspaceToIR(workspace, createModelWithComponents([
        { id: "comp-text-1", type: "text", props: {} },
      ]), "screen-home");

      expect(irResult.logic.parked).toBeDefined();
      expect(irResult.logic.parked!.length).toBeGreaterThanOrEqual(1);

      const backResult = convertIRToBlocklyWorkspace(
        { ...createMinimalModel(), screens: [{ id: "screen-home", name: "Home", components: [], logic: irResult.logic }] },
        "screen-home"
      );

      const blocks = backResult.workspaceJson.blocks as Record<string, BlocklyBlockData>;
      expect(Object.keys(blocks).length).toBeGreaterThanOrEqual(2);
    });

    it("preserves block IDs where possible", () => {
      const customId = "my-custom-block-id";
      const workspace = createBlocklyWorkspace([
        createOnStartBlock("evt-1"),
        { ...createSetPropertyBlock(customId, "comp-text-1", "text", "Hello"), id: customId },
      ]);
      (workspace.blocks["evt-1"] as BlocklyBlockData).next = { block: workspace.blocks[customId] as BlocklyBlockData };

      const model = createModelWithComponents([{ id: "comp-text-1", type: "text", props: {} }]);
      const irResult = convertBlocklyWorkspaceToIR(workspace, model, "screen-home");

      const setPropBlock = irResult.logic.handlers[0]!.body.find(b => b.type === "set-property");
      expect(setPropBlock?.id).toBe(customId);

      const backResult = convertIRToBlocklyWorkspace(
        { ...model, screens: model.screens.map(s => s.id === "screen-home" ? { id: s.id, name: s.name, components: s.components, logic: irResult.logic } : s) },
        "screen-home"
      );

      const blocks = backResult.workspaceJson.blocks as Record<string, BlocklyBlockData>;
      expect(blocks[customId]).toBeDefined();
    });

    it("produces diagnostics for unsupported blocks instead of silently dropping", () => {
      const workspace = createBlocklyWorkspace([
        createOnStartBlock("evt-1"),
        { type: "unsupported_custom_block", id: "unsupported-1", fields: {}, inputs: {}, next: null, x: 0, y: 0, collapsed: false },
      ]);
      (workspace.blocks["evt-1"] as BlocklyBlockData).next = { block: workspace.blocks["unsupported-1"] as BlocklyBlockData };

      const irResult = convertBlocklyWorkspaceToIR(workspace, createMinimalModel(), "screen-home");

      expect(irResult.unsupportedBlocks.length).toBe(1);
      expect(irResult.unsupportedBlocks[0]!.type).toBe("unsupported_custom_block");
      expect(irResult.diagnostics.some(d => d.code === "UNSUPPORTED_BLOCKS_IN_HANDLER")).toBe(true);
    });
  });

  describe("IR → Blockly", () => {
    it("converts canonical IR logic back to Blockly workspace", () => {
      const model: ProjectModel = {
        ...createMinimalModel(),
        screens: [{
          id: "screen-home",
          name: "Home",
          components: [],
          logic: {
            handlers: [{
              id: "h1",
              componentId: null,
              event: "initialize",
              body: [
                { id: "b1", kind: "statement", type: "set-variable", inputs: { name: "score", value: 10 } },
                { id: "b2", kind: "statement", type: "navigate", inputs: { screenId: "screen-other" } },
              ],
            }],
            parked: [],
          },
        }],
      };

      const result = convertIRToBlocklyWorkspace(model, "screen-home");

      expect(result.workspaceJson.blocks).toBeDefined();
      const blocks = result.workspaceJson.blocks as Record<string, BlocklyBlockData>;
      expect(Object.keys(blocks).length).toBeGreaterThan(0);
      
      const eventBlocks = Object.values(blocks).filter(b => b.type === "ideaven_on_start");
      expect(eventBlocks).toHaveLength(1);
    });

    it("produces diagnostics for unsupported canonical blocks", () => {
      const model: ProjectModel = {
        ...createMinimalModel(),
        screens: [{
          id: "screen-home",
          name: "Home",
          components: [],
          logic: {
            handlers: [{
              id: "h1",
              componentId: null,
              event: "initialize",
              body: [
                { id: "b1", kind: "statement", type: "unknown-canonical-type", inputs: {} },
              ],
            }],
            parked: [],
          },
        }],
      };

      const result = convertIRToBlocklyWorkspace(model, "screen-home");

      expect(result.unsupportedCanonicalBlocks.length).toBe(1);
      expect(result.unsupportedCanonicalBlocks[0]!.type).toBe("unknown-canonical-type");
      expect(result.diagnostics.some(d => d.code === "UNSUPPORTED_CANONICAL_BLOCKS")).toBe(true);
    });

    it("preserves mutation data in round-trip", () => {
      const model = createModelWithComponents([
        { id: "comp-text-1", type: "text", props: { text: "Original" } },
        { id: "comp-btn-1", type: "button", props: { label: "Click" } },
      ]);
      const workspace = createBlocklyWorkspace([
        createOnClickBlock("evt-1", "comp-btn-1"),
      ]);
      // Add a controls_if block with mutation data
      const ifBlock: BlocklyBlockData = {
        type: "controls_if",
        id: "if-1",
        fields: {},
        inputs: {
          IF0: { block: { type: "logic_boolean", id: "cond-1", fields: { BOOL: "TRUE" }, inputs: {}, next: null } },
          DO0: { block: createSetPropertyBlock("then-1", "comp-text-1", "text", "then") },
        },
        next: null,
        x: 100,
        y: 200,
        collapsed: false,
        mutation: { elseif: 1, else: 1 },
      };
      workspace.blocks["if-1"] = ifBlock;
      (workspace.blocks["evt-1"] as BlocklyBlockData).next = { block: ifBlock };

      const irResult = convertBlocklyWorkspaceToIR(workspace, model, "screen-home");
      expect(irResult.logic.handlers).toHaveLength(1);
      const ifBlockIR = irResult.logic.handlers[0]!.body[0]!;
      expect(ifBlockIR.type).toBe("if");
      expect(ifBlockIR.mutation).toBeDefined();
      expect(ifBlockIR.mutation?.elseif).toBe(1);
      expect(ifBlockIR.mutation?.else).toBe(1);

      // Round-trip back to Blockly
      const backResult = convertIRToBlocklyWorkspace(
        { ...model, screens: model.screens.map(s => s.id === "screen-home" ? { id: s.id, name: s.name, components: s.components, logic: irResult.logic } : s) },
        "screen-home"
      );

      const blocks = backResult.workspaceJson.blocks as Record<string, BlocklyBlockData>;
      const reconstructedIfBlocks = Object.values(blocks).filter(b => b.type === "controls_if");
      expect(reconstructedIfBlocks.length).toBeGreaterThanOrEqual(1);
      const reconstructedIf = reconstructedIfBlocks[0]!;
      expect(reconstructedIf.mutation).toBeDefined();
      expect(reconstructedIf.mutation?.elseif).toBe(1);
      expect(reconstructedIf.mutation?.else).toBe(1);
    });

    it("preserves extraState data in round-trip", () => {
      const model = createModelWithComponents([
        { id: "comp-text-1", type: "text", props: { text: "Original" } },
        { id: "comp-btn-1", type: "button", props: { label: "Click" } },
      ]);
      const workspace = createBlocklyWorkspace([
        createOnClickBlock("evt-1", "comp-btn-1"),
        createSetPropertyBlock("block-1", "comp-text-1", "text", "Clicked!"),
      ]);
      // Add extraState to the set-property block
      const sourceSetPropBlock = workspace.blocks["block-1"]!;
      sourceSetPropBlock.extraState = { customField: "customValue", anotherField: 123 };
      (workspace.blocks["evt-1"] as BlocklyBlockData).next = { block: sourceSetPropBlock };

      const irResult = convertBlocklyWorkspaceToIR(workspace, model, "screen-home");
      expect(irResult.logic.handlers).toHaveLength(1);
      const setPropBlock = irResult.logic.handlers[0]!.body[0]!;
      expect(setPropBlock.type).toBe("set-property");
      expect(setPropBlock.extraState).toBeDefined();
      expect(setPropBlock.extraState?.customField).toBe("customValue");
      expect(setPropBlock.extraState?.anotherField).toBe(123);

      // Round-trip back to Blockly
      const backResult = convertIRToBlocklyWorkspace(
        { ...model, screens: model.screens.map(s => s.id === "screen-home" ? { id: s.id, name: s.name, components: s.components, logic: irResult.logic } : s) },
        "screen-home"
      );

      const blocks = backResult.workspaceJson.blocks as Record<string, BlocklyBlockData>;
      const setPropBlocks = Object.values(blocks).filter(b => b.type === "ideaven_set_text");
      expect(setPropBlocks.length).toBeGreaterThanOrEqual(1);
      const reconstructedSetProp = setPropBlocks[0]!;
      expect(reconstructedSetProp.extraState).toBeDefined();
      expect(reconstructedSetProp.extraState?.customField).toBe("customValue");
      expect(reconstructedSetProp.extraState?.anotherField).toBe(123);
    });
  });
});