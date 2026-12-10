# Canonical Project IR Specification

**Version:** 1.0 (aligned with `ProjectModel.schemaVersion = 1`)  
**Status:** Implementation in BATCH 7.6.0  
**Source of Truth:** `apps/web/src/types/project.ts` + `apps/api/internal/project/model.go`

---

## 1. Overview

The **Canonical Project IR** is the single semantic representation of an IDEAVEN project. Every editor surface (Visual Builder, Blockly, Code, Preview, AI, Build) reads and writes this structure. No surface may fork a private copy.

**Current schema version:** 1 (stored in `ProjectModel.schemaVersion`, `projects.model_version`, and `project_versions` origin tag)

---

## 2. Top-Level Document Structure

```typescript
interface CanonicalProjectIR {
  // Schema contract
  schemaVersion: number;              // = 1 (must match ModelSchemaVersion)
  type: ProjectType;                  // app | game | 3d | website | backend | api | database | experience | extension | tool | education
  
  // Project-wide settings
  settings: ProjectSettings;
  
  // Screens (pages/scenes) - at least one required
  screens: Screen[];
  
  // Navigation entry point
  navigation: { startScreenId: string };
  
  // Project-scoped variables
  variables: Variable[];
  
  // Asset references (binaries stored externally)
  assets: Asset[];
}
```

### 2.1 Project Settings

```typescript
interface ProjectSettings {
  theme: string;                      // "light" | "dark" | custom
  preview?: PreviewSettings;          // Universal viewport presentation (TASK 11)
}

interface PreviewSettings {
  device?: "phone" | "tablet" | "desktop" | "custom";
  orientation?: "portrait" | "landscape";
  safeArea?: boolean;
  width?: number;                     // custom device only (200-2000)
  height?: number;                    // custom device only (200-2000)
}
```

### 2.2 Screen

```typescript
interface Screen {
  id: string;                         // UUID, unique across project
  name: string;                       // Human-readable
  components: Component[];            // Root component tree
  styles?: PropsMap;                  // Screen-level presentation (background, etc.)
  logic?: ScreenLogic;                // Event handlers + parked drafts
  sortingLayers?: SortingLayer[];     // 2D rendering layers (TASK 15)
  inputActions?: InputAction[];       // Abstract input actions (input abstraction)
  code?: string;                      // Custom source (authoritative, never overwritten by generation)
}
```

### 2.3 Component

```typescript
interface Component {
  id: string;                         // UUID, unique across project
  type: string;                       // Component type identifier
  props?: PropsMap;                   // Open property map (validated by component registry)
  styles?: PropsMap;                  // Open style map
  children?: Component[];             // Recursive tree
}
```

### 2.4 Screen Logic (Block Programs)

```typescript
interface ScreenLogic {
  handlers: EventHandler[];           // Attached event handlers
  parked?: ProjectModelBlock[][];     // Free-canvas drafts (NOT executed, NOT code-generated)
  positions?: Record<string, Point>;  // Canvas coordinates (px at zoom 1)
}

interface EventHandler {
  id: string;                         // UUID, unique within screen
  componentId: string | null;         // null = screen-level event (e.g., "initialize")
  event: string;                      // Event name (e.g., "click", "timer", "initialize")
  body: ProjectModelBlock[];          // Statement chain
}

interface Point { x: number; y: number; }
```

### 2.5 Block IR (Canonical)

```typescript
interface ProjectModelBlock {
  id: string;                         // Stable UUID across edits, reloads, conversions
  kind: "statement" | "expression";   // Structural classification
  type: string;                       // Block type from vocabulary (e.g., "set-property", "if", "get-variable")
  inputs?: Record<string, string | number | boolean>;  // Literal/reference inputs
  slots?: Record<string, ProjectModelBlock | undefined>;  // Nested expression blocks
  children?: ProjectModelBlock[];     // Nested statements (then-branch)
  elseChildren?: ProjectModelBlock[]; // Optional else-branch (for if)
}
```

**Identity Rules:**
- Block IDs are stable across: serialization, reload, Blockly↔IR conversion, editor switching
- IDs unique across entire screen's logic (handlers + parked share one namespace)
- `genId("b")` used for new blocks; `reidBlock()` for deep clones

### 2.6 Variables

```typescript
interface Variable {
  id: string;                         // UUID
  name: string;                       // Unique within project
  type: string;                       // Type hint (e.g., "number", "text", "boolean")
}
```

### 2.7 Assets

```typescript
interface Asset {
  id: string;                         // UUID
  kind: string;                       // "image" | "audio" | "video" | "font" | "data"
  name: string;                       // Human name
}
```
Binary payloads stored in `assets` table (BYTEA), never in model document. References use `asset:<id>` in props.

### 2.8 Navigation

```typescript
interface Navigation {
  startScreenId: string;              // Must exist in screens[]
}
```

### 2.9 Sorting Layers (2D Game / TASK 15)

```typescript
interface SortingLayer {
  name: string;                       // Unique within screen
  order: number;                      // Higher = draws in front
}
```

### 2.10 Input Actions (Input Abstraction System)

```typescript
interface InputAction {
  id: string;                         // Unique within screen (e.g., "move-left")
  name: string;                       // Human label
  keys: string[];                     // Lowercase key names ("arrowleft", "a", " ")
  enabled: boolean;                   // Always marshaled (false ≠ absent)
}
```

---

## 3. Block Vocabulary (Canonical)

All block types defined in `apps/web/src/lib/project-model/blocks.ts` are canonical. Categories:

| Category | Statement Blocks | Expression Blocks |
|----------|------------------|-------------------|
| ui | set-property, show-message, notifier-alert | get-property |
| variables | set-variable, change-variable | get-variable |
| control | if (container) | equals, add, boolean |
| navigation | navigate | — |
| text | — | text, number, join |
| audio | play-sound, stop-sound | — |
| storage | tinydb-store, tinydb-delete, tinydb-clear, file-read-text, file-download, clouddb-*, webdb-* | tinydb-get, tinydb-has, file-get-*, clouddb-value |
| connectivity | web-get, web-post, web-put, web-delete, bt-* | bt-data |
| sensors | location-request | clock-now, location-latitude, location-longitude |
| media | player-*, camera-*, play-animation*, stop-animation*, set-animation*-param, trigger-animation*-param, burst-particle, canvas-*, tts-speak | — |

**Extension Blocks:** `ext:<slug>:<type>` — defined by installed extensions, validated at build time.

---

## 4. Schema Versioning

| Concept | Location | Purpose |
|---------|----------|---------|
| **IR Schema Version** | `ProjectModel.schemaVersion` (TS), `ModelSchemaVersion` (Go) | Structure/format compatibility. Current = 1. |
| **Project Revision** | `projects.model_version` (DB), `project_versions` table | Sequence of semantic changes. Incremented on every validated save. |
| **Blockly Snapshot Version** | Not yet versioned (future: add `version` field inside `blockly_workspace` JSONB) | Editor representation compatibility. |
| **Database Model Version** | `projects.model_version` column | Legacy persistence version. Mirrors project revision. |

**Migration Strategy:**
- New fields must be optional (backward compatible)
- Validators accept unknown fields (preserve forward compatibility)
- `ValidateModel` enforces known schema version
- Future migrations upgrade stored models in place via `project_versions` history

---

## 5. Validation Rules (Centralized)

Implemented in `apps/api/internal/project/model.go:ValidateModel` and mirrored in TypeScript.

**Required:**
- `schemaVersion === 1`
- `type` in known vocabulary
- At least one screen
- Unique screen IDs
- Unique component IDs (recursive)
- `navigation.startScreenId` exists
- Handler IDs unique per screen
- Block IDs unique per screen (handlers + parked)
- Block `kind` ∈ {"statement", "expression"}
- Block `type` non-empty
- Expression slots non-null
- Canvas positions finite, within ±1,000,000

**Dangling References (Allowed, Diagnosed):**
- Handler `componentId` may reference deleted component
- Block `inputs.componentId` may reference deleted component
- Variable references may dangle
- Asset references may dangle
- **Never destroy user's blocks on reference deletion**

---

## 6. Data Ownership Matrix

| Domain | Authoritative Source | Editor State | Runtime State |
|--------|---------------------|--------------|---------------|
| Components | `projects.model` (canonical) | Visual Builder UI state | Component props (live) |
| Screens | `projects.model` | Visual Builder tree | Current screen ID |
| Logic/Blocks | `projects.model` (canonical) | Blockly workspace (positions, zoom, collapsed) | Interpreter state (variables, timers) |
| Variables | `projects.model` | Variable panel | Runtime variable map |
| Assets | `assets` table + `projects.model` refs | Asset panel | Media elements |
| Navigation | `projects.model` | Navigator UI | Start screen |
| Sorting Layers | `projects.model` (screen) | Layer Manager | Render order |
| Input Actions | `projects.model` (screen) | Input Mapper | Action dispatch |
| Custom Code | `Screen.code` | Code Editor (full source) | Not executed by platform |
| Blockly UI State | `projects.blockly_workspace` (separate) | Zoom, viewport, collapsed, selection | N/A |

**Key Principle:** `projects.model` = semantic source of truth. `projects.blockly_workspace` = editor representation cache.

---

## 7. Version/Revision Semantics

| Event | schemaVersion | model_version (DB) | project_versions |
|-------|---------------|-------------------|------------------|
| New project | 1 | 1 | Initial snapshot (origin="edit") |
| Validated model save | Unchanged | +1 | New snapshot (origin="edit"\|"ai") |
| Schema migration | +1 | +1 | Migration snapshot |
| Blockly workspace save | Unchanged | Unchanged | No snapshot |
| AI operation apply | Unchanged | +1 | New snapshot (origin="ai") |

**Concurrency:** Every model save must declare expected `baseRevision` (current `model_version`). Mismatch → 409 Conflict with current revision info.

---

## 8. AI Operation Contract

```typescript
type AIOperation =
  | { op: "createComponent"; ref: string; screenId: string; parentId?: string; componentType: string; index?: number; props?: PropsMap; styles?: PropsMap }
  | { op: "deleteComponent"; componentId: string }
  | { op: "updateComponent"; componentId: string; props?: PropsMap; styles?: PropsMap }
  | { op: "createVariable"; name: string; type: string }
  | { op: "deleteVariable"; variableId: string }
  | { op: "updateBlockInput"; handlerId: string; blockId: string; input: string; value: string | number | boolean }
  | { op: "deleteHandler"; handlerId: string }
  | { op: "createScreen"; ref: string; name: string }
  | { op: "deleteScreen"; screenId: string };
```

Applied via `PUT /api/projects/{id}/model` with validation. Single undoable commit on client.

---

## 9. Blockly Workspace Relationship

**`projects.blockly_workspace` (JSONB) contains:**
- Blockly serialization format (blocks, variables, UI state)
- Block coordinates, zoom, viewport, collapsed state, selection
- May contain semantic blocks that map to canonical IR

**Conversion Rules:**
1. **Blockly → IR:** Extract semantic blocks (statements/expressions) → map to canonical `EventHandler` + `ProjectModelBlock` → preserve stable IDs where possible
2. **IR → Blockly:** Generate Blockly blocks from canonical handlers → restore positions from `Screen.logic.positions` → preserve UI state from workspace snapshot
3. **Unsupported blocks:** Preserved in workspace via opaque mechanism; diagnostic recorded
4. **Conflict resolution:** Canonical IR wins for semantics; workspace wins for UI state

**Endpoints:**
- `GET /api/projects/{id}/workspace` → returns Blockly workspace JSON
- `PUT /api/projects/{id}/workspace` → saves Blockly workspace JSON
- `PUT /api/projects/{id}/model` → saves canonical IR (semantic)

---

## 10. Migration Strategy for Existing Projects

1. **Model-only projects:** Already have canonical IR. No migration needed.
2. **Workspace-only projects:** Convert workspace → canonical IR on first load, save as model.
3. **Both representations:** Compare revisions/timestamps. Newer semantic changes win. Conflicts reported for manual reconciliation.
4. **Unsupported blocks:** Preserved in workspace, diagnostic logged, not silently dropped.

---

## 11. Implementation Phases (BATCH 7.6.0)

| Phase | Deliverable |
|-------|-------------|
| 2 | This specification + TypeScript/Go schema alignment |
| 3 | `apps/web/src/lib/project-model/adapters/blockly-adapter.ts` (bidirectional) |
| 4 | Migration utility + legacy compatibility |
| 5 | Revision field + optimistic concurrency in API |
| 6 | Adapter contracts (Visual, Blockly, Code, AI, Runtime) |
| 7 | Graph consistency validation |
| 8 | API endpoints for revision-checked updates |
| 9 | Frontend integration (loading, persistence, conflict UI) |
| 10 | AI operation validation against revision |
| 11 | Test suite (unit, integration, E2E, regression) |
| 12 | Performance benchmarks |
| 13 | Documentation update |

---

## 12. Constraints & Non-Goals

**Must Not:**
- Replace `ProjectModel` with new type without migration path
- Merge entire Blockly workspace into `projects.model`
- Delete `projects.blockly_workspace` column
- Create parallel runtime or build system
- Break existing app/game/3d projects
- Allow silent lossy conversions
- Use last-write-wins concurrency

**Future (BATCH 7.6.1):**
- Real-time bidirectional sync across all editors
- Operational transformation / CRDT for concurrent editing
- Full Code ↔ Blockly round-trip for arbitrary TypeScript