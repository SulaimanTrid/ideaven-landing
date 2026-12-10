import { describe, it, expect } from "vitest";
import {
  buildProjectGraph,
  getComponentReferences,
  getVariableReferences,
  getHandlerBlocks,
  getScreenComponents,
  getComponentById,
  getBlockById,
  getHandlerById,
  getVariableById,
  getScreenById,
  findBlocksReferencingComponentProperty,
  findBlocksUsingVariable,
  getAffectedHandlersOnComponentDelete,
  validateGraph,
  ProjectGraph,
  GraphNode,
  GraphEdge,
} from "@/lib/project-model/graph/project-graph";
import type { ProjectModel, ProjectModelScreen, ProjectModelComponent, ProjectModelBlock, ProjectModelLogic, ProjectModelHandler, ProjectModelVariable } from "@/types/project";

function createTestModel(): ProjectModel {
  return {
    schemaVersion: 1,
    revision: 1,
    type: "app",
    settings: { theme: "light" },
    screens: [
      {
        id: "screen-home",
        name: "Home",
        components: [
          {
            id: "comp-text-1",
            type: "text",
            props: { text: "Hello" },
            children: [
              { id: "comp-text-2", type: "text", props: { text: "World" } }
            ]
          },
          { id: "comp-btn-1", type: "button", props: { label: "Click" } }
        ],
        logic: {
          handlers: [
            {
              id: "handler-1",
              componentId: "comp-btn-1",
              event: "click",
              body: [
                {
                  id: "block-1",
                  kind: "statement",
                  type: "set-property",
                  inputs: { componentId: "comp-text-1", property: "text" },
                  slots: { value: { id: "block-2", kind: "expression", type: "text", inputs: { value: "Clicked!" } } }
                },
                {
                  id: "block-3",
                  kind: "statement",
                  type: "navigate",
                  inputs: { screenId: "screen-other" }
                }
              ]
            }
          ],
          parked: []
        }
      },
      {
        id: "screen-other",
        name: "Other",
        components: []
      }
    ],
    navigation: { startScreenId: "screen-home" },
    variables: [
      { id: "var-1", name: "score", type: "number" },
      { id: "var-2", name: "playerName", type: "text" }
    ],
    assets: [
      { id: "asset-1", kind: "image", name: "logo.png" }
    ]
  };
}

describe("Project Graph - Construction", () => {
  const model = createTestModel();
  const graph = buildProjectGraph(model);

  it("creates nodes for all screens", () => {
    const screenNode = getScreenById(graph, "screen-home");
    expect(screenNode).toBeDefined();
    expect(screenNode?.data.screenId).toBe("screen-home");
    expect(screenNode?.data.name).toBe("Home");
  });

  it("creates nodes for all components", () => {
    const compNode = getComponentById(graph, "comp-text-1");
    expect(compNode).toBeDefined();
    expect(compNode?.data.componentId).toBe("comp-text-1");
    expect(compNode?.data.type).toBe("text");
  });

  it("creates nodes for nested components", () => {
    const compNode = getComponentById(graph, "comp-text-2");
    expect(compNode).toBeDefined();
    expect(compNode?.data.componentId).toBe("comp-text-2");
  });

  it("creates nodes for all variables", () => {
    const varNode = getVariableById(graph, "var-1");
    expect(varNode).toBeDefined();
    expect(varNode?.data.variableId).toBe("var-1");
    expect(varNode?.data.name).toBe("score");
  });

  it("creates nodes for all handlers", () => {
    const handlerNode = getHandlerById(graph, "handler-1");
    expect(handlerNode).toBeDefined();
    expect(handlerNode?.data.handlerId).toBe("handler-1");
    expect(handlerNode?.data.event).toBe("click");
  });

  it("creates nodes for all blocks", () => {
    const blockNode = getBlockById(graph, "block-1");
    expect(blockNode).toBeDefined();
    expect(blockNode?.data.blockId).toBe("block-1");
    expect(blockNode?.data.type).toBe("set-property");
  });

  it("creates edges for component hierarchy", () => {
    const edges = graph.edges.get("component:comp-text-2") ?? [];
    const containsEdges = edges.filter(e => e.type === "contains" && e.to === "component:comp-text-1");
    expect(containsEdges.length).toBe(1);
  });

  it("creates edges for handler to screen", () => {
    const edges = graph.edges.get("handler:handler-1") ?? [];
    const handlesEdges = edges.filter(e => e.type === "handles" && e.to === "screen:screen-home");
    expect(handlesEdges.length).toBe(1);
  });

  it("creates edges for handler to component", () => {
    const edges = graph.edges.get("handler:handler-1") ?? [];
    const handlesEdges = edges.filter(e => e.type === "handles" && e.to === "component:comp-btn-1");
    expect(handlesEdges.length).toBe(1);
  });

  it("creates edges for block containment", () => {
    const edges = graph.edges.get("block:block-1") ?? [];
    const containsEdges = edges.filter(e => e.type === "contains" && e.to === "handler:handler-1");
    expect(containsEdges.length).toBe(1);
  });

  it("creates edges for component references in blocks", () => {
    const edges = graph.edges.get("block:block-1") ?? [];
    const refEdges = edges.filter(e => e.type === "references" && e.to === "component:comp-text-1");
    expect(refEdges.length).toBe(1);
  });

  it("creates edges for navigation", () => {
    const edges = graph.edges.get("project:root") ?? [];
    const navEdges = edges.filter(e => e.type === "navigates");
    expect(navEdges.length).toBe(1);
    expect(navEdges[0]!.to).toBe("screen:screen-home");
  });
});

describe("Project Graph - Query Functions", () => {
  const model = createTestModel();
  const graph = buildProjectGraph(model);

  it("getComponentReferences returns blocks referencing a component", () => {
    const refs = getComponentReferences(graph, "comp-text-1");
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.some(r => r.data.blockId === "block-1")).toBe(true);
  });

  it("getVariableReferences returns blocks using a variable", () => {
    const varRefs = getVariableReferences(graph, "var-1");
    expect(varRefs).toEqual([]); // No blocks currently use var-1
  });

  it("getHandlerBlocks returns blocks in a handler", () => {
    const handlerBlocks = getHandlerBlocks(graph, "handler-1");
    expect(handlerBlocks.length).toBe(2);
    expect(handlerBlocks.map(b => b.data.blockId)).toEqual(["block-1", "block-3"]);
  });

  it("getScreenComponents returns components on a screen", () => {
    const screenComps = getScreenComponents(graph, "screen-home");
    expect(screenComps.length).toBe(2);
    expect(screenComps.map(c => c.data.componentId)).toEqual(["comp-text-1", "comp-btn-1"]);
  });

  it("getComponentById returns component node", () => {
    const node = getComponentById(graph, "comp-text-1");
    expect(node).toBeDefined();
    expect(node?.data.componentId).toBe("comp-text-1");
  });

  it("getBlockById returns block node", () => {
    const node = getBlockById(graph, "block-1");
    expect(node).toBeDefined();
    expect(node?.data.blockId).toBe("block-1");
  });

  it("getHandlerById returns handler node", () => {
    const node = getHandlerById(graph, "handler-1");
    expect(node).toBeDefined();
    expect(node?.data.handlerId).toBe("handler-1");
  });

  it("getVariableById returns variable node", () => {
    const node = getVariableById(graph, "var-1");
    expect(node).toBeDefined();
    expect(node?.data.variableId).toBe("var-1");
  });

  it("getScreenById returns screen node", () => {
    const node = getScreenById(graph, "screen-home");
    expect(node).toBeDefined();
    expect(node?.data.screenId).toBe("screen-home");
  });

  it("findBlocksReferencingComponentProperty finds specific property references", () => {
    const refs = findBlocksReferencingComponentProperty(graph, "comp-text-1", "text");
    expect(refs.length).toBeGreaterThan(0);
  });

  it("findBlocksUsingVariable finds blocks using a variable", () => {
    const baseModel = createTestModel();
    const modelWithVar: ProjectModel = {
      ...baseModel,
      screens: [
        { id: baseModel.screens[0]!.id, name: baseModel.screens[0]!.name, components: baseModel.screens[0]!.components, logic: {
          handlers: [{
            id: "h1",
            componentId: "comp-btn-1",
            event: "click",
            body: [{
              id: "b1",
              kind: "statement",
              type: "set-variable",
              inputs: { name: "score" }
            }]
          }]
        }},
        baseModel.screens[1]!
      ]
    };
    const graphWithVar = buildProjectGraph(modelWithVar);
    const varRefs = findBlocksUsingVariable(graphWithVar, "var-1");
    expect(varRefs.length).toBe(1);
    expect(varRefs[0]!.data.blockId).toBe("b1");
  });

  it("getAffectedHandlersOnComponentDelete finds affected handlers", () => {
    const affected = getAffectedHandlersOnComponentDelete(graph, "comp-btn-1");
    expect(affected.length).toBe(1);
    expect(affected[0]!.data.handlerId).toBe("handler-1");
  });
});

describe("Project Graph - Validation", () => {
  it("detects dangling component references", () => {
    const baseModel = createTestModel();
    const modelWithDangling: ProjectModel = {
      ...baseModel,
      screens: [
        { id: baseModel.screens[0]!.id, name: baseModel.screens[0]!.name, components: baseModel.screens[0]!.components, logic: {
          handlers: [{
            id: "h1",
            componentId: "comp-btn-1",
            event: "click",
            body: [{
              id: "b1",
              kind: "statement",
              type: "set-property",
              inputs: { componentId: "nonexistent", property: "text" }
            }]
          }]
        }},
        baseModel.screens[1]!
      ]
    };
    const graph = buildProjectGraph(modelWithDangling);
    const issues = validateGraph(graph);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.some(i => i.message.includes("nonexistent"))).toBe(true);
  });

  it("detects dangling variable references", () => {
    const baseModel = createTestModel();
    const modelWithDanglingVar: ProjectModel = {
      ...baseModel,
      variables: [],
      screens: [
        { id: baseModel.screens[0]!.id, name: baseModel.screens[0]!.name, components: baseModel.screens[0]!.components, logic: {
          handlers: [{
            id: "h1",
            componentId: "comp-btn-1",
            event: "click",
            body: [{
              id: "b1",
              kind: "statement",
              type: "set-variable",
              inputs: { name: "deletedVar" }
            }]
          }]
        }},
        baseModel.screens[1]!
      ]
    };
    const graph = buildProjectGraph(modelWithDanglingVar);
    const issues = validateGraph(graph);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.some(i => i.message.includes("deletedVar"))).toBe(true);
  });

  it("detects handlers without bodies", () => {
    const baseModel = createTestModel();
    const modelWithEmptyHandler: ProjectModel = {
      ...baseModel,
      screens: [
        { id: baseModel.screens[0]!.id, name: baseModel.screens[0]!.name, components: baseModel.screens[0]!.components, logic: {
          handlers: [{
            id: "empty-handler",
            componentId: null,
            event: "start",
            body: []
          }]
        }},
        baseModel.screens[1]!
      ]
    };
    const graph = buildProjectGraph(modelWithEmptyHandler);
    const issues = validateGraph(graph);
    expect(issues.some(i => i.message.includes("empty-handler") && i.message.includes("no blocks"))).toBe(true);
  });

  it("returns empty issues for valid graph", () => {
    const model = createTestModel();
    const graph = buildProjectGraph(model);
    const issues = validateGraph(graph);
    expect(issues.length).toBe(0);
  });
});

describe("Project Graph - Edge Cases", () => {
  it("handles empty model", () => {
    const emptyModel: ProjectModel = {
      schemaVersion: 1,
      revision: 1,
      type: "app",
      settings: { theme: "light" },
      screens: [],
      navigation: { startScreenId: "" },
      variables: [],
      assets: []
    };
    const graph = buildProjectGraph(emptyModel);
    expect(graph.nodes.size).toBe(0);
  });

  it("handles screen without logic", () => {
    const model: ProjectModel = {
      schemaVersion: 1,
      revision: 1,
      type: "app",
      settings: { theme: "light" },
      screens: [{ id: "s1", name: "S1", components: [] }],
      navigation: { startScreenId: "s1" },
      variables: [],
      assets: []
    };
    const graph = buildProjectGraph(model);
    const screenNode = getScreenById(graph, "s1");
    expect(screenNode).toBeDefined();
  });

  it("handles nested block structures (if/else)", () => {
    const model: ProjectModel = {
      schemaVersion: 1,
      revision: 1,
      type: "app",
      settings: { theme: "light" },
      screens: [{
        id: "s1",
        name: "S1",
        components: [],
        logic: {
          handlers: [{
            id: "h1",
            componentId: null,
            event: "start",
            body: [{
              id: "if-1",
              kind: "statement",
              type: "if",
              children: [
                { id: "then-1", kind: "statement", type: "set-property", inputs: {} }
              ],
              elseChildren: [
                { id: "else-1", kind: "statement", type: "set-property", inputs: {} }
              ]
            }]
          }]
        }
      }],
      navigation: { startScreenId: "s1" },
      variables: [],
      assets: []
    };
    const graph = buildProjectGraph(model);
    const ifBlock = getBlockById(graph, "if-1");
    const thenBlock = getBlockById(graph, "then-1");
    const elseBlock = getBlockById(graph, "else-1");
    expect(ifBlock).toBeDefined();
    expect(thenBlock).toBeDefined();
    expect(elseBlock).toBeDefined();

    // Check edges for branches
    const thenEdges = graph.edges.get("block:then-1") ?? [];
    const elseEdges = graph.edges.get("block:else-1") ?? [];
    expect(thenEdges.some(e => e.metadata?.branch === "then")).toBe(true);
    expect(elseEdges.some(e => e.metadata?.branch === "else")).toBe(true);
  });

  it("handles expression slots in blocks", () => {
    const model: ProjectModel = {
      schemaVersion: 1,
      revision: 1,
      type: "app",
      settings: { theme: "light" },
      screens: [{
        id: "s1",
        name: "S1",
        components: [],
        logic: {
          handlers: [{
            id: "h1",
            componentId: null,
            event: "start",
            body: [{
              id: "set-1",
              kind: "statement",
              type: "set-property",
              inputs: { componentId: "comp-1", property: "text" },
              slots: {
                value: {
                  id: "expr-1",
                  kind: "expression",
                  type: "text",
                  inputs: { value: "hello" }
                }
              }
            }]
          }]
        }
      }],
      navigation: { startScreenId: "s1" },
      variables: [],
      assets: []
    };
    const graph = buildProjectGraph(model);
    const exprBlock = getBlockById(graph, "expr-1");
    expect(exprBlock).toBeDefined();
    expect(exprBlock?.data.kind).toBe("expression");

    // Check slot edge
    const slotEdges = graph.edges.get("block:expr-1") ?? [];
    expect(slotEdges.some(e => e.metadata?.slotKey === "value")).toBe(true);
  });

  it("handles parked blocks", () => {
    const baseModel = createTestModel();
    const model: ProjectModel = {
      ...baseModel,
      screens: [
        { id: baseModel.screens[0]!.id, name: baseModel.screens[0]!.name, components: baseModel.screens[0]!.components, logic: {
          ...baseModel.screens[0]!.logic!,
          parked: [
            [{ id: "parked-1", kind: "statement", type: "set-property", inputs: {} }]
          ]
        }},
        baseModel.screens[1]!
      ]
    };
    const graph = buildProjectGraph(model);
    const parkedBlock = getBlockById(graph, "parked-1");
    expect(parkedBlock).toBeDefined();

    // Check parked edge
    const parkedEdges = graph.edges.get("block:parked-1") ?? [];
    expect(parkedEdges.some(e => e.to === "parked:screen-home")).toBe(true);
  });
});

describe("Project Graph - Indexes", () => {
  const model = createTestModel();
  const graph = buildProjectGraph(model);

  it("indexes screen components", () => {
    const compIds = graph.indexes.screenComponents.get("screen-home");
    expect(compIds).toBeDefined();
    expect(compIds?.length).toBe(2);
  });

  it("indexes handler blocks", () => {
    const blockIds = graph.indexes.handlerBlocks.get("handler-1");
    expect(blockIds).toBeDefined();
    expect(blockIds?.length).toBe(2);
  });

  it("indexes component references", () => {
    const refs = graph.indexes.componentRefs.get("comp-text-1");
    expect(refs).toBeDefined();
    expect(refs?.length).toBeGreaterThan(0);
  });

  it("indexes variable references", () => {
    const refs = graph.indexes.variableRefs.get("var-1");
    expect(refs).toBeDefined();
    expect(refs).toEqual([]);
  });
});