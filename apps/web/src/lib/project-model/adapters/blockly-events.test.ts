import { describe, it, expect } from "vitest";
import {
  convertBlocklyWorkspaceToIR,
  convertIRToBlocklyWorkspace,
  type BlocklyBlockData,
  type BlocklyWorkspaceSerialization,
} from "@/lib/project-model/adapters/blockly-adapter";
import { COMPONENT_DEFS, eventsFor } from "@/lib/project-model/registry";
import { IDEAVEN_EVENT_OPTIONS } from "@/lib/blockly/ideaven-blocks";
import { APP_EVENTS, validateCommand } from "@/lib/blockly/runtime-bridge";
import { createRuntime } from "@/lib/project-model/runtime";
import type { ProjectModel, ProjectModelComponent, ProjectModelHandler } from "@/types/project";

function emptyModel(components: ProjectModelComponent[] = []): ProjectModel {
  return {
    schemaVersion: 1, revision: 1, type: "app", settings: { theme: "light" },
    screens: [{ id: "screen-home", name: "Home", components }],
    navigation: { startScreenId: "screen-home" }, variables: [], assets: [],
  };
}

function eventBlock(event: string, componentId: string, id = "evt-1"): BlocklyBlockData {
  return {
    type: "ideaven_on_event",
    id,
    fields: { COMPONENT: componentId, EVENT: event },
    inputs: {},
    next: null,
  };
}

function wrap(blocks: BlocklyBlockData[]): BlocklyWorkspaceSerialization {
  const map: Record<string, BlocklyBlockData> = {};
  for (const b of blocks) map[b.id] = b;
  return { blocks: map, variables: [], version: 1 };
}

describe("Blockly visual event coverage", () => {
  it("offers every registry/runtime event in the generic event block", () => {
    const expected = new Set<string>(["initialize"]);
    for (const def of COMPONENT_DEFS) {
      for (const ev of eventsFor(def.type)) expected.add(ev);
    }
    const options = new Set(IDEAVEN_EVENT_OPTIONS.map(([value]) => value));
    for (const ev of expected) {
      expect(options.has(ev), ev).toBe(true);
      expect(APP_EVENTS.has(ev), ev).toBe(true);
    }
    // Every option is a runtime event too.
    for (const [value] of IDEAVEN_EVENT_OPTIONS) expect(APP_EVENTS.has(value), value).toBe(true);
  });

  it("maps ideaven_on_event to the right IR handler for every event, never to initialize", () => {
    const model = emptyModel([{ id: "comp-1", type: "tab-layout", props: {} }]);
    for (const [event] of IDEAVEN_EVENT_OPTIONS) {
      const ws = wrap([eventBlock(event, "comp-1")]);
      const ir = convertBlocklyWorkspaceToIR(ws, model, "screen-home");
      expect(ir.diagnostics.filter((d) => d.severity === "error"), event).toHaveLength(0);
      expect(ir.logic.handlers, event).toHaveLength(1);
      const handler = ir.logic.handlers[0]!;
      expect(handler.event, event).toBe(event);
      expect(handler.componentId, event).toBe(event === "initialize" ? null : "comp-1");
    }
  });

  it("round-trips non-click events through Blockly without falling back to on_start", () => {
    const model = emptyModel([{ id: "comp-1", type: "tab-layout", props: {} }]);
    for (const event of ["change", "enter", "itemClick", "tabChange", "pageChange", "toggle", "close", "refresh", "load", "done", "touch", "timer", "location", "shake"]) {
      const ws = wrap([eventBlock(event, "comp-1")]);
      const ir = convertBlocklyWorkspaceToIR(ws, model, "screen-home");
      const withLogic: ProjectModel = {
        ...model,
        screens: [{ ...model.screens[0]!, logic: ir.logic }],
      };
      const back = convertIRToBlocklyWorkspace(withLogic, "screen-home");
      expect(back.diagnostics.some((d) => d.code === "UNKNOWN_EVENT_TYPE"), event).toBe(false);
      const blocks = Object.values(back.workspaceJson.blocks as Record<string, BlocklyBlockData>);
      const evt = blocks.find((b) => b.type === "ideaven_on_event");
      expect(evt, event).toBeDefined();
      expect(evt!.fields?.EVENT, event).toBe(event);
      expect(evt!.fields?.COMPONENT, event).toBe("comp-1");
      expect(blocks.some((b) => b.type === "ideaven_on_start"), event).toBe(false);
    }
  });

  it("preserves custom events (scene actions/touch) as generic event blocks", () => {
    const model = emptyModel([{ id: "comp-1", type: "surface-view", props: {} }]);
    const handler: ProjectModelHandler = {
      id: "h1",
      componentId: "comp-1",
      event: "action-pressed-jump",
      body: [],
    };
    const withLogic: ProjectModel = {
      ...model,
      screens: [{ ...model.screens[0]!, logic: { handlers: [handler] } }],
    };
    const back = convertIRToBlocklyWorkspace(withLogic, "screen-home");
    expect(back.diagnostics.some((d) => d.code === "UNKNOWN_EVENT_TYPE")).toBe(false);
    const blocks = Object.values(back.workspaceJson.blocks as Record<string, BlocklyBlockData>);
    const evt = blocks.find((b) => b.type === "ideaven_on_event");
    expect(evt?.fields).toEqual({ EVENT: "action-pressed-jump", COMPONENT: "comp-1" });
    expect(blocks.some((b) => b.type === "ideaven_on_start")).toBe(false);

    const ir = convertBlocklyWorkspaceToIR(back.workspaceJson as unknown as BlocklyWorkspaceSerialization, model, "screen-home");
    const round = ir.logic.handlers[0]!;
    expect(round.event).toBe("action-pressed-jump");
    expect(round.componentId).toBe("comp-1");
  });

  it("executes an event handler that came from a Blockly on_event block in the runtime", () => {
    const button = { id: "btn-1", type: "dynamic-button", props: { label: "Go" } } as ProjectModelComponent;
    const label = { id: "lbl-1", type: "dynamic-label", props: { text: "Before" } } as ProjectModelComponent;
    const model = emptyModel([button, label]);
    const textBlock: BlocklyBlockData = {
      type: "text", id: "v1", fields: { TEXT: "Tab changed from Blockly" }, inputs: {}, next: null,
    };
    const setBlock: BlocklyBlockData = {
      type: "ideaven_set_text", id: "set1",
      fields: { COMPONENT: label.id, PROPERTY: "text" },
      inputs: { VALUE: { block: textBlock } },
      next: null,
    };
    const evt = eventBlock("tabChange", "tabs-1");
    evt.next = { block: setBlock };
    const ws = wrap([evt, setBlock, textBlock]);
    const ir = convertBlocklyWorkspaceToIR(ws, model, "screen-home");
    expect(ir.logic.handlers[0]!.event).toBe("tabChange");
    const runtimeModel: ProjectModel = {
      ...model,
      screens: [{ ...model.screens[0]!, logic: ir.logic }],
    };
    const runtime = createRuntime(runtimeModel, "screen-home", {
      onMessage: () => undefined,
      onNavigate: () => undefined,
    });
    runtime.emit("tabs-1", "pageChange");
    expect(runtime.getComponentProps(label.id)?.text).toBe("Before");
    runtime.emit("tabs-1", "tabChange");
    expect(runtime.getComponentProps(label.id)?.text).toBe("Tab changed from Blockly");
    runtime.dispose();
  });
});

describe("runtime bridge onEvent validation", () => {
  const base = { type: "ideaven:cmd", v: 1, session: "sess-1", op: "onEvent" };

  it("accepts a valid onEvent command with a component or screen id", () => {
    expect(validateCommand({ ...base, args: { id: "comp-1", event: "tabChange", handlerId: "h1" } }, "sess-1").ok).toBe(true);
    expect(validateCommand({ ...base, args: { id: "", event: "initialize", handlerId: "h1" } }, "sess-1").ok).toBe(true);
  });

  it("rejects unknown events, bad ids and bad sessions", () => {
    expect(validateCommand({ ...base, args: { id: "comp-1", event: "not-an-event", handlerId: "h1" } }, "sess-1").ok).toBe(false);
    expect(validateCommand({ ...base, args: { id: "bad id!", event: "click", handlerId: "h1" } }, "sess-1").ok).toBe(false);
    expect(validateCommand({ ...base, args: { id: "comp-1", event: "click", handlerId: "bad id!" } }, "sess-1").ok).toBe(false);
    expect(validateCommand({ ...base, args: { id: "comp-1", event: "click", handlerId: "h1" } }, "other").ok).toBe(false);
  });
});
