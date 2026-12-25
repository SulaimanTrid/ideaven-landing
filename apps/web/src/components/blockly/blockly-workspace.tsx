"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { buildToolbox, defineIdeavenBlocks, ideavenTheme } from "@/lib/blockly/ideaven-blocks";
import { BlocklyToolbar } from "./blockly-toolbar";
import {
  runBlocklyToolbarAction,
  type BlocklyToolbarAction,
  type BlocklyToolbarWorkspace,
} from "@/lib/blockly/toolbar-actions";

export interface BlocklyWorkspaceHandle {
  /** Current generated JavaScript. */
  code: () => string;
  /** Current serialized workspace (Blockly JSON). */
  serialize: () => Record<string, unknown>;
  /** Replace the workspace with a serialized document. */
  load: (json: Record<string, unknown>) => void;
}

export interface BlocklyWorkspaceProps {
  /** Serialized workspace to restore on mount (from persistence). */
  initial?: Record<string, unknown> | null;
  /** Project type ("app" | "game" | "3d") — selects the toolbox category set. */
  projectType?: string;
  /** Blockly message locale ("en" | "id"); defaults to English. */
  locale?: string;
  /** Fired (already debounced by the caller if desired) on any block change. */
  onChange?: (code: string, workspace: Record<string, unknown>) => void;
  /** Fired once the workspace is mounted and ready. */
  onReady?: (handle: BlocklyWorkspaceHandle) => void;
}

/**
 * A real Google Blockly workspace (WorkspaceSvg) mounted into the DOM.
 *
 * Blockly touches `document` at import time, so it is imported dynamically
 * inside the effect (browser only) — the server render emits an empty host and
 * never loads Blockly. The workspace is disposed on unmount and resized via a
 * ResizeObserver, so no instance leaks and the canvas follows layout changes.
 */
export function BlocklyWorkspace({ initial, projectType, locale, onChange, onReady }: BlocklyWorkspaceProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  const onReadyRef = useRef(onReady);
  const initialRef = useRef(initial);
  const projectTypeRef = useRef(projectType);
  const localeRef = useRef(locale);
  // Latest serialized workspace — used to restore edits when the workspace is
  // rebuilt (e.g. the active language changes at runtime).
  const latestRef = useRef<Record<string, unknown> | null>(initial ?? null);
  const workspaceRef = useRef<BlocklyToolbarWorkspace | null>(null);
  const getSelectedRef = useRef<() => { dispose: (healStack?: boolean) => void } | null>(() => null);
  const [ready, setReady] = useState(false);

  const handleToolbarAction = useCallback((action: BlocklyToolbarAction) => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    runBlocklyToolbarAction(action, workspace, {
      getSelected: () => getSelectedRef.current(),
      confirm: (message) => window.confirm(message),
    });
  }, []);

  useEffect(() => {
    onChangeRef.current = onChange;
    onReadyRef.current = onReady;
  });

  useEffect(() => {
    let disposed = false;
    let workspace: { dispose: () => void; setTheme?: (theme: any) => void } | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let themeObserver: MutationObserver | null = null;

    (async () => {
      // `blockly/blocks` registers the standard block definitions; a message
      // file provides their localized text — both are required for the built-in
      // toolbox categories (Logic/Loops/Math/…) to render. The locale follows
      // IDEAVEN's active language (id/en) rather than hardcoding English.
      const [Blockly, js, , en] = await Promise.all([
        import("blockly"),
        import("blockly/javascript"),
        import("blockly/blocks"),
        import("blockly/msg/en"),
      ]);
      if (disposed || !hostRef.current) return;

      let messages: any;
      if (localeRef.current === "id") {
        const idMod: any = await import("blockly/msg/id");
        messages = idMod.default ?? idMod;
      } else {
        messages = (en as any).default ?? en;
      }
      Blockly.setLocale(messages);
      defineIdeavenBlocks(Blockly, js.javascriptGenerator, localeRef.current);

      // Detect IDEAVEN theme from the document's data-theme attribute.
      // Defaults to dark when no attribute is present.
      const isDark = document.documentElement.dataset.theme !== "light";
      const gridColour = isDark ? "#1b2438" : "#cbd2e0";

      const created = Blockly.inject(hostRef.current, {
        toolbox: buildToolbox(Blockly, projectTypeRef.current, localeRef.current),
        theme: ideavenTheme(Blockly, isDark),
        renderer: "zelos",
        grid: { spacing: 24, length: 1, colour: gridColour, snap: true },
        // Built-in zoom controls are replaced by the accessible toolbar above.
        zoom: { controls: false, wheel: true, startScale: 0.9, maxScale: 2, minScale: 0.3, scaleSpeed: 1.1 },
        trashcan: true,
        move: { scrollbars: true, wheel: true },
        sounds: false,
      });
      workspace = created;
      workspaceRef.current = created as unknown as BlocklyToolbarWorkspace;
      getSelectedRef.current = () =>
        ((Blockly as unknown as { getSelected?: () => { dispose: (healStack?: boolean) => void } | null }).getSelected?.() ?? null);
      setReady(true);

      // Watch for IDEAVEN theme changes (light/dark toggle) and apply them
      // to the running Blockly workspace without resetting block state.
      themeObserver = new MutationObserver(() => {
        if (disposed || !workspace || !workspace.setTheme) return;
        const nextDark = document.documentElement.dataset.theme !== "light";
        try {
          workspace.setTheme(ideavenTheme(Blockly, nextDark));
          Blockly.svgResize(created);
        } catch {
          // Theme switch must never brick the editor.
        }
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });

      const restore = latestRef.current ?? initialRef.current;
      if (restore) {
        try {
          Blockly.serialization.workspaces.load(restore, created);
        } catch (error) {
          // A corrupt saved workspace must not brick the editor: start clean.
          // Log it so invalid serialized workspaces are diagnosable.
          console.warn("Blockly workspace could not be restored:", error);
        }
      }

      const emit = () => {
        if (disposed) return;
        const code = js.javascriptGenerator.workspaceToCode(created);
        const serialized = Blockly.serialization.workspaces.save(created) as Record<string, unknown>;
        latestRef.current = serialized;
        onChangeRef.current?.(code, serialized);
      };

      created.addChangeListener((event: { isUiEvent?: boolean }) => {
        if (event.isUiEvent) return;
        emit();
      });

      resizeObserver = new ResizeObserver(() => {
        if (!disposed) Blockly.svgResize(created);
      });
      if (hostRef.current) resizeObserver.observe(hostRef.current);

      onReadyRef.current?.({
        code: () => js.javascriptGenerator.workspaceToCode(created),
        serialize: () => Blockly.serialization.workspaces.save(created) as Record<string, unknown>,
        load: (json) => Blockly.serialization.workspaces.load(json, created),
      });

      emit();
    })();

    return () => {
      disposed = true;
      themeObserver?.disconnect();
      resizeObserver?.disconnect();
      workspace?.dispose();
      workspace = null;
      workspaceRef.current = null;
      setReady(false);
    };
    // Rebuild when the active language changes so the toolbox + block labels
    // re-render in the new locale; the latest workspace is restored.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <BlocklyToolbar onAction={handleToolbarAction} disabled={!ready} />
      <div
        ref={hostRef}
        className="min-h-0 w-full flex-1 touch-none"
        aria-label="Blockly block workspace"
      />
    </div>
  );
}