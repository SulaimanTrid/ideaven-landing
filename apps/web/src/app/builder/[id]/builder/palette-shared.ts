"use client";

import { getDef } from "@/lib/project-model/registry";
import { locateComponent } from "@/lib/project-model/ops";
import { useBuilder, type DragPayload } from "./builder-context";

/**
 * Palette insertion helpers shared by the Kodular and classic palettes:
 * the drag payload for dropping a new component on the canvas, and
 * click-to-add into the selected container (or the screen root).
 */
export function usePaletteInsert() {
  const { model, activeScreenId, selectedId, actions, draggingRef } = useBuilder();

  const startDrag = (event: React.DragEvent, componentType: string) => {
    const payload: DragPayload = { kind: "new", componentType };
    draggingRef.current = payload;
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("text/plain", componentType);
  };

  const endDrag = () => {
    draggingRef.current = null;
  };

  const addTo = (componentType: string) => {
    const selected = selectedId ? locateComponent(model, selectedId) : undefined;
    const selectedIsContainer = selected ? getDef(selected.node.type)?.container === true : false;
    if (selected && selectedIsContainer) {
      actions.insertNew(componentType, {
        screenId: activeScreenId,
        parentId: selected.node.id,
        index: selected.node.children?.length ?? 0,
      });
      return;
    }
    const screen = model.screens.find((s) => s.id === activeScreenId);
    actions.insertNew(componentType, {
      screenId: activeScreenId,
      parentId: null,
      index: screen?.components.length ?? 0,
    });
  };

  return { startDrag, endDrag, addTo };
}
