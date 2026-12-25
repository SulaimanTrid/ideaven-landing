import type {
  ProjectModel,
  ProjectModelBlock,
  ProjectModelScreen,
} from "@/types/project";

/**
 * Logic Graph (visual node/wire editor, Phase 2).
 *
 * Pure model layer: a typed node graph that LOWERS to the existing canonical
 * Project IR (handlers + blocks) and LIFTS back from it. No new storage
 * format: graph handlers live in `screen.logic.handlers` with the id prefix
 * `lg-h-`; node positions live in `screen.logic.positions` under the same
 * `lg-h-<nodeId>` key. Legacy Blocks-mode handlers are never touched.
 */

export type LogicPortType = "flow" | "number" | "text" | "boolean" | "sprite" | "variable" | "any";

export interface LogicPortDef {
  id: string;
  label: string;
  type: LogicPortType;
}

export type LogicNodeType =
  | "event-start"
  | "event-key-right"
  | "event-key-left"
  | "event-jump"
  | "event-key-right-released"
  | "event-key-left-released"
  | "event-jump-released"
  | "set-velocity"
  | "set-velocity-if"
  | "set-variable"
  | "change-variable"
  | "set-text"
  | "number"
  | "text"
  | "variable"
  | "sprite"
  | "multiply"
  | "add"
  | "equals"
  | "greater-than";

export type LogicNodeCategory = "event" | "action" | "condition" | "value" | "data";

export interface LogicNodeDef {
  type: LogicNodeType;
  label: string;
  category: LogicNodeCategory;
  inputs: LogicPortDef[];
  outputs: LogicPortDef[];
  fields?: { key: string; label: string; kind: "number" | "text" | "variable" }[];
}

const FLOW_IN: LogicPortDef = { id: "flow", label: "in", type: "flow" };
const FLOW_OUT: LogicPortDef = { id: "out", label: "out", type: "flow" };
const VAL_OUT: LogicPortDef = { id: "out", label: "value", type: "number" };

export const LOGIC_NODE_DEFS: Record<LogicNodeType, LogicNodeDef> = {
  "event-start": {
    type: "event-start", label: "When Start", category: "event",
    inputs: [], outputs: [FLOW_OUT],
  },
  "event-key-right": {
    type: "event-key-right", label: "When → pressed", category: "event",
    inputs: [], outputs: [FLOW_OUT],
  },
  "event-key-left": {
    type: "event-key-left", label: "When ← pressed", category: "event",
    inputs: [], outputs: [FLOW_OUT],
  },
  "event-jump": {
    type: "event-jump", label: "When Jump pressed", category: "event",
    inputs: [], outputs: [FLOW_OUT],
  },
  "event-key-right-released": {
    type: "event-key-right-released", label: "When → released", category: "event",
    inputs: [], outputs: [FLOW_OUT],
  },
  "event-key-left-released": {
    type: "event-key-left-released", label: "When ← released", category: "event",
    inputs: [], outputs: [FLOW_OUT],
  },
  "event-jump-released": {
    type: "event-jump-released", label: "When Jump released", category: "event",
    inputs: [], outputs: [FLOW_OUT],
  },
  "set-velocity": {
    type: "set-velocity", label: "Set velocity", category: "action",
    inputs: [
      FLOW_IN,
      { id: "sprite", label: "sprite", type: "sprite" },
      { id: "vx", label: "vx", type: "number" },
      { id: "vy", label: "vy", type: "number" },
    ],
    outputs: [FLOW_OUT],
  },
  "set-velocity-if": {
    type: "set-velocity-if", label: "If condition → set velocity", category: "action",
    inputs: [
      FLOW_IN,
      { id: "condition", label: "if", type: "boolean" },
      { id: "sprite", label: "sprite", type: "sprite" },
      { id: "vx", label: "vx", type: "number" },
      { id: "vy", label: "vy", type: "number" },
    ],
    outputs: [FLOW_OUT],
  },
  "set-variable": {
    type: "set-variable", label: "Set variable", category: "data",
    inputs: [
      FLOW_IN,
      { id: "variable", label: "variable", type: "variable" },
      { id: "value", label: "value", type: "number" },
    ],
    outputs: [FLOW_OUT],
    fields: [{ key: "name", label: "variable name", kind: "variable" }],
  },
  "change-variable": {
    type: "change-variable", label: "Change variable", category: "data",
    inputs: [
      FLOW_IN,
      { id: "variable", label: "variable", type: "variable" },
      { id: "amount", label: "by", type: "number" },
    ],
    outputs: [FLOW_OUT],
    fields: [{ key: "name", label: "variable name", kind: "variable" }],
  },
  "set-text": {
    type: "set-text", label: "Set text", category: "action",
    inputs: [
      FLOW_IN,
      { id: "sprite", label: "target", type: "sprite" },
      { id: "text", label: "text", type: "text" },
    ],
    outputs: [FLOW_OUT],
  },
  number: {
    type: "number", label: "Number", category: "value",
    inputs: [], outputs: [{ id: "out", label: "number", type: "number" }],
    fields: [{ key: "value", label: "value", kind: "number" }],
  },
  text: {
    type: "text", label: "Text", category: "value",
    inputs: [], outputs: [{ id: "out", label: "text", type: "text" }],
    fields: [{ key: "value", label: "value", kind: "text" }],
  },
  variable: {
    type: "variable", label: "Get variable", category: "data",
    inputs: [],
    outputs: [VAL_OUT, { id: "name", label: "variable", type: "variable" }],
    fields: [{ key: "name", label: "variable name", kind: "variable" }],
  },
  sprite: {
    type: "sprite", label: "Sprite", category: "value",
    inputs: [], outputs: [{ id: "out", label: "sprite", type: "sprite" }],
    fields: [{ key: "componentId", label: "sprite", kind: "text" }],
  },
  multiply: {
    type: "multiply", label: "× Multiply", category: "value",
    inputs: [
      { id: "a", label: "a", type: "number" },
      { id: "b", label: "b", type: "number" },
    ],
    outputs: [VAL_OUT],
  },
  add: {
    type: "add", label: "+ Add", category: "value",
    inputs: [
      { id: "a", label: "a", type: "number" },
      { id: "b", label: "b", type: "number" },
    ],
    outputs: [VAL_OUT],
  },
  equals: {
    type: "equals", label: "= Equals", category: "condition",
    inputs: [
      { id: "a", label: "a", type: "any" },
      { id: "b", label: "b", type: "any" },
    ],
    outputs: [{ id: "out", label: "true/false", type: "boolean" }],
  },
  "greater-than": {
    type: "greater-than", label: "> Greater than", category: "condition",
    inputs: [
      { id: "a", label: "a", type: "number" },
      { id: "b", label: "b", type: "number" },
    ],
    outputs: [{ id: "out", label: "true/false", type: "boolean" }],
  },
};

export const LOGIC_NODE_ORDER: LogicNodeType[] = [
  "event-start",
  "event-key-right",
  "event-key-left",
  "event-jump",
  "event-key-right-released",
  "event-key-left-released",
  "event-jump-released",
  "set-velocity",
  "set-velocity-if",
  "set-variable",
  "change-variable",
  "set-text",
  "number",
  "text",
  "variable",
  "sprite",
  "multiply",
  "add",
  "equals",
  "greater-than",
];

export interface LogicNode {
  id: string;
  type: LogicNodeType;
  x: number;
  y: number;
  fields?: Record<string, string>;
}

export interface LogicEdge {
  id: string;
  from: { nodeId: string; portId: string };
  to: { nodeId: string; portId: string };
}

export interface LogicGraph {
  nodes: LogicNode[];
  edges: LogicEdge[];
}

export type LogicPortRef = { nodeId: string; portId: string };
export type ConnectResult =
  | { ok: true; graph: LogicGraph }
  | { ok: false; error: string };

export function portDef(nodeType: LogicNodeType, portId: string): LogicPortDef | undefined {
  const def = LOGIC_NODE_DEFS[nodeType];
  return def.inputs.find((p) => p.id === portId) ?? def.outputs.find((p) => p.id === portId);
}

function isInputPort(nodeType: LogicNodeType, portId: string): boolean {
  return LOGIC_NODE_DEFS[nodeType].inputs.some((p) => p.id === portId);
}

function isOutputPort(nodeType: LogicNodeType, portId: string): boolean {
  return LOGIC_NODE_DEFS[nodeType].outputs.some((p) => p.id === portId);
}

const COMPATIBLE: Record<LogicPortType, LogicPortType[]> = {
  flow: ["flow"],
  number: ["number", "any"],
  text: ["text", "any"],
  boolean: ["boolean", "any"],
  sprite: ["sprite", "any"],
  variable: ["variable"],
  any: ["any", "number", "text", "boolean", "sprite"],
};

function typesCompatible(from: LogicPortType, to: LogicPortType): boolean {
  return COMPATIBLE[from].includes(to);
}

let nodeSeq = 0;
export function newLogicNodeId(prefix = "n"): string {
  nodeSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${nodeSeq.toString(36)}`;
}

function emptyGraph(graph?: LogicGraph): LogicGraph {
  return { nodes: graph?.nodes.map((n) => ({ ...n, fields: { ...(n.fields ?? {}) } })) ?? [], edges: graph?.edges.map((e) => ({ ...e, from: { ...e.from }, to: { ...e.to } })) ?? [] };
}

function withEdgeId(from: LogicPortRef, to: LogicPortRef): LogicEdge {
  return {
    id: `e-${from.nodeId}-${from.portId}-${to.nodeId}-${to.portId}`,
    from: { ...from },
    to: { ...to },
  };
}

/** True when adding `from → to` would close a directed cycle. */
function wouldCycle(graph: LogicGraph, fromNodeId: string, toNodeId: string): boolean {
  if (fromNodeId === toNodeId) return true;
  const adjacency = new Map<string, string[]>();
  for (const edge of graph.edges) {
    const list = adjacency.get(edge.from.nodeId) ?? [];
    list.push(edge.to.nodeId);
    adjacency.set(edge.from.nodeId, list);
  }
  const seen = new Set<string>();
  const stack = [toNodeId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === fromNodeId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const next of adjacency.get(current) ?? []) stack.push(next);
  }
  return false;
}

/** Validate a connection between an output port and an input port. */
export function canConnectPorts(
  graph: LogicGraph,
  from: LogicPortRef,
  to: LogicPortRef,
): { ok: true } | { ok: false; error: string } {
  const fromNode = graph.nodes.find((n) => n.id === from.nodeId);
  const toNode = graph.nodes.find((n) => n.id === to.nodeId);
  if (!fromNode || !toNode) return { ok: false, error: "Node not found." };
  if (from.nodeId === to.nodeId) return { ok: false, error: "A node cannot connect to itself." };
  if (!isOutputPort(fromNode.type, from.portId)) return { ok: false, error: "Start a wire from an output port." };
  if (!isInputPort(toNode.type, to.portId)) return { ok: false, error: "End a wire on an input port." };
  const fromPort = portDef(fromNode.type, from.portId)!;
  const toPort = portDef(toNode.type, to.portId)!;
  if (!typesCompatible(fromPort.type, toPort.type)) {
    return { ok: false, error: `Type mismatch: ${fromPort.type} cannot connect to ${toPort.type}.` };
  }
  if (wouldCycle(graph, from.nodeId, to.nodeId)) {
    return { ok: false, error: "Connection would create a loop." };
  }
  return { ok: true };
}

/**
 * Connect two ports. Each input accepts one wire and each output sends one
 * wire; an existing wire on either end is replaced. Type mismatch, bad
 * direction, self-links and cycles are rejected with a message.
 */
export function connectPorts(graph: LogicGraph, from: LogicPortRef, to: LogicPortRef): ConnectResult {
  const check = canConnectPorts(graph, from, to);
  if (!check.ok) return check;
  const next = emptyGraph(graph);
  next.edges = next.edges.filter(
    (e) =>
      !(e.from.nodeId === from.nodeId && e.from.portId === from.portId) &&
      !(e.to.nodeId === to.nodeId && e.to.portId === to.portId),
  );
  next.edges.push(withEdgeId(from, to));
  return { ok: true, graph: next };
}

export function disconnectEdge(graph: LogicGraph, edgeId: string): LogicGraph {
  const next = emptyGraph(graph);
  next.edges = next.edges.filter((e) => e.id !== edgeId);
  return next;
}

export function addNode(
  graph: LogicGraph,
  type: LogicNodeType,
  x: number,
  y: number,
  id?: string,
): { graph: LogicGraph; node: LogicNode } {
  const next = emptyGraph(graph);
  const node: LogicNode = {
    id: id ?? newLogicNodeId(),
    type,
    x,
    y,
    fields: defaultFields(type),
  };
  next.nodes.push(node);
  return { graph: next, node };
}

export function defaultFields(type: LogicNodeType): Record<string, string> {
  switch (type) {
    case "number":
      return { value: "0" };
    case "text":
      return { value: "" };
    case "variable":
    case "set-variable":
    case "change-variable":
      return { name: "" };
    case "sprite":
      return { componentId: "" };
    default:
      return {};
  }
}

export function moveNode(graph: LogicGraph, nodeId: string, x: number, y: number): LogicGraph {
  return {
    nodes: graph.nodes.map((n) => (n.id === nodeId ? { ...n, x, y } : n)),
    edges: graph.edges,
  };
}

export function setNodeField(graph: LogicGraph, nodeId: string, key: string, value: string): LogicGraph {
  return {
    nodes: graph.nodes.map((n) =>
      n.id === nodeId ? { ...n, fields: { ...(n.fields ?? {}), [key]: value } } : n,
    ),
    edges: graph.edges,
  };
}

export function removeNode(graph: LogicGraph, nodeId: string): LogicGraph {
  return {
    nodes: graph.nodes.filter((n) => n.id !== nodeId),
    edges: graph.edges.filter((e) => e.from.nodeId !== nodeId && e.to.nodeId !== nodeId),
  };
}

/** Default sprite target for a screen: the player entity, else first component. */
export function defaultSpriteId(screen: ProjectModelScreen | undefined): string {
  if (!screen) return "";
  const all: string[] = [];
  const walk = (list: ProjectModelScreen["components"]) => {
    for (const c of list) {
      all.push(c.id);
      if (c.children) walk(c.children);
    }
  };
  walk(screen.components);
  const player = screen.components.find((c) => c.type === "player");
  return player?.id ?? all[0] ?? "";
}

const EVENT_TO_HANDLER: Record<string, string> = {
  "event-start": "initialize",
  "event-key-right": "action-pressed-move-right",
  "event-key-left": "action-pressed-move-left",
  "event-jump": "action-pressed-jump",
  "event-key-right-released": "action-released-move-right",
  "event-key-left-released": "action-released-move-left",
  "event-jump-released": "action-released-jump",
};

const HANDLER_TO_EVENT: Record<string, LogicNodeType> = {
  initialize: "event-start",
  "action-pressed-move-right": "event-key-right",
  "action-pressed-move-left": "event-key-left",
  "action-pressed-jump": "event-jump",
  "action-released-move-right": "event-key-right-released",
  "action-released-move-left": "event-key-left-released",
  "action-released-jump": "event-jump-released",
};

export const LOGIC_GRAPH_HANDLER_PREFIX = "lg-h-";

export function isLogicGraphHandlerId(id: string): boolean {
  return id.startsWith(LOGIC_GRAPH_HANDLER_PREFIX);
}

/** Number of Blocks-mode (legacy) handlers that Logic Graph leaves untouched. */
export function legacyHandlerCount(screen: ProjectModelScreen | undefined): number {
  return (screen?.logic?.handlers ?? []).filter((h) => !isLogicGraphHandlerId(h.id)).length;
}

// ---------------------------------------------------------------------------
// Lowering: Logic Graph → canonical Project IR
// ---------------------------------------------------------------------------

function num(value: string | undefined, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function exprNumber(id: string, value: number): ProjectModelBlock {
  return { id, kind: "expression", type: "number", inputs: { value } };
}

export function graphToLogic(graph: LogicGraph, screen: ProjectModelScreen): ProjectModelScreen["logic"] {
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const incomingEdge = (nodeId: string, portId: string) =>
    graph.edges.find((e) => e.to.nodeId === nodeId && e.to.portId === portId);
  const outgoingEdge = (nodeId: string, portId = "out") =>
    graph.edges.find((e) => e.from.nodeId === nodeId && e.from.portId === portId);
  const fallbackSprite = defaultSpriteId(screen);

  const spriteOf = (nodeId: string): string => {
    const edge = incomingEdge(nodeId, "sprite");
    if (!edge) return fallbackSprite;
    const src = nodeById.get(edge.from.nodeId);
    const id = (src?.fields?.componentId ?? "").trim();
    return id || fallbackSprite;
  };

  const variableNameOf = (nodeId: string): string => {
    const edge = incomingEdge(nodeId, "variable");
    if (edge) {
      const src = nodeById.get(edge.from.nodeId);
      const name = (src?.fields?.name ?? "").trim();
      if (name) return name;
    }
    return (nodeById.get(nodeId)?.fields?.name ?? "").trim();
  };

  const blockId = (nodeId: string, suffix = "") => `lg-b-${nodeId}${suffix}`;

  const evalExpr = (nodeId: string, portId: string): ProjectModelBlock | null => {
    const edge = incomingEdge(nodeId, portId);
    if (!edge) return null;
    const src = nodeById.get(edge.from.nodeId);
    if (!src) return null;
    const id = `lg-x-${src.id}`;
    switch (src.type) {
      case "number":
        return exprNumber(id, num(src.fields?.value));
      case "text":
        return { id, kind: "expression", type: "text", inputs: { value: src.fields?.value ?? "" } };
      case "variable":
        return {
          id,
          kind: "expression",
          type: "get-variable",
          inputs: { name: (src.fields?.name ?? "").trim() },
        };
      case "multiply":
      case "add":
      case "equals":
      case "greater-than": {
        const a = evalExpr(src.id, "a") ?? exprNumber(`lg-x-default-${nodeId}-${portId}-a`, 0);
        const b = evalExpr(src.id, "b") ?? exprNumber(`lg-x-default-${nodeId}-${portId}-b`, 0);
        return { id, kind: "expression", type: src.type, slots: { a, b } };
      }
      default:
        return null;
    }
  };

  const velocityBlocks = (node: LogicNode, suffix = ""): ProjectModelBlock[] => {
    const vx = evalExpr(node.id, "vx") ?? exprNumber(`lg-x-default-${node.id}-vx`, 0);
    const vy = evalExpr(node.id, "vy") ?? exprNumber(`lg-x-default-${node.id}-vy`, 0);
    return [
      {
        id: blockId(node.id, suffix),
        kind: "statement",
        type: "set-velocity",
        inputs: { componentId: spriteOf(node.id) },
        slots: { vx, vy },
      },
    ];
  };

  const statementFor = (node: LogicNode): ProjectModelBlock | null => {
    switch (node.type) {
      case "set-velocity":
        return velocityBlocks(node)[0]!;
      case "set-velocity-if": {
        const condition =
          evalExpr(node.id, "condition") ??
          ({ id: `lg-x-default-${node.id}-condition`, kind: "expression", type: "boolean", inputs: { value: false } } as ProjectModelBlock);
        return {
          id: blockId(node.id),
          kind: "statement",
          type: "if",
          slots: { condition },
          children: velocityBlocks(node, "-then"),
        };
      }
      case "set-variable":
      case "change-variable": {
        const port = node.type === "set-variable" ? "value" : "amount";
        const expr = evalExpr(node.id, port) ?? exprNumber(`lg-x-default-${node.id}-${port}`, 0);
        return {
          id: blockId(node.id),
          kind: "statement",
          type: node.type,
          inputs: { name: variableNameOf(node.id) },
          slots: node.type === "set-variable" ? { value: expr } : { amount: expr },
        };
      }
      case "set-text": {
        const expr = evalExpr(node.id, "text");
        if (!expr) return null;
        return {
          id: blockId(node.id),
          kind: "statement",
          type: "set-property",
          inputs: { componentId: spriteOf(node.id), property: "text" },
          slots: { value: expr },
        };
      }
      default:
        return null;
    }
  };

  const bodyFrom = (startNodeId: string): ProjectModelBlock[] => {
    const blocks: ProjectModelBlock[] = [];
    const seen = new Set<string>([startNodeId]);
    let current = startNodeId;
    for (;;) {
      const edge = outgoingEdge(current);
      if (!edge) break;
      const next = nodeById.get(edge.to.nodeId);
      if (!next || seen.has(next.id)) break;
      seen.add(next.id);
      const statement = statementFor(next);
      if (!statement) break;
      blocks.push(statement);
      current = next.id;
    }
    return blocks;
  };

  const handlers = graph.nodes
    .filter((n) => EVENT_TO_HANDLER[n.type] !== undefined)
    .map((node) => ({
      id: `${LOGIC_GRAPH_HANDLER_PREFIX}${node.id}`,
      componentId: null,
      event: EVENT_TO_HANDLER[node.type]!,
      body: bodyFrom(node.id),
    }));

  return { handlers };
}

// ---------------------------------------------------------------------------
// Lifting: canonical Project IR → Logic Graph
// ---------------------------------------------------------------------------

export function logicToGraph(screen: ProjectModelScreen | undefined): LogicGraph {
  const graph: LogicGraph = { nodes: [], edges: [] };
  if (!screen) return graph;
  const positions = screen.logic?.positions ?? {};
  const usedIds = new Set<string>();
  const uniqueId = (preferred: string): string => {
    let id = preferred;
    let n = 2;
    while (usedIds.has(id)) id = `${preferred}-${n++}`;
    usedIds.add(id);
    return id;
  };
  const addGraphNode = (type: LogicNodeType, id: string, x: number, y: number, fields?: Record<string, string>): LogicNode => {
    const node: LogicNode = { id, type, x, y, fields: { ...defaultFields(type), ...(fields ?? {}) } };
    graph.nodes.push(node);
    return node;
  };
  const link = (fromNodeId: string, fromPortId: string, toNodeId: string, toPortId: string) => {
    graph.edges.push(withEdgeId({ nodeId: fromNodeId, portId: fromPortId }, { nodeId: toNodeId, portId: toPortId }));
  };

  let autoX = 80;
  let autoY = 80;

  const positionOf = (nodeId: string, fx: number, fy: number): { x: number; y: number } => {
    const stored = positions[`${LOGIC_GRAPH_HANDLER_PREFIX}${nodeId}`];
    return stored ? { x: stored.x, y: stored.y } : { x: fx, y: fy };
  };

  const liftExpr = (
    block: ProjectModelBlock | undefined,
    targetNodeId: string,
    targetPortId: string,
    col: number,
    row: number,
  ): void => {
    if (!block) return;
    const baseX = col * 220 + 260;
    const baseY = row * 90 + 40;
    const preferred = block.id.startsWith("lg-x-") ? block.id.slice(5) : `x-${block.id}`;
    switch (block.type) {
      case "number": {
        const id = uniqueId(preferred);
        const p = positionOf(id, baseX, baseY);
        const node = addGraphNode("number", id, p.x, p.y, {
          value: String(typeof block.inputs?.value === "number" ? block.inputs.value : num(String(block.inputs?.value ?? "0"))),
        });
        link(node.id, "out", targetNodeId, targetPortId);
        return;
      }
      case "text": {
        const id = uniqueId(preferred);
        const p = positionOf(id, baseX, baseY);
        const node = addGraphNode("text", id, p.x, p.y, {
          value: String(block.inputs?.value ?? ""),
        });
        link(node.id, "out", targetNodeId, targetPortId);
        return;
      }
      case "get-variable": {
        const id = uniqueId(preferred);
        const p = positionOf(id, baseX, baseY);
        const node = addGraphNode("variable", id, p.x, p.y, {
          name: String(block.inputs?.name ?? ""),
        });
        link(node.id, targetPortId === "variable" ? "name" : "out", targetNodeId, targetPortId);
        return;
      }
      case "multiply":
      case "add":
      case "equals":
      case "greater-than": {
        const id = uniqueId(preferred);
        const p = positionOf(id, baseX, baseY);
        const node = addGraphNode(block.type, id, p.x, p.y);
        const aId = uniqueId(`${preferred}-a`);
        const bId = uniqueId(`${preferred}-b`);
        liftFixed(aId, block.slots?.a, node.id, "a", col + 1, row * 2);
        liftFixed(bId, block.slots?.b, node.id, "b", col + 1, row * 2 + 1);
        link(node.id, "out", targetNodeId, targetPortId);
        return;
      }
      default:
        return;
    }
  };

  const liftFixed = (
    _id: string,
    block: ProjectModelBlock | undefined,
    targetNodeId: string,
    targetPortId: string,
    col: number,
    row: number,
  ): void => {
    liftExpr(block, targetNodeId, targetPortId, col, row);
  };

  const liftSprite = (componentId: string, targetNodeId: string, col: number, row: number): void => {
    const id = uniqueId(`spr-${targetNodeId}`);
    const p = positionOf(id, col * 220 + 260, row * 90 + 40);
    const node = addGraphNode("sprite", id, p.x, p.y, { componentId });
    link(node.id, "out", targetNodeId, "sprite");
  };

  const liftVelocityInputs = (block: ProjectModelBlock, node: LogicNode, col: number, row: number): void => {
    const componentId = String(block.inputs?.componentId ?? "");
    if (componentId) liftSprite(componentId, node.id, col, row);
    liftExpr(block.slots?.vx, node.id, "vx", col, row);
    liftExpr(block.slots?.vy, node.id, "vy", col, row + 1);
  };

  for (const handler of screen.logic?.handlers ?? []) {
    if (!isLogicGraphHandlerId(handler.id)) continue;
    const eventType = HANDLER_TO_EVENT[handler.event];
    if (!eventType) continue;
    const rawId = handler.id.slice(LOGIC_GRAPH_HANDLER_PREFIX.length);
    const eventNodeId = uniqueId(rawId);
    const pos = positionOf(eventNodeId, autoX, autoY);
    autoY += 160;
    if (autoY > 900) {
      autoY = 80;
      autoX += 320;
    }
    const eventNode = addGraphNode(eventType, eventNodeId, pos.x, pos.y);
    const eventPos = positions[handler.id] ?? { x: pos.x, y: pos.y };
    eventNode.x = eventPos.x;
    eventNode.y = eventPos.y;

    let prevNode: LogicNode | null = eventNode;
    let stmtIndex = 0;
    for (const block of handler.body) {
      const col = stmtIndex;
      const row = stmtIndex;
      const preferred = block.id.startsWith("lg-b-") ? block.id.slice(5) : `b-${block.id}`;
      const stmtPos = (id: string) => positionOf(id, eventPos.x + 260 * (col + 1), eventPos.y + 70 * row);
      if (block.type === "set-velocity") {
        const p = stmtPos(preferred);
        const node = addGraphNode("set-velocity", uniqueId(preferred), p.x, p.y);
        if (prevNode) link(prevNode.id, "out", node.id, "flow");
        liftVelocityInputs(block, node, col + 1, row * 2);
        prevNode = node;
      } else if (
        block.type === "if" &&
        Array.isArray(block.children) &&
        block.children.length === 1 &&
        block.children[0]?.type === "set-velocity"
      ) {
        const p = stmtPos(preferred);
        const node = addGraphNode("set-velocity-if", uniqueId(preferred), p.x, p.y);
        if (prevNode) link(prevNode.id, "out", node.id, "flow");
        liftExpr(block.slots?.condition, node.id, "condition", col + 1, row * 2 + 2);
        liftVelocityInputs(block.children[0], node, col + 1, row * 2);
        prevNode = node;
      } else if (block.type === "set-variable" || block.type === "change-variable") {
        const p = stmtPos(preferred);
        const node = addGraphNode(block.type, uniqueId(preferred), p.x, p.y);
        if (prevNode) link(prevNode.id, "out", node.id, "flow");
        const name = String(block.inputs?.name ?? "");
        node.fields = { ...(node.fields ?? {}), name };
        if (name) {
          const varId = uniqueId(`${node.id}-variable`);
          const vp = positionOf(varId, col * 220 + 260, row * 90 + 40);
          const varNode = addGraphNode("variable", varId, vp.x, vp.y, { name });
          link(varNode.id, "name", node.id, "variable");
        }
        const port = block.type === "set-variable" ? "value" : "amount";
        liftExpr(block.slots?.[port], node.id, port, col + 1, row * 2);
        prevNode = node;
      } else if (block.type === "set-property" && block.inputs?.property === "text") {
        const p = stmtPos(preferred);
        const node = addGraphNode("set-text", uniqueId(preferred), p.x, p.y);
        if (prevNode) link(prevNode.id, "out", node.id, "flow");
        const componentId = String(block.inputs?.componentId ?? "");
        if (componentId) liftSprite(componentId, node.id, col + 1, row * 2);
        liftExpr(block.slots?.value, node.id, "text", col + 1, row * 2 + 1);
        prevNode = node;
      } else {
        // Unknown statement inside an lg- handler: keep the chain intact and
        // skip only this block (legacy Blocks handlers are never lifted here).
        stmtIndex -= 1;
      }
      stmtIndex += 1;
    }
  }

  return graph;
}

/**
 * Write a graph back into the model: replaces only `lg-h-` handlers and
 * their stored positions. Legacy Blocks handlers, parked runs, custom code
 * and every other screen field stay byte-identical.
 */
export function applyGraphToModel(
  model: ProjectModel,
  screenId: string,
  graph: LogicGraph,
): ProjectModel {
  return {
    ...model,
    screens: model.screens.map((screen) => {
      if (screen.id !== screenId) return screen;
      const legacy = (screen.logic?.handlers ?? []).filter((h) => !isLogicGraphHandlerId(h.id));
      const lgHandlers = graphToLogic(graph, screen)?.handlers ?? [];
      const positions: Record<string, { x: number; y: number }> = {};
      for (const [key, value] of Object.entries(screen.logic?.positions ?? {})) {
        if (!key.startsWith(LOGIC_GRAPH_HANDLER_PREFIX)) positions[key] = value;
      }
      for (const node of graph.nodes) {
        positions[`${LOGIC_GRAPH_HANDLER_PREFIX}${node.id}`] = { x: Math.round(node.x), y: Math.round(node.y) };
      }
      return {
        ...screen,
        logic: {
          ...(screen.logic ?? { handlers: [] }),
          handlers: [...legacy, ...lgHandlers],
          positions,
        },
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Static preview: evaluate the graph against default variable values
// ---------------------------------------------------------------------------

export interface LogicPreviewLine {
  event: string;
  outputs: string[];
  conditions: string[];
}

export function previewGraph(graph: LogicGraph, screen: ProjectModelScreen | undefined): LogicPreviewLine[] {
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const incomingEdge = (nodeId: string, portId: string) =>
    graph.edges.find((e) => e.to.nodeId === nodeId && e.to.portId === portId);
  const outgoingEdge = (nodeId: string) =>
    graph.edges.find((e) => e.from.nodeId === nodeId && e.from.portId === "out");
  const vars = new Map<string, number>();

  const evalValue = (nodeId: string, portId: string, depth = 0): number | string | boolean => {
    if (depth > 12) return 0;
    const edge = incomingEdge(nodeId, portId);
    if (!edge) return 0;
    return evalNode(edge.from.nodeId, depth + 1);
  };
  const evalNode = (nodeId: string, depth: number): number | string | boolean => {
    const n = nodeById.get(nodeId);
    if (!n) return 0;
    const toNum = (v: number | string | boolean) => (typeof v === "number" ? v : Number(v) || 0);
    switch (n.type) {
      case "number":
        return num(n.fields?.value);
      case "text":
        return n.fields?.value ?? "";
      case "variable":
        return vars.get((n.fields?.name ?? "").trim()) ?? 0;
      case "multiply":
        return toNum(evalValue(n.id, "a", depth)) * toNum(evalValue(n.id, "b", depth));
      case "add":
        return toNum(evalValue(n.id, "a", depth)) + toNum(evalValue(n.id, "b", depth));
      case "equals":
        return String(evalValue(n.id, "a", depth)) === String(evalValue(n.id, "b", depth));
      case "greater-than":
        return toNum(evalValue(n.id, "a", depth)) > toNum(evalValue(n.id, "b", depth));
      default:
        return 0;
    }
  };
  const spriteLabel = (nodeId: string): string => {
    const edge = incomingEdge(nodeId, "sprite");
    const src = edge ? nodeById.get(edge.from.nodeId) : undefined;
    const id = (src?.fields?.componentId ?? "").trim() || defaultSpriteId(screen);
    return id || "sprite";
  };

  const lines: LogicPreviewLine[] = [];
  for (const event of graph.nodes.filter((n) => EVENT_TO_HANDLER[n.type] !== undefined)) {
    const outputs: string[] = [];
    const conditions: string[] = [];
    const seen = new Set<string>([event.id]);
    let current = event.id;
    for (let guard = 0; guard < 64; guard += 1) {
      const edge = outgoingEdge(current);
      if (!edge) break;
      const n = nodeById.get(edge.to.nodeId);
      if (!n || seen.has(n.id)) break;
      seen.add(n.id);
      if (n.type === "set-velocity") {
        outputs.push(`${spriteLabel(n.id)}: vx ${String(evalValue(n.id, "vx"))}, vy ${String(evalValue(n.id, "vy"))}`);
      } else if (n.type === "set-velocity-if") {
        const pass = Boolean(evalValue(n.id, "condition"));
        conditions.push(pass ? "condition true" : "condition false");
        if (pass) outputs.push(`${spriteLabel(n.id)}: vx ${String(evalValue(n.id, "vx"))}, vy ${String(evalValue(n.id, "vy"))}`);
      } else if (n.type === "set-variable") {
        const edgeVar = incomingEdge(n.id, "variable");
        const src = edgeVar ? nodeById.get(edgeVar.from.nodeId) : undefined;
        const name = ((src?.fields?.name ?? "") || (n.fields?.name ?? "")).trim();
        const value = Number(evalValue(n.id, "value")) || 0;
        vars.set(name, value);
        outputs.push(`set ${name || "variable"} = ${value}`);
      } else if (n.type === "change-variable") {
        const edgeVar = incomingEdge(n.id, "variable");
        const src = edgeVar ? nodeById.get(edgeVar.from.nodeId) : undefined;
        const name = ((src?.fields?.name ?? "") || (n.fields?.name ?? "")).trim();
        const delta = Number(evalValue(n.id, "amount")) || 0;
        vars.set(name, (vars.get(name) ?? 0) + delta);
        outputs.push(`change ${name || "variable"} by ${delta}`);
      } else if (n.type === "set-text") {
        outputs.push(`${spriteLabel(n.id)}.text = "${String(evalValue(n.id, "text"))}"`);
      } else {
        continue;
      }
      current = n.id;
    }
    lines.push({ event: LOGIC_NODE_DEFS[event.type].label, outputs, conditions });
  }
  return lines;
}
