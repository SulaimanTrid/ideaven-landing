# Canonical Project IR & Adapter Architecture

## Overview

This document describes the canonical Project IR (Intermediate Representation) and the adapter architecture that enables bidirectional sync between Blockly, Code, Preview, and AI surfaces.

## Canonical Project IR

The canonical Project IR is the single source of truth for all project data. Every editor surface (visual builder, blocks, code, preview, AI) reads and writes this structure.

### Schema Version 1

```typescript
interface ProjectModel {
  schemaVersion: number;  // = 1
  revision: number;       // optimistic concurrency token
  type: ProjectType;      // app | game | 3d | website | etc.
  settings: {
    theme: string;
    preview?: {
      device?: "phone" | "tablet" | "desktop" | "custom";
      orientation?: "portrait" | "landscape";
      safeArea?: boolean;
      width?: number;
      height?: number;
    };
  };
  screens: ProjectModelScreen[];
  navigation: { startScreenId: string };
  variables: { id: string; name: string; type: string }[];
  assets: { id: string; kind: string; name: string }[];
}
```

### Screen Structure

```typescript
interface ProjectModelScreen {
  id: string;
  name: string;
  components: ProjectModelComponent[];
  styles?: PropsMap;
  logic?: ProjectModelLogic;
  sortingLayers?: ProjectModelSortingLayer[];
  inputActions?: ProjectModelInputAction[];
  code?: string;  // custom source (authoritative, never overwritten)
}
```

### Logic Structure

```typescript
interface ProjectModelLogic {
  handlers: ProjectModelHandler[];
  parked?: ProjectModelBlock[][];  // draft blocks not attached to handlers
  positions?: Record<string, ProjectModelPoint>;  // canvas coordinates
}

interface ProjectModelHandler {
  id: string;
  componentId: string | null;  // null = screen-level event
  event: string;               // e.g., "start", "click", "key"
  body: ProjectModelBlock[];
}
```

### Block Structure

```typescript
interface ProjectModelBlock {
  id: string;
  kind: "statement" | "expression";
  type: string;  // canonical type, e.g., "set-property", "get-variable"
  inputs?: Record<string, string | number | boolean>;
  slots?: Record<string, ProjectModelBlock | undefined>;  // nested expressions
  children?: ProjectModelBlock[];     // "then" branch
  elseChildren?: ProjectModelBlock[]; // "else" branch
}
```

## Adapter Architecture

### Adapter Registry

Central registry for all model adapters:

```typescript
class AdapterRegistry {
  setBlocklyAdapter(adapter: BlocklyAdapter): void;
  setCodeAdapter(adapter: CodeAdapter): void;
  setExportAdapter(target: ExportTarget, adapter: ExportAdapter): void;
  setAIAdapter(adapter: AIAdapter): void;
  validate(): AdapterValidationResult;
}
```

### Blockly Adapter Contract

```typescript
interface BlocklyAdapter extends ModelAdapter<BlocklyWorkspaceSerialization> {
  screenLogicToCanonical(workspace: BlocklyWorkspaceSerialization, screenId: string, model: ProjectModel): AdapterResult<ProjectModelLogic>;
  screenLogicFromCanonical(logic: ProjectModelLogic, screenId: string, model: ProjectModel): AdapterResult<BlocklyWorkspaceSerialization>;
  mergeWorkspaces(base: BlocklyWorkspaceSerialization, incoming: BlocklyWorkspaceSerialization): BlocklyWorkspaceSerialization;
}
```

### AI Adapter Contract

```typescript
interface AIAdapter {
  applyOperations(model: ProjectModel, operations: AIOperation[]): AdapterResult<ProjectModel>;
  generateOperations(oldModel: ProjectModel, newModel: ProjectModel): AIOperation[];
  validateOperations(model: ProjectModel, operations: AIOperation[]): AdapterValidationResult;
}
```

### AI Operations

Closed vocabulary of valid AI operations:

| Operation | Required Fields | Description |
|-----------|-----------------|-------------|
| `addComponent` | screenId, componentType, ref? | Add component to screen |
| `removeComponent` | screenId, componentId | Remove component |
| `updateComponent` | screenId, componentId, props?, styles? | Update component |
| `moveComponent` | componentId, parentId, index? | Move component in tree |
| `addScreen` | screenId, name? | Add new screen |
| `removeScreen` | screenId | Remove screen |
| `updateScreen` | screenId, name?, logic? | Update screen |
| `addBlock` | handlerId, blockId (ref), componentType (block type) | Add block to handler |
| `removeBlock` | handlerId, blockId | Remove block |
| `updateBlock` | handlerId, blockId, inputs?, slots? | Update block |
| `moveBlock` | handlerId, blockId, index | Move block in handler |
| `addVariable` | variableName, variableType? | Add project variable |
| `removeVariable` | variableName | Remove variable |
| `updateVariable` | variableName, variableType? | Update variable |
| `addAsset` | name, componentType (kind) | Add asset reference |
| `removeAsset` | componentId (asset ID) | Remove asset |
| `addHandler` | screenId, name (event), ref? (handler ID) | Add event handler |
| `removeHandler` | handlerId | Remove handler |
| `updateHandler` | handlerId, event?, componentId? | Update handler |
| `setProperty` | componentId, input (property), value | Set component property |
| `setVariable` | variableName, value | Set variable value |
| `navigate` | screenId (target) | Navigate to screen |

## Migration System

### Migration Pipeline

```typescript
function migrateToCanonicalIR(options: MigrationOptions): MigrationResult {
  // 1. If Blockly workspace provided, convert to canonical IR
  // 2. If existing model provided, use as base
  // 3. Apply schema version upgrades
  // 4. Return migrated model with diagnostics
}
```

### Schema Upgrades

| From | To | Changes |
|------|-----|---------|
| 1 | 2 | Add `logic` structure to all screens (handlers + parked) |

## Graph Layer

Cross-editor query layer built on canonical IR:

```typescript
interface ProjectGraph {
  nodes: Map<string, GraphNode>;
  edges: Map<string, GraphEdge[]>;
  indexes: {
    byScreen: Map<string, string[]>;
    byComponent: Map<string, string[]>;
    byHandler: Map<string, string[]>;
    byBlock: Map<string, string[]>;
    byVariable: Map<string, string[]>;
    componentRefs: Map<string, string[]>;  // componentId -> blockIds
    variableRefs: Map<string, string[]>;   // variableId -> blockIds
    handlerBlocks: Map<string, string[]>;  // handlerId -> blockIds
    screenComponents: Map<string, string[]>;
  };
}
```

### Query Functions

- `getComponentReferences(graph, componentId)` - blocks referencing component
- `getVariableReferences(graph, variableId)` - blocks using variable
- `getHandlerBlocks(graph, handlerId)` - blocks in handler body
- `getScreenComponents(graph, screenId)` - components on screen
- `findBlocksReferencingComponentProperty(graph, componentId, property)` - specific property refs
- `getAffectedHandlersOnComponentDelete(graph, componentId)` - handlers affected by component deletion
- `validateGraph(graph)` - find dangling references

## API Endpoints

### IR Diff
```
POST /api/projects/{id}/ir/diff
{ baseRevision, targetRevision, targetModel? }
→ { baseRevision, targetRevision, operations: AIOperation[], summary }
```

### IR Validate
```
POST /api/projects/{id}/ir/validate
{ model }
→ { valid, diagnostics: ValidationDiagnostic[] }
```

### IR Convert
```
POST /api/projects/{id}/ir/convert
{ fromFormat, toFormat, source, screenId? }
→ { targetFormat, result, diagnostics }
```

### IR Graph
```
POST /api/projects/{id}/ir/graph
{ query, params? }
→ { nodes: GraphNode[], edges: GraphEdge[] }
```

### IR Migrate
```
POST /api/projects/{id}/ir/migrate
{ model, targetVersion?, blocklyWorkspace? }
→ { model, diagnostics, migrated }
```

## Optimistic Concurrency

- Every model has `revision` field (starts at 1)
- On `PUT /model`, client must send current revision
- Server rejects with 409 Conflict if revision mismatch
- Response includes `serverRevision` for retry

## Two-Way Sync Flow

```
Blockly Editor → BlocklyAdapter.toCanonical() → Canonical IR → API → Storage
                                    ↓
Preview/Code/AI ← BlocklyAdapter.fromCanonical() ← Canonical IR
```

## Data Ownership Matrix

| Surface | Reads | Writes |
|---------|-------|--------|
| Blockly Editor | Canonical IR (via adapter) | Blockly workspace JSON |
| Code Editor | Canonical IR (via adapter) | Source code (per-screen) |
| Preview | Canonical IR | — |
| AI | Canonical IR | AIOperation[] (validated) |
| Visual Builder | Canonical IR | Component tree |
| Exporter | Canonical IR | Bundle |

## Validation Rules

1. **Schema Version**: Must match current supported version
2. **Revision**: Must be >= 1
3. **Type**: Must be in closed vocabulary
4. **Screens**: At least one, unique IDs
5. **Components**: Unique IDs per screen, valid nesting
6. **Logic**: Unique handler IDs, valid block tree structure
7. **Variables**: Unique names
8. **Assets**: Unique IDs
9. **Navigation**: startScreenId must exist

## Error Codes

| Code | Severity | Description |
|------|----------|-------------|
| `MISSING_OP` | error | AI operation missing 'op' field |
| `INVALID_OP` | error | Unknown AI operation |
| `MISSING_SCREEN_ID` | error | Required screenId not provided |
| `SCREEN_NOT_FOUND` | error | Referenced screen doesn't exist |
| `MISSING_COMPONENT_ID` | error | Required componentId not provided |
| `COMPONENT_NOT_FOUND` | error | Referenced component doesn't exist |
| `DUPLICATE_SCREEN_ID` | error | Screen ID already exists |
| `INVALID_START_SCREEN` | error | startScreenId references missing screen |
| `DUPLICATE_VARIABLE_NAME` | error | Variable name already in use |
| `VARIABLE_IN_USE` | warning | Variable referenced in logic blocks |
| `UNSUPPORTED_BLOCK` | warning | Blockly block type not in canonical vocabulary |
| `CONFLICT` | error | Optimistic concurrency violation (409) |