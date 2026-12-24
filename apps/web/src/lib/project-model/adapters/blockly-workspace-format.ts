import type {
  BlocklyBlockData,
  BlocklyInputData,
  BlocklyNextData,
  BlocklyWorkspaceSerialization,
} from "./blockly-adapter";

/**
 * Bridge between the canonical flat workspace map used by the Blockly
 * adapter/migration code (`{ blocks: { [id]: block } }`) and the modern
 * Blockly serialization format produced/consumed by
 * `Blockly.serialization.workspaces.save/load`
 * (`{ blocks: { languageVersion: 0, blocks: [...] }, variables: [...] }`).
 *
 * Keeping the adapter's canonical format stable means existing saved
 * workspaces and migrations stay valid; only the editor boundary converts.
 */

const EVENT_BLOCK_TYPES: ReadonlySet<string> = new Set([
  "ideaven_on_start",
  "ideaven_on_click",
  "ideaven_on_key",
  "ideaven_on_event",
]);

interface ModernBlock {
  type: string;
  id?: string;
  x?: number;
  y?: number;
  collapsed?: boolean;
  fields?: Record<string, string | number | boolean>;
  inputs?: Record<string, { block?: ModernBlock; shadow?: ModernBlock }>;
  next?: { block: ModernBlock };
  mutation?: Record<string, unknown>;
  extraState?: Record<string, unknown>;
}

function isModernWorkspace(ws: Record<string, unknown>): boolean {
  const blocks = ws.blocks as { blocks?: unknown } | undefined;
  return Boolean(blocks && !Array.isArray(blocks) && Array.isArray(blocks.blocks));
}

function toModernBlock(block: BlocklyBlockData, seen: Set<string>): ModernBlock | null {
  if (!block || typeof block.type !== "string") return null;
  if (block.id && seen.has(block.id)) return null;
  if (block.id) seen.add(block.id);
  const out: ModernBlock = { type: block.type };
  if (block.id) out.id = block.id;
  if (typeof block.x === "number") out.x = block.x;
  if (typeof block.y === "number") out.y = block.y;
  if (block.collapsed) out.collapsed = true;
  if (block.fields && Object.keys(block.fields).length > 0) out.fields = { ...block.fields };
  if (block.mutation && Object.keys(block.mutation).length > 0) out.mutation = block.mutation;
  if (block.extraState && Object.keys(block.extraState).length > 0) out.extraState = block.extraState;
  if (block.inputs) {
    const inputs: Record<string, { block?: ModernBlock; shadow?: ModernBlock }> = {};
    for (const [key, value] of Object.entries(block.inputs)) {
      const entry: { block?: ModernBlock; shadow?: ModernBlock } = {};
      if (value?.block) {
        const child = toModernBlock(value.block, seen);
        if (child) entry.block = child;
      }
      if (value?.shadow) {
        const shadow = toModernBlock(value.shadow, seen);
        if (shadow) entry.shadow = shadow;
      }
      if (entry.block || entry.shadow) inputs[key] = entry;
    }
    if (Object.keys(inputs).length > 0) out.inputs = inputs;
  }
  if (block.next?.block) {
    const next = toModernBlock(block.next.block, seen);
    if (next) {
      if (EVENT_BLOCK_TYPES.has(block.type)) {
        // Event blocks are hat blocks with a DO statement input in real
        // Blockly; the adapter stores their body as a next chain.
        out.inputs = { ...(out.inputs ?? {}), DO: { block: next } };
      } else {
        out.next = { block: next };
      }
    }
  }
  return out;
}

/** Flat adapter map (or already-modern workspace) → Blockly native format. */
export function toModernBlocklyWorkspace(
  workspace: BlocklyWorkspaceSerialization | Record<string, unknown>,
): Record<string, unknown> {
  const ws = workspace as Record<string, unknown>;
  if (isModernWorkspace(ws)) return ws;
  const map = (ws.blocks ?? {}) as Record<string, BlocklyBlockData>;
  const entries = Object.values(map).filter((b): b is BlocklyBlockData => Boolean(b && typeof b.type === "string"));

  // Blocks referenced from another block's next/inputs are nested children,
  // not top-level workspace blocks.
  const nested = new Set<string>();
  const markNested = (block: BlocklyBlockData | undefined) => {
    if (!block) return;
    if (block.next?.block) {
      if (block.next.block.id) nested.add(block.next.block.id);
      markNested(block.next.block);
    }
    if (block.inputs) {
      for (const input of Object.values(block.inputs)) {
        if (input?.block) {
          if (input.block.id) nested.add(input.block.id);
          markNested(input.block);
        }
        if (input?.shadow) {
          if (input.shadow.id) nested.add(input.shadow.id);
          markNested(input.shadow);
        }
      }
    }
  };
  for (const block of entries) markNested(block);

  const seen = new Set<string>();
  const roots: ModernBlock[] = [];
  for (const block of entries) {
    if (block.id && nested.has(block.id)) continue;
    const converted = toModernBlock(block, seen);
    if (converted) roots.push(converted);
  }
  const variables = Array.isArray(ws.variables) ? ws.variables : [];
  return {
    blocks: { languageVersion: 0, blocks: roots },
    variables,
  };
}

function flattenModern(block: ModernBlock, map: Record<string, BlocklyBlockData>): BlocklyBlockData {
  const out: BlocklyBlockData = {
    type: block.type,
    id: block.id ?? `blk-${Math.random().toString(36).slice(2, 10)}`,
    fields: block.fields ? { ...block.fields } : {},
    x: typeof block.x === "number" ? block.x : 0,
    y: typeof block.y === "number" ? block.y : 0,
    collapsed: Boolean(block.collapsed),
  };
  if (block.mutation && Object.keys(block.mutation).length > 0) out.mutation = block.mutation as Record<string, unknown>;
  if (block.extraState && Object.keys(block.extraState).length > 0) out.extraState = block.extraState as Record<string, unknown>;
  const isEvent = EVENT_BLOCK_TYPES.has(block.type);
  let eventBody: ModernBlock | undefined;
  if (block.inputs) {
    const inputs: Record<string, BlocklyInputData> = {};
    for (const [key, value] of Object.entries(block.inputs)) {
      if (isEvent && key === "DO") {
        eventBody = value?.block;
        continue;
      }
      const entry: BlocklyInputData = {};
      if (value?.block) entry.block = flattenModern(value.block, {});
      if (value?.shadow) entry.shadow = flattenModern(value.shadow, {});
      if (entry.block || entry.shadow) inputs[key] = entry;
    }
    if (Object.keys(inputs).length > 0) out.inputs = inputs;
  }
  const bodySource = eventBody ?? block.next?.block;
  if (bodySource) {
    const nextBlock = flattenModern(bodySource, map);
    const next: BlocklyNextData = { block: nextBlock };
    out.next = next;
    if (nextBlock.id) map[nextBlock.id] = nextBlock;
  }
  return out;
}

/** Blockly native format (or already-flat workspace) → adapter flat map. */
export function toAdapterBlocklyWorkspace(
  workspace: Record<string, unknown>,
): BlocklyWorkspaceSerialization {
  if (!isModernWorkspace(workspace)) {
    const blocks = (workspace.blocks ?? {}) as Record<string, BlocklyBlockData>;
    const variables = Array.isArray(workspace.variables) ? workspace.variables : [];
    return { blocks, variables, version: 1 };
  }
  const container = workspace.blocks as { blocks?: ModernBlock[] };
  const list = Array.isArray(container.blocks) ? container.blocks : [];
  const map: Record<string, BlocklyBlockData> = {};
  for (const modern of list) {
    const flat = flattenModern(modern, map);
    if (flat.id) map[flat.id] = flat;
  }
  const variables = Array.isArray(workspace.variables) ? workspace.variables : [];
  return { blocks: map, variables, version: 1 };
}
