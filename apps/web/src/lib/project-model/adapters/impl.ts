import type { ProjectModel, ProjectModelScreen, ProjectModelComponent, ProjectModelBlock, ProjectModelLogic, ProjectModelHandler, PropsMap } from "@/types/project";
import {
  BlocklyAdapter,
  AdapterContext,
  AdapterResult,
  AdapterDiagnostic,
  AdapterValidationResult,
  AIOperation,
  ExportAdapter,
  ExportTarget,
} from "./contracts";
import { 
  convertBlocklyWorkspaceToIR, 
  convertIRToBlocklyWorkspace, 
  BlocklyToIRResult, 
  IRToBlocklyResult,
  BlocklyWorkspaceSerialization,
  BlocklyBlockData,
  BlocklyVariable,
} from "./blockly-adapter";
import {
  WebExportAdapter,
  AndroidExportAdapter,
  WindowsExportAdapter,
  PreviewExportAdapter,
} from "./export-adapter";

/**
 * BlocklyAdapterImpl - concrete implementation of the BlocklyAdapter contract.
 * Uses the existing blockly-adapter.ts conversion functions.
 */
export class BlocklyAdapterImpl implements BlocklyAdapter {
  getVersion(): string {
    return "1.0.0";
  }

  toCanonical(external: BlocklyWorkspaceSerialization, context: AdapterContext): AdapterResult<ProjectModel> {
    const { projectId, ownerId, screenId, existingModel } = context;
    const effectiveScreenId = screenId ?? "main";

    const baseModel = existingModel ?? this.createEmptyModel(projectId, ownerId);
    
    const result: BlocklyToIRResult = convertBlocklyWorkspaceToIR(
      external as unknown as Record<string, unknown>,
      baseModel,
      effectiveScreenId
    );

    const model: ProjectModel = { 
      ...baseModel, 
      screens: baseModel.screens.map(s => s.id === effectiveScreenId ? { ...s, logic: result.logic } : s) 
    };

    const diagnostics: AdapterDiagnostic[] = result.diagnostics.map(d => ({
      severity: d.severity,
      code: d.code,
      message: d.message,
      path: d.blocklyBlockId ? `blocks.${d.blocklyBlockId}` : undefined,
      context: d.context,
    }));

    return { data: model, diagnostics };
  }

  fromCanonical(model: ProjectModel, context: AdapterContext): AdapterResult<BlocklyWorkspaceSerialization> {
    const { screenId } = context;
    const effectiveScreenId = screenId ?? model.screens[0]?.id ?? "main";

    const result: IRToBlocklyResult = convertIRToBlocklyWorkspace(model, effectiveScreenId);

    const diagnostics: AdapterDiagnostic[] = result.diagnostics.map(d => ({
      severity: d.severity,
      code: d.code,
      message: d.message,
      path: d.canonicalBlockId ? `blocks.${d.canonicalBlockId}` : undefined,
      context: d.context,
    }));

    return { 
      data: result.workspaceJson as unknown as BlocklyWorkspaceSerialization, 
      diagnostics 
    };
  }

  validate(external: BlocklyWorkspaceSerialization): AdapterValidationResult {
    const diagnostics: AdapterDiagnostic[] = [];
    
    const workspace = external as BlocklyWorkspaceSerialization;
    if (!workspace.blocks || Object.keys(workspace.blocks).length === 0) {
      diagnostics.push({
        severity: "error",
        code: "EMPTY_WORKSPACE",
        message: "Blockly workspace has no blocks",
      });
    }

    // Check for required event blocks
    const hasEventBlock = Object.values(workspace.blocks).some(
      (block: BlocklyBlockData) => block.type === "ideaven_on_start" || 
                 block.type === "ideaven_on_click" || 
                 block.type === "ideaven_on_key"
    );
    if (!hasEventBlock) {
      diagnostics.push({
        severity: "warning",
        code: "NO_EVENT_HANDLER",
        message: "Workspace has no event handler blocks (on start, on click, on key)",
      });
    }

    return { valid: diagnostics.filter(d => d.severity === "error").length === 0, diagnostics };
  }

  screenLogicToCanonical(blocklyWorkspace: BlocklyWorkspaceSerialization, screenId: string, model: ProjectModel): AdapterResult<ProjectModelLogic> {
    const result: BlocklyToIRResult = convertBlocklyWorkspaceToIR(
      blocklyWorkspace as unknown as Record<string, unknown>,
      model,
      screenId
    );

    const diagnostics: AdapterDiagnostic[] = result.diagnostics.map(d => ({
      severity: d.severity,
      code: d.code,
      message: d.message,
      path: d.blocklyBlockId ? `blocks.${d.blocklyBlockId}` : undefined,
      context: d.context,
    }));

    return { data: result.logic, diagnostics };
  }

  screenLogicFromCanonical(logic: ProjectModelLogic, screenId: string, model: ProjectModel): AdapterResult<BlocklyWorkspaceSerialization> {
    // Create a minimal model with just this screen's logic for conversion
    const screenModel: ProjectModel = {
      ...model,
      screens: model.screens.map(s => s.id === screenId ? { ...s, logic } : s),
    };

    const result: IRToBlocklyResult = convertIRToBlocklyWorkspace(screenModel, screenId);

    const diagnostics: AdapterDiagnostic[] = result.diagnostics.map(d => ({
      severity: d.severity,
      code: d.code,
      message: d.message,
      path: d.canonicalBlockId ? `blocks.${d.canonicalBlockId}` : undefined,
      context: d.context,
    }));

    return { 
      data: result.workspaceJson as unknown as BlocklyWorkspaceSerialization, 
      diagnostics 
    };
  }

  mergeWorkspaces(base: BlocklyWorkspaceSerialization, incoming: BlocklyWorkspaceSerialization): BlocklyWorkspaceSerialization {
    const baseBlocks = base.blocks ?? {};
    const incomingBlocks = incoming.blocks ?? {};
    
    // Merge blocks - incoming takes precedence for same IDs
    const mergedBlocks: Record<string, BlocklyBlockData> = {
      ...baseBlocks,
      ...incomingBlocks,
    };

    // Merge variables - deduplicate by name
    const baseVars = base.variables ?? [];
    const incomingVars = incoming.variables ?? [];
    const varMap = new Map<string, BlocklyVariable>();
    
    for (const v of baseVars) {
      varMap.set(v.name, v);
    }
    for (const v of incomingVars) {
      varMap.set(v.name, v);
    }

    return {
      blocks: mergedBlocks,
      variables: Array.from(varMap.values()),
      version: Math.max(base.version ?? 1, incoming.version ?? 1),
    };
  }

  private createEmptyModel(projectId: string, ownerId: string): ProjectModel {
    return {
      schemaVersion: 1,
      revision: 1,
      type: "app",
      settings: { theme: "light" },
      screens: [{ id: "main", name: "Main", components: [] }],
      navigation: { startScreenId: "main" },
      variables: [],
      assets: [],
    };
  }
}

/**
 * CodeAdapterImpl - placeholder for code adapter.
 * Will be implemented when code editor surface is added.
 */
export class CodeAdapterImpl {
  getVersion(): string {
    return "1.0.0";
  }

  toCanonical(code: string, context: AdapterContext): AdapterResult<ProjectModel> {
    return {
      data: context.existingModel ?? this.createEmptyModel(context.projectId, context.ownerId),
      diagnostics: [{
        severity: "info",
        code: "NOT_IMPLEMENTED",
        message: "Code to canonical conversion not yet implemented",
      }],
    };
  }

  fromCanonical(model: ProjectModel, context: AdapterContext): AdapterResult<string> {
    return {
      data: "// Generated code not yet implemented",
      diagnostics: [{
        severity: "info",
        code: "NOT_IMPLEMENTED",
        message: "Canonical to code generation not yet implemented",
      }],
    };
  }

  validate(code: string): AdapterValidationResult {
    return { valid: true, diagnostics: [] };
  }

  private createEmptyModel(projectId: string, ownerId: string): ProjectModel {
    return {
      schemaVersion: 1,
      revision: 1,
      type: "app",
      settings: { theme: "light" },
      screens: [{ id: "main", name: "Main", components: [] }],
      navigation: { startScreenId: "main" },
      variables: [],
      assets: [],
    };
  }
}

/**
 * AIAdapterImpl - applies AI operations to the canonical model.
 */
export class AIAdapterImpl {
  getVersion(): string {
    return "1.0.0";
  }

  applyOperations(model: ProjectModel, operations: AIOperation[]): AdapterResult<ProjectModel> {
    const diagnostics: AdapterDiagnostic[] = [];
    let newModel = JSON.parse(JSON.stringify(model)) as ProjectModel;
    newModel.revision = model.revision + 1;

    for (const op of operations) {
      const result = this.applyOperation(newModel, op);
      newModel = result.model;
      diagnostics.push(...result.diagnostics);
    }

    return { data: newModel, diagnostics };
  }

  generateOperations(oldModel: ProjectModel, newModel: ProjectModel): AIOperation[] {
    // Simplified diff - real implementation would do proper tree diff
    return [];
  }

  validateOperations(model: ProjectModel, operations: AIOperation[]): AdapterValidationResult {
    const diagnostics: AdapterDiagnostic[] = [];
    
    for (const op of operations) {
      if (!op.op) {
        diagnostics.push({
          severity: "error",
          code: "MISSING_OP",
          message: "Operation missing 'op' field",
        });
      }
      if (!this.isValidOp(op.op)) {
        diagnostics.push({
          severity: "error",
          code: "INVALID_OP",
          message: `Unknown operation: ${op.op}`,
        });
      }
    }

    return { valid: diagnostics.filter(d => d.severity === "error").length === 0, diagnostics };
  }

  private isValidOp(op: string): boolean {
    const validOps = [
      "addComponent", "removeComponent", "updateComponent",
      "addScreen", "removeScreen", "updateScreen",
      "addBlock", "removeBlock", "updateBlock", "moveBlock",
      "addVariable", "removeVariable", "updateVariable",
      "addAsset", "removeAsset",
      "addHandler", "removeHandler", "updateHandler",
    ];
    return validOps.includes(op);
  }

  private applyOperation(model: ProjectModel, op: AIOperation): { model: ProjectModel; diagnostics: AdapterDiagnostic[] } {
    const diagnostics: AdapterDiagnostic[] = [];
    
    switch (op.op) {
      case "addComponent":
        if (op.screenId && op.componentType) {
          const screen = model.screens.find(s => s.id === op.screenId);
          if (screen) {
            const newComponent: ProjectModelComponent = {
              id: op.ref ?? crypto.randomUUID(),
              type: op.componentType,
              props: op.props as PropsMap,
              styles: op.styles as PropsMap,
            };
            if (op.parentId) {
              this.addComponentToParent(screen.components, op.parentId, newComponent, op.index);
            } else {
              screen.components.splice(op.index ?? screen.components.length, 0, newComponent);
            }
          } else {
            diagnostics.push({ severity: "error", code: "SCREEN_NOT_FOUND", message: `Screen ${op.screenId} not found` });
          }
        }
        break;
        
      case "removeComponent":
        if (op.screenId && op.componentId) {
          const screen = model.screens.find(s => s.id === op.screenId);
          if (screen) {
            screen.components = screen.components.filter(c => c.id !== op.componentId);
            this.removeComponentFromChildren(screen.components, op.componentId);
          }
        }
        break;
        
      case "updateComponent":
        if (op.screenId && op.componentId) {
          const screen = model.screens.find(s => s.id === op.screenId);
          if (screen) {
            const comp = this.findComponent(screen.components, op.componentId);
            if (comp) {
              if (op.props) comp.props = { ...comp.props, ...op.props } as PropsMap;
              if (op.styles) comp.styles = { ...comp.styles, ...op.styles } as PropsMap;
            }
          }
        }
        break;
        
      case "addScreen":
        if (op.screenId) {
          const newScreen: ProjectModelScreen = {
            id: op.screenId,
            name: op.name ?? "New Screen",
            components: [],
          };
          model.screens.push(newScreen);
          if (model.screens.length === 1) {
            model.navigation.startScreenId = op.screenId;
          }
        }
        break;
        
      case "removeScreen":
        if (op.screenId) {
          model.screens = model.screens.filter(s => s.id !== op.screenId);
          if (model.navigation.startScreenId === op.screenId) {
            model.navigation.startScreenId = model.screens[0]?.id ?? "";
          }
        }
        break;
        
      case "addVariable":
        if (op.variableName) {
          model.variables.push({
            id: op.ref ?? crypto.randomUUID(),
            name: op.variableName,
            type: op.variableType ?? "number",
          });
        }
        break;
        
      case "removeVariable":
        if (op.variableName) {
          model.variables = model.variables.filter(v => v.name !== op.variableName);
        }
        break;
        
      case "addBlock":
      case "removeBlock":
      case "updateBlock":
      case "moveBlock":
        // Block operations would be handled by the blockly adapter
        diagnostics.push({ severity: "info", code: "DELEGATED", message: `Block operation ${op.op} delegated to blockly adapter` });
        break;
    }

    return { model, diagnostics };
  }

  private findComponent(components: ProjectModelComponent[], id: string): ProjectModelComponent | undefined {
    for (const comp of components) {
      if (comp.id === id) return comp;
      if (comp.children) {
        const found = this.findComponent(comp.children, id);
        if (found) return found;
      }
    }
    return undefined;
  }

  private addComponentToParent(components: ProjectModelComponent[], parentId: string, newComp: ProjectModelComponent, index?: number): boolean {
    for (const comp of components) {
      if (comp.id === parentId) {
        if (!comp.children) comp.children = [];
        comp.children.splice(index ?? comp.children.length, 0, newComp);
        return true;
      }
      if (comp.children && this.addComponentToParent(comp.children, parentId, newComp, index)) {
        return true;
      }
    }
    return false;
  }

  private removeComponentFromChildren(components: ProjectModelComponent[], id: string): void {
    for (const comp of components) {
      if (comp.children) {
        comp.children = comp.children.filter(c => c.id !== id);
        this.removeComponentFromChildren(comp.children, id);
      }
    }
  }
}

/**
 * Initialize all adapters in the registry.
 */
import { adapterRegistry } from "./contracts";

export function initializeAdapters(): void {
  adapterRegistry.setBlocklyAdapter(new BlocklyAdapterImpl());
  adapterRegistry.setCodeAdapter(new CodeAdapterImpl() as any);
  adapterRegistry.setAIAdapter(new AIAdapterImpl() as any);
  adapterRegistry.setExportAdapter("web", new WebExportAdapter());
  adapterRegistry.setExportAdapter("preview", new PreviewExportAdapter());
  adapterRegistry.setExportAdapter("android", new AndroidExportAdapter());
  adapterRegistry.setExportAdapter("desktop", new WindowsExportAdapter());
}