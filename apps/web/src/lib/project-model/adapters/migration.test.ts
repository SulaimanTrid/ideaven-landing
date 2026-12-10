import { describe, it, expect } from "vitest";
import {
  migrateToCanonicalIR,
  migrateFromCanonicalIR,
  upgradeSchemaVersion,
  validateModel,
  MigrationOptions,
  MigrationResult,
} from "@/lib/project-model/adapters/migration";
import {
  convertBlocklyWorkspaceToIR,
  convertIRToBlocklyWorkspace,
} from "@/lib/project-model/adapters/blockly-adapter";
import type { ProjectModel, ProjectModelScreen, ProjectModelComponent } from "@/types/project";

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

function createLegacyModel(): any {
  // Legacy model without schemaVersion and revision
  return {
    type: "app",
    settings: { theme: "light" },
    screens: [
      { id: "screen-home", name: "Home", components: [] }
    ],
    navigation: { startScreenId: "screen-home" },
    variables: [],
    assets: [],
  };
}

function createOnStartBlock(id: string = "block-1") {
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

function createBlocklyWorkspace(blocks: any[] = []) {
  const blockMap: Record<string, any> = {};
  for (const block of blocks) {
    blockMap[block.id] = block;
  }
  return { blocks: blockMap, variables: [], version: 1 };
}

describe("Migration - migrateToCanonicalIR", () => {
  it("migrates legacy model without schemaVersion/revision", () => {
    const legacyModel = createLegacyModel();
    const options: MigrationOptions = {
      projectId: "proj-1",
      ownerId: "user-1",
      existingModel: legacyModel,
      targetSchemaVersion: 1,
    };

    const result: MigrationResult = migrateToCanonicalIR(options);

    // migrated is false when only existingModel is provided (no Blockly workspace conversion)
    expect(result.migrated).toBe(false);
    expect(result.model.schemaVersion).toBe(1);
    expect(result.model.revision).toBe(1);
    expect(result.model.type).toBe("app");
    expect(result.model.screens).toHaveLength(1);
    expect(result.model.screens[0]!.id).toBe("screen-home");
    expect(result.diagnostics.filter(d => d.severity === "error")).toHaveLength(0);
  });

  it("migrates Blockly workspace to canonical IR", () => {
    const workspace = createBlocklyWorkspace([createOnStartBlock()]);
    // Provide existingModel with matching screenId
    const existingModel = createMinimalModel();
    const options: MigrationOptions = {
      projectId: "proj-1",
      ownerId: "user-1",
      existingModel,
      blocklyWorkspaceJson: workspace,
      screenId: "screen-home",
      targetSchemaVersion: 1,
    };

    const result = migrateToCanonicalIR(options);

    expect(result.migrated).toBe(true);
    expect(result.model.schemaVersion).toBe(1);
    expect(result.model.screens[0]!.logic).toBeDefined();
    expect(result.model.screens[0]!.logic!.handlers).toHaveLength(1);
    expect(result.model.screens[0]!.logic!.handlers[0]!.event).toBe("initialize");
  });

  it("migrates both existing model and Blockly workspace", () => {
    const legacyModel = createLegacyModel();
    const workspace = createBlocklyWorkspace([createOnStartBlock()]);
    const options: MigrationOptions = {
      projectId: "proj-1",
      ownerId: "user-1",
      existingModel: legacyModel,
      blocklyWorkspaceJson: workspace,
      screenId: "screen-home",
      targetSchemaVersion: 1,
    };

    const result = migrateToCanonicalIR(options);

    expect(result.migrated).toBe(true);
    expect(result.model.screens[0]!.logic).toBeDefined();
    expect(result.model.screens[0]!.logic!.handlers).toHaveLength(1);
  });

  it("creates empty model when no input provided", () => {
    const options: MigrationOptions = {
      projectId: "proj-1",
      ownerId: "user-1",
      targetSchemaVersion: 1,
    };

    const result = migrateToCanonicalIR(options);

    expect(result.migrated).toBe(false);
    expect(result.model.schemaVersion).toBe(1);
    expect(result.model.revision).toBe(1);
    expect(result.model.screens).toHaveLength(1);
    expect(result.model.screens[0]!.id).toBe("main");
  });

  it("sets target schema version", () => {
    const options: MigrationOptions = {
      projectId: "proj-1",
      ownerId: "user-1",
      targetSchemaVersion: 2,
    };

    const result = migrateToCanonicalIR(options);

    expect(result.model.schemaVersion).toBe(2);
  });

  it("preserves existing model data when provided", () => {
    const existingModel = createMinimalModel();
    existingModel.screens[0]!.components = [
      { id: "comp-1", type: "text", props: { text: "Hello" } }
    ];
    existingModel.variables = [{ id: "var-1", name: "score", type: "number" }];

    const options: MigrationOptions = {
      projectId: "proj-1",
      ownerId: "user-1",
      existingModel,
      targetSchemaVersion: 1,
    };

    const result = migrateToCanonicalIR(options);

    expect(result.model.screens[0]!.components).toHaveLength(1);
    expect(result.model.screens[0]!.components[0]!.props?.text).toBe("Hello");
    expect(result.model.variables).toHaveLength(1);
    expect(result.model.variables[0]!.name).toBe("score");
  });
});

describe("Migration - upgradeSchemaVersion", () => {
  it("upgrades from v1 to v2", () => {
    const model = createMinimalModel();
    model.schemaVersion = 1;

    const result = upgradeSchemaVersion(model, 2);

    expect(result.model.schemaVersion).toBe(2);
    expect(result.diagnostics.some(d => d.code === "MIGRATION_1_TO_2")).toBe(true);
    expect(result.model.screens[0]!.logic).toBeDefined();
    expect(result.model.screens[0]!.logic!.handlers).toEqual([]);
    expect(result.model.screens[0]!.logic!.parked).toEqual([]);
  });

  it("does nothing when already at target version", () => {
    const model = createMinimalModel();
    model.schemaVersion = 2;

    const result = upgradeSchemaVersion(model, 2);

    expect(result.model.schemaVersion).toBe(2);
    expect(result.diagnostics).toHaveLength(0);
  });

  it("handles multiple version steps", () => {
    const model = createMinimalModel();
    model.schemaVersion = 1;

    const result = upgradeSchemaVersion(model, 3);

    expect(result.model.schemaVersion).toBe(3);
    expect(result.diagnostics.some(d => d.code === "MIGRATION_1_TO_2")).toBe(true);
  });
});

describe("Migration - migrateFromCanonicalIR", () => {
  it("converts canonical IR back to Blockly workspace", () => {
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
            body: [{ id: "b1", kind: "statement", type: "set-variable", inputs: { name: "score", value: 10 } }],
          }],
          parked: [],
        },
      }],
    };

    const result = migrateFromCanonicalIR(model, "screen-home");

    expect(result.workspaceJson.blocks).toBeDefined();
    const blocks = result.workspaceJson.blocks as Record<string, any>;
    expect(Object.keys(blocks).length).toBeGreaterThan(0);
  });

  it("merges with existing workspace when provided", () => {
    const model = createMinimalModel();
    const existingWorkspace = createBlocklyWorkspace([
      { type: "ideaven_on_start", id: "existing-1", fields: {}, inputs: {}, next: null, x: 0, y: 0, collapsed: false }
    ]);

    const result = migrateFromCanonicalIR(model, "screen-home", existingWorkspace);

    const blocks = result.workspaceJson.blocks as Record<string, any>;
    expect(blocks["existing-1"]).toBeDefined();
  });
});

describe("Migration - validateModel", () => {
  it("validates correct model", () => {
    const model = createMinimalModel();
    const diagnostics = validateModel(model);
    expect(diagnostics.filter(d => d.severity === "error")).toHaveLength(0);
  });

  it("detects missing schemaVersion", () => {
    const model = createMinimalModel();
    delete (model as any).schemaVersion;
    const diagnostics = validateModel(model);
    expect(diagnostics.some(d => d.code === "INVALID_SCHEMA_VERSION" && d.severity === "error")).toBe(true);
  });

  it("detects duplicate screen IDs", () => {
    const model = createMinimalModel();
    model.screens.push({ id: "screen-home", name: "Home 2", components: [] });
    const diagnostics = validateModel(model);
    expect(diagnostics.some(d => d.code === "DUPLICATE_SCREEN_ID" && d.severity === "error")).toBe(true);
  });

  it("detects invalid startScreenId", () => {
    const model = createMinimalModel();
    model.navigation.startScreenId = "nonexistent";
    const diagnostics = validateModel(model);
    expect(diagnostics.some(d => d.code === "INVALID_START_SCREEN" && d.severity === "error")).toBe(true);
  });

  it("detects duplicate component IDs", () => {
    const model = createMinimalModel();
    model.screens[0]!.components = [
      { id: "comp-1", type: "text", props: {} },
      { id: "comp-1", type: "button", props: {} },
    ];
    const diagnostics = validateModel(model);
    expect(diagnostics.some(d => d.code === "DUPLICATE_COMPONENT_ID" && d.severity === "error")).toBe(true);
  });

  it("detects duplicate variable names", () => {
    const model = createMinimalModel();
    model.variables = [
      { id: "var-1", name: "score", type: "number" },
      { id: "var-2", name: "score", type: "text" },
    ];
    const diagnostics = validateModel(model);
    expect(diagnostics.some(d => d.code === "DUPLICATE_VARIABLE_NAME" && d.severity === "error")).toBe(true);
  });

  it("detects duplicate asset IDs", () => {
    const model = createMinimalModel();
    model.assets = [
      { id: "asset-1", kind: "image", name: "logo.png" },
      { id: "asset-1", kind: "audio", name: "sound.mp3" },
    ];
    const diagnostics = validateModel(model);
    expect(diagnostics.some(d => d.code === "DUPLICATE_ASSET_ID" && d.severity === "error")).toBe(true);
  });

  it("detects missing component IDs", () => {
    const model = createMinimalModel();
    model.screens[0]!.components = [{ id: "", type: "text", props: {} }];
    const diagnostics = validateModel(model);
    expect(diagnostics.some(d => d.code === "COMPONENT_MISSING_ID" && d.severity === "error")).toBe(true);
  });
});

describe("Migration - Data Preservation", () => {
  it("preserves component tree structure", () => {
    const model = createMinimalModel();
    model.screens[0]!.components = [
      {
        id: "container-1",
        type: "container",
        props: {},
        children: [
          { id: "text-1", type: "text", props: { text: "Child 1" } },
          { id: "text-2", type: "text", props: { text: "Child 2" } },
        ],
      },
    ];

    const options: MigrationOptions = {
      projectId: "proj-1",
      ownerId: "user-1",
      existingModel: model,
      targetSchemaVersion: 1,
    };

    const result = migrateToCanonicalIR(options);

    const container = result.model.screens[0]!.components.find(c => c.id === "container-1");
    expect(container).toBeDefined();
    expect(container!.children).toHaveLength(2);
    expect(container!.children![0]!.props?.text).toBe("Child 1");
  });

  it("preserves variables", () => {
    const model = createMinimalModel();
    model.variables = [
      { id: "var-1", name: "score", type: "number" },
      { id: "var-2", name: "playerName", type: "text" },
      { id: "var-3", name: "isAlive", type: "boolean" },
    ];

    const options: MigrationOptions = {
      projectId: "proj-1",
      ownerId: "user-1",
      existingModel: model,
      targetSchemaVersion: 1,
    };

    const result = migrateToCanonicalIR(options);

    expect(result.model.variables).toHaveLength(3);
    expect(result.model.variables.map(v => v.name)).toEqual(["score", "playerName", "isAlive"]);
  });

  it("preserves assets", () => {
    const model = createMinimalModel();
    model.assets = [
      { id: "asset-1", kind: "image", name: "logo.png" },
      { id: "asset-2", kind: "audio", name: "jump.mp3" },
    ];

    const options: MigrationOptions = {
      projectId: "proj-1",
      ownerId: "user-1",
      existingModel: model,
      targetSchemaVersion: 1,
    };

    const result = migrateToCanonicalIR(options);

    expect(result.model.assets).toHaveLength(2);
    expect(result.model.assets.map(a => a.name)).toEqual(["logo.png", "jump.mp3"]);
  });

  it("preserves screen styles and code", () => {
    const model = createMinimalModel();
    model.screens[0]!.styles = { backgroundColor: "#ffffff" };
    model.screens[0]!.code = "console.log('custom code');";

    const options: MigrationOptions = {
      projectId: "proj-1",
      ownerId: "user-1",
      existingModel: model,
      targetSchemaVersion: 1,
    };

    const result = migrateToCanonicalIR(options);

    expect(result.model.screens[0]!.styles?.backgroundColor).toBe("#ffffff");
    expect(result.model.screens[0]!.code).toBe("console.log('custom code');");
  });
});