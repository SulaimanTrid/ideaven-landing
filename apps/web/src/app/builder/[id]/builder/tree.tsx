"use client";

import { useState } from "react";
import { getDef } from "@/lib/project-model/registry";
import { useBuilder, componentLabel, type DragPayload } from "./builder-context";
import type { ProjectModelComponent } from "@/types/project";
import {
  IconChevronLeft,
  IconCopy,
  IconTrash,
} from "@/components/visuals/icons";

/**
 * The layer tree: the screen's component hierarchy with selection, expand/
 * collapse, reorder (up/down within the parent), duplicate, delete, and
 * drag-to-canvas for moving/nesting.
 */
export function ComponentTree() {
  const { model, activeScreenId } = useBuilder();
  const screen = model.screens.find((s) => s.id === activeScreenId) ?? model.screens[0];
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const toggle = (id: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (!screen || screen.components.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 px-3 py-8 text-center">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" className="text-mist/50" aria-hidden="true">
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <path d="M3.27 6.96L12 12.01l8.73-5.05" />
          <path d="M12 22.08V12" />
        </svg>
        <p className="text-[12px] leading-5 text-mist max-w-[200px]">
          Nothing on this screen yet. Drag a component from the palette onto the canvas, or click a component in the palette to add it.
        </p>
      </div>
    );
  }

  return (
    <ul className="flex flex-col gap-px p-1.5" role="tree" aria-label="Component tree">
      {screen.components.map((node) => (
        <TreeRow
          key={node.id}
          node={node}
          depth={0}
          collapsed={collapsed}
          onToggle={toggle}
        />
      ))}
    </ul>
  );
}

function TreeRow({
  node,
  depth,
  collapsed,
  onToggle,
}: {
  node: ProjectModelComponent;
  depth: number;
  collapsed: Set<string>;
  onToggle: (id: string) => void;
}) {
  const { model, activeScreenId, selectedId, select, actions, draggingRef } = useBuilder();
  const def = getDef(node.type);
  const selected = selectedId === node.id;
  const hasChildren = (node.children ?? []).length > 0;
  const isCollapsed = collapsed.has(node.id);

  const onDragStart = (event: React.DragEvent) => {
    const payload: DragPayload = { kind: "move", componentId: node.id, screenId: activeScreenId };
    draggingRef.current = payload;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", node.id);
  };

  return (
    <li role="treeitem" aria-expanded={hasChildren ? !isCollapsed : undefined}>
      <div
        draggable
        onDragStart={onDragStart}
        onDragEnd={() => {
          draggingRef.current = null;
        }}
        title="Drag to reorder or move to canvas"
        onClick={() => select(node.id)}
        className={`group flex h-7 cursor-default items-center gap-1 rounded-md pr-1 text-[12px] transition-colors focus-ring-violet ${
          selected ? "bg-violet/10 text-ink outline outline-1 outline-violet/30" : "text-fog hover:bg-surface"
        }`}
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        {hasChildren ? (
          <button
            type="button"
            aria-label={isCollapsed ? `Expand ${componentLabel(node)}` : `Collapse ${componentLabel(node)}`}
            onClick={(event) => {
              event.stopPropagation();
              onToggle(node.id);
            }}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-mist hover:text-ink hover:bg-surface focus-ring-violet transition-colors"
            aria-expanded={!isCollapsed}
          >
            <IconChevronLeft
              size={12}
              style={{ transform: isCollapsed ? "rotate(-90deg)" : undefined }}
            />
          </button>
        ) : (
          <span className="w-6 shrink-0" />
        )}

        <span className="shrink-0 text-fog group-hover:text-mist transition-colors">
          {def ? <def.glyph size={12} /> : "?"}
        </span>
        <span className="min-w-0 flex-1 truncate" title={componentLabel(node)}>
          <span className="font-medium">{componentLabel(node)}</span>
          <span className="ml-1.5 text-[10px] text-mist">{def?.label ?? node.type}</span>
        </span>

        <span className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <TreeButton
            label={`Move ${componentLabel(node)} up in parent`}
            onClick={() => actions.reorder(node.id, -1)}
            disabled={!actions.canReorder(node.id, -1)}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M12 19V5m-6 6 6-6 6 6" />
            </svg>
          </TreeButton>
          <TreeButton
            label={`Move ${componentLabel(node)} down in parent`}
            onClick={() => actions.reorder(node.id, 1)}
            disabled={!actions.canReorder(node.id, 1)}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14m-6-6 6 6 6-6" />
            </svg>
          </TreeButton>
          <TreeButton
            label={`Duplicate ${componentLabel(node)}`}
            onClick={() => actions.duplicateComponent(node.id)}
          >
            <IconCopy size={12} />
          </TreeButton>
          <TreeButton
            label={`Delete ${componentLabel(node)}`}
            danger
            onClick={() => actions.removeComponent(node.id)}
          >
            <IconTrash size={12} />
          </TreeButton>
        </span>
      </div>

      {hasChildren && !isCollapsed ? (
        <ul role="group" className="flex flex-col gap-px pl-1 border-l border-line/30">
          {node.children!.map((child) => (
            <TreeRow key={child.id} node={child} depth={depth + 1} collapsed={collapsed} onToggle={onToggle} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function TreeButton({
  label,
  danger,
  disabled,
  onClick,
  children,
}: {
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        if (!disabled) onClick();
      }}
      className={`flex h-5 w-5 items-center justify-center rounded text-mist transition-colors focus-ring-violet ${
        disabled ? "opacity-30 cursor-not-allowed"
        : danger ? "hover:bg-rose/10 hover:text-rose"
        : "hover:bg-surface-strong hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
