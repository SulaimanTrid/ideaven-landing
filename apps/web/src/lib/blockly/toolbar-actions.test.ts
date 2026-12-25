import { describe, expect, it, vi } from "vitest";
import { runBlocklyToolbarAction, type BlocklyToolbarWorkspace } from "./toolbar-actions";

function fakeWorkspace() {
  const ws = {
    zoomCenter: vi.fn(),
    zoomToFit: vi.fn(),
    scrollCenter: vi.fn(),
    undo: vi.fn(),
    clear: vi.fn(),
  } satisfies BlocklyToolbarWorkspace;
  return ws;
}

describe("Blockly toolbar actions", () => {
  it("calls the real Blockly zoom APIs", () => {
    const ws = fakeWorkspace();
    const deps = { getSelected: () => null, confirm: () => true };
    runBlocklyToolbarAction("zoom-in", ws, deps);
    runBlocklyToolbarAction("zoom-out", ws, deps);
    runBlocklyToolbarAction("zoom-fit", ws, deps);
    runBlocklyToolbarAction("center", ws, deps);
    expect(ws.zoomCenter).toHaveBeenNthCalledWith(1, 1);
    expect(ws.zoomCenter).toHaveBeenNthCalledWith(2, -1);
    expect(ws.zoomToFit).toHaveBeenCalledTimes(1);
    expect(ws.scrollCenter).toHaveBeenCalledTimes(1);
  });

  it("maps undo/redo to workspace.undo(false/true)", () => {
    const ws = fakeWorkspace();
    const deps = { getSelected: () => null, confirm: () => true };
    runBlocklyToolbarAction("undo", ws, deps);
    runBlocklyToolbarAction("redo", ws, deps);
    expect(ws.undo).toHaveBeenNthCalledWith(1, false);
    expect(ws.undo).toHaveBeenNthCalledWith(2, true);
  });

  it("deletes the selected block only after confirmation", () => {
    const ws = fakeWorkspace();
    const dispose = vi.fn();
    let answer = false;
    const deps = { getSelected: () => ({ dispose }), confirm: () => answer };

    expect(runBlocklyToolbarAction("delete", ws, deps)).toBe(false);
    expect(dispose).not.toHaveBeenCalled();
    expect(ws.clear).not.toHaveBeenCalled();

    answer = true;
    expect(runBlocklyToolbarAction("delete", ws, deps)).toBe(true);
    expect(dispose).toHaveBeenCalledWith(false);
    expect(ws.clear).not.toHaveBeenCalled();
  });

  it("asks before clearing the workspace when nothing is selected", () => {
    const ws = fakeWorkspace();
    let answer = false;
    const deps = { getSelected: () => null, confirm: () => answer };
    expect(runBlocklyToolbarAction("delete", ws, deps)).toBe(false);
    expect(ws.clear).not.toHaveBeenCalled();
    answer = true;
    expect(runBlocklyToolbarAction("delete", ws, deps)).toBe(true);
    expect(ws.clear).toHaveBeenCalledTimes(1);
  });
});
