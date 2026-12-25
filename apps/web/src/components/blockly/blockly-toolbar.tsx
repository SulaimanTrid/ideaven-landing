"use client";

import { Maximize, Redo2, Trash2, Undo2, ZoomIn, ZoomOut, Focus } from "lucide-react";
import type { BlocklyToolbarAction } from "@/lib/blockly/toolbar-actions";

interface ToolbarButton {
  action: BlocklyToolbarAction;
  label: string;
  title: string;
  Icon: typeof ZoomIn;
}

/**
 * Toolbar rendered as a normal flow strip above the Blockly workspace (never
 * an overlay), so it cannot cover blocks or controls on small screens. Every
 * button has a real action, a tooltip and an accessible label.
 */
const BUTTONS: ToolbarButton[] = [
  { action: "zoom-in", label: "Zoom in", title: "Zoom in (zoomCenter 1)", Icon: ZoomIn },
  { action: "zoom-out", label: "Zoom out", title: "Zoom out (zoomCenter -1)", Icon: ZoomOut },
  { action: "zoom-fit", label: "Zoom to fit", title: "Fit all blocks in view (zoomToFit)", Icon: Maximize },
  { action: "center", label: "Center workspace", title: "Center the workspace (scrollCenter)", Icon: Focus },
  { action: "undo", label: "Undo", title: "Undo the last block change", Icon: Undo2 },
  { action: "redo", label: "Redo", title: "Redo the last undone change", Icon: Redo2 },
  {
    action: "delete",
    label: "Delete block",
    title: "Delete the selected block, or clear the workspace (asks first)",
    Icon: Trash2,
  },
];

export function BlocklyToolbar({
  onAction,
  disabled = false,
}: {
  onAction: (action: BlocklyToolbarAction) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Blockly workspace tools"
      data-blockly-toolbar="true"
      className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-panel px-2 py-1.5 [scrollbar-width:thin]"
    >
      {BUTTONS.map(({ action, label, title, Icon }, index) => (
        <span key={action} className="inline-flex shrink-0 items-center">
          {action === "undo" || action === "delete" ? (
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-line" />
          ) : null}
          <button
            type="button"
            disabled={disabled}
            aria-label={label}
            title={title}
            data-blockly-toolbar-action={action}
            onClick={() => onAction(action)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-fog transition-colors hover:border-line hover:bg-surface hover:text-ink focus-ring-violet disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon size={15} aria-hidden="true" />
          </button>
          {index === BUTTONS.length - 1 ? null : null}
        </span>
      ))}
    </div>
  );
}
