import { describe, expect, it } from "vitest";
import type { ProjectModel, ProjectModelBlock, ProjectModelHandler } from "@/types/project";
import { createRuntime } from "@/lib/project-model/runtime";
import {
  LOGIC_GRAPH_HANDLER_PREFIX,
  addNode,
  applyGraphToModel,
  canConnectPorts,
  connectPorts,
  disconnectEdge,
  graphToLogic,
  isLogicGraphHandlerId,
  legacyHandlerCount,
  logicToGraph,
  moveNode,
  previewGraph,
  removeNode,
  setNodeField,
  type LogicGraph,
  type LogicNodeType,
} from "@/lib/project-model/logic-graph";

function baseModel(extra?: Partial<ProjectModel["screens"][number]>): ProjectModel {
  return {
    schemaVersion: 1,
    revision: 1,
    type: "app",
    settings: { theme: "light" },
    screens: [
      {
        id: "screen-game",
        name: "Game",
        components: [
          { id: "player-1", type: "player", props: { name: "Player", x: 20, y: 100, width: 36, height: 36 } },
          { id: "coin-1", type: "coin", props: { name: "Coin", x: 200, y: 100 } },
        ],
        ...extra,
      },
    ],
    navigation: { startScreenId: "screen-game" },
    variables: [{ id: "v1", name: "Speed", type: "number" }],
    assets: [],
  };
}

function add(
  graph: LogicGraph,
  type: LogicNodeType,
  id: string,
  x = 0,
  y = 0,
  fields?: Record<string, string>,
): LogicGraph {
  const result = addNode(graph, type, x, y, id);
  let next = result.graph;
  for (const [key, value] of Object.entries(fields ?? {})) next = setNodeField(next, id, key, value);
  return next;
}

function link(graph: LogicGraph, fromNodeId: string, fromPortId: string, toNodeId: string, toPortId: string): LogicGraph {
  const result = connectPorts(graph, { nodeId: fromNodeId, portId: fromPortId }, { nodeId: toNodeId, portId: toPortId });
  if (!result.ok) throw new Error(`link failed: ${result.error}`);
  return result.graph;
}

/** Event start → set Speed = 200; right arrow → Player velocity (Speed × 1, 0). */
function speedGraph(): LogicGraph {
  let g: LogicGraph = { nodes: [], edges: [] };
  g = add(g, "event-start", "e-start", 40, 40);
  g = add(g, "set-variable", "sv-speed", 300, 40, { name: "Speed" });
  g = add(g, "variable", "var-speed-a", 560, 20, { name: "Speed" });
  g = add(g, "number", "num-200", 560, 120, { value: "200" });
  g = link(g, "e-start", "out", "sv-speed", "flow");
  g = link(g, "var-speed-a", "name", "sv-speed", "variable");
  g = link(g, "num-200", "out", "sv-speed", "value");

  g = add(g, "event-key-right", "e-right", 40, 320);
  g = add(g, "set-velocity", "vel", 300, 320);
  g = add(g, "sprite", "spr", 560, 260, { componentId: "player-1" });
  g = add(g, "multiply", "mul", 620, 340);
  g = add(g, "variable", "var-speed-b", 820, 300, { name: "Speed" });
  g = add(g, "number", "num-1", 820, 400, { value: "1" });
  g = add(g, "number", "num-0", 860, 480, { value: "0" });
  g = link(g, "e-right", "out", "vel", "flow");
  g = link(g, "spr", "out", "vel", "sprite");
  g = link(g, "mul", "out", "vel", "vx");
  g = link(g, "var-speed-b", "out", "mul", "a");
  g = link(g, "num-1", "out", "mul", "b");
  g = link(g, "num-0", "out", "vel", "vy");
  return g;
}

describe("Logic Graph — ports and connections", () => {
  it("accepts a valid typed wire and rejects a type mismatch", () => {
    let g: LogicGraph = { nodes: [], edges: [] };
    g = add(g, "event-key-right", "e", 0, 0);
    g = add(g, "set-velocity", "v", 300, 0);
    g = add(g, "number", "n", 0, 200, { value: "120" });
    g = add(g, "sprite", "s", 0, 300, { componentId: "player-1" });
    expect(canConnectPorts(g, { nodeId: "e", portId: "out" }, { nodeId: "v", portId: "flow" })).toEqual({ ok: true });
    expect(canConnectPorts(g, { nodeId: "n", portId: "out" }, { nodeId: "v", portId: "vx" })).toEqual({ ok: true });
    const mismatch = canConnectPorts(g, { nodeId: "n", portId: "out" }, { nodeId: "v", portId: "sprite" });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.error).toMatch(/Type mismatch/);
    const flowToNumber = canConnectPorts(g, { nodeId: "e", portId: "out" }, { nodeId: "v", portId: "vx" });
    expect(flowToNumber.ok).toBe(false);
  });

  it("rejects wrong direction, self-links and cycles", () => {
    let g: LogicGraph = { nodes: [], edges: [] };
    g = add(g, "multiply", "m1", 0, 0);
    g = add(g, "add", "m2", 300, 0);
    expect(canConnectPorts(g, { nodeId: "m1", portId: "a" }, { nodeId: "m2", portId: "a" }).ok).toBe(false);
    expect(canConnectPorts(g, { nodeId: "m1", portId: "out" }, { nodeId: "m1", portId: "a" }).ok).toBe(false);
    g = link(g, "m1", "out", "m2", "a");
    const cycle = canConnectPorts(g, { nodeId: "m2", portId: "out" }, { nodeId: "m1", portId: "a" });
    expect(cycle.ok).toBe(false);
    if (!cycle.ok) expect(cycle.error).toMatch(/loop/);
  });

  it("replaces an existing wire on an occupied input port", () => {
    let g: LogicGraph = { nodes: [], edges: [] };
    g = add(g, "set-velocity", "v", 0, 0);
    g = add(g, "number", "n1", 0, 100, { value: "1" });
    g = add(g, "number", "n2", 0, 200, { value: "2" });
    g = link(g, "n1", "out", "v", "vx");
    g = link(g, "n2", "out", "v", "vx");
    expect(g.edges.filter((e) => e.to.nodeId === "v" && e.to.portId === "vx")).toHaveLength(1);
    expect(g.edges[0]!.from.nodeId).toBe("n2");
    g = disconnectEdge(g, g.edges[0]!.id);
    expect(g.edges).toHaveLength(0);
    g = removeNode(g, "v");
    expect(g.nodes.map((n) => n.id)).not.toContain("v");
  });

  it("keeps one wire per output port", () => {
    let g: LogicGraph = { nodes: [], edges: [] };
    g = add(g, "number", "n", 0, 0, { value: "3" });
    g = add(g, "multiply", "m", 200, 0);
    g = add(g, "add", "a", 200, 200);
    g = link(g, "n", "out", "m", "a");
    g = link(g, "n", "out", "a", "a");
    expect(g.edges.filter((e) => e.from.nodeId === "n")).toHaveLength(1);
  });
});

describe("Logic Graph — lowering, runtime vertical slice and persistence", () => {
  it("runs the real runtime: Start sets Speed=200, right arrow sets Player velocity vx=200", () => {
    const model = baseModel();
    const graph = speedGraph();
    const next = applyGraphToModel(model, "screen-game", graph);
    const logic = next.screens[0]!.logic!;
    expect(logic.handlers.every((h) => isLogicGraphHandlerId(h.id))).toBe(true);
    expect(logic.handlers.map((h) => h.event)).toEqual(["initialize", "action-pressed-move-right"]);

    const runtime = createRuntime(next, "screen-game", { onMessage: () => undefined, onNavigate: () => undefined });
    expect(runtime.getComponentVelocity("player-1")).toBeNull();
    expect(runtime.dispatchActionPressed("move-right")).toBe(1);
    expect(runtime.getComponentVelocity("player-1")).toEqual({ vx: 200, vy: 0 });
    runtime.dispose();
  });

  it("set-velocity-if applies velocity only when the condition is true", () => {
    let g: LogicGraph = { nodes: [], edges: [] };
    g = add(g, "event-start", "e-start");
    g = add(g, "set-variable", "sv", 0, 0, { name: "Speed" });
    g = add(g, "number", "num", 0, 0, { value: "0" });
    g = link(g, "e-start", "out", "sv", "flow");
    g = link(g, "num", "out", "sv", "value");

    g = add(g, "event-key-left", "e-left", 0, 200);
    g = add(g, "set-velocity-if", "vif", 200, 200);
    g = add(g, "greater-than", "gt", 400, 100);
    g = add(g, "variable", "var", 400, 300, { name: "Speed" });
    g = add(g, "number", "zero", 400, 400, { value: "0" });
    g = add(g, "number", "neg", 400, 500, { value: "-150" });
    g = add(g, "number", "vy0", 400, 600, { value: "0" });
    g = add(g, "sprite", "spr", 400, 700, { componentId: "player-1" });
    g = link(g, "e-left", "out", "vif", "flow");
    g = link(g, "gt", "out", "vif", "condition");
    g = link(g, "var", "out", "gt", "a");
    g = link(g, "zero", "out", "gt", "b");
    g = link(g, "spr", "out", "vif", "sprite");
    g = link(g, "neg", "out", "vif", "vx");
    g = link(g, "vy0", "out", "vif", "vy");

    const next = applyGraphToModel(baseModel(), "screen-game", g);
    const runtime = createRuntime(next, "screen-game", { onMessage: () => undefined, onNavigate: () => undefined });
    expect(runtime.dispatchActionPressed("move-left")).toBe(1);
    // Speed is 0 after Start → condition 0 > 0 is false → no velocity.
    expect(runtime.getComponentVelocity("player-1")).toBeNull();
    runtime.dispose();
  });

  it("round-trips through Project IR JSON and restores saved node positions", () => {
    let graph = speedGraph();
    graph = moveNode(graph, "vel", 333, 444);
    graph = moveNode(graph, "mul", 555, 222);
    const applied = applyGraphToModel(baseModel(), "screen-game", graph);
    const saved = JSON.parse(JSON.stringify(applied)) as ProjectModel;
    const logic = saved.screens[0]!.logic!;
    expect(logic.positions?.[`${LOGIC_GRAPH_HANDLER_PREFIX}vel`]).toEqual({ x: 333, y: 444 });
    expect(logic.positions?.[`${LOGIC_GRAPH_HANDLER_PREFIX}mul`]).toEqual({ x: 555, y: 222 });

    const lifted = logicToGraph(saved.screens[0]!);
    expect(lifted.nodes).toHaveLength(graph.nodes.length);
    expect(lifted.edges).toHaveLength(graph.edges.length);
    const vel = lifted.nodes.find((n) => n.id === "vel")!;
    expect({ x: vel.x, y: vel.y }).toEqual({ x: 333, y: 444 });
    const mul = lifted.nodes.find((n) => n.id === "mul")!;
    expect({ x: mul.x, y: mul.y }).toEqual({ x: 555, y: 222 });
    expect(lifted.nodes.find((n) => n.id === "num-200")?.fields?.value).toBe("200");
    expect(lifted.nodes.find((n) => n.type === "sprite")?.fields?.componentId).toBe("player-1");

    // Re-applying the lifted graph produces the same handler behavior.
    const again = applyGraphToModel(saved, "screen-game", lifted);
    const runtime = createRuntime(again, "screen-game", { onMessage: () => undefined, onNavigate: () => undefined });
    runtime.dispatchActionPressed("move-right");
    expect(runtime.getComponentVelocity("player-1")).toEqual({ vx: 200, vy: 0 });
    runtime.dispose();
  });

  it("preserves legacy Blocks handlers, parked runs and custom code", () => {
    const legacy: ProjectModelHandler = {
      id: "h-legacy",
      componentId: null,
      event: "initialize",
      body: [{ id: "b1", kind: "statement", type: "show-message", slots: { message: { id: "b2", kind: "expression", type: "text", inputs: { value: "hi" } } } }],
    };
    const parked: ProjectModelBlock[][] = [[{ id: "p1", kind: "statement", type: "stop-sound" }]];
    const model = baseModel({
      code: "// keep me",
      logic: { handlers: [legacy], parked, positions: { "h-legacy": { x: 10, y: 20 }, [`${LOGIC_GRAPH_HANDLER_PREFIX}old`]: { x: 1, y: 2 } } },
    });
    const applied = applyGraphToModel(model, "screen-game", speedGraph());
    const screen = applied.screens[0]!;
    expect(screen.code).toBe("// keep me");
    expect(screen.logic?.parked).toEqual(parked);
    expect(screen.logic?.handlers.find((h) => h.id === "h-legacy")).toEqual(legacy);
    expect(screen.logic?.positions?.["h-legacy"]).toEqual({ x: 10, y: 20 });
    expect(screen.logic?.positions?.[`${LOGIC_GRAPH_HANDLER_PREFIX}old`]).toBeUndefined();
    expect(legacyHandlerCount(screen)).toBe(1);
    expect(logicToGraph(screen).nodes.some((n) => n.type === "event-start")).toBe(true);
    // Lift never touches legacy handlers.
    expect(graphToLogic(speedGraph(), screen)?.handlers.every((h) => isLogicGraphHandlerId(h.id))).toBe(true);
  });

  it("previews the expected velocity without running the runtime", () => {
    const graph = speedGraph();
    const lines = previewGraph(graph, baseModel().screens[0]);
    const start = lines.find((l) => l.event.startsWith("When Start"));
    expect(start?.outputs?.[0]).toContain("Speed = 200");
    const right = lines.find((l) => l.event.includes("→"));
    expect(right?.outputs?.[0]).toContain("vx 200");
    expect(right?.outputs?.[0]).toContain("vy 0");
  });
});
