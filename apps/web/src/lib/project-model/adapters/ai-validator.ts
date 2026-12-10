import type { ProjectModel, ProjectModelScreen, ProjectModelComponent, ProjectModelBlock, ProjectModelLogic, ProjectModelHandler } from "@/types/project";
import { AIOperation, AdapterDiagnostic } from "./contracts";

export interface AIOperationContext {
  model: ProjectModel;
  userId: string;
  projectId: string;
}

export interface ValidationResult {
  valid: boolean;
  diagnostics: AdapterDiagnostic[];
  warnings: AdapterDiagnostic[];
}

export type { AIOperation } from "./contracts";

/**
 * AI Operations Validator - validates AI operations against the canonical model.
 * Ensures all operations are safe, valid, and can be applied without corrupting the model.
 */

const VALID_OPERATIONS = new Set([
  "addComponent", "removeComponent", "updateComponent", "moveComponent",
  "addScreen", "removeScreen", "updateScreen",
  "addBlock", "removeBlock", "updateBlock", "moveBlock",
  "addVariable", "removeVariable", "updateVariable",
  "addAsset", "removeAsset",
  "addHandler", "removeHandler", "updateHandler",
  "setProperty", "setVariable", "navigate",
]);

const COMPONENT_TYPES = new Set([
  "screen", "column", "row", "card", "text", "button", "text-input", 
  "image", "spacer", "video", "map", "webview", "canvas3d",
  "player", "entity", "camera", "light", "physics-body",
]);

const BLOCK_TYPES = new Set([
  // Event handlers
  "on-start", "on-click", "on-key", "on-collision", "on-touch", "on-timer",
  // Property operations
  "set-property", "get-property",
  // Navigation
  "navigate",
  // Variables
  "set-variable", "get-variable", "change-variable",
  // Control flow
  "if", "repeat", "while", "for-each",
  // Math
  "add", "subtract", "multiply", "divide", "modulo", "random",
  // Logic
  "equals", "not-equals", "less-than", "greater-than", "and", "or", "not",
  // Text
  "text", "join", "substring", "length",
  // Lists
  "create-list", "list-get", "list-set", "list-add", "list-remove", "list-length",
  // Components
  "component-ref", "screen-ref",
  // Functions
  "call-function", "define-function",
  // Storage
  "tinydb-store", "tinydb-get", "tinydb-delete", "tinydb-clear",
  // Network
  "web-get", "web-post",
  // Media
  "player-command", "player-volume", "file-download", "file-read-text",
  // Cloud
  "clouddb-store", "clouddb-get", "clouddb-delete", "clouddb-has", "clouddb-subscribe", "clouddb-unsubscribe",
  // Bluetooth
  "bt-request", "bt-connect",
  // 3D
  "move3d", "camera-set-position", "camera-set-fov",
  "set-property", "set-rotation3", "set-scale3", "set-visible3", "set-color3", "set-light-intensity", "set-light-color", "set-light-enabled",
]);

const BLOCK_KINDS: Record<string, "statement" | "expression"> = {
  // Statements
  "on-start": "statement", "on-click": "statement", "on-key": "statement", "on-collision": "statement", "on-touch": "statement", "on-timer": "statement",
  "set-property": "statement", "navigate": "statement", "set-variable": "statement", "change-variable": "statement",
  "if": "statement", "repeat": "statement", "while": "statement", "for-each": "statement",
  "call-function": "statement", "define-function": "statement",
  "tinydb-store": "statement", "tinydb-delete": "statement", "tinydb-clear": "statement",
  "web-get": "statement", "web-post": "statement",
  "player-command": "statement", "player-volume": "statement", "file-download": "statement", "file-read-text": "statement",
  "clouddb-store": "statement", "clouddb-delete": "statement", "clouddb-unsubscribe": "statement", "clouddb-subscribe": "statement",
  "bt-request": "statement", "bt-connect": "statement",
  "move3d": "statement", "camera-set-position": "statement", "camera-set-fov": "statement",
  "set-rotation3": "statement", "set-scale3": "statement", "set-visible3": "statement", "set-color3": "statement", "set-light-intensity": "statement", "set-light-color": "statement", "set-light-enabled": "statement",
  // Expressions
  "get-property": "expression", "get-variable": "expression",
  "add": "expression", "subtract": "expression", "multiply": "expression", "divide": "expression", "modulo": "expression", "random": "expression",
  "equals": "expression", "not-equals": "expression", "less-than": "expression", "greater-than": "expression", "and": "expression", "or": "expression", "not": "expression",
  "text": "expression", "join": "expression", "substring": "expression", "length": "expression",
  "create-list": "expression", "list-get": "expression", "list-length": "expression",
  "component-ref": "expression", "screen-ref": "expression",
  "clouddb-get": "expression", "clouddb-has": "expression",
};

export function validateAIOperations(operations: AIOperation[], context: AIOperationContext): ValidationResult {
  const diagnostics: AdapterDiagnostic[] = [];
  const warnings: AdapterDiagnostic[] = [];

  for (let i = 0; i < operations.length; i++) {
    const op = operations[i];
    if (!op) continue;
    const opPrefix = `operations[${i}]`;

    // Validate operation type
    if (!op.op) {
      diagnostics.push({ severity: "error", code: "MISSING_OP", message: `${opPrefix}: missing 'op' field` });
      continue;
    }

    if (!VALID_OPERATIONS.has(op.op)) {
      diagnostics.push({ severity: "error", code: "INVALID_OP", message: `${opPrefix}: unknown operation '${op.op}'` });
      continue;
    }

    // Validate per-operation requirements
    switch (op.op) {
      case "addComponent":
        validateAddComponent(op, context, opPrefix, diagnostics, warnings);
        break;
      case "removeComponent":
        validateRemoveComponent(op, context, opPrefix, diagnostics, warnings);
        break;
      case "updateComponent":
        validateUpdateComponent(op, context, opPrefix, diagnostics, warnings);
        break;
      case "moveComponent":
        validateMoveComponent(op, context, opPrefix, diagnostics, warnings);
        break;
      case "addScreen":
        validateAddScreen(op, context, opPrefix, diagnostics, warnings);
        break;
      case "removeScreen":
        validateRemoveScreen(op, context, opPrefix, diagnostics, warnings);
        break;
      case "updateScreen":
        validateUpdateScreen(op, context, opPrefix, diagnostics, warnings);
        break;
      case "addBlock":
        validateAddBlock(op, context, opPrefix, diagnostics, warnings);
        break;
      case "removeBlock":
        validateRemoveBlock(op, context, opPrefix, diagnostics, warnings);
        break;
      case "updateBlock":
        validateUpdateBlock(op, context, opPrefix, diagnostics, warnings);
        break;
      case "moveBlock":
        validateMoveBlock(op, context, opPrefix, diagnostics, warnings);
        break;
      case "addVariable":
        validateAddVariable(op, context, opPrefix, diagnostics, warnings);
        break;
      case "removeVariable":
        validateRemoveVariable(op, context, opPrefix, diagnostics, warnings);
        break;
      case "updateVariable":
        validateUpdateVariable(op, context, opPrefix, diagnostics, warnings);
        break;
      case "addAsset":
        validateAddAsset(op, context, opPrefix, diagnostics, warnings);
        break;
      case "removeAsset":
        validateRemoveAsset(op, context, opPrefix, diagnostics, warnings);
        break;
      case "addHandler":
        validateAddHandler(op, context, opPrefix, diagnostics, warnings);
        break;
      case "removeHandler":
        validateRemoveHandler(op, context, opPrefix, diagnostics, warnings);
        break;
      case "updateHandler":
        validateUpdateHandler(op, context, opPrefix, diagnostics, warnings);
        break;
      case "setProperty":
        validateSetProperty(op, context, opPrefix, diagnostics, warnings);
        break;
      case "setVariable":
        validateSetVariable(op, context, opPrefix, diagnostics, warnings);
        break;
      case "navigate":
        validateNavigate(op, context, opPrefix, diagnostics, warnings);
        break;
    }
  }

  return {
    valid: diagnostics.filter(d => d.severity === "error").length === 0,
    diagnostics,
    warnings,
  };
}

function validateAddComponent(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], warnings: AdapterDiagnostic[]) {
  if (!op.screenId) {
    diagnostics.push({ severity: "error", code: "MISSING_SCREEN_ID", message: `${prefix}: addComponent requires screenId` });
  } else if (!context.model.screens.find(s => s.id === op.screenId)) {
    diagnostics.push({ severity: "error", code: "SCREEN_NOT_FOUND", message: `${prefix}: screen '${op.screenId}' not found` });
  }

  if (!op.componentType) {
    diagnostics.push({ severity: "error", code: "MISSING_COMPONENT_TYPE", message: `${prefix}: addComponent requires componentType` });
  } else if (!COMPONENT_TYPES.has(op.componentType)) {
    warnings.push({ severity: "warning", code: "UNKNOWN_COMPONENT_TYPE", message: `${prefix}: unknown component type '${op.componentType}'` });
  }

  if (op.parentId) {
    const parentExists = findComponent(context.model.screens, op.parentId);
    if (!parentExists) {
      diagnostics.push({ severity: "error", code: "PARENT_NOT_FOUND", message: `${prefix}: parent component '${op.parentId}' not found` });
    }
  }

  if (op.ref && findComponentById(context.model.screens, op.ref)) {
    diagnostics.push({ severity: "error", code: "DUPLICATE_REF", message: `${prefix}: component with ref '${op.ref}' already exists` });
  }
}

function validateRemoveComponent(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.screenId) {
    diagnostics.push({ severity: "error", code: "MISSING_SCREEN_ID", message: `${prefix}: removeComponent requires screenId` });
  } else if (!context.model.screens.find(s => s.id === op.screenId)) {
    diagnostics.push({ severity: "error", code: "SCREEN_NOT_FOUND", message: `${prefix}: screen '${op.screenId}' not found` });
  }

  if (!op.componentId) {
    diagnostics.push({ severity: "error", code: "MISSING_COMPONENT_ID", message: `${prefix}: removeComponent requires componentId` });
  } else if (!findComponent(context.model.screens, op.componentId)) {
    diagnostics.push({ severity: "error", code: "COMPONENT_NOT_FOUND", message: `${prefix}: component '${op.componentId}' not found` });
  }
}

function validateUpdateComponent(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.screenId) {
    diagnostics.push({ severity: "error", code: "MISSING_SCREEN_ID", message: `${prefix}: updateComponent requires screenId` });
  }
  if (!op.componentId) {
    diagnostics.push({ severity: "error", code: "MISSING_COMPONENT_ID", message: `${prefix}: updateComponent requires componentId` });
  } else if (!findComponent(context.model.screens, op.componentId)) {
    diagnostics.push({ severity: "error", code: "COMPONENT_NOT_FOUND", message: `${prefix}: component '${op.componentId}' not found` });
  }
}

function validateMoveComponent(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.componentId) {
    diagnostics.push({ severity: "error", code: "MISSING_COMPONENT_ID", message: `${prefix}: moveComponent requires componentId` });
  }
  if (!op.parentId) {
    diagnostics.push({ severity: "error", code: "MISSING_PARENT_ID", message: `${prefix}: moveComponent requires parentId` });
  } else if (!findComponent(context.model.screens, op.parentId)) {
    diagnostics.push({ severity: "error", code: "PARENT_NOT_FOUND", message: `${prefix}: parent component '${op.parentId}' not found` });
  }
}

function validateAddScreen(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.screenId) {
    diagnostics.push({ severity: "error", code: "MISSING_SCREEN_ID", message: `${prefix}: addScreen requires screenId` });
  } else if (context.model.screens.find(s => s.id === op.screenId)) {
    diagnostics.push({ severity: "error", code: "DUPLICATE_SCREEN_ID", message: `${prefix}: screen '${op.screenId}' already exists` });
  }
}

function validateRemoveScreen(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], warnings: AdapterDiagnostic[]) {
  if (!op.screenId) {
    diagnostics.push({ severity: "error", code: "MISSING_SCREEN_ID", message: `${prefix}: removeScreen requires screenId` });
  } else if (!context.model.screens.find(s => s.id === op.screenId)) {
    diagnostics.push({ severity: "error", code: "SCREEN_NOT_FOUND", message: `${prefix}: screen '${op.screenId}' not found` });
  }
  if (context.model.screens.length <= 1) {
    diagnostics.push({ severity: "error", code: "CANNOT_REMOVE_LAST_SCREEN", message: `${prefix}: cannot remove the last screen` });
  }
  if (context.model.navigation.startScreenId === op.screenId) {
    warnings.push({ severity: "warning", code: "REMOVING_START_SCREEN", message: `${prefix}: removing start screen, navigation will be updated` });
  }
}

function validateUpdateScreen(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.screenId) {
    diagnostics.push({ severity: "error", code: "MISSING_SCREEN_ID", message: `${prefix}: updateScreen requires screenId` });
  } else if (!context.model.screens.find(s => s.id === op.screenId)) {
    diagnostics.push({ severity: "error", code: "SCREEN_NOT_FOUND", message: `${prefix}: screen '${op.screenId}' not found` });
  }
}

function validateAddBlock(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.handlerId) {
    diagnostics.push({ severity: "error", code: "MISSING_HANDLER_ID", message: `${prefix}: addBlock requires handlerId` });
  } else if (!findHandler(context.model, op.handlerId)) {
    diagnostics.push({ severity: "error", code: "HANDLER_NOT_FOUND", message: `${prefix}: handler '${op.handlerId}' not found` });
  }

  if (!op.blockId) {
    diagnostics.push({ severity: "error", code: "MISSING_BLOCK_ID", message: `${prefix}: addBlock requires blockId (ref field)` });
  }

  if (!op.componentType) { // block type
    diagnostics.push({ severity: "error", code: "MISSING_BLOCK_TYPE", message: `${prefix}: addBlock requires block type (componentType field)` });
  } else if (!BLOCK_TYPES.has(op.componentType)) {
    diagnostics.push({ severity: "error", code: "UNKNOWN_BLOCK_TYPE", message: `${prefix}: unknown block type '${op.componentType}'` });
  }
}

function validateRemoveBlock(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.handlerId) {
    diagnostics.push({ severity: "error", code: "MISSING_HANDLER_ID", message: `${prefix}: removeBlock requires handlerId` });
    return;
  }
  if (!op.blockId) {
    diagnostics.push({ severity: "error", code: "MISSING_BLOCK_ID", message: `${prefix}: removeBlock requires blockId` });
    return;
  }
  if (!findBlockInHandler(context.model, op.handlerId, op.blockId)) {
    diagnostics.push({ severity: "error", code: "BLOCK_NOT_FOUND", message: `${prefix}: block '${op.blockId}' not found in handler '${op.handlerId}'` });
  }
}

function validateUpdateBlock(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.handlerId) {
    diagnostics.push({ severity: "error", code: "MISSING_HANDLER_ID", message: `${prefix}: updateBlock requires handlerId` });
    return;
  }
  if (!op.blockId) {
    diagnostics.push({ severity: "error", code: "MISSING_BLOCK_ID", message: `${prefix}: updateBlock requires blockId` });
    return;
  }
  if (!findBlockInHandler(context.model, op.handlerId, op.blockId)) {
    diagnostics.push({ severity: "error", code: "BLOCK_NOT_FOUND", message: `${prefix}: block '${op.blockId}' not found in handler '${op.handlerId}'` });
  }
}

function validateMoveBlock(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.handlerId) {
    diagnostics.push({ severity: "error", code: "MISSING_HANDLER_ID", message: `${prefix}: moveBlock requires handlerId` });
  }
  if (!op.blockId) {
    diagnostics.push({ severity: "error", code: "MISSING_BLOCK_ID", message: `${prefix}: moveBlock requires blockId` });
  }
  if (op.index === undefined && op.index !== 0) {
    diagnostics.push({ severity: "error", code: "MISSING_INDEX", message: `${prefix}: moveBlock requires index` });
  }
}

function validateAddVariable(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.variableName) {
    diagnostics.push({ severity: "error", code: "MISSING_VARIABLE_NAME", message: `${prefix}: addVariable requires variableName` });
  } else if (context.model.variables.some(v => v.name === op.variableName)) {
    diagnostics.push({ severity: "error", code: "DUPLICATE_VARIABLE", message: `${prefix}: variable '${op.variableName}' already exists` });
  }
}

function validateRemoveVariable(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], warnings: AdapterDiagnostic[]) {
  if (!op.variableName) {
    diagnostics.push({ severity: "error", code: "MISSING_VARIABLE_NAME", message: `${prefix}: removeVariable requires variableName` });
  } else if (!context.model.variables.some(v => v.name === op.variableName)) {
    diagnostics.push({ severity: "error", code: "VARIABLE_NOT_FOUND", message: `${prefix}: variable '${op.variableName}' not found` });
  }
  // Check if variable is used in any block
  if (op.variableName && isVariableUsedInLogic(context.model, op.variableName)) {
    warnings.push({ severity: "warning", code: "VARIABLE_IN_USE", message: `${prefix}: variable '${op.variableName}' is used in logic, removal may break blocks` });
  }
}

function validateUpdateVariable(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.variableName) {
    diagnostics.push({ severity: "error", code: "MISSING_VARIABLE_NAME", message: `${prefix}: updateVariable requires variableName` });
  } else if (!context.model.variables.some(v => v.name === op.variableName)) {
    diagnostics.push({ severity: "error", code: "VARIABLE_NOT_FOUND", message: `${prefix}: variable '${op.variableName}' not found` });
  }
}

function validateAddAsset(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.name) {
    diagnostics.push({ severity: "error", code: "MISSING_ASSET_NAME", message: `${prefix}: addAsset requires name` });
  }
  if (!op.componentType) { // asset kind
    diagnostics.push({ severity: "error", code: "MISSING_ASSET_KIND", message: `${prefix}: addAsset requires asset kind (componentType field)` });
  }
}

function validateRemoveAsset(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.componentId) { // asset ID
    diagnostics.push({ severity: "error", code: "MISSING_ASSET_ID", message: `${prefix}: removeAsset requires asset ID (componentId field)` });
  } else if (!context.model.assets.some(a => a.id === op.componentId)) {
    diagnostics.push({ severity: "error", code: "ASSET_NOT_FOUND", message: `${prefix}: asset '${op.componentId}' not found` });
  }
}

function validateAddHandler(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.screenId) {
    diagnostics.push({ severity: "error", code: "MISSING_SCREEN_ID", message: `${prefix}: addHandler requires screenId` });
  } else if (!context.model.screens.find(s => s.id === op.screenId)) {
    diagnostics.push({ severity: "error", code: "SCREEN_NOT_FOUND", message: `${prefix}: screen '${op.screenId}' not found` });
  }
  if (!op.name) { // event name
    diagnostics.push({ severity: "error", code: "MISSING_EVENT_NAME", message: `${prefix}: addHandler requires event name (name field)` });
  }
  if (op.ref && findHandler(context.model, op.ref)) {
    diagnostics.push({ severity: "error", code: "DUPLICATE_HANDLER_ID", message: `${prefix}: handler with ID '${op.ref}' already exists` });
  }
}

function validateRemoveHandler(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.handlerId) {
    diagnostics.push({ severity: "error", code: "MISSING_HANDLER_ID", message: `${prefix}: removeHandler requires handlerId` });
  } else if (!findHandler(context.model, op.handlerId)) {
    diagnostics.push({ severity: "error", code: "HANDLER_NOT_FOUND", message: `${prefix}: handler '${op.handlerId}' not found` });
  }
}

function validateUpdateHandler(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.handlerId) {
    diagnostics.push({ severity: "error", code: "MISSING_HANDLER_ID", message: `${prefix}: updateHandler requires handlerId` });
  } else if (!findHandler(context.model, op.handlerId)) {
    diagnostics.push({ severity: "error", code: "HANDLER_NOT_FOUND", message: `${prefix}: handler '${op.handlerId}' not found` });
  }
}

function validateSetProperty(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.componentId) {
    diagnostics.push({ severity: "error", code: "MISSING_COMPONENT_ID", message: `${prefix}: setProperty requires componentId` });
  } else if (!findComponent(context.model.screens, op.componentId)) {
    diagnostics.push({ severity: "error", code: "COMPONENT_NOT_FOUND", message: `${prefix}: component '${op.componentId}' not found` });
  }
  if (!op.input) { // property name
    diagnostics.push({ severity: "error", code: "MISSING_PROPERTY", message: `${prefix}: setProperty requires property name (input field)` });
  }
  if (op.value === undefined && op.value !== null) {
    diagnostics.push({ severity: "error", code: "MISSING_VALUE", message: `${prefix}: setProperty requires value` });
  }
}

function validateSetVariable(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.variableName) {
    diagnostics.push({ severity: "error", code: "MISSING_VARIABLE_NAME", message: `${prefix}: setVariable requires variableName` });
  } else if (!context.model.variables.some(v => v.name === op.variableName)) {
    diagnostics.push({ severity: "error", code: "VARIABLE_NOT_FOUND", message: `${prefix}: variable '${op.variableName}' not found` });
  }
  if (op.value === undefined && op.value !== null) {
    diagnostics.push({ severity: "error", code: "MISSING_VALUE", message: `${prefix}: setVariable requires value` });
  }
}

function validateNavigate(op: AIOperation, context: AIOperationContext, prefix: string, diagnostics: AdapterDiagnostic[], _warnings: AdapterDiagnostic[]) {
  if (!op.screenId) {
    diagnostics.push({ severity: "error", code: "MISSING_SCREEN_ID", message: `${prefix}: navigate requires screenId (target screen)` });
  } else if (!context.model.screens.find(s => s.id === op.screenId)) {
    diagnostics.push({ severity: "error", code: "SCREEN_NOT_FOUND", message: `${prefix}: target screen '${op.screenId}' not found` });
  }
}

// Helper functions

function findComponent(screens: ProjectModelScreen[], id: string): ProjectModelComponent | undefined {
  for (const screen of screens) {
    const found = findComponentInTree(screen.components, id);
    if (found) return found;
  }
  return undefined;
}

function findComponentInTree(components: ProjectModelComponent[], id: string): ProjectModelComponent | undefined {
  for (const comp of components) {
    if (comp.id === id) return comp;
    if (comp.children) {
      const found = findComponentInTree(comp.children, id);
      if (found) return found;
    }
  }
  return undefined;
}

function findComponentById(screens: ProjectModelScreen[], id: string): ProjectModelComponent | undefined {
  return findComponent(screens, id);
}

function findHandler(model: ProjectModel, handlerId: string): ProjectModelHandler | undefined {
  for (const screen of model.screens) {
    if (screen.logic) {
      for (const handler of screen.logic.handlers) {
        if (handler.id === handlerId) return handler;
      }
    }
  }
  return undefined;
}

function findBlockInHandler(model: ProjectModel, handlerId: string, blockId: string): ProjectModelBlock | undefined {
  const handler = findHandler(model, handlerId);
  if (!handler) return undefined;
  return findBlockInTree(handler.body, blockId);
}

function findBlockInTree(blocks: ProjectModelBlock[], id: string): ProjectModelBlock | undefined {
  for (const block of blocks) {
    if (block.id === id) return block;
    if (block.children) {
      const found = findBlockInTree(block.children, id);
      if (found) return found;
    }
    if (block.elseChildren) {
      const found = findBlockInTree(block.elseChildren, id);
      if (found) return found;
    }
    if (block.slots) {
      for (const slot of Object.values(block.slots)) {
        if (slot) {
          const found = findBlockInTree([slot], id);
          if (found) return found;
        }
      }
    }
  }
  return undefined;
}

function isVariableUsedInLogic(model: ProjectModel, variableName: string): boolean {
  for (const screen of model.screens) {
    if (screen.logic) {
      for (const handler of screen.logic.handlers) {
        if (blockUsesVariable(handler.body, variableName)) return true;
      }
      if (screen.logic.parked) {
        for (const run of screen.logic.parked) {
          if (blockUsesVariable(run, variableName)) return true;
        }
      }
    }
  }
  return false;
}

function blockUsesVariable(blocks: ProjectModelBlock[], variableName: string): boolean {
  for (const block of blocks) {
    if (block.type === "get-variable" || block.type === "set-variable" || block.type === "change-variable") {
      if (block.inputs?.name === variableName) return true;
    }
    if (block.children && blockUsesVariable(block.children, variableName)) return true;
    if (block.elseChildren && blockUsesVariable(block.elseChildren, variableName)) return true;
    if (block.slots) {
      for (const slot of Object.values(block.slots)) {
        if (slot && blockUsesVariable([slot], variableName)) return true;
      }
    }
  }
  return false;
}