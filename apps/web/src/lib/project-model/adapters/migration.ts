import {
  ProjectModel,
  ProjectModelScreen,
  ProjectModelComponent,
  ProjectModelBlock,
  ProjectModelLogic,
  ProjectModelHandler,
  ProjectModelSortingLayer,
  ProjectModelInputAction,
  PropsMap,
} from "@/types/project";
import {
  convertBlocklyWorkspaceToIR,
  convertIRToBlocklyWorkspace,
  BlocklyToIRResult,
  IRToBlocklyResult,
  ConversionDiagnostic,
  mergeBlocklyWorkspaceState,
  BlocklyWorkspaceSerialization,
} from "./blockly-adapter";

export interface MigrationResult {
  model: ProjectModel;
  diagnostics: ConversionDiagnostic[];
  migrated: boolean;
}

export interface MigrationOptions {
  projectId: string;
  ownerId: string;
  existingModel?: Partial<ProjectModel>;
  blocklyWorkspaceJson?: BlocklyWorkspaceSerialization;
  screenId?: string;
  targetSchemaVersion: number;
}

export function migrateToCanonicalIR(options: MigrationOptions): MigrationResult {
  const { projectId, ownerId, existingModel, blocklyWorkspaceJson, screenId, targetSchemaVersion } = options;
  const allDiagnostics: ConversionDiagnostic[] = [];

  let model: ProjectModel;
  let migrated = false;

  const baseModel = existingModel ? ensureRequiredFields(existingModel as Partial<ProjectModel>, projectId) : createEmptyModel(projectId);
  const effectiveScreenId = screenId ?? baseModel.screens[0]?.id ?? "main";

  if (blocklyWorkspaceJson) {
    const result: BlocklyToIRResult = convertBlocklyWorkspaceToIR(blocklyWorkspaceJson, baseModel, effectiveScreenId);
    model = { ...baseModel, screens: baseModel.screens.map(s => s.id === effectiveScreenId ? { ...s, logic: result.logic } : s) };
    allDiagnostics.push(...result.diagnostics);
    allDiagnostics.push(...result.unsupportedBlocks.map((b) => ({
      severity: "warning" as const,
      code: "UNSUPPORTED_BLOCK",
      message: `Unsupported block type: ${b.type} (block ID: ${b.blocklyBlockId})`,
      blockId: b.blocklyBlockId,
    })));
    migrated = true;
  } else {
    model = baseModel;
  }

  model.schemaVersion = targetSchemaVersion;

  return { model, diagnostics: allDiagnostics, migrated };
}

function ensureRequiredFields(model: Partial<ProjectModel>, projectId: string): ProjectModel {
  return {
    schemaVersion: model.schemaVersion ?? 1,
    revision: model.revision ?? 1,
    type: model.type ?? "app",
    settings: model.settings ?? { theme: "light" },
    screens: model.screens ?? [{ id: "main", name: "Main", components: [] }],
    navigation: model.navigation ?? { startScreenId: model.screens?.[0]?.id ?? "main" },
    variables: model.variables ?? [],
    assets: model.assets ?? [],
  };
}

export function migrateFromCanonicalIR(model: ProjectModel, screenId: string, existingWorkspaceJson?: BlocklyWorkspaceSerialization): IRToBlocklyResult {
  return convertIRToBlocklyWorkspace(model, screenId, existingWorkspaceJson);
}

export function upgradeSchemaVersion(model: ProjectModel, targetVersion: number): { model: ProjectModel; diagnostics: ConversionDiagnostic[] } {
  const diagnostics: ConversionDiagnostic[] = [];
  let currentVersion = model.schemaVersion ?? 1;

  while (currentVersion < targetVersion) {
    const stepDiagnostics = applyMigrationStep(model, currentVersion, currentVersion + 1);
    diagnostics.push(...stepDiagnostics);
    currentVersion++;
  }

  model.schemaVersion = targetVersion;

  return { model, diagnostics };
}

function applyMigrationStep(model: ProjectModel, fromVersion: number, toVersion: number): ConversionDiagnostic[] {
  const diagnostics: ConversionDiagnostic[] = [];

  if (fromVersion === 1 && toVersion === 2) {
    for (const screen of model.screens) {
      if (!screen.logic) {
        screen.logic = { handlers: [], parked: [] };
      }
    }
    diagnostics.push({
      severity: "info",
      code: "MIGRATION_1_TO_2",
      message: "Added logic structure to all screens",
    });
  }

  return diagnostics;
}

function createEmptyModel(projectId: string): ProjectModel {
  return {
    schemaVersion: 1,
    revision: 1,
    type: "app",
    settings: {
      theme: "light",
    },
    screens: [{ id: "main", name: "Main", components: [] }],
    navigation: { startScreenId: "main" },
    variables: [],
    assets: [],
  };
}

export function mergeWorkspaces(
  canonicalWorkspace: BlocklyWorkspaceSerialization,
  existingWorkspace: BlocklyWorkspaceSerialization
): BlocklyWorkspaceSerialization {
  return mergeBlocklyWorkspaceState(canonicalWorkspace, existingWorkspace);
}

export function validateModel(model: ProjectModel): ConversionDiagnostic[] {
  const diagnostics: ConversionDiagnostic[] = [];

  if (!model.schemaVersion || model.schemaVersion < 1) {
    diagnostics.push({ severity: "error", code: "INVALID_SCHEMA_VERSION", message: "Project model must have a valid schemaVersion >= 1" });
  }

  const screenIds = new Set<string>();
  for (const screen of model.screens) {
    if (!screen.id) {
      diagnostics.push({ severity: "error", code: "SCREEN_MISSING_ID", message: "Screen must have an id" });
    } else if (screenIds.has(screen.id)) {
      diagnostics.push({ severity: "error", code: "DUPLICATE_SCREEN_ID", message: `Duplicate screen id: ${screen.id}` });
    } else {
      screenIds.add(screen.id);
    }

    const componentIds = new Set<string>();
    for (const component of screen.components ?? []) {
      if (!component.id) {
        diagnostics.push({ severity: "error", code: "COMPONENT_MISSING_ID", message: "Component must have an id" });
      } else if (componentIds.has(component.id)) {
        diagnostics.push({ severity: "error", code: "DUPLICATE_COMPONENT_ID", message: `Duplicate component id in screen ${screen.id}: ${component.id}` });
      } else {
        componentIds.add(component.id);
      }
    }
  }

  if (model.navigation.startScreenId && !screenIds.has(model.navigation.startScreenId)) {
    diagnostics.push({
      severity: "error",
      code: "INVALID_START_SCREEN",
      message: `Start screen ${model.navigation.startScreenId} does not exist`,
    });
  }

  const variableNames = new Set<string>();
  for (const variable of model.variables ?? []) {
    if (!variable.id) {
      diagnostics.push({ severity: "error", code: "VARIABLE_MISSING_ID", message: "Variable must have an id" });
    }
    if (variableNames.has(variable.name)) {
      diagnostics.push({ severity: "error", code: "DUPLICATE_VARIABLE_NAME", message: `Duplicate variable name: ${variable.name}` });
    }
    variableNames.add(variable.name);
  }

  const assetIds = new Set<string>();
  for (const asset of model.assets ?? []) {
    if (!asset.id) {
      diagnostics.push({ severity: "error", code: "ASSET_MISSING_ID", message: "Asset must have an id" });
    } else if (assetIds.has(asset.id)) {
      diagnostics.push({ severity: "error", code: "DUPLICATE_ASSET_ID", message: `Duplicate asset id: ${asset.id}` });
    } else {
      assetIds.add(asset.id);
    }
  }

  return diagnostics;
}