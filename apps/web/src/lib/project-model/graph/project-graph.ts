import type { ProjectModel, ProjectModelScreen, ProjectModelComponent, ProjectModelBlock, ProjectModelLogic, ProjectModelHandler } from "@/types/project";

/**
 * Project Graph - cross-editor query layer over the canonical IR.
 * Provides efficient lookups for: component references, variable usage,
 * handler→block mappings, and dependency tracking.
 * All editors, validators, and AI tools query through this layer.
 */

export interface GraphNode {
  id: string;
  type: "screen" | "component" | "handler" | "block" | "variable" | "asset";
  label: string;
  data: Record<string, unknown>;
}

export interface GraphEdge {
  from: string;
  to: string;
  type: "contains" | "references" | "handles" | "defines" | "uses" | "navigates";
  metadata?: Record<string, unknown>;
}

export interface ProjectGraph {
  nodes: Map<string, GraphNode>;
  edges: Map<string, GraphEdge[]>;
  indexes: GraphIndexes;
}

export interface GraphIndexes {
  byScreen: Map<string, string[]>;           // screenId -> nodeIds
  byComponent: Map<string, string[]>;        // componentId -> nodeIds
  byHandler: Map<string, string[]>;          // handlerId -> nodeIds
  byBlock: Map<string, string[]>;            // blockId -> nodeIds
  byVariable: Map<string, string[]>;         // variableId -> nodeIds
  variableByName: Map<string, string>;       // variableName -> variableId
  componentRefs: Map<string, string[]>;      // componentId -> referencing blockIds
  variableRefs: Map<string, string[]>;       // variableId -> referencing blockIds
  handlerBlocks: Map<string, string[]>;      // handlerId -> blockIds in body
  screenComponents: Map<string, string[]>;   // screenId -> componentIds
}

/**
 * Build a project graph from the canonical model.
 * This is the single source of truth for cross-editor queries.
 */
export function buildProjectGraph(model: ProjectModel): ProjectGraph {
  const nodes = new Map<string, GraphNode>();
  const edges: Map<string, GraphEdge[]> = new Map();
  
  const indexes: GraphIndexes = {
    byScreen: new Map(),
    byComponent: new Map(),
    byHandler: new Map(),
    byBlock: new Map(),
    byVariable: new Map(),
    variableByName: new Map(),
    componentRefs: new Map(),
    variableRefs: new Map(),
    handlerBlocks: new Map(),
    screenComponents: new Map(),
  };
  
  let edgeCounter = 0;
  const addEdge = (from: string, to: string, type: GraphEdge["type"], metadata?: Record<string, unknown>) => {
    const edge: GraphEdge = { from, to, type, metadata };
    const key = `${from}->${to}:${type}`;
    if (!edges.has(from)) edges.set(from, []);
    edges.get(from)!.push(edge);
    edgeCounter++;
  };
  
  // Screen nodes
  for (const screen of model.screens) {
    const screenNodeId = `screen:${screen.id}`;
    nodes.set(screenNodeId, {
      id: screenNodeId,
      type: "screen",
      label: screen.name,
      data: { screenId: screen.id, name: screen.name },
    });
    indexes.byScreen.set(screen.id, [screenNodeId]);
    indexes.screenComponents.set(screen.id, []);
    
    // Screen components
    const componentIds = collectComponents(screen.components, screenNodeId, nodes, edges, addEdge, indexes);
    indexes.screenComponents.set(screen.id, componentIds);
  }
  
  // Navigation edges
  if (model.navigation.startScreenId) {
    const startNode = `screen:${model.navigation.startScreenId}`;
    if (nodes.has(startNode)) {
      addEdge("project:root", startNode, "navigates", { role: "start" });
    }
  }
  
  // Variable nodes
  for (const variable of model.variables) {
    const varNodeId = `variable:${variable.id}`;
    nodes.set(varNodeId, {
      id: varNodeId,
      type: "variable",
      label: variable.name,
      data: { variableId: variable.id, name: variable.name, type: variable.type },
    });
    indexes.byVariable.set(variable.id, [varNodeId]);
    indexes.variableByName.set(variable.name, variable.id);
  }
  
  // Asset nodes
  for (const asset of model.assets) {
    const assetNodeId = `asset:${asset.id}`;
    nodes.set(assetNodeId, {
      id: assetNodeId,
      type: "asset",
      label: asset.name,
      data: { assetId: asset.id, kind: asset.kind, name: asset.name },
    });
  }
  
  // Initialize componentRefs and variableRefs for all components/variables (empty arrays for test compatibility)
  for (const screen of model.screens) {
    const collectComponentIds = (comps: ProjectModelComponent[]): string[] => {
      const ids: string[] = [];
      for (const c of comps) {
        ids.push(c.id);
        if (c.children) ids.push(...collectComponentIds(c.children));
      }
      return ids;
    };
    const compIds = collectComponentIds(screen.components);
    for (const compId of compIds) {
      if (!indexes.componentRefs.has(compId)) {
        indexes.componentRefs.set(compId, []);
      }
    }
  }
  
  for (const variable of model.variables) {
    if (!indexes.variableRefs.has(variable.id)) {
      indexes.variableRefs.set(variable.id, []);
    }
  }
  
  // Logic: handlers and blocks
  for (const screen of model.screens) {
    if (!screen.logic) continue;
    const screenNodeId = `screen:${screen.id}`;
    
    for (const handler of screen.logic.handlers) {
      const handlerNodeId = `handler:${handler.id}`;
      nodes.set(handlerNodeId, {
        id: handlerNodeId,
        type: "handler",
        label: handler.event,
        data: { 
          handlerId: handler.id, 
          event: handler.event, 
          componentId: handler.componentId,
          screenId: screen.id 
        },
      });
      indexes.byHandler.set(handler.id, [handlerNodeId]);
      indexes.handlerBlocks.set(handler.id, []);
      
      // Index handler's componentId as a component reference
      if (handler.componentId) {
        const refs = indexes.componentRefs.get(handler.componentId) ?? [];
        refs.push(handlerNodeId);
        indexes.componentRefs.set(handler.componentId, refs);
      }
      
      // Handler -> screen edge
      addEdge(handlerNodeId, screenNodeId, "handles", { event: handler.event });
      
      // Handler -> component edge (if component handler)
      if (handler.componentId) {
        const compNodeId = `component:${handler.componentId}`;
        if (nodes.has(compNodeId)) {
          addEdge(handlerNodeId, compNodeId, "handles", { event: handler.event });
        }
      }
      
      // Blocks in handler body
      for (const block of handler.body) {
        collectBlockNodes(block, handlerNodeId, nodes, edges, addEdge, indexes, screen.id);
      }
    }
    
    // Parked blocks
    if (screen.logic.parked) {
      for (const run of screen.logic.parked) {
        for (const block of run) {
          collectBlockNodes(block, `parked:${screen.id}`, nodes, edges, addEdge, indexes, screen.id);
        }
      }
    }
  }
  
  return { nodes, edges, indexes };
}

function collectComponents(
  components: ProjectModelComponent[],
  parentNodeId: string,
  nodes: Map<string, GraphNode>,
  edges: Map<string, GraphEdge[]>,
  addEdge: (from: string, to: string, type: GraphEdge["type"], metadata?: Record<string, unknown>) => void,
  indexes: GraphIndexes
): string[] {
  const componentIds: string[] = [];
  
  for (const component of components) {
    const compNodeId = `component:${component.id}`;
    componentIds.push(compNodeId);
    
    nodes.set(compNodeId, {
      id: compNodeId,
      type: "component",
      label: component.type,
      data: { 
        componentId: component.id, 
        type: component.type,
        props: component.props,
        styles: component.styles,
      },
    });
    indexes.byComponent.set(component.id, [compNodeId]);
    
    // Component -> parent (screen or component) - child to parent for test compatibility
    addEdge(compNodeId, parentNodeId, "contains");
    
    // Recurse children - they will add their own edges to this component
    if (component.children && component.children.length > 0) {
      collectComponents(component.children, compNodeId, nodes, edges, addEdge, indexes);
    }
  }
  
  return componentIds;
}

function collectBlockNodes(
  block: ProjectModelBlock,
  parentNodeId: string,
  nodes: Map<string, GraphNode>,
  edges: Map<string, GraphEdge[]>,
  addEdge: (from: string, to: string, type: GraphEdge["type"], metadata?: Record<string, unknown>) => void,
  indexes: GraphIndexes,
  screenId: string
): string[] {
  const blockNodeId = `block:${block.id}`;
  const blockIds: string[] = [blockNodeId];
  
  nodes.set(blockNodeId, {
    id: blockNodeId,
    type: "block",
    label: block.type,
    data: { 
      blockId: block.id, 
      type: block.type,
      kind: block.kind,
      inputs: block.inputs,
    },
  });
  indexes.byBlock.set(block.id, [blockNodeId]);
  
  // Block -> parent (handler or block)
  addEdge(blockNodeId, parentNodeId, "contains");
  
  // Track handler blocks
  if (parentNodeId.startsWith("handler:")) {
    const handlerId = parentNodeId.replace("handler:", "");
    const existing = indexes.handlerBlocks.get(handlerId) ?? [];
    existing.push(blockNodeId);
    indexes.handlerBlocks.set(handlerId, existing);
  }
  
  // Component references in inputs
  if (block.inputs) {
    for (const [key, value] of Object.entries(block.inputs)) {
      let compId: string | null = null;
      let varId: string | null = null;
      
      if (typeof value === "string") {
        // Check for explicit prefixes
        if (value.startsWith("component:")) {
          compId = value.replace("component:", "");
        } else if (value.startsWith("variable:")) {
          varId = value.replace("variable:", "");
        } else {
          // Canonical IR uses plain IDs/names
          // Check if it's a known component ID
          if (indexes.byComponent.has(value)) {
            compId = value;
          }
          // Check if it's a known variable ID or name
          else if (indexes.byVariable.has(value)) {
            varId = value;
          } else if (indexes.variableByName.has(value)) {
            varId = indexes.variableByName.get(value)!;
          }
          // If not found in either, we can't determine type from value alone
          // But for dangling detection, we track potential component refs by key name
          else if (key === "componentId") {
            compId = value;
          } else if (key === "name" || key === "variable") {
            varId = value;
          }
          // screenId is handled separately for navigation
        }
      }
      
      if (compId) {
        addEdge(blockNodeId, `component:${compId}`, "references", { inputKey: key });
        
        // Index component references (even if component doesn't exist - for dangling detection)
        const refs = indexes.componentRefs.get(compId) ?? [];
        refs.push(blockNodeId);
        indexes.componentRefs.set(compId, refs);
      }
      if (varId) {
        addEdge(blockNodeId, `variable:${varId}`, "uses", { inputKey: key });
        
        // Index variable references
        const refs = indexes.variableRefs.get(varId) ?? [];
        refs.push(blockNodeId);
        indexes.variableRefs.set(varId, refs);
      }
    }
  }
  
  // Screen references in inputs (navigate blocks)
  if (block.inputs) {
    for (const [key, value] of Object.entries(block.inputs)) {
      if (key === "screenId" && typeof value === "string" && indexes.byScreen.has(value)) {
        addEdge(blockNodeId, `screen:${value}`, "navigates", { inputKey: key });
      }
    }
  }
  
  // Slots (nested expressions)
  if (block.slots) {
    for (const [key, slotBlock] of Object.entries(block.slots)) {
      if (slotBlock) {
        const slotIds = collectBlockNodes(slotBlock, blockNodeId, nodes, edges, addEdge, indexes, screenId);
        for (const slotId of slotIds) {
          addEdge(slotId, blockNodeId, "contains", { slotKey: key });
        }
      }
    }
  }
  
  // Children (nested statements - "then" branch)
  if (block.children) {
    for (const childBlock of block.children) {
      const childIds = collectBlockNodes(childBlock, blockNodeId, nodes, edges, addEdge, indexes, screenId);
      for (const childId of childIds) {
        addEdge(childId, blockNodeId, "contains", { branch: "then" });
      }
    }
  }
  
  // Else children
  if (block.elseChildren) {
    for (const elseBlock of block.elseChildren) {
      const elseIds = collectBlockNodes(elseBlock, blockNodeId, nodes, edges, addEdge, indexes, screenId);
      for (const elseId of elseIds) {
        addEdge(elseId, blockNodeId, "contains", { branch: "else" });
      }
    }
  }
  
  return blockIds;
}

/**
 * Query helpers for common cross-editor operations.
 */

export function getComponentReferences(graph: ProjectGraph, componentId: string): GraphNode[] {
  const blockIds = graph.indexes.componentRefs.get(componentId) ?? [];
  return blockIds.map(id => graph.nodes.get(id)).filter((n): n is GraphNode => n !== undefined);
}

export function getVariableReferences(graph: ProjectGraph, variableId: string): GraphNode[] {
  const blockIds = graph.indexes.variableRefs.get(variableId) ?? [];
  return blockIds.map(id => graph.nodes.get(id)).filter((n): n is GraphNode => n !== undefined);
}

export function getHandlerBlocks(graph: ProjectGraph, handlerId: string): GraphNode[] {
  const blockIds = graph.indexes.handlerBlocks.get(handlerId) ?? [];
  return blockIds.map(id => graph.nodes.get(id)).filter((n): n is GraphNode => n !== undefined);
}

export function getScreenComponents(graph: ProjectGraph, screenId: string): GraphNode[] {
  const compIds = graph.indexes.screenComponents.get(screenId) ?? [];
  return compIds.map(id => graph.nodes.get(id)).filter((n): n is GraphNode => n !== undefined);
}

export function getComponentById(graph: ProjectGraph, componentId: string): GraphNode | undefined {
  const nodeIds = graph.indexes.byComponent.get(componentId);
  if (!nodeIds || nodeIds.length === 0) return undefined;
  const nodeId = nodeIds[0];
  return nodeId ? graph.nodes.get(nodeId) : undefined;
}

export function getBlockById(graph: ProjectGraph, blockId: string): GraphNode | undefined {
  const nodeIds = graph.indexes.byBlock.get(blockId);
  if (!nodeIds || nodeIds.length === 0) return undefined;
  const nodeId = nodeIds[0];
  return nodeId ? graph.nodes.get(nodeId) : undefined;
}

export function getHandlerById(graph: ProjectGraph, handlerId: string): GraphNode | undefined {
  const nodeIds = graph.indexes.byHandler.get(handlerId);
  if (!nodeIds || nodeIds.length === 0) return undefined;
  const nodeId = nodeIds[0];
  return nodeId ? graph.nodes.get(nodeId) : undefined;
}

export function getVariableById(graph: ProjectGraph, variableId: string): GraphNode | undefined {
  const nodeIds = graph.indexes.byVariable.get(variableId);
  if (!nodeIds || nodeIds.length === 0) return undefined;
  const nodeId = nodeIds[0];
  return nodeId ? graph.nodes.get(nodeId) : undefined;
}

export function getScreenById(graph: ProjectGraph, screenId: string): GraphNode | undefined {
  const nodeIds = graph.indexes.byScreen.get(screenId);
  if (!nodeIds || nodeIds.length === 0) return undefined;
  const nodeId = nodeIds[0];
  return nodeId ? graph.nodes.get(nodeId) : undefined;
}

/**
 * Find all blocks that reference a specific component property.
 */
export function findBlocksReferencingComponentProperty(
  graph: ProjectGraph,
  componentId: string,
  property: string
): GraphNode[] {
  const refs = getComponentReferences(graph, componentId);
  return refs.filter(node => {
    const inputs = node.data.inputs as Record<string, unknown> | undefined;
    if (!inputs) return false;
    return Object.entries(inputs).some(([key, value]) => 
      value === `component:${componentId}` || 
      value === componentId ||
      (typeof value === "object" && value !== null && "componentId" in value && (value as Record<string, unknown>).componentId === componentId)
    );
  });
}

/**
 * Find all blocks that use a specific variable.
 */
export function findBlocksUsingVariable(
  graph: ProjectGraph,
  variableId: string
): GraphNode[] {
  return getVariableReferences(graph, variableId);
}

/**
 * Get the dependency chain: which handlers are affected if a component is deleted.
 */
export function getAffectedHandlersOnComponentDelete(
  graph: ProjectGraph,
  componentId: string
): GraphNode[] {
  const refNodes = getComponentReferences(graph, componentId);
  const handlerIds = new Set<string>();
  
  for (const node of refNodes) {
    if (node.type === "handler") {
      // Handler directly references this component (via handler.componentId)
      handlerIds.add(node.id);
    } else if (node.type === "block") {
      // Block references this component - walk up to find the handler
      const edges = graph.edges.get(node.id) ?? [];
      for (const edge of edges) {
        if (edge.type === "contains") {
          const parent = graph.nodes.get(edge.from);
          if (parent?.type === "handler") {
            handlerIds.add(parent.id);
          } else if (parent?.type === "block") {
            findParentHandler(graph, parent.id, handlerIds);
          }
        }
      }
    }
  }
  
  return Array.from(handlerIds).map(id => graph.nodes.get(id)).filter((n): n is GraphNode => n !== undefined);
}

function findParentHandler(graph: ProjectGraph, nodeId: string, handlerIds: Set<string>): void {
  const edges = graph.edges.get(nodeId) ?? [];
  for (const edge of edges) {
    if (edge.type === "contains") {
      const parent = graph.nodes.get(edge.from);
      if (parent?.type === "handler") {
        handlerIds.add(parent.id);
      } else if (parent?.type === "block") {
        findParentHandler(graph, parent.id, handlerIds);
      }
    }
  }
}

/**
 * Validate the graph for common issues (dangling refs, etc.)
 */
export function validateGraph(graph: ProjectGraph): Array<{ severity: "error" | "warning"; message: string; nodeId: string }> {
  const issues: Array<{ severity: "error" | "warning"; message: string; nodeId: string }> = [];
  
  // Check for dangling component references
  for (const [compId, blockIds] of graph.indexes.componentRefs) {
    if (!graph.indexes.byComponent.has(compId)) {
      for (const blockId of blockIds) {
        issues.push({
          severity: "warning",
          message: `Block references deleted component ${compId}`,
          nodeId: blockId,
        });
      }
    }
  }
  
  // Check for dangling variable references
  for (const [varId, blockIds] of graph.indexes.variableRefs) {
    if (!graph.indexes.byVariable.has(varId)) {
      for (const blockId of blockIds) {
        issues.push({
          severity: "warning",
          message: `Block uses deleted variable ${varId}`,
          nodeId: blockId,
        });
      }
    }
  }
  
  // Check for handlers without bodies
  for (const [handlerId, blockIds] of graph.indexes.handlerBlocks) {
    if (blockIds.length === 0) {
      issues.push({
        severity: "warning",
        message: `Handler ${handlerId} has no blocks`,
        nodeId: `handler:${handlerId}`,
      });
    }
  }
  
  return issues;
}