import { describe, it, expect } from "vitest";
import {
  convertBlocklyWorkspaceToIR,
  convertIRToBlocklyWorkspace,
  type BlocklyBlockData,
  type BlocklyWorkspaceSerialization,
} from "@/lib/project-model/adapters/blockly-adapter";
import {
  toAdapterBlocklyWorkspace,
  toModernBlocklyWorkspace,
} from "@/lib/project-model/adapters/blockly-workspace-format";
import { applyCommand, createBridgeState, validateCommand } from "@/lib/blockly/runtime-bridge";
import { createRuntime } from "@/lib/project-model/runtime";
import type { ProjectModel, ProjectModelHandler } from "@/types/project";

function emptyModel(): ProjectModel {
  return {
    schemaVersion: 1, revision: 1, type: "app", settings: { theme: "light" },
    screens: [{
      id: "screen-home", name: "Home",
      components: [
        { id: "btn-1", type: "dynamic-button", props: { label: "Go" } },
        { id: "lbl-1", type: "dynamic-label", props: { text: "Before" } },
        { id: "tabs-1", type: "tab-layout", props: { tabs: "One\nTwo", active: "One" } },
      ],
    }],
    navigation: { startScreenId: "screen-home" }, variables: [], assets: [],
  };
}

const handler: ProjectModelHandler = {
  id: "h1",
  componentId: "tabs-1",
  event: "tabChange",
  body: [{
    id: "b1", kind: "statement", type: "set-property",
    inputs: { componentId: "lbl-1", property: "text" },
    slots: { value: { id: "v1", kind: "expression", type: "text", inputs: { value: "Tab event ran" } } },
  }],
};

describe("Blockly workspace format bridge", () => {
  it("converts IR handlers (event + set-property) to native Blockly serialization and back", () => {
    const model = emptyModel();
    model.screens[0]!.logic = { handlers: [handler] };
    const flat = convertIRToBlocklyWorkspace(model, "screen-home");
    expect(flat.diagnostics.some((d) => d.severity === "error")).toBe(false);

    const modern = toModernBlocklyWorkspace(flat.workspaceJson as unknown as Record<string, unknown>);
    const container = modern.blocks as { languageVersion: number; blocks: Array<Record<string, any>> };
    expect(container.languageVersion).toBe(0);
    expect(container.blocks).toHaveLength(1);
    const evt = container.blocks[0]!;
    expect(evt.type).toBe("ideaven_on_event");
    expect(evt.fields).toMatchObject({ COMPONENT: "tabs-1", EVENT: "tabChange" });
    // Event blocks are hat blocks: body lives in the DO statement input.
    expect(evt.next).toBeUndefined();
    const setBlock = evt.inputs.DO.block;
    expect(setBlock.type).toBe("ideaven_set_text");
    expect(setBlock.fields).toMatchObject({ COMPONENT: "lbl-1", PROPERTY: "text" });
    expect(setBlock.inputs.VALUE.block.type).toBe("text");
    expect(setBlock.inputs.VALUE.block.fields.TEXT).toBe("Tab event ran");

    const backFlat = toAdapterBlocklyWorkspace(modern);
    const ir = convertBlocklyWorkspaceToIR(backFlat, model, "screen-home");
    expect(ir.logic.handlers).toHaveLength(1);
    const round = ir.logic.handlers[0]!;
    expect(round.event).toBe("tabChange");
    expect(round.componentId).toBe("tabs-1");
    const set = round.body.find((b) => b.type === "set-property");
    expect(set?.inputs).toMatchObject({ componentId: "lbl-1", property: "text" });
    expect(set?.slots?.value?.inputs?.value).toBe("Tab event ran");
  });

  it("reads native Blockly serialization directly", () => {
    const native = {
      blocks: {
        languageVersion: 0,
        blocks: [{
          type: "ideaven_on_event",
          id: "evt-1",
          fields: { COMPONENT: "tabs-1", EVENT: "tabChange" },
          inputs: {
            DO: {
              block: {
                type: "ideaven_set_text",
                id: "set-1",
                fields: { COMPONENT: "lbl-1", PROPERTY: "text" },
                inputs: { VALUE: { block: { type: "text", id: "txt-1", fields: { TEXT: "Native" } } } },
              },
            },
          },
        }],
      },
      variables: [],
    };
    const flat = toAdapterBlocklyWorkspace(native);
    const ir = convertBlocklyWorkspaceToIR(flat as unknown as BlocklyWorkspaceSerialization, emptyModel(), "screen-home");
    expect(ir.logic.handlers).toHaveLength(1);
    expect(ir.logic.handlers[0]!.event).toBe("tabChange");
    expect(ir.logic.handlers[0]!.body[0]!.slots?.value?.inputs?.value).toBe("Native");
  });

  it("keeps legacy flat workspaces working and maps legacy ideaven_set_text TEXT field", () => {
    const legacy: BlocklyBlockData = {
      type: "ideaven_set_text", id: "set-1",
      fields: { COMPONENT: "lbl-1", TEXT: "Legacy" },
      inputs: {}, next: null,
    };
    const evt: BlocklyBlockData = {
      type: "ideaven_on_click", id: "evt-1", fields: { COMPONENT: "btn-1" },
      inputs: {}, next: { block: legacy },
    };
    const ws: BlocklyWorkspaceSerialization = {
      blocks: { "evt-1": evt, "set-1": legacy }, variables: [], version: 1,
    };
    const ir = convertBlocklyWorkspaceToIR(ws, emptyModel(), "screen-home");
    expect(ir.logic.handlers).toHaveLength(1);
    const set = ir.logic.handlers[0]!.body[0]!;
    expect(set.type).toBe("set-property");
    expect(set.inputs).toMatchObject({ componentId: "lbl-1", property: "text" });
    expect(set.slots?.value?.inputs?.value).toBe("Legacy");
    // Already-flat workspaces pass through the format bridge untouched.
    const modern = toModernBlocklyWorkspace(ws);
    const round = toAdapterBlocklyWorkspace(modern);
    expect(Object.keys(round.blocks)).toContain("evt-1");
  });
});

describe("setProperty bridge command", () => {
  it("validates and applies a property update on the real runtime props", () => {
    const args = { id: "lbl-1", property: "text", value: "From Blockly" };
    const cmd = { type: "ideaven:cmd", v: 1, session: "s1", op: "setProperty", args } as const;
    expect(validateCommand(cmd, "s1").ok).toBe(true);
    expect(validateCommand({ ...cmd, args: { ...args, property: "bad prop!" } }, "s1").ok).toBe(false);
    expect(validateCommand({ ...cmd, args: { ...args, value: { nested: true } } }, "s1").ok).toBe(false);

    const model = emptyModel();
    const runtime = createRuntime(model, "screen-home", { onMessage: () => undefined, onNavigate: () => undefined });
    applyCommand(runtime, cmd as unknown as Parameters<typeof applyCommand>[1], createBridgeState());
    expect(runtime.getComponentProps("lbl-1")?.text).toBe("From Blockly");
    runtime.dispose();
  });
});
