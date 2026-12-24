"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BlocklyWorkspace, type BlocklyWorkspaceHandle } from "./blockly-workspace";
import { buildPreviewDoc } from "@/lib/blockly/blockly-preview";
import { validateCommand, type BridgeCommand } from "@/lib/blockly/runtime-bridge";
import { useI18n } from "@/lib/i18n/i18n";
import { BuildPanel } from "@/components/build/build-panel";

export interface BlocklyPersistence {
  load: () => Promise<Record<string, unknown> | null>;
  save: (workspace: Record<string, unknown>) => Promise<void>;
}

export type { BlocklyWorkspaceHandle } from "./blockly-workspace";

type View = "visual" | "code" | "preview" | "build" | "ai";

const VIEWS: { key: View; label: string }[] = [
  { key: "visual", label: "Visual" },
  { key: "code", label: "Code" },
  { key: "preview", label: "Preview" },
  { key: "build", label: "Build" },
  { key: "ai", label: "AI" },
];

/**
 * The Blockly editing mode: a real Blockly workspace, live JavaScript
 * generation, a sandboxed live preview, and an AI explainer — with explicit
 * visual/code synchronization rules.
 *
 * Persistence is injected so the same component serves the builder (API-backed)
 * and the standalone demo (localStorage-backed). The Blockly workspace is saved
 * separately from generated source; manual code edits mark the visual workspace
 * as out of sync and are never silently overwritten.
 */
export function BlocklyMode({
  persistence,
  onReady,
  projectId,
  projectType,
  locale,
  session,
  bridge,
  realPreview,
}: {
  persistence?: BlocklyPersistence;
  onReady?: (handle: BlocklyWorkspaceHandle) => void;
  projectId?: string;
  projectType?: string;
  locale?: string;
  /** Per-preview session nonce shared with the iframe shim. */
  session?: string;
  /** Validated-command sink (the real project runtime bridge). */
  bridge?: { onCommand: (cmd: BridgeCommand) => void };
  /** When provided, the Preview view renders the REAL runtime instead of the iframe DOM. */
  realPreview?: ReactNode;
}) {
  // Fall back to the active IDEAVEN language when no explicit locale is passed
  // (e.g. the no-auth /blockly playground), so the toolbox + block labels are
  // localized rather than hardcoded English.
  const i18n = useI18n();
  const activeLocale = locale ?? i18n.locale;
  const [view, setView] = useState<View>("visual");
  const [initial, setInitial] = useState<Record<string, unknown> | null>(null);
  const [loaded, setLoaded] = useState(!persistence);
  const [code, setCode] = useState("");
  const [previewCode, setPreviewCode] = useState("");
  const [manualCode, setManualCode] = useState<string | null>(null);
  const [outOfSync, setOutOfSync] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const handleRef = useRef<BlocklyWorkspaceHandle | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSaved = useRef<string>("");

  // Load the saved workspace once.
  useEffect(() => {
    if (!persistence) return;
    let alive = true;
    persistence
      .load()
      .then((ws) => {
        if (!alive) return;
        setInitial(ws);
        setLoaded(true);
      })
      .catch(() => {
        if (!alive) return;
        setLoaded(true);
        setSaveState("error");
      });
    return () => {
      alive = false;
    };
  }, [persistence]);

  const scheduleSave = useCallback(
    (workspace: Record<string, unknown>) => {
      if (!persistence) return;
      const serialized = JSON.stringify(workspace);
      if (serialized === lastSaved.current) return;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      setSaveState("saving");
      saveTimer.current = setTimeout(() => {
        persistence
          .save(workspace)
          .then(() => {
            lastSaved.current = serialized;
            setSaveState("saved");
          })
          .catch(() => setSaveState("error"));
      }, 800);
    },
    [persistence],
  );

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    [],
  );

  const handleChange = useCallback(
    (nextCode: string, workspace: Record<string, unknown>) => {
      setCode(nextCode);
      if (!outOfSync) setPreviewCode(nextCode);
      scheduleSave(workspace);
    },
    [outOfSync, scheduleSave],
  );

  const handleReady = useCallback(
    (handle: BlocklyWorkspaceHandle) => {
      handleRef.current = handle;
      onReady?.(handle);
    },
    [onReady],
  );

  // Listen for sandboxed preview messages (errors + score + runtime commands).
  // Only messages whose source is the preview iframe are trusted — a sandboxed
  // iframe has an opaque origin, so the source window identity is the reliable
  // check. Runtime commands are re-validated against the session nonce + schema
  // before they can touch the real project runtime.
  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;
  const keyHandlersRef = useRef(new Map<string, string>());
  const clickHandlersRef = useRef(new Map<string, string>());
  const eventHandlersRef = useRef(new Map<string, string>());
  const sessionRef = useRef(session);
  sessionRef.current = session;

  // Ask the sandboxed iframe to run a stored closure (keyboard/click handlers
  // only exist inside the sandbox). The parent never runs iframe code itself.
  const invoke = useCallback((handlerId: string) => {
    const win = iframeRef.current?.contentWindow;
    const s = sessionRef.current;
    if (win && s) win.postMessage({ type: "ideaven:invoke", session: s, handlerId }, "*");
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || typeof data !== "object") return;
      if (data.type === "ideaven-error" && typeof data.message === "string") {
        setPreviewError(data.message);
      } else if (data.type === "ideaven-score" && typeof data.score === "number") {
        setScore(data.score);
      } else if (data.type === "ideaven:cmd") {
        if (!session) return;
        const result = validateCommand(data, session);
        if (!result.ok) return;
        const op = result.cmd.op;
        if (op === "onKey") {
          keyHandlersRef.current.set(result.cmd.args.key as string, result.cmd.args.handlerId as string);
          return;
        }
        if (op === "onClick") {
          clickHandlersRef.current.set(result.cmd.args.id as string, result.cmd.args.handlerId as string);
          return;
        }
        if (op === "onEvent") {
          eventHandlersRef.current.set(
            `${String(result.cmd.args.id ?? "")}:${String(result.cmd.args.event)}`,
            result.cmd.args.handlerId as string,
          );
          return;
        }
        bridgeRef.current?.onCommand(result.cmd);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [session]);

  // Drive keyboard handlers: the real runtime owns the keyboard; on a matching
  // key we ask the iframe to execute the generated closure.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const handlerId = keyHandlersRef.current.get(event.key);
      if (handlerId) invoke(handlerId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [invoke]);

  // Drive click handlers: the builder runtime dispatches this event when a
  // component click fires, so the generated onClick closure runs.
  useEffect(() => {
    const onClick = (event: Event) => {
      const id = (event as CustomEvent<{ id: string }>).detail?.id;
      const handlerId = id ? clickHandlersRef.current.get(id) : undefined;
      if (handlerId) invoke(handlerId);
    };
    window.addEventListener("ideaven:runtime-click", onClick);
    return () => window.removeEventListener("ideaven:runtime-click", onClick);
  }, [invoke]);

  // Drive generic handlers (change, itemClick, tabChange, pageChange, toggle,
  // close, refresh, load, done, enter, timer, location, shake, touch): the
  // builder runtime dispatches this event for every component emit.
  useEffect(() => {
    const onRuntimeEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ componentId?: string | null; event?: string }>).detail;
      if (!detail?.event) return;
      const key = `${detail.componentId ?? ""}:${detail.event}`;
      const handlerId = eventHandlersRef.current.get(key);
      if (handlerId) invoke(handlerId);
    };
    window.addEventListener("ideaven:runtime-event", onRuntimeEvent);
    return () => window.removeEventListener("ideaven:runtime-event", onRuntimeEvent);
  }, [invoke]);

  const srcDoc = useMemo(
    () => buildPreviewDoc({ code: previewCode || "// Add blocks in the Visual tab to generate code.", session }),
    [previewCode, session],
  );

  const runPreview = useCallback(() => {
    setPreviewError(null);
    setScore(null);
    keyHandlersRef.current.clear();
    clickHandlersRef.current.clear();
    eventHandlersRef.current.clear();
    setPreviewCode(manualCode ?? code);
    setView("preview");
  }, [manualCode, code]);

  const editCode = (value: string) => {
    setManualCode(value);
    setOutOfSync(true);
    setPreviewCode(value);
  };

  const regenerate = () => {
    setManualCode(null);
    setOutOfSync(false);
    setPreviewCode(code);
  };

  // Source for the real build pipeline: Blockly-generated (or manually edited)
  // code plus the serialized workspace, with the origin preserved.
  const getBuildSource = useCallback(
    () => ({
      origin: (outOfSync || manualCode !== null ? "manual" : "blockly") as "manual" | "blockly",
      files: [{ path: "main.js", content: manualCode ?? handleRef.current?.code() ?? code }],
      blocklyWorkspace: handleRef.current?.serialize() ?? null,
    }),
    [outOfSync, manualCode, code],
  );

  if (!loaded) {
    return (
      <div className="flex h-full items-center justify-center bg-canvas text-[13px] text-mist">
        Loading workspace…
      </div>
    );
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-canvas">
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
        <div className="flex items-center gap-1 rounded-lg border border-line bg-panel p-0.5">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              onClick={() => (v.key === "preview" ? runPreview() : setView(v.key))}
              aria-current={view === v.key ? "page" : undefined}
              className={`rounded-md px-3 py-1 text-[12.5px] font-medium transition-colors focus-ring-violet ${
                view === v.key ? "bg-surface-strong text-ink" : "text-mist hover:text-fog"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-[11.5px]">
          {outOfSync ? (
            <span className="rounded border border-amber/40 bg-amber/10 px-2 py-0.5 text-amber">
              Code edited — blocks out of sync
            </span>
          ) : null}
          <span
            className={
              saveState === "error" ? "text-rose" : saveState === "saving" ? "text-amber" : "text-mist"
            }
          >
            {saveState === "saving"
              ? "Saving…"
              : saveState === "saved"
                ? "Saved"
                : saveState === "error"
                  ? "Save failed"
                  : ""}
          </span>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        {/* Blockly stays mounted to preserve workspace state across views. */}
        <div className="absolute inset-0" style={{ display: view === "visual" ? "block" : "none" }}>
          <BlocklyWorkspace initial={initial} projectType={projectType} locale={activeLocale} onChange={handleChange} onReady={handleReady} />
        </div>

        {view === "code" ? (
          <div className="absolute inset-0 flex flex-col bg-canvas">
            <div className="flex items-center justify-between border-b border-line px-3 py-2">
              <p className="text-[12px] text-fog">
                Generated JavaScript <span className="text-mist">· editable</span>
              </p>
              <div className="flex items-center gap-2">
                {outOfSync ? (
                  <button
                    type="button"
                    onClick={regenerate}
                    className="rounded-md border border-line px-2.5 py-1 text-[12px] text-fog transition-colors hover:bg-surface hover:text-ink focus-ring-violet"
                  >
                    Regenerate from blocks
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={runPreview}
                  className="rounded-md bg-violet-deep px-2.5 py-1 text-[12px] font-medium text-white transition-colors hover:bg-violet focus-ring-violet"
                >
                  Run
                </button>
              </div>
            </div>
            <textarea
              value={manualCode ?? code}
              onChange={(e) => editCode(e.target.value)}
              spellCheck={false}
              aria-label="Generated JavaScript source"
              className="min-h-0 flex-1 resize-none bg-[#0b0e16] p-3 font-mono text-[12px] leading-5 text-ink outline-none"
            />
          </div>
        ) : null}

        {view === "preview" ? (
          <div className="absolute inset-0 flex flex-col bg-canvas">
            <div className="flex items-center justify-between border-b border-line px-3 py-2">
              <p className="text-[12px] text-fog">
                Live preview {score !== null ? <span className="text-mint">· score {score}</span> : null}
              </p>
              <button
                type="button"
                onClick={runPreview}
                className="rounded-md border border-line px-2.5 py-1 text-[12px] text-fog transition-colors hover:bg-surface hover:text-ink focus-ring-violet"
              >
                Restart
              </button>
            </div>
            {previewError ? (
              <div role="alert" className="border-b border-rose/40 bg-rose/10 px-3 py-2 font-mono text-[11.5px] text-rose">
                {previewError}
              </div>
            ) : null}
            {realPreview ? (
              <>
                {/* The REAL project runtime renders the scene; the sandboxed
                    iframe is the hidden program executor that emits bridge
                    commands. One scene, one runtime — no parallel engine. */}
                <div className="relative min-h-0 flex-1">{realPreview}</div>
                <div className="pointer-events-none absolute h-0 w-0 overflow-hidden" aria-hidden="true">
                  <iframe
                    ref={iframeRef}
                    title="Blockly program runner"
                    sandbox="allow-scripts"
                    srcDoc={srcDoc}
                    className="h-0 w-0 border-0"
                  />
                </div>
              </>
            ) : (
              <iframe
                ref={iframeRef}
                title="Blockly app preview"
                sandbox="allow-scripts"
                srcDoc={srcDoc}
                className="min-h-0 flex-1 border-0 bg-[#0c1120]"
              />
            )}
          </div>
        ) : null}

        {view === "build" ? (
          <div className="absolute inset-0">
            {projectId ? (
              <BuildPanel projectId={projectId} getSource={getBuildSource} />
            ) : (
              <div className="flex h-full items-center justify-center bg-canvas p-6 text-center text-[13px] text-mist">
                Building requires a saved project. Open this mode from the builder.
              </div>
            )}
          </div>
        ) : null}

        {view === "ai" ? (
          <div className="absolute inset-0 overflow-y-auto bg-canvas p-4">
            <h3 className="text-[14px] font-semibold text-ink">AI assistant</h3>
            <p className="mt-2 max-w-[640px] text-[13px] leading-6 text-fog">
              The assistant reads the current workspace and generated source to explain what your
              blocks do. It proposes changes as a diff you review and apply explicitly — it never
              overwrites your blocks or manual code edits without approval.
            </p>
            <div className="mt-4 rounded-xl border border-line bg-panel p-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-mist">Current program</p>
              <pre className="mt-2 max-h-[240px] overflow-auto whitespace-pre-wrap font-mono text-[11.5px] leading-5 text-fog">
{code || "// No blocks yet."}
              </pre>
            </div>
            <p className="mt-4 text-[12px] text-mist">
              Tip: use the Visual tab to build, Code to fine-tune, and Preview to run.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}