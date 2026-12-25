import type {
  ProjectModel,
  ProjectModelBlock,
  ProjectModelHandler,
  ProjectModelScreen,
  ProjectModelLogic,
  ProjectModelPoint,
  ProjectModelComponent,
} from "@/types/project";
import { STATEMENT_DEFS, EXPRESSION_DEFS, getBlockDef } from "../blocks";
import { genId } from "../ops";

export interface ConversionDiagnostic {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  blocklyBlockId?: string;
  canonicalBlockId?: string;
  context?: Record<string, unknown>;
}

export interface BlocklyToIRResult {
  logic: ProjectModelLogic;
  diagnostics: ConversionDiagnostic[];
  unsupportedBlocks: Array<{ blocklyBlockId: string; type: string; reason: string }>;
}

export interface IRToBlocklyResult {
  workspaceJson: Record<string, unknown>;
  diagnostics: ConversionDiagnostic[];
  unsupportedCanonicalBlocks: Array<{ canonicalBlockId: string; type: string; reason: string }>;
}

const BLOCKLY_TO_CANONICAL: Record<string, { canonicalType: string; kind: "statement" | "expression" }> = {
  "ideaven_on_start": { canonicalType: "on-start", kind: "statement" },
  "ideaven_on_click": { canonicalType: "on-click", kind: "statement" },
  "ideaven_on_key": { canonicalType: "on-key", kind: "statement" },
  "ideaven_on_event": { canonicalType: "on-event", kind: "statement" },
  "ideaven_set_text": { canonicalType: "set-property", kind: "statement" },
  "ideaven_navigate": { canonicalType: "navigate", kind: "statement" },
  "ideaven_change_score": { canonicalType: "change-variable", kind: "statement" },
  "ideaven_set_score": { canonicalType: "set-variable", kind: "statement" },
  "ideaven_get_score": { canonicalType: "get-variable", kind: "expression" },
  "ideaven_set_position": { canonicalType: "set-property", kind: "statement" },
  "ideaven_set_visible": { canonicalType: "set-property", kind: "statement" },
  "ideaven_set_rotation": { canonicalType: "set-property", kind: "statement" },
  "ideaven_set_size": { canonicalType: "set-property", kind: "statement" },
  "ideaven_set_color": { canonicalType: "set-property", kind: "statement" },
  "ideaven_move": { canonicalType: "move", kind: "statement" },
  "ideaven_set_velocity": { canonicalType: "set-velocity", kind: "statement" },
  "ideaven_multiply": { canonicalType: "multiply", kind: "expression" },
  "ideaven_greater_than": { canonicalType: "greater-than", kind: "expression" },
  "ideaven_set_position3": { canonicalType: "set-property", kind: "statement" },
  "ideaven_set_rotation3": { canonicalType: "set-property", kind: "statement" },
  "ideaven_set_scale3": { canonicalType: "set-property", kind: "statement" },
  "ideaven_move3": { canonicalType: "move3d", kind: "statement" },
  "ideaven_set_visible3": { canonicalType: "set-property", kind: "statement" },
  "ideaven_set_color3": { canonicalType: "set-property", kind: "statement" },
  "ideaven_set_camera_position": { canonicalType: "camera-set-position", kind: "statement" },
  "ideaven_set_camera_fov": { canonicalType: "camera-set-fov", kind: "statement" },
  "ideaven_set_light_intensity": { canonicalType: "set-property", kind: "statement" },
  "ideaven_set_light_color": { canonicalType: "set-property", kind: "statement" },
  "ideaven_set_light_enabled": { canonicalType: "set-property", kind: "statement" },
  "ideaven_set_var": { canonicalType: "set-variable", kind: "statement" },
  "ideaven_get_var": { canonicalType: "get-variable", kind: "expression" },
  "ideaven_tinydb_store": { canonicalType: "tinydb-store", kind: "statement" },
  "ideaven_tinydb_delete": { canonicalType: "tinydb-delete", kind: "statement" },
  "ideaven_tinydb_clear": { canonicalType: "tinydb-clear", kind: "statement" },
  "ideaven_web_get": { canonicalType: "web-get", kind: "statement" },
  "ideaven_web_post": { canonicalType: "web-post", kind: "statement" },
  "ideaven_player_command": { canonicalType: "player-command", kind: "statement" },
  "ideaven_player_volume": { canonicalType: "player-volume", kind: "statement" },
  "ideaven_file_download": { canonicalType: "file-download", kind: "statement" },
  "ideaven_file_read": { canonicalType: "file-read-text", kind: "statement" },
  "ideaven_clouddb_store": { canonicalType: "clouddb-store", kind: "statement" },
  "ideaven_clouddb_get": { canonicalType: "clouddb-get", kind: "statement" },
  "ideaven_clouddb_delete": { canonicalType: "clouddb-delete", kind: "statement" },
  "ideaven_clouddb_has": { canonicalType: "clouddb-has", kind: "statement" },
  "ideaven_clouddb_subscribe": { canonicalType: "clouddb-subscribe", kind: "statement" },
  "ideaven_clouddb_unsubscribe": { canonicalType: "clouddb-unsubscribe", kind: "statement" },
  "ideaven_webdb_read": { canonicalType: "webdb-read", kind: "statement" },
  "ideaven_webdb_write": { canonicalType: "webdb-write", kind: "statement" },
  "ideaven_bt_request": { canonicalType: "bt-request", kind: "statement" },
  "ideaven_bt_connect": { canonicalType: "bt-connect", kind: "statement" },
  "ideaven_bt_disconnect": { canonicalType: "bt-disconnect", kind: "statement" },
  "ideaven_bt_read": { canonicalType: "bt-read", kind: "statement" },
  "ideaven_bt_write": { canonicalType: "bt-write", kind: "statement" },
  "ideaven_bt_subscribe": { canonicalType: "bt-subscribe", kind: "statement" },
  "ideaven_bt_unsubscribe": { canonicalType: "bt-unsubscribe", kind: "statement" },
  "ideaven_bt_server_start": { canonicalType: "bt-server-start", kind: "statement" },
  "ideaven_apply_force3": { canonicalType: "apply-force3d", kind: "statement" },
  "ideaven_apply_impulse3": { canonicalType: "apply-impulse3d", kind: "statement" },
  "ideaven_set_velocity3": { canonicalType: "set-velocity3d", kind: "statement" },
  "ideaven_set_mass3": { canonicalType: "set-mass3d", kind: "statement" },
  "ideaven_set_friction3": { canonicalType: "set-friction3d", kind: "statement" },
  "ideaven_set_restitution3": { canonicalType: "set-restitution3d", kind: "statement" },
  "ideaven_set_gravity3": { canonicalType: "set-gravity3d", kind: "statement" },
  "controls_if": { canonicalType: "if", kind: "statement" },
  // Blockly built-in literal blocks (shadow blocks)
  "text": { canonicalType: "text", kind: "expression" },
  "math_number": { canonicalType: "number", kind: "expression" },
  "logic_boolean": { canonicalType: "boolean", kind: "expression" },
};

const BLOCKLY_FIELD_MAP: Record<string, Record<string, { field?: string; input?: string }>> = {
  "ideaven_set_text": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_position": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_visible": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_rotation": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_size": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_color": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_position3": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_rotation3": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_scale3": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_visible3": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_color3": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_light_intensity": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_light_color": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_light_enabled": {
    componentId: { field: "COMPONENT" },
    property: { field: "PROPERTY" },
    value: { input: "VALUE" },
  },
  "ideaven_set_camera_position": {
    componentId: { field: "COMPONENT" },
  },
  "ideaven_set_camera_fov": {
    componentId: { field: "COMPONENT" },
  },
  "ideaven_player_command": {
    componentId: { field: "COMPONENT" },
  },
  "ideaven_player_volume": {
    componentId: { field: "COMPONENT" },
  },
  "ideaven_player_play": {
    componentId: { field: "COMPONENT" },
  },
  "ideaven_player_pause": {
    componentId: { field: "COMPONENT" },
  },
  "ideaven_player_stop": {
    componentId: { field: "COMPONENT" },
  },
  "ideaven_player_seek": {
    componentId: { field: "COMPONENT" },
  },
  "ideaven_player_mute": {
    componentId: { field: "COMPONENT" },
  },
  "ideaven_navigate": {
    screenId: { field: "SCREEN" },
  },
  "ideaven_set_score": {
    name: { field: "VAR" },
    value: { input: "VALUE" },
  },
  "ideaven_change_score": {
    name: { field: "VAR" },
    amount: { input: "VALUE" },
  },
  "ideaven_get_score": {
    name: { field: "VAR" },
  },
  "ideaven_set_var": {
    name: { field: "VAR" },
    value: { input: "VALUE" },
  },
  "ideaven_get_var": {
    name: { field: "VAR" },
  },
  "ideaven_set_velocity": {
    componentId: { field: "COMPONENT" },
    vx: { input: "VX" },
    vy: { input: "VY" },
  },
  "ideaven_multiply": {
    a: { input: "A" },
    b: { input: "B" },
  },
  "ideaven_greater_than": {
    a: { input: "A" },
    b: { input: "B" },
  },
  "controls_if": {
    condition: { input: "IF0" },
    then: { input: "DO0" },
    else: { input: "ELSE" },
  },
  // Blockly built-in literal blocks (shadow blocks)
  "text": {
    value: { field: "TEXT" },
  },
  "math_number": {
    value: { field: "NUM" },
  },
  "logic_boolean": {
    value: { field: "BOOL" },
  },
};

const CANONICAL_TO_BLOCKLY: Record<string, string> = Object.fromEntries(
  Object.entries(BLOCKLY_TO_CANONICAL).map(([blockly, { canonicalType }]) => [canonicalType, blockly])
);

// More specific reverse mapping for canonical types that have multiple Blockly variants
const CANONICAL_TO_BLOCKLY_BY_PROPERTY: Record<string, Record<string, string>> = {
  "set-property": {
    "text": "ideaven_set_text",
    "position": "ideaven_set_position",
    "visible": "ideaven_set_visible",
    "rotation": "ideaven_set_rotation",
    "size": "ideaven_set_size",
    "color": "ideaven_set_color",
    "position3": "ideaven_set_position3",
    "rotation3": "ideaven_set_rotation3",
    "scale3": "ideaven_set_scale3",
    "visible3": "ideaven_set_visible3",
    "color3": "ideaven_set_color3",
    "intensity": "ideaven_set_light_intensity",
    "lightColor": "ideaven_set_light_color",
    "enabled": "ideaven_set_light_enabled",
  },
  "set-variable": {
    "score": "ideaven_set_score",
    "default": "ideaven_set_var",
  },
  "change-variable": {
    "score": "ideaven_change_score",
    "default": "ideaven_set_var",
  },
  "get-variable": {
    "score": "ideaven_get_score",
    "default": "ideaven_get_var",
  },
};

function getBlocklyTypeForCanonical(block: ProjectModelBlock): string | undefined {
  const propertyMap = CANONICAL_TO_BLOCKLY_BY_PROPERTY[block.type];
  if (propertyMap) {
    // For set-property, use the property input to determine Blockly type
    if (block.type === "set-property" && block.inputs?.property) {
      return propertyMap[block.inputs.property as string] || CANONICAL_TO_BLOCKLY[block.type];
    }
    // For set-variable/change-variable/get-variable, use the name input
    if ((block.type === "set-variable" || block.type === "change-variable" || block.type === "get-variable") && block.inputs?.name) {
      return propertyMap[block.inputs.name as string] || propertyMap["default"] || CANONICAL_TO_BLOCKLY[block.type];
    }
  }
  return CANONICAL_TO_BLOCKLY[block.type];
}

export interface BlocklyWorkspaceSerialization {
  blocks: Record<string, BlocklyBlockData>;
  variables?: BlocklyVariable[];
  version?: number;
}

export interface BlocklyBlockData {
  type: string;
  id: string;
  fields?: Record<string, string | number | boolean>;
  inputs?: Record<string, BlocklyInputData>;
  next?: BlocklyNextData | null;
  x?: number;
  y?: number;
  collapsed?: boolean;
  mutation?: Record<string, any>;
  extraState?: Record<string, any>;
}

export interface BlocklyInputData {
  block?: BlocklyBlockData;
  shadow?: BlocklyBlockData;
}

export interface BlocklyNextData {
  block: BlocklyBlockData;
}

export interface BlocklyVariable {
  name: string;
  type?: string;
  id: string;
}

const BLOCKLY_EVENT_BLOCK_TYPES: ReadonlySet<string> = new Set([
  "ideaven_on_start",
  "ideaven_on_click",
  "ideaven_on_key",
  "ideaven_on_event",
]);

function isEventBlockType(type: string): boolean {
  return BLOCKLY_EVENT_BLOCK_TYPES.has(type);
}

function isStatementBlock(type: string): boolean {
  const def = getBlockDef(type);
  return def?.kind === "statement";
}

function isExpressionBlock(type: string): boolean {
  const def = getBlockDef(type);
  return def?.kind === "expression";
}

function extractInputValue(input: BlocklyInputData | undefined): ProjectModelBlock | undefined {
  if (!input) return undefined;
  if (input.block) return convertBlocklyBlockToIR(input.block);
  if (input.shadow) return convertBlocklyBlockToIR(input.shadow);
  return undefined;
}

function extractFieldValue(fields: Record<string, string | number | boolean> | undefined, key: string): string | number | boolean | undefined {
  if (!fields) return undefined;
  return fields[key];
}

function convertBlocklyBlockToIR(blocklyBlock: BlocklyBlockData): ProjectModelBlock | undefined {
  const mapping = BLOCKLY_TO_CANONICAL[blocklyBlock.type];
  if (!mapping) {
    return undefined;
  }

  const canonicalType = mapping.canonicalType;
  const canonicalId = blocklyBlock.id;
  const canonicalKind = mapping.kind;

  const inputs: Record<string, string | number | boolean> = {};
  const slots: Record<string, ProjectModelBlock> = {};

  // Legacy shape of ideaven_set_text: { COMPONENT, TEXT } without PROPERTY/VALUE.
  // Keep old saved workspaces loadable as set-property text.
  if (
    blocklyBlock.type === "ideaven_set_text" &&
    blocklyBlock.fields?.TEXT !== undefined &&
    blocklyBlock.fields?.PROPERTY === undefined &&
    !blocklyBlock.inputs?.VALUE
  ) {
    const comp = String(blocklyBlock.fields.COMPONENT ?? "");
    return {
      id: canonicalId,
      kind: canonicalKind,
      type: canonicalType,
      inputs: { componentId: comp, property: "text" },
      slots: {
        value: {
          id: `${canonicalId}-text`,
          kind: "expression",
          type: "text",
          inputs: { value: String(blocklyBlock.fields.TEXT) },
        },
      },
    };
  }

  const def = getBlockDef(canonicalType);
  const fieldMap = BLOCKLY_FIELD_MAP[blocklyBlock.type] ?? {};

  if (def?.inputs) {
    for (const inputSpec of def.inputs) {
      const blocklyKey = fieldMap[inputSpec.key]?.field ?? fieldMap[inputSpec.key]?.input ?? inputSpec.key;
      const value = extractFieldValue(blocklyBlock.fields, blocklyKey);
      if (value !== undefined) {
        inputs[inputSpec.key] = value;
      } else {
        const blocklyInput = blocklyBlock.inputs?.[blocklyKey];
        if (blocklyInput) {
          const slotBlock = extractInputValue(blocklyInput);
          if (slotBlock) {
            slots[inputSpec.key] = slotBlock;
          } else {
            inputs[inputSpec.key] = "";
          }
        } else {
          if (inputSpec.kind === "number") inputs[inputSpec.key] = 0;
          else inputs[inputSpec.key] = "";
        }
      }
    }
  }

  if (def?.slots) {
    for (const slotSpec of def.slots) {
      const blocklyKey = fieldMap[slotSpec.key]?.input ?? slotSpec.key;
      const blocklyInput = blocklyBlock.inputs?.[blocklyKey];
      if (blocklyInput) {
        const slotBlock = extractInputValue(blocklyInput);
        if (slotBlock) {
          slots[slotSpec.key] = slotBlock;
        }
      }
    }
  }

  // Handle if/else special case
  const children: ProjectModelBlock[] = [];
  let nextBlock: BlocklyBlockData | null = blocklyBlock.next?.block ?? null;
  while (nextBlock) {
    const childIR = convertBlocklyBlockToIR(nextBlock);
    if (childIR) children.push(childIR);
    nextBlock = nextBlock.next?.block ?? null;
  }

  const elseChildren: ProjectModelBlock[] = [];
  const elseInputKey = fieldMap["else"]?.input ?? "ELSE";
  const elseInput = blocklyBlock.inputs?.[elseInputKey];
  if (elseInput) {
    let elseBlock: BlocklyBlockData | null = elseInput.block ?? elseInput.shadow ?? null;
    while (elseBlock) {
      const childIR = convertBlocklyBlockToIR(elseBlock);
      if (childIR) elseChildren.push(childIR);
      elseBlock = elseBlock.next?.block ?? null;
    }
  }

  // Handle if condition slot
  const conditionKey = fieldMap["condition"]?.input ?? "IF0";
  const conditionInput = blocklyBlock.inputs?.[conditionKey];
  if (conditionInput) {
    const conditionBlock = extractInputValue(conditionInput);
    if (conditionBlock) {
      slots["condition"] = conditionBlock;
    }
  }

  // Handle then (DO0) slot for if blocks
  const thenKey = fieldMap["then"]?.input ?? "DO0";
  const thenInput = blocklyBlock.inputs?.[thenKey];
  if (thenInput) {
    let thenBlock: BlocklyBlockData | null = thenInput.block ?? thenInput.shadow ?? null;
    const thenChildren: ProjectModelBlock[] = [];
    while (thenBlock) {
      const childIR = convertBlocklyBlockToIR(thenBlock);
      if (childIR) thenChildren.push(childIR);
      thenBlock = thenBlock.next?.block ?? null;
    }
    if (thenChildren.length > 0) {
      children.push(...thenChildren);
    }
  }

  return {
    id: canonicalId,
    kind: canonicalKind,
    type: canonicalType,
    inputs: Object.keys(inputs).length > 0 ? inputs : undefined,
    slots: Object.keys(slots).length > 0 ? slots : undefined,
    children: children.length > 0 ? children : undefined,
    elseChildren: elseChildren.length > 0 ? elseChildren : undefined,
    mutation: blocklyBlock.mutation && Object.keys(blocklyBlock.mutation).length > 0 ? blocklyBlock.mutation : undefined,
    extraState: blocklyBlock.extraState && Object.keys(blocklyBlock.extraState).length > 0 ? blocklyBlock.extraState : undefined,
  };
}

export function convertBlocklyWorkspaceToIR(
  workspaceJson: BlocklyWorkspaceSerialization,
  model: ProjectModel,
  screenId: string
): BlocklyToIRResult {
  const diagnostics: ConversionDiagnostic[] = [];
  const unsupportedBlocks: Array<{ blocklyBlockId: string; type: string; reason: string }> = [];

  const workspace = workspaceJson;
  if (!workspace?.blocks) {
    diagnostics.push({
      severity: "error",
      code: "INVALID_WORKSPACE",
      message: "Blockly workspace has no blocks section",
    });
    return { logic: { handlers: [] }, diagnostics, unsupportedBlocks };
  }

  const blocklyBlocks = workspace.blocks;
  const topLevelBlocks: BlocklyBlockData[] = [];

  for (const [id, block] of Object.entries(blocklyBlocks)) {
    if (!block) continue;
    if (isEventBlockType(block.type)) {
      topLevelBlocks.push(block);
    }
  }

  const handlers: ProjectModelHandler[] = [];
  const parked: ProjectModelBlock[][] = [];

  for (const topBlock of topLevelBlocks) {
    const handler = convertEventBlockToHandler(topBlock, blocklyBlocks, diagnostics, unsupportedBlocks, screenId);
    if (handler) {
      handlers.push(handler);
    }
  }

  for (const [id, block] of Object.entries(blocklyBlocks)) {
    if (!block) continue;
    const isEventHandler = isEventBlockType(block.type);
    const hasParent = Object.values(blocklyBlocks).some((b) => b.next?.block?.id === id);
    if (!isEventHandler && !hasParent) {
      const run = convertStatementChainToIR(block, blocklyBlocks, diagnostics, unsupportedBlocks);
      if (run.length > 0) {
        parked.push(run);
      }
    }
  }

  const positions: Record<string, ProjectModelPoint> = {};
  if (model.screens.find((s) => s.id === screenId)?.logic?.positions) {
    Object.assign(positions, model.screens.find((s) => s.id === screenId)!.logic!.positions!);
  }

  for (const [id, block] of Object.entries(blocklyBlocks)) {
    if (block?.x !== undefined && block?.y !== undefined) {
      const canonicalId = BLOCKLY_TO_CANONICAL[block.type] ? block.id : id;
      if (canonicalId) {
        positions[canonicalId] = { x: block.x, y: block.y };
      }
    }
  }

  return {
    logic: { handlers, parked, positions: Object.keys(positions).length > 0 ? positions : undefined },
    diagnostics,
    unsupportedBlocks,
  };
}

function convertEventBlockToHandler(
  eventBlock: BlocklyBlockData,
  allBlocks: Record<string, BlocklyBlockData>,
  diagnostics: ConversionDiagnostic[],
  unsupportedBlocks: Array<{ blocklyBlockId: string; type: string; reason: string }>,
  screenId: string
): ProjectModelHandler | null {
  let componentId: string | null = null;
  let event: string;

  switch (eventBlock.type) {
    case "ideaven_on_start":
      event = "initialize";
      break;
    case "ideaven_on_click":
      componentId = extractFieldValue(eventBlock.fields, "COMPONENT") as string || "";
      event = "click";
      break;
    case "ideaven_on_key":
      event = "key-" + (extractFieldValue(eventBlock.fields, "KEY") as string || "");
      break;
    case "ideaven_on_event": {
      const comp = String(extractFieldValue(eventBlock.fields, "COMPONENT") ?? "").trim();
      componentId = comp || null;
      event = String(extractFieldValue(eventBlock.fields, "EVENT") ?? "").trim();
      if (!event) return null;
      if (event === "initialize" || event === "key-enter") {
        // Screen-level start event carries no component reference.
        if (event === "initialize") componentId = null;
      }
      break;
    }
    default:
      return null;
  }

  const body: ProjectModelBlock[] = [];
  let current: BlocklyBlockData | null = eventBlock.next?.block ?? null;
  while (current) {
    const blockIR = convertBlocklyBlockToIR(current);
    if (blockIR) {
      body.push(blockIR);
    } else {
      unsupportedBlocks.push({
        blocklyBlockId: current.id,
        type: current.type,
        reason: "No canonical mapping for Blockly block type",
      });
    }
    current = current.next?.block ?? null;
  }

  if (unsupportedBlocks.length > 0) {
    diagnostics.push({
      severity: "warning",
      code: "UNSUPPORTED_BLOCKS_IN_HANDLER",
      message: `${unsupportedBlocks.length} unsupported block(s) in handler ${event}`,
      context: { unsupportedBlocks: unsupportedBlocks.slice(-5) },
    });
  }

  return {
    id: genId("h"),
    componentId: componentId || null,
    event,
    body,
  };
}

function convertStatementChainToIR(
  startBlock: BlocklyBlockData,
  allBlocks: Record<string, BlocklyBlockData>,
  diagnostics: ConversionDiagnostic[],
  unsupportedBlocks: Array<{ blocklyBlockId: string; type: string; reason: string }>
): ProjectModelBlock[] {
  const result: ProjectModelBlock[] = [];
  let current: BlocklyBlockData | null = startBlock;
  while (current) {
    const blockIR = convertBlocklyBlockToIR(current);
    if (blockIR) {
      result.push(blockIR);
    } else {
      unsupportedBlocks.push({
        blocklyBlockId: current.id,
        type: current.type,
        reason: "No canonical mapping for Blockly block type",
      });
    }
    current = current.next?.block ?? null;
  }
  return result;
}

function convertIRBlockToBlockly(block: ProjectModelBlock, screenComponents: ProjectModelComponent[], screenVariables: { id: string; name: string }[]): BlocklyBlockData | undefined {
  const blocklyType = getBlocklyTypeForCanonical(block);
  if (!blocklyType) {
    return undefined;
  }

  const def = getBlockDef(block.type);
  const fields: Record<string, string | number | boolean> = {};
  const inputs: Record<string, BlocklyInputData> = {};
  // Use the Blockly field/input names the reverse converter (and real Blockly
  // serialization) expects, e.g. COMPONENT/PROPERTY/VALUE rather than the
  // canonical IR keys componentId/property/value.
  const blocklyFieldMap = BLOCKLY_FIELD_MAP[blocklyType] ?? {};

  if (def?.inputs) {
    for (const inputSpec of def.inputs) {
      const value = block.inputs?.[inputSpec.key];
      if (value !== undefined) {
        const fieldKey = blocklyFieldMap[inputSpec.key]?.field ?? inputSpec.key;
        if (inputSpec.kind === "component" || inputSpec.kind === "property" || inputSpec.kind === "screen" || inputSpec.kind === "variable") {
          fields[fieldKey] = String(value);
        } else {
          fields[fieldKey] = value;
        }
      }
    }
  }

  if (def?.slots) {
    for (const slotSpec of def.slots) {
      const slotBlock = block.slots?.[slotSpec.key];
      if (slotBlock) {
        const slotIR = convertIRBlockToBlockly(slotBlock, screenComponents, screenVariables);
        if (slotIR) {
          const inputKey = blocklyFieldMap[slotSpec.key]?.input ?? slotSpec.key;
          inputs[inputKey] = { block: slotIR };
        }
      }
    }
  }

  let next: BlocklyNextData | null = null;
  if (block.children && block.children.length > 0) {
    const children = block.children;
    const firstChild = convertIRBlockToBlockly(children[0]!, screenComponents, screenVariables);
    if (firstChild) {
      let currentChild: BlocklyBlockData = firstChild;
      for (let i = 1; i < children.length; i++) {
        const nextChild = convertIRBlockToBlockly(children[i]!, screenComponents, screenVariables);
        if (nextChild) {
          currentChild.next = { block: nextChild };
          currentChild = nextChild;
        }
      }
      next = { block: firstChild };
    }
  }

  if (block.elseChildren && block.elseChildren.length > 0) {
    const elseChildren = block.elseChildren;
    const firstElse = convertIRBlockToBlockly(elseChildren[0]!, screenComponents, screenVariables);
    if (firstElse) {
      let currentElse: BlocklyBlockData = firstElse;
      for (let i = 1; i < elseChildren.length; i++) {
        const nextElse = convertIRBlockToBlockly(elseChildren[i]!, screenComponents, screenVariables);
        if (nextElse) {
          currentElse.next = { block: nextElse };
          currentElse = nextElse;
        }
      }
      inputs["ELSE"] = { block: firstElse };
    }
  }

  return {
    type: blocklyType,
    id: block.id,
    fields,
    inputs: Object.keys(inputs).length > 0 ? inputs : undefined,
    next,
    x: 0,
    y: 0,
    collapsed: false,
    mutation: block.mutation && Object.keys(block.mutation).length > 0 ? block.mutation : undefined,
    extraState: block.extraState && Object.keys(block.extraState).length > 0 ? block.extraState : undefined,
  };
}

export function convertIRToBlocklyWorkspace(
  model: ProjectModel,
  screenId: string,
  existingWorkspaceJson?: BlocklyWorkspaceSerialization
): IRToBlocklyResult {
  const diagnostics: ConversionDiagnostic[] = [];
  const unsupportedCanonicalBlocks: Array<{ canonicalBlockId: string; type: string; reason: string }> = [];

  const screen = model.screens.find((s) => s.id === screenId);
  if (!screen) {
    diagnostics.push({
      severity: "error",
      code: "SCREEN_NOT_FOUND",
      message: `Screen ${screenId} not found in model`,
    });
    return { workspaceJson: { blocks: {}, variables: [] }, diagnostics, unsupportedCanonicalBlocks };
  }

  const screenComponents = collectAllComponents(screen.components);
  const screenVariables = model.variables;

  const blocks: Record<string, BlocklyBlockData> = {};

  for (const handler of screen.logic?.handlers ?? []) {
    let eventBlockType: string;
    switch (handler.event) {
      case "initialize":
        eventBlockType = "ideaven_on_start";
        break;
      case "click":
        eventBlockType = "ideaven_on_click";
        break;
      default:
        // key-* keeps its dedicated block; every other runtime event (change,
        // itemClick, tabChange, pageChange, toggle, close, refresh, load,
        // done, enter, timer, location, shake, touch, and scene events) uses
        // the generic event block so it never falls back to on_start.
        if (handler.event.startsWith("key-")) {
          eventBlockType = "ideaven_on_key";
        } else {
          eventBlockType = "ideaven_on_event";
        }
    }

    const eventBlock: BlocklyBlockData = {
      type: eventBlockType,
      id: genId("evt"),
      fields: {},
      next: null,
    };

    if (handler.componentId && (eventBlockType === "ideaven_on_click" || eventBlockType === "ideaven_on_event")) {
      eventBlock.fields = { ...(eventBlockType === "ideaven_on_event" ? { EVENT: handler.event } : {}), COMPONENT: handler.componentId };
    }
    if (eventBlockType === "ideaven_on_event" && !handler.componentId) {
      eventBlock.fields = { EVENT: handler.event, COMPONENT: "" };
    }
    if (eventBlockType === "ideaven_on_key" && handler.event.startsWith("key-")) {
      eventBlock.fields = { KEY: handler.event.slice(4) };
    }

    let lastBlock: BlocklyBlockData | null = eventBlock;
    for (const bodyBlock of handler.body) {
      const blocklyBlock = convertIRBlockToBlockly(bodyBlock, screenComponents, screenVariables);
      if (blocklyBlock) {
        lastBlock.next = { block: blocklyBlock };
        lastBlock = blocklyBlock;
        blocks[blocklyBlock.id] = blocklyBlock;
      } else {
        unsupportedCanonicalBlocks.push({
          canonicalBlockId: bodyBlock.id,
          type: bodyBlock.type,
          reason: "No Blockly mapping for canonical block type",
        });
      }
    }
    blocks[eventBlock.id] = eventBlock;
  }

  for (const parkedRun of screen.logic?.parked ?? []) {
    let lastBlock: BlocklyBlockData | null = null;
    for (const bodyBlock of parkedRun) {
      const blocklyBlock = convertIRBlockToBlockly(bodyBlock, screenComponents, screenVariables);
      if (blocklyBlock) {
        if (lastBlock) {
          lastBlock.next = { block: blocklyBlock };
        }
        lastBlock = blocklyBlock;
        blocks[blocklyBlock.id] = blocklyBlock;
      } else {
        unsupportedCanonicalBlocks.push({
          canonicalBlockId: bodyBlock.id,
          type: bodyBlock.type,
          reason: "No Blockly mapping for canonical block type",
        });
      }
    }
  }

  const positions = screen.logic?.positions ?? {};
  for (const [blockId, point] of Object.entries(positions)) {
    if (blocks[blockId]) {
      blocks[blockId].x = point.x;
      blocks[blockId].y = point.y;
    }
  }

  if (existingWorkspaceJson) {
    const existing = existingWorkspaceJson;
    if (existing.blocks) {
      for (const [id, block] of Object.entries(existing.blocks)) {
        if (!blocks[id]) {
          blocks[id] = block;
        }
      }
    }
  }

  const variables = screenVariables.map((v) => ({
    name: v.name,
    type: v.type,
    id: v.id,
  }));

  if (unsupportedCanonicalBlocks.length > 0) {
    diagnostics.push({
      severity: "warning",
      code: "UNSUPPORTED_CANONICAL_BLOCKS",
      message: `${unsupportedCanonicalBlocks.length} canonical block(s) could not be mapped to Blockly`,
      context: { unsupportedCanonicalBlocks: unsupportedCanonicalBlocks.slice(-5) },
    });
  }

  return {
    workspaceJson: { blocks, variables, version: 1 },
    diagnostics,
    unsupportedCanonicalBlocks,
  };
}

function collectAllComponents(components: ProjectModelComponent[]): ProjectModelComponent[] {
  const result: ProjectModelComponent[] = [];
  const walk = (nodes: ProjectModelComponent[]) => {
    for (const node of nodes) {
      result.push(node);
      if (node.children) walk(node.children);
    }
  };
  walk(components);
  return result;
}

export function mergeBlocklyWorkspaceState(
  canonicalWorkspace: BlocklyWorkspaceSerialization,
  existingWorkspace: BlocklyWorkspaceSerialization
): BlocklyWorkspaceSerialization {
  const canonical = canonicalWorkspace;
  const existing = existingWorkspace;

  return {
    blocks: { ...existing.blocks, ...canonical.blocks },
    variables: existing.variables,
    version: 1,
  };
}