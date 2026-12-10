import type { ProjectModel, ProjectModelScreen, ProjectModelComponent, ProjectModelBlock, ProjectModelLogic } from "@/types/project";
import type { BlocklyWorkspaceSerialization as BlocklyWorkspaceSerializationType } from "./blockly-adapter";

/**
 * Adapter interface contract for canonical Project Model IR.
 * Every editor surface (visual builder, blocks, code, preview, AI)
 * MUST implement these adapters to read/write the canonical model.
 */
export interface ModelAdapter<TExternal> {
  /** Convert external representation to canonical IR. */
  toCanonical(external: TExternal, context: AdapterContext): AdapterResult<ProjectModel>;
  
  /** Convert canonical IR to external representation. */
  fromCanonical(model: ProjectModel, context: AdapterContext): AdapterResult<TExternal>;
  
  /** Validate external representation before conversion. */
  validate(external: TExternal): AdapterValidationResult;
  
  /** Get the adapter's supported format version. */
  getVersion(): string;
}

export interface AdapterContext {
  projectId: string;
  ownerId: string;
  screenId?: string;
  existingModel?: ProjectModel;
  options?: Record<string, unknown>;
}

export interface AdapterResult<T> {
  data: T;
  diagnostics: AdapterDiagnostic[];
  metadata?: Record<string, unknown>;
}

export interface AdapterDiagnostic {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  path?: string;
  context?: Record<string, unknown>;
}

export interface AdapterValidationResult {
  valid: boolean;
  diagnostics: AdapterDiagnostic[];
}

/**
 * Blockly adapter contract - bidirectional conversion between
 * Blockly workspace JSON and canonical IR block programs.
 */
export interface BlocklyAdapter extends ModelAdapter<BlocklyWorkspaceSerializationType> {
  /** Convert a single screen's logic from Blockly to canonical IR. */
  screenLogicToCanonical(blocklyWorkspace: BlocklyWorkspaceSerializationType, screenId: string, model: ProjectModel): AdapterResult<ProjectModelLogic>;
  
  /** Convert canonical IR screen logic to Blockly workspace. */
  screenLogicFromCanonical(logic: ProjectModelLogic, screenId: string, model: ProjectModel): AdapterResult<BlocklyWorkspaceSerializationType>;
  
  /** Merge two Blockly workspaces (e.g., from different sessions). */
  mergeWorkspaces(base: BlocklyWorkspaceSerializationType, incoming: BlocklyWorkspaceSerializationType): BlocklyWorkspaceSerializationType;
}

/**
 * Code adapter contract - bidirectional conversion between
 * source code (TypeScript/JavaScript) and canonical IR.
 */
export interface CodeAdapter extends ModelAdapter<string> {
  /** Parse source code into canonical IR (for screens that have custom code). */
  parseCode(code: string, screenId: string, model: ProjectModel): AdapterResult<ProjectModelScreen>;
  
  /** Generate source code from canonical IR screen. */
  generateCode(screen: ProjectModelScreen, model: ProjectModel): AdapterResult<string>;
  
  /** Validate that code is compatible with the canonical IR. */
  validateCode(code: string, screenId: string, model: ProjectModel): AdapterValidationResult;
}

/**
 * Preview/Export adapter contract - convert canonical IR to
 * runtime-ready formats (HTML bundle, Android APK, etc.).
 */
export interface ExportAdapter {
  /** Export canonical model to a runtime bundle. */
  export(model: ProjectModel, target: ExportTarget, options: ExportOptions): Promise<AdapterResult<ExportBundle>>;
  
  /** Validate model for export readiness. */
  validateForExport(model: ProjectModel, target: ExportTarget): AdapterValidationResult;
}

export type ExportTarget = "web" | "android" | "ios" | "desktop" | "preview";

export interface ExportOptions {
  minify?: boolean;
  sourceMaps?: boolean;
  includeRuntime?: boolean;
  customRuntimePath?: string;
  assetsBaseUrl?: string;
}

export interface ExportBundle {
  files: Record<string, string | Uint8Array>;
  entryPoint: string;
  manifest: ExportManifest;
}

export interface ExportManifest {
  version: string;
  target: ExportTarget;
  modelSchemaVersion: number;
  modelRevision: number;
  generatedAt: string;
  entryPoint: string;
  dependencies: string[];
}

/**
 * AI adapter contract - convert AI operations to/from canonical IR.
 * The AI system emits AIOperation[]; this adapter applies them to the model.
 */
export interface AIAdapter {
  /** Apply a batch of AI operations to the canonical model. */
  applyOperations(model: ProjectModel, operations: AIOperation[]): AdapterResult<ProjectModel>;
  
  /** Generate AI operations from a model diff. */
  generateOperations(oldModel: ProjectModel, newModel: ProjectModel): AIOperation[];
  
  /** Validate AI operations against the current model state. */
  validateOperations(model: ProjectModel, operations: AIOperation[]): AdapterValidationResult;
}

export interface AIOperation {
  op: string;
  ref?: string;
  name?: string;
  screenId?: string;
  componentId?: string;
  parentId?: string;
  componentType?: string;
  index?: number;
  props?: Record<string, unknown>;
  styles?: Record<string, unknown>;
  code?: string;
  variableName?: string;
  variableType?: string;
  handlerId?: string;
  blockId?: string;
  input?: string;
  value?: string | number | boolean;
}

/**
 * Adapter registry - central registry for all model adapters.
 * Surfaces register their adapters here; the platform uses them
 * for conversion, validation, and sync.
 */
export class AdapterRegistry {
  private blocklyAdapter: BlocklyAdapter | null = null;
  private codeAdapter: CodeAdapter | null = null;
  private exportAdapters: Map<ExportTarget, ExportAdapter> = new Map();
  private aiAdapter: AIAdapter | null = null;
  
  setBlocklyAdapter(adapter: BlocklyAdapter): void {
    this.blocklyAdapter = adapter;
  }
  
  getBlocklyAdapter(): BlocklyAdapter | null {
    return this.blocklyAdapter;
  }
  
  setCodeAdapter(adapter: CodeAdapter): void {
    this.codeAdapter = adapter;
  }
  
  getCodeAdapter(): CodeAdapter | null {
    return this.codeAdapter;
  }
  
  setExportAdapter(target: ExportTarget, adapter: ExportAdapter): void {
    this.exportAdapters.set(target, adapter);
  }
  
  getExportAdapter(target: ExportTarget): ExportAdapter | null {
    return this.exportAdapters.get(target) ?? null;
  }
  
  setAIAdapter(adapter: AIAdapter): void {
    this.aiAdapter = adapter;
  }
  
  getAIAdapter(): AIAdapter | null {
    return this.aiAdapter;
  }
  
  /** Validate all registered adapters have required implementations. */
  validate(): AdapterValidationResult {
    const diagnostics: AdapterDiagnostic[] = [];
    
    if (!this.blocklyAdapter) {
      diagnostics.push({ severity: "error", code: "MISSING_ADAPTER", message: "Blockly adapter not registered" });
    }
    if (!this.codeAdapter) {
      diagnostics.push({ severity: "warning", code: "MISSING_ADAPTER", message: "Code adapter not registered" });
    }
    if (!this.aiAdapter) {
      diagnostics.push({ severity: "warning", code: "MISSING_ADAPTER", message: "AI adapter not registered" });
    }
    if (this.exportAdapters.size === 0) {
      diagnostics.push({ severity: "warning", code: "MISSING_ADAPTER", message: "No export adapters registered" });
    }
    
    return { valid: diagnostics.filter(d => d.severity === "error").length === 0, diagnostics };
  }
}

/** Global adapter registry instance. */
export const adapterRegistry = new AdapterRegistry();