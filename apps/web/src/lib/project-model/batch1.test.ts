import { describe, it, expect, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { COMPONENT_DEFS, EVENT_LABELS, eventsFor, getDef } from "@/lib/project-model/registry";
import { KODULAR_CATEGORIES } from "@/lib/project-model/kodular-catalog";
import { newComponent } from "@/lib/project-model/ops";
import { createRuntime } from "@/lib/project-model/runtime";
import {
  BATCH1_TYPES, b1Base64Decode, b1Base64Encode, b1ColorInfo, b1CryptoRun, b1Items, b1Lines, b1Number, b1Percent,
} from "@/lib/project-model/batch1-helpers";
import {
  convertBlocklyWorkspaceToIR, convertIRToBlocklyWorkspace,
  type BlocklyWorkspaceSerialization, type BlocklyBlockData,
} from "@/lib/project-model/adapters/blockly-adapter";
import { RuntimeNode } from "@/components/runtime/runtime-node";
import type { ProjectModel, ProjectModelComponent } from "@/types/project";

const UI = ["circular-progress", "custom-progress", "date-picker", "floating-action-button", "linear-progressbar", "list-picker", "radio-button", "rating-bar", "slider", "snackbar", "spinner", "spotlight", "state-progress-bar", "time-picker"];
const LAYOUT = ["grid-view", "swipe-refresh-layout", "list-view-image-text", "bottom-navigation", "slide-menu-layout", "tab-layout", "view-pager", "view-flipper", "bottom-sheet", "chat-view", "gallery-viewer", "surface-view", "web-viewer"];
const DYNAMIC = ["dynamic-button", "dynamic-label", "dynamic-image", "dynamic-text-box", "dynamic-card-view", "dynamic-space"];
const UTILITIES = ["battery-utilities", "device-utilities", "keyguard-manager", "color-utilities", "resource-utilities", "cryptography", "audio-utilities", "image-utilities", "decoration"];
const ALL = [...UI, ...LAYOUT, ...DYNAMIC, ...UTILITIES];
const CONTAINERS = new Set(["grid-view", "swipe-refresh-layout", "slide-menu-layout", "tab-layout", "view-pager", "view-flipper", "bottom-sheet", "dynamic-card-view"]);

function emptyModel(components: ProjectModelComponent[] = [], logic?: ProjectModel["screens"][number]["logic"]): ProjectModel {
  return {
    schemaVersion: 1, revision: 1, type: "app", settings: { theme: "light" },
    screens: [{ id: "screen-home", name: "Home", components, ...(logic ? { logic } : {}) }],
    navigation: { startScreenId: "screen-home" }, variables: [], assets: [],
  };
}

describe("Batch 1 registry and catalog", () => {
  it("registers exactly 42 live Batch 1 components in the right categories", () => {
    expect(ALL).toHaveLength(42);
    expect([...BATCH1_TYPES].sort()).toEqual([...ALL].sort());
    const expectedCategory: Record<string, string> = {};
    UI.forEach((t) => { expectedCategory[t] = "ui"; });
    LAYOUT.forEach((t) => { expectedCategory[t] = "layout"; });
    DYNAMIC.forEach((t) => { expectedCategory[t] = "dynamic"; });
    UTILITIES.forEach((t) => { expectedCategory[t] = "utilities"; });
    for (const type of ALL) {
      const def = getDef(type);
      expect(def, type).toBeDefined();
      expect(def!.designed, type).toBeUndefined();
      expect(def!.category, type).toBe(expectedCategory[type]);
      expect(def!.container, type).toBe(CONTAINERS.has(type));
      expect(COMPONENT_DEFS.filter((d) => d.type === type)).toHaveLength(1);
    }
  });

  it("ships designer defaults (props + styles) for every live component", () => {
    for (const type of ALL) {
      const comp = newComponent(type);
      expect(comp, type).toBeDefined();
      expect(Object.keys(comp!.props ?? {}).length, type).toBeGreaterThan(0);
      const def = getDef(type)!;
      expect(def.propFields.length, type).toBeGreaterThan(0);
      const visual = !["battery-utilities", "device-utilities", "keyguard-manager", "color-utilities", "resource-utilities", "cryptography", "audio-utilities", "image-utilities"].includes(type);
      if (visual) expect(Object.keys(comp!.styles ?? {}).length, type).toBeGreaterThan(0);
      if (CONTAINERS.has(type)) expect(Array.isArray(comp!.children), type).toBe(true);
    }
  });

  it("lists every Batch 1 type in its matching Kodular catalog category", () => {
    const byType = new Map<string, string>();
    for (const cat of KODULAR_CATEGORIES) {
      for (const grp of cat.groups) {
        for (const item of grp.items) byType.set(item.type, cat.id);
      }
    }
    for (const type of ALL) {
      expect(byType.get(type), type).toBe(getDef(type)!.category);
    }
  });

  it("keeps the remaining five Utilities catalog rows honestly designed", () => {
    const util = KODULAR_CATEGORIES.find((c) => c.id === "utilities")!;
    const rows = util.groups.flatMap((g) => g.items).filter((i) => i.type !== "__import-extension");
    const live = rows.filter((i) => { const d = getDef(i.type); return !!d && !d.designed; });
    const designed = rows.filter((i) => { const d = getDef(i.type); return !d || !!d.designed; });
    expect(rows).toHaveLength(15);
    expect(live.map((i) => i.type).sort()).toEqual([...UTILITIES, "animation-utilities"].sort());
    expect(designed.map((i) => i.type).sort()).toEqual([
      "audio", "package-utilities", "screenshot", "shell", "wallpaper",
    ]);
    for (const row of designed) {
      expect(getDef(row.type)?.designed, row.type).toBeTruthy();
    }
    // No live Batch 1 component may carry a designed flag.
    for (const type of ALL) expect(getDef(type)?.designed, type).toBeUndefined();
  });

  it("exposes events with labels for interactive components", () => {
    const expected: Record<string, string[]> = {
      "floating-action-button": ["click"],
      "date-picker": ["change"],
      "time-picker": ["change"],
      "list-picker": ["change"],
      spinner: ["change"],
      "radio-button": ["change"],
      slider: ["change"],
      "rating-bar": ["change"],
      snackbar: ["click"],
      spotlight: ["close"],
      "swipe-refresh-layout": ["refresh"],
      "list-view-image-text": ["itemClick"],
      "bottom-navigation": ["itemClick"],
      "slide-menu-layout": ["itemClick"],
      "tab-layout": ["tabChange"],
      "view-pager": ["pageChange"],
      "view-flipper": ["pageChange"],
      "bottom-sheet": ["toggle"],
      "chat-view": ["itemClick"],
      "gallery-viewer": ["itemClick"],
      "surface-view": ["touch"],
      "web-viewer": ["load"],
      "dynamic-button": ["click"],
      "dynamic-text-box": ["change", "enter"],
      "keyguard-manager": ["change"],
      cryptography: ["done"],
      "audio-utilities": ["click"],
      "image-utilities": ["load"],
    };
    for (const [type, events] of Object.entries(expected)) {
      expect(eventsFor(type), type).toEqual(events);
      for (const ev of events) expect(EVENT_LABELS[ev], ev).toBeTruthy();
    }
  });
});

describe("Batch 1 Project IR save/load", () => {
  it("round-trips all Batch 1 components with props, styles and children through JSON", () => {
    const components = ALL.map((type) => {
      const comp = newComponent(type)!;
      if (type === "grid-view") comp.children = [newComponent("dynamic-label")!];
      if (type === "cryptography") comp.props = { ...comp.props, input: "save-me", algorithm: "Base64 encode" };
      return comp;
    });
    const model = emptyModel(components);
    const loaded = JSON.parse(JSON.stringify(model)) as ProjectModel;
    expect(loaded).toEqual(model);
    const grid = loaded.screens[0]!.components.find((c) => c.type === "grid-view")!;
    expect(grid.children?.[0]?.type).toBe("dynamic-label");
    const crypto = loaded.screens[0]!.components.find((c) => c.type === "cryptography")!;
    expect(crypto.props!.input).toBe("save-me");
    expect(crypto.props!.algorithm).toBe("Base64 encode");
    const slider = loaded.screens[0]!.components.find((c) => c.type === "slider")!;
    expect(slider.styles).toHaveProperty("color", "#5743d9");
  });
});

describe("Batch 1 runtime preview", () => {
  it("runs set-property/get-property and click events on Batch 1 components", () => {
    const button = newComponent("dynamic-button")!;
    const label = newComponent("dynamic-label")!;
    const model = emptyModel([button, label], {
      handlers: [
        {
          id: "h1", componentId: button.id, event: "click",
          body: [
            { id: "b1", kind: "statement", type: "set-property", inputs: { componentId: label.id, property: "text" }, slots: { value: { id: "v1", kind: "expression", type: "text", inputs: { value: "Clicked!" } } } },
            { id: "b2", kind: "statement", type: "set-property", inputs: { componentId: label.id, property: "visible" }, slots: { value: { id: "v2", kind: "expression", type: "boolean", inputs: { value: true } } } },
          ],
        },
        {
          id: "h2", componentId: "tabs-1", event: "tabChange",
          body: [{ id: "b3", kind: "statement", type: "set-property", inputs: { componentId: label.id, property: "text" }, slots: { value: { id: "v3", kind: "expression", type: "text", inputs: { value: "Tab changed" } } } }],
        },
      ],
    });
    const runtime = createRuntime(model, "screen-home", { onMessage: () => undefined, onNavigate: () => undefined });
    runtime.emit(button.id, "click");
    expect(runtime.getComponentProps(label.id)?.text).toBe("Clicked!");
    expect(runtime.getComponentProps(label.id)?.visible).toBe(true);
    runtime.emit("tabs-1", "tabChange");
    expect(runtime.getComponentProps(label.id)?.text).toBe("Tab changed");
    runtime.dispose();
  });

  it("handles real DOM clicks in the preview runtime and emits component events", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const tabs = { ...newComponent("tab-layout")!, props: { tabs: "One\nTwo", active: "One" } };
    const rating = { ...newComponent("rating-bar")!, props: { value: 2, max: 5 } };
    const emit = vi.fn();
    const setProps = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(createElement("div", null,
        createElement(RuntimeNode, { node: tabs, runtime: null, emit, setProps }),
        createElement(RuntimeNode, { node: rating, runtime: null, emit, setProps }),
      ));
    });
    const tabButtons = container.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    expect(tabButtons).toHaveLength(2);
    act(() => { tabButtons[1]!.click(); });
    expect(setProps).toHaveBeenCalledWith(tabs.id, { active: "Two" });
    expect(emit).toHaveBeenCalledWith(tabs.id, "tabChange");

    const ratingStars = container.querySelectorAll<HTMLButtonElement>('button[role="radio"]');
    expect(ratingStars).toHaveLength(5);
    act(() => { ratingStars[3]!.click(); });
    expect(setProps).toHaveBeenCalledWith(rating.id, { value: 4 });
    expect(emit).toHaveBeenCalledWith(rating.id, "change");

    act(() => { root.unmount(); });
    container.remove();
  });

  it("renders Batch 1 components to HTML with data-driven values and nested children", () => {
    const progress = { ...newComponent("circular-progress")!, props: { value: 75, label: "Upload" } };
    const button = { ...newComponent("dynamic-button")!, props: { label: "Press me", visible: true } };
    const label = { ...newComponent("dynamic-label")!, props: { text: "Child label", visible: true } };
    const grid = { ...newComponent("grid-view")!, props: { columns: 2 }, children: [label] };
    const crypto = { ...newComponent("cryptography")!, props: { input: "hello", algorithm: "SHA-256", lastResult: "", lastError: "" } };
    const model = emptyModel([progress, button, grid, crypto]);
    const runtime = createRuntime(model, "screen-home", { onMessage: () => undefined, onNavigate: () => undefined });
    const html = model.screens[0]!.components.map((node) => renderToStaticMarkup(
      createElement(RuntimeNode, { node, runtime, emit: () => undefined, setProps: () => undefined }),
    )).join("");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain("75%");
    expect(html).toContain("Press me");
    expect(html).toContain("Child label");
    expect(html).toContain("grid-template-columns:repeat(2, minmax(0, 1fr))");
    expect(html).toContain("Cryptography");
    expect(html).toContain("SHA-256");
    runtime.dispose();
  });
});

describe("Batch 1 Blockly ↔ Project IR sync", () => {
  it("round-trips a dynamic-button click handler with set-property on a dynamic-label", () => {
    const model = emptyModel([newComponent("dynamic-button")!, newComponent("dynamic-label")!]);
    const buttonId = model.screens[0]!.components[0]!.id;
    const labelId = model.screens[0]!.components[1]!.id;
    const valueBlock: BlocklyBlockData = { type: "text", id: "v1", fields: { VALUE: "From Blockly" }, inputs: {}, next: null };
    const setBlock: BlocklyBlockData = {
      type: "ideaven_set_text", id: "set1",
      fields: { COMPONENT: labelId, PROPERTY: "text" },
      inputs: { VALUE: { block: valueBlock } },
      next: null,
    };
    const clickBlock: BlocklyBlockData = {
      type: "ideaven_on_click", id: "evt1",
      fields: { COMPONENT: buttonId }, inputs: {},
      next: { block: setBlock },
    };
    const workspace: BlocklyWorkspaceSerialization = { blocks: { evt1: clickBlock, set1: setBlock, v1: valueBlock }, variables: [], version: 1 };
    const ir = convertBlocklyWorkspaceToIR(workspace, model, "screen-home");
    expect(ir.diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
    expect(ir.logic.handlers).toHaveLength(1);
    const handler = ir.logic.handlers[0]!;
    expect(handler.event).toBe("click");
    expect(handler.componentId).toBe(buttonId);
    const setProp = handler.body.find((b) => b.type === "set-property");
    expect(setProp?.inputs).toMatchObject({ componentId: labelId, property: "text" });

    const withLogic: ProjectModel = { ...model, screens: [{ ...model.screens[0]!, logic: ir.logic }] };
    const back = convertIRToBlocklyWorkspace(withLogic, "screen-home");
    expect(back.diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
    const blocks = Object.values(back.workspaceJson.blocks as Record<string, BlocklyBlockData>);
    expect(blocks.some((b) => b.type === "ideaven_on_click" && b.fields?.COMPONENT === buttonId)).toBe(true);
    expect(blocks.some((b) => b.type === "ideaven_set_text" && b.fields?.COMPONENT === labelId && b.fields?.PROPERTY === "text")).toBe(true);
  });
});

describe("Batch 1 helpers", () => {
  it("parses lines/items and clamps numeric values", () => {
    expect(b1Lines("A\n\n B \n")).toEqual(["A", "B"]);
    expect(b1Items("Title | Sub").map((i) => i.title)).toEqual(["Title"]);
    expect(b1Items("Title | Sub")[0]!.subtitle).toBe("Sub");
    expect(b1Number("abc", 7)).toBe(7);
    expect(b1Number(150, 0, 0, 100)).toBe(100);
    expect(b1Percent(-5)).toBe(0);
  });

  it("computes color info, Base64 and hashes", async () => {
    const info = b1ColorInfo("#fff");
    expect(info.hex).toBe("#ffffff");
    expect(info.rgb).toBe("rgb(255, 255, 255)");
    expect(info.luminance).toBe(1);
    expect(b1Base64Encode("hello")).toBe("aGVsbG8=");
    expect(b1Base64Decode("aGVsbG8=")).toBe("hello");
    const sha = await b1CryptoRun("SHA-256", "hello");
    expect(sha.error).toBe("");
    expect(sha.result).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
    const uuid = await b1CryptoRun("UUID", "");
    expect(uuid.result).toMatch(/^[0-9a-f-]{36}$/);
    const bad = await b1CryptoRun("Base64 decode", "!!!");
    expect(bad.error).not.toBe("");
  });
});
