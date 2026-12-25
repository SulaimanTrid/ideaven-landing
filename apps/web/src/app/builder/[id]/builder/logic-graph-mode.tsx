"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Maximize,
  Plus,
  Redo2,
  Share2,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  LOGIC_NODE_DEFS,
  LOGIC_NODE_ORDER,
  addNode,
  applyGraphToModel,
  canConnectPorts,
  connectPorts,
  defaultSpriteId,
  disconnectEdge,
  legacyHandlerCount,
  logicToGraph,
  moveNode,
  previewGraph,
  removeNode,
  setNodeField,
  type LogicGraph,
  type LogicNode,
  type LogicNodeCategory,
  type LogicNodeType,
  type LogicPortRef,
} from "@/lib/project-model/logic-graph";
import { useBuilder } from "./builder-context";

/**
 * Logic Graph mode (Phase 2): the visual node/wire editor over the canonical
 * Project IR. Replaces the old redundant Code Text panel. Every node lowers
 * to real runtime blocks (set-velocity, if, set-variable, multiply, ...),
 * executed by the same runtime used by Preview. Legacy Blockly handlers are
 * never modified — this mode owns only `lg-h-` handlers.
 */

const NODE_W = 196;
const PORT_BASE = 44;
const PORT_STEP = 22;
const CATEGORY_LABELS: Record<LogicNodeCategory, string> = {
  event: "Events",
  action: "Actions",
  condition: "Conditions",
  value: "Values",
  data: "Data",
};
const CATEGORY_ORDER: LogicNodeCategory[] = ["event", "action", "condition", "value", "data"];

interface Point {
  x: number;
  y: number;
}

function portTop(node: LogicNode, portId: string): number {
  const def = LOGIC_NODE_DEFS[node.type];
  const inputIndex = def.inputs.findIndex((p) => p.id === portId);
  if (inputIndex >= 0) return PORT_BASE + inputIndex * PORT_STEP;
  const outputIndex = def.outputs.findIndex((p) => p.id === portId);
  if (outputIndex >= 0) return PORT_BASE + outputIndex * PORT_STEP;
  return PORT_BASE;
}

export function LogicGraphMode() {
  const { model, activeScreenId, commitModel, setMode } = useBuilder();
  const screen = model.screens.find((s) => s.id === activeScreenId) ?? model.screens[0];

  const [graph, setGraph] = useState<LogicGraph>(() => logicToGraph(screen));
  const [past, setPast] = useState<LogicGraph[]>([]);
  const [future, setFuture] = useState<LogicGraph[]>([]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [message, setMessage] = useState<string | null>(null);
  const [dragging, setDragging] = useState<{ nodeId: string; dx: number; dy: number } | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [pendingWire, setPendingWire] = useState<{ from: LogicPortRef; x: number; y: number } | null>(null);
  const [panning, setPanning] = useState<{ startX: number; startY: number; panX: number; panY: number } | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const graphRef = useRef(graph);
  graphRef.current = graph;
  const screenIdRef = useRef<string | undefined>(screen?.id);

  // Re-initialize the graph when the active screen changes.
  useEffect(() => {
    if (screenIdRef.current === screen?.id) return;
    screenIdRef.current = screen?.id;
    setGraph(logicToGraph(screen));
    setPast([]);
    setFuture([]);
    setMessage(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [screen]);

  // Keep the Project IR in sync whenever the local graph changes (except
  // during drag — drag commits on pointer release).
  const commitGraph = useCallback(
    (next: LogicGraph) => {
      if (!screen) return;
      commitModel(applyGraphToModel(model, screen.id, next));
    },
    [commitModel, model, screen],
  );

  const applyGraph = useCallback(
    (next: LogicGraph, options?: { silent?: boolean }) => {
      setPast((p) => [...p.slice(-49), graph]);
      setFuture([]);
      setGraph(next);
      if (!options?.silent) commitGraph(next);
    },
    [commitGraph, graph],
  );

  const undo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1]!;
    setPast(past.slice(0, -1));
    setFuture([graph, ...future].slice(0, 50));
    setGraph(previous);
    commitGraph(previous);
  }, [commitGraph, future, graph, past]);

  const redo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0]!;
    setFuture(future.slice(1));
    setPast([...past, graph].slice(-50));
    setGraph(next);
    commitGraph(next);
  }, [commitGraph, future, graph, past]);

  const toGraphPoint = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = boardRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return { x: (clientX - rect.left - pan.x) / zoom, y: (clientY - rect.top - pan.y) / zoom };
    },
    [pan.x, pan.y, zoom],
  );

  const onBoardPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (panning) {
        setPan({
          x: panning.panX + (event.clientX - panning.startX),
          y: panning.panY + (event.clientY - panning.startY),
        });
        return;
      }
      if (dragging) {
        const p = toGraphPoint(event.clientX, event.clientY);
        setGraph((g) => moveNode(g, dragging.nodeId, Math.round(p.x - dragging.dx), Math.round(p.y - dragging.dy)));
        return;
      }
      if (pendingWire) {
        const p = toGraphPoint(event.clientX, event.clientY);
        setPendingWire({ ...pendingWire, x: p.x, y: p.y });
      }
    },
    [dragging, panning, pendingWire, toGraphPoint],
  );

  const onBoardPointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (panning) {
        setPanning(null);
        return;
      }
      if (dragging) {
        setDragging(null);
        // Commit the final node position (one undoable step per drag). Use the
        // latest graph from the ref: calling another setState inside a setGraph
        // updater is a React anti-pattern (it warns and can double-fire).
        commitGraph(graphRef.current);
        return;
      }
      if (pendingWire) {
        const target = (event.target as HTMLElement | null)?.closest?.("[data-port-in]") as HTMLElement | null;
        const nodeId = target?.getAttribute("data-node-id");
        const portId = target?.getAttribute("data-port-in");
        if (nodeId && portId) {
          const result = connectPorts(graph, pendingWire.from, { nodeId, portId });
          if (result.ok) {
            applyGraph(result.graph);
            setMessage(null);
          } else {
            setMessage(result.error);
          }
        }
        setPendingWire(null);
      }
    },
    [applyGraph, commitGraph, dragging, graph, panning, pendingWire],
  );

  const addNodeAt = useCallback(
    (type: LogicNodeType) => {
      const rect = boardRef.current?.getBoundingClientRect();
      const centerX = rect ? (rect.width / 2 - pan.x) / zoom : 160;
      const centerY = rect ? (rect.height / 2 - pan.y) / zoom : 160;
      const jitter = (graph.nodes.length % 6) * 24;
      const { graph: next } = addNode(graph, type, Math.round(centerX - NODE_W / 2 + jitter), Math.round(centerY - 40 + jitter));
      applyGraph(next);
      setMessage(null);
    },
    [applyGraph, graph, pan.x, pan.y, zoom],
  );

  const removeSelectedNode = useCallback(
    (nodeId: string) => {
      applyGraph(removeNode(graph, nodeId));
    },
    [applyGraph, graph],
  );

  const variables = useMemo(() => model.variables.map((v) => v.name), [model.variables]);
  const sprites = useMemo(() => {
    if (!screen) return [];
    const out: { id: string; label: string }[] = [];
    const walk = (list: typeof screen.components) => {
      for (const c of list) {
        out.push({ id: c.id, label: `${String(c.props?.name ?? c.props?.text ?? c.type)} (${c.id})` });
        if (c.children) walk(c.children);
      }
    };
    walk(screen.components);
    return out;
  }, [screen]);
  const preview = useMemo(() => previewGraph(graph, screen), [graph, screen]);

  if (!screen) return null;

  const legacy = legacyHandlerCount(screen);
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const hasCustomCode = typeof screen.code === "string" && screen.code.trim() !== "";

  const fit = () => {
    if (graph.nodes.length === 0) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of graph.nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + NODE_W);
      maxY = Math.max(maxY, n.y + 220);
    }
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    const nextZoom = Math.max(0.35, Math.min(1.25, Math.min((rect.width - 48) / w, (rect.height - 48) / h)));
    setZoom(nextZoom);
    setPan({ x: 24 - minX * nextZoom, y: 24 - minY * nextZoom });
  };

  const categories = CATEGORY_ORDER;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas" data-logic-graph>
      {/* Toolbar */}
      <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-1.5">
        <div className="flex items-center gap-2">
          <Share2 size={15} className="text-accent" aria-hidden="true" />
          <p className="text-[13px] font-medium text-ink">Logic Graph</p>
          <span className="text-[12px] text-fog">
            {screen.name} · {graph.nodes.length} node{graph.nodes.length === 1 ? "" : "s"} · {graph.edges.length} wire
            {graph.edges.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="flex items-center gap-1" role="toolbar" aria-label="Logic Graph controls">
          <button type="button" className="ik-mb-icon" aria-label="Undo" title="Undo" disabled={past.length === 0} onClick={undo}>
            <Undo2 size={15} />
          </button>
          <button type="button" className="ik-mb-icon" aria-label="Redo" title="Redo" disabled={future.length === 0} onClick={redo}>
            <Redo2 size={15} />
          </button>
          <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />
          <button
            type="button"
            className="ik-mb-icon"
            aria-label="Zoom out"
            title="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.35, Math.round((z - 0.1) * 100) / 100))}
          >
            <ZoomOut size={15} />
          </button>
          <span className="w-9 text-center text-[11px] text-fog" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="ik-mb-icon"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.1) * 100) / 100))}
          >
            <ZoomIn size={15} />
          </button>
          <button type="button" className="ik-mb-icon" aria-label="Fit graph" title="Fit graph to view" onClick={fit}>
            <Maximize size={15} />
          </button>
          <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />
          <button
            type="button"
            className="ik-mb-icon"
            aria-label="Open Preview"
            title="Run the real runtime in Preview"
            onClick={() => setMode("preview")}
          >
            <span className="text-[11px] font-medium">Preview</span>
          </button>
        </div>
      </div>

      {/* Mobile palette toggle: desktop keeps the rail always visible. */}
      <button
        type="button"
        className="lg:hidden absolute left-2 top-2 z-30 rounded-md border border-line bg-panel px-2 py-1 text-[11px] font-medium text-ink shadow-sm"
        onClick={() => setPaletteOpen((v) => !v)}
        aria-expanded={paletteOpen}
        aria-label="Toggle node palette"
      >
        {paletteOpen ? "Hide palette" : "Show palette"}
      </button>
      <div className="flex min-h-0 min-w-0 flex-1 max-lg:flex-col">
        {/* Palette */}
        {paletteOpen ? (
        <aside className="flex w-44 shrink-0 flex-col gap-2 overflow-y-auto border-r border-line bg-panel p-2 max-lg:absolute max-lg:left-2 max-lg:top-10 max-lg:z-30 max-lg:max-h-[60vh] max-lg:w-64 max-lg:rounded-md max-lg:shadow-lg max-lg:border max-lg:max-w-[calc(100vw-1rem)]">
          {categories.map((category) => {
            const types = LOGIC_NODE_ORDER.filter((t) => LOGIC_NODE_DEFS[t].category === category);
            return (
              <div key={category} className="flex flex-col gap-1 max-lg:min-w-28">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-fog">{CATEGORY_LABELS[category]}</p>
                {types.map((type) => (
                  <button
                    key={type}
                    type="button"
                    className="flex items-center gap-1 rounded-md border border-line bg-canvas px-2 py-1 text-left text-[11.5px] text-ink hover:border-accent/60 hover:text-accent"
                    title={`Add ${LOGIC_NODE_DEFS[type].label} node`}
                    data-add-node={type}
                    onClick={() => addNodeAt(type)}
                  >
                    <Plus size={11} aria-hidden="true" />
                    {LOGIC_NODE_DEFS[type].label}
                  </button>
                ))}
              </div>
            );
          })}
        </aside>
        ) : null}

        {/* Board */}
        <div
          ref={boardRef}
          className={`relative min-h-[320px] min-w-0 flex-1 touch-none overflow-hidden bg-[radial-gradient(circle,#2a2a2a_1px,transparent_1px)] [background-size:20px_20px] ${panning ? "cursor-grabbing" : "cursor-grab"}`}
          onPointerMove={onBoardPointerMove}
          onPointerUp={onBoardPointerUp}
          onPointerCancel={() => setPanning(null)}
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) {
              setPendingWire(null);
              setPanning({ startX: event.clientX, startY: event.clientY, panX: pan.x, panY: pan.y });
            }
          }}
        >
          {/* Overlay message: it must never change the board layout, or a
              wire drag started while it clears would shift every node and
              drop the wire on the wrong port. */}
          {message ? (
            <div
              role="alert"
              className="absolute left-1/2 top-2 z-20 flex max-w-[92%] -translate-x-1/2 items-center gap-2 rounded-md border border-red-500/40 bg-panel px-3 py-1 text-[12px] text-red-500 shadow-md"
            >
              <span>{message}</span>
              <button type="button" aria-label="Dismiss message" onClick={() => setMessage(null)}>
                <X size={13} />
              </button>
            </div>
          ) : null}
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden="true">
              {graph.edges.map((edge) => {
                const from = nodeById.get(edge.from.nodeId);
                const to = nodeById.get(edge.to.nodeId);
                if (!from || !to) return null;
                const x1 = from.x + NODE_W;
                const y1 = from.y + portTop(from, edge.from.portId);
                const x2 = to.x;
                const y2 = to.y + portTop(to, edge.to.portId);
                const bend = Math.max(40, Math.abs(x2 - x1) / 2);
                const d = `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
                const color = portDefColor(from.type, edge.from.portId);
                return (
                  <g key={edge.id}>
                    <path d={d} fill="none" stroke={color} strokeWidth={2} />
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      className="pointer-events-auto cursor-pointer"
                      data-edge-id={edge.id}
                      onClick={() => {
                        applyGraph(disconnectEdge(graph, edge.id));
                        setMessage("Wire removed.");
                      }}
                    >
                      <title>Click to remove wire</title>
                    </path>
                  </g>
                );
              })}
              {pendingWire
                ? (() => {
                    const from = nodeById.get(pendingWire.from.nodeId);
                    if (!from) return null;
                    const x1 = from.x + NODE_W;
                    const y1 = from.y + portTop(from, pendingWire.from.portId);
                    const bend = Math.max(40, Math.abs(pendingWire.x - x1) / 2);
                    return (
                      <path
                        d={`M ${x1} ${y1} C ${x1 + bend} ${y1}, ${pendingWire.x - bend} ${pendingWire.y}, ${pendingWire.x} ${pendingWire.y}`}
                        fill="none"
                        stroke="#8b7bff"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                      />
                    );
                  })()
                : null}
            </svg>

            {graph.nodes.map((node) => {
              const def = LOGIC_NODE_DEFS[node.type];
              return (
                <div
                  key={node.id}
                  data-node-id={node.id}
                  data-node-type={node.type}
                  className="absolute select-none rounded-lg border border-line bg-panel shadow-md"
                  style={{ left: node.x, top: node.y, width: NODE_W }}
                  onPointerDown={(event) => {
                    const target = event.target as HTMLElement;
                    if (target.closest("input, select, button, [data-port-out], [data-port-in]")) return;
                    event.stopPropagation();
                    const p = toGraphPoint(event.clientX, event.clientY);
                    setDragging({ nodeId: node.id, dx: p.x - node.x, dy: p.y - node.y });
                  }}
                >
                  <div
                    className={`lg-head-${def.category} flex cursor-grab items-center justify-between rounded-t-lg px-2 py-1 text-[11.5px] font-semibold`}
                  >
                    <span>{def.label}</span>
                    <button
                      type="button"
                      className="rounded p-0.5 opacity-60 hover:bg-red-500/20 hover:text-red-400 hover:opacity-100"
                      aria-label={`Delete ${def.label} node`}
                      title="Delete node"
                      onClick={() => removeSelectedNode(node.id)}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>

                  <div className="relative pb-2">
                    {def.inputs.map((port, index) => {
                      const top = PORT_BASE + index * PORT_STEP;
                      return (
                        <div key={port.id} className="absolute left-0 flex items-center" style={{ top: top - 8 }}>
                          <button
                            type="button"
                            data-node-id={node.id}
                            data-port-in={port.id}
                            aria-label={`${port.label} input (${port.type})`}
                            title={`${port.label}: ${port.type}`}
                            className="ml-[-6px] h-3 w-3 rounded-full border-2 border-panel"
                            style={{ background: portColor(port.type) }}
                          />
                          <span className="ml-1 text-[10px] text-fog">{port.label}</span>
                        </div>
                      );
                    })}
                    {def.outputs.map((port, index) => {
                      const top = PORT_BASE + index * PORT_STEP;
                      return (
                        <button
                          key={port.id}
                          type="button"
                          data-node-id={node.id}
                          data-port-out={port.id}
                          aria-label={`${port.label} output (${port.type})`}
                          title={`${port.label}: ${port.type} — drag to an input`}
                          className="absolute right-[-6px] h-3 w-3 cursor-crosshair rounded-full border-2 border-panel"
                          style={{ top: top - 6, background: portColor(port.type) }}
                          onPointerDown={(event) => {
                            event.stopPropagation();
                            event.preventDefault();
                            const p = toGraphPoint(event.clientX, event.clientY);
                            setPendingWire({ from: { nodeId: node.id, portId: port.id }, x: p.x, y: p.y });
                            setMessage(null);
                          }}
                        />
                      );
                    })}

                    <div style={{ height: Math.max(def.inputs.length, def.outputs.length) * PORT_STEP + 8 }} />

                    {node.type === "set-velocity" || node.type === "set-velocity-if" ? (
                      <p className="px-2 text-[10px] text-fog">Connect sprite, vx, vy.</p>
                    ) : null}

                    {def.fields?.map((field) => (
                      <label key={field.key} className="mt-1 flex flex-col gap-0.5 px-2 text-[10px] text-fog">
                        {field.label}
                        {field.kind === "variable" && variables.length > 0 ? (
                          <select
                            className="rounded border border-line bg-canvas px-1 py-0.5 text-[11px] text-ink"
                            value={node.fields?.[field.key] ?? ""}
                            onChange={(e) => applyGraph(setNodeField(graph, node.id, field.key, e.target.value))}
                          >
                            <option value="">— pick —</option>
                            {variables.map((name) => (
                              <option key={name} value={name}>
                                {name}
                              </option>
                            ))}
                          </select>
                        ) : node.type === "sprite" && field.key === "componentId" && sprites.length > 0 ? (
                          <select
                            className="rounded border border-line bg-canvas px-1 py-0.5 text-[11px] text-ink"
                            value={node.fields?.[field.key] ?? ""}
                            onChange={(e) => applyGraph(setNodeField(graph, node.id, field.key, e.target.value))}
                          >
                            <option value="">{defaultSpriteId(screen) || "— default —"}</option>
                            {sprites.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            className="rounded border border-line bg-canvas px-1 py-0.5 text-[11px] text-ink"
                            type={field.kind === "number" ? "number" : "text"}
                            value={node.fields?.[field.key] ?? ""}
                            onChange={(e) => setGraph((g) => setNodeField(g, node.id, field.key, e.target.value))}
                            onBlur={() => commitGraph(graph)}
                          />
                        )}
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {graph.nodes.length === 0 ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center">
              <div className="max-w-sm rounded-xl border border-dashed border-line bg-panel/80 p-4">
                <p className="text-[13px] font-medium text-ink">Start with an event node</p>
                <p className="mt-1 text-[12px] text-fog">
                  Add <b>When Start</b> to set a Speed variable, then <b>When → pressed</b> → <b>Set velocity</b> →
                  <b> Multiply</b> (Speed × 1). Use the palette on the left.
                </p>
              </div>
            </div>
          ) : null}
        </div>

        {/* Preview + help */}
        <aside className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto border-l border-line bg-panel p-3 max-lg:w-full max-lg:max-h-40 max-lg:border-l-0 max-lg:border-t">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-fog">Live preview (static)</p>
            {preview.length === 0 ? (
              <p className="mt-1 text-[12px] text-fog">Add an event node to see expected actions.</p>
            ) : (
              <ul className="mt-1 flex flex-col gap-1.5">
                {preview.map((line, index) => (
                  <li key={`${line.event}-${index}`} className="rounded-md border border-line bg-canvas p-2 text-[11.5px]">
                    <p className="font-medium text-ink">{line.event}</p>
                    {line.outputs.length === 0 ? (
                      <p className="text-fog">No actions wired.</p>
                    ) : (
                      line.outputs.map((out, i) => (
                        <p key={i} className="lg-out">
                          {out}
                        </p>
                      ))
                    )}
                    {line.conditions.map((c, i) => (
                      <p key={`c-${i}`} className="lg-cond">
                        {c}
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[11px] text-fog">
              Values use default variables (0) until changed by a Set variable node. Press <b>Preview</b> to run the real
              runtime.
            </p>
          </div>

          <div className="rounded-md border border-line bg-canvas p-2 text-[11px] text-fog">
            <p className="font-medium text-ink">How to use</p>
            <ul className="mt-1 list-disc pl-4">
              <li>Click a node in the palette to add it.</li>
              <li>Drag a node header to move it.</li>
              <li>Drag empty space to pan; Fit shows all nodes.</li>
              <li>Drag from a right dot (output) to a left dot (input) to wire.</li>
              <li>Click a wire to remove it.</li>
              <li>Ports are typed: number, text, true/false, sprite, flow.</li>
            </ul>
          </div>

          {legacy > 0 ? (
            <p className="rounded-md border border-line bg-canvas p-2 text-[11px] text-fog">
              {legacy} legacy Blocks handler{legacy === 1 ? "" : "s"} kept untouched. Edit them in Blocks mode.
            </p>
          ) : null}
          {hasCustomCode ? (
            <p className="rounded-md border border-line bg-canvas p-2 text-[11px] text-fog">
              Custom code on this screen is preserved unchanged.
            </p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function portColor(type: string): string {
  switch (type) {
    case "flow":
      return "#a3a3a3";
    case "number":
      return "#38bdf8";
    case "text":
      return "#f472b6";
    case "boolean":
      return "#fbbf24";
    case "sprite":
      return "#34d399";
    default:
      return "#c084fc";
  }
}

function portDefColor(nodeType: LogicNodeType, portId: string): string {
  const def = LOGIC_NODE_DEFS[nodeType];
  const port = def.outputs.find((p) => p.id === portId) ?? def.inputs.find((p) => p.id === portId);
  return portColor(port?.type ?? "flow");
}

// Re-export helper so tests can validate without importing the component.
export { canConnectPorts };
