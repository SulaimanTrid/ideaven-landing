/**
 * Blockly workspace toolbar actions (Phase 4).
 *
 * These wrap the real Blockly 11 WorkspaceSvg APIs so every toolbar button
 * has a concrete effect: zoomCenter(1) / zoomCenter(-1), zoomToFit(),
 * scrollCenter(), undo(false) / undo(true), and delete/clear with an explicit
 * confirmation. Search-blocks is intentionally absent: Blockly 11.2.1 has no
 * toolbox search API, so we do not render a button without a real action.
 */

export type BlocklyToolbarAction =
  | "zoom-in"
  | "zoom-out"
  | "zoom-fit"
  | "center"
  | "undo"
  | "redo"
  | "delete";

export interface BlocklyToolbarWorkspace {
  zoomCenter(delta: number): void;
  zoomToFit(): void;
  scrollCenter(): void;
  undo(redo: boolean): void;
  clear(): void;
  trashcan?: { emptyContents?: () => void } | null;
}

export interface BlocklyToolbarDeps {
  /** Blockly.getSelected(): the block instance currently selected, if any. */
  getSelected: () => { dispose: (healStack?: boolean) => void } | null;
  /** Confirmation dialog. Returns true to proceed. */
  confirm: (message: string) => boolean;
}

/** Runs one toolbar action against the live workspace. Returns true if it did something. */
export function runBlocklyToolbarAction(
  action: BlocklyToolbarAction,
  workspace: BlocklyToolbarWorkspace,
  deps: BlocklyToolbarDeps,
): boolean {
  switch (action) {
    case "zoom-in":
      workspace.zoomCenter(1);
      return true;
    case "zoom-out":
      workspace.zoomCenter(-1);
      return true;
    case "zoom-fit":
      workspace.zoomToFit();
      return true;
    case "center":
      workspace.scrollCenter();
      return true;
    case "undo":
      workspace.undo(false);
      return true;
    case "redo":
      workspace.undo(true);
      return true;
    case "delete": {
      const selected = deps.getSelected();
      if (selected) {
        if (!deps.confirm("Delete the selected block? You can undo this with Undo.")) return false;
        selected.dispose(false);
        return true;
      }
      if (!deps.confirm("The workspace has no selected block. Clear ALL blocks? You can undo this with Undo.")) {
        return false;
      }
      workspace.clear();
      return true;
    }
    default:
      return false;
  }
}
