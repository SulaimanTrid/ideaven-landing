import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BlocklyToolbar } from "./blockly-toolbar";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("BlocklyToolbar", () => {
  it("renders one button per real action with label and tooltip, no search button", () => {
    act(() => {
      root.render(<BlocklyToolbar onAction={() => {}} />);
    });
    const toolbar = container.querySelector('[data-blockly-toolbar="true"]');
    expect(toolbar?.getAttribute("role")).toBe("toolbar");
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>("button"));
    const actions = buttons.map((b) => b.getAttribute("data-blockly-toolbar-action"));
    expect(actions).toEqual([
      "zoom-in",
      "zoom-out",
      "zoom-fit",
      "center",
      "undo",
      "redo",
      "delete",
    ]);
    // Blockly 11 has no toolbox search API — we must not show a dead control.
    expect(actions).not.toContain("search");
    for (const button of buttons) {
      expect(button.getAttribute("aria-label")).toBeTruthy();
      expect(button.getAttribute("title")).toBeTruthy();
      expect(button.getAttribute("type")).toBe("button");
    }
  });

  it("forwards clicks to the action handler", () => {
    const onAction = vi.fn();
    act(() => {
      root.render(<BlocklyToolbar onAction={onAction} />);
    });
    const zoomIn = container.querySelector<HTMLButtonElement>(
      '[data-blockly-toolbar-action="zoom-in"]',
    )!;
    act(() => {
      zoomIn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onAction).toHaveBeenCalledWith("zoom-in");
  });

  it("disables all controls until the workspace is ready", () => {
    act(() => {
      root.render(<BlocklyToolbar onAction={() => {}} disabled />);
    });
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>("button"));
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });
});
