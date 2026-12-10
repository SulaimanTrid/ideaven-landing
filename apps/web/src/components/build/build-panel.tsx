"use client";

import { useCallback, useRef, useState } from "react";
import { useI18n, type TranslationKey } from "@/lib/i18n/i18n";
import {
  projectApi,
  type ProjectBuildEvent,
  type ProjectBuildLogEntry,
} from "@/lib/api";

/** The full build state set, in pipeline order (idle first). */
const STATES = [
  "idle",
  "validating",
  "source-validation",
  "resolving-dependencies",
  "compiling",
  "packaging",
  "verifying",
  "success",
  "failed",
  "cancelled",
] as const;

/** Error codes that have an i18n explanation (build.code.*). */
const KNOWN_CODES = new Set([
  "INVALID_STRUCTURE",
  "INVALID_BLOCKLY_WORKSPACE",
  "INVALID_SOURCE",
  "UNSUPPORTED_BLOCK",
  "INVALID_IMPORT",
  "MISSING_DEPENDENCY",
  "DEPENDENCY_REJECTED",
  "COMPILE_FAILED",
  "PACKAGE_FAILED",
  "VERIFY_FAILED",
  "BUILD_TIMEOUT",
  "BUILD_CANCELLED",
]);

type SourceProvider = () => {
  origin: "blockly" | "manual" | "ai";
  files: { path: string; content: string }[];
  blocklyWorkspace?: Record<string, unknown> | null;
};

/**
 * Project build panel: runs the REAL build pipeline (SSE) and shows the state
 * timeline plus structured logs (timestamp, stage, severity, error code,
 * human message). Nothing is faked — states and logs come only from the
 * server stream, and a build is never shown as successful unless the server
 * reports success.
 */
export function BuildPanel({
  projectId,
  getSource,
}: {
  projectId: string;
  getSource: SourceProvider;
}) {
  const { t } = useI18n();
  const [state, setState] = useState<string>("idle");
  const [logs, setLogs] = useState<ProjectBuildLogEntry[]>([]);
  const [result, setResult] = useState<{ ok: boolean; checksum?: string; size?: number; error?: string } | null>(null);
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async () => {
    if (running) return;
    setRunning(true);
    setLogs([]);
    setResult(null);
    setState("validating");
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await projectApi.buildStream(projectId, getSource(), (event: ProjectBuildEvent) => {
        if (event.type === "state" && event.state) setState(event.state);
        else if (event.type === "log" && event.entry) {
          setLogs((cur) => [...cur, event.entry as ProjectBuildLogEntry]);
          if (event.entry.severity === "error") setState(event.entry.stage === "success" ? "failed" : event.entry.stage);
        } else if (event.type === "result") {
          setResult({ ok: !!event.ok, checksum: event.checksum, size: event.size, error: event.error });
          setState(event.ok ? "success" : "failed");
        }
      }, controller.signal);
    } catch (err) {
      setState("failed");
      setResult({ ok: false, error: err instanceof Error ? err.message : "The build failed." });
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  }, [running, projectId, getSource]);

  const cancel = () => {
    abortRef.current?.abort();
  };

  const activeIndex = STATES.indexOf(state as (typeof STATES)[number]);

  return (
    <div className="flex h-full flex-col bg-canvas">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void run()}
            disabled={running}
            className="rounded-md bg-violet-deep px-3 py-1 text-[12px] font-medium text-white transition-colors hover:bg-violet focus-ring-violet disabled:opacity-60"
          >
            {running ? t("build.building") : t("build.run")}
          </button>
          {running ? (
            <button
              type="button"
              onClick={cancel}
              className="rounded-md border border-line px-2.5 py-1 text-[12px] text-fog transition-colors hover:bg-surface hover:text-ink focus-ring-violet"
            >
              {t("build.cancel")}
            </button>
          ) : null}
        </div>
        <span
          className={
            state === "success" ? "text-[12px] text-mint"
              : state === "failed" ? "text-[12px] text-rose"
                : state === "cancelled" ? "text-[12px] text-amber"
                  : "text-[12px] text-mist"
          }
        >
          {state}
        </span>
      </div>

      {/* State timeline */}
      <ol className="flex flex-wrap gap-1 border-b border-line px-3 py-2" aria-label="Build stages">
        {STATES.filter((s) => s !== "idle").map((s) => {
          const idx = STATES.indexOf(s);
          const done = activeIndex > idx || state === "success";
          const active = state === s;
          return (
            <li
              key={s}
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                active ? "bg-violet/20 text-violet"
                  : done ? "bg-mint/10 text-mint"
                    : "text-mist"
              }`}
            >
              {s}
            </li>
          );
        })}
      </ol>

      {result && !result.ok && result.error ? (
        <div role="alert" className="border-b border-rose/40 bg-rose/10 px-3 py-2 text-[11.5px] text-rose">
          {result.error}
        </div>
      ) : null}
      {result?.ok ? (
        <div className="border-b border-mint/40 bg-mint/10 px-3 py-2 text-[11.5px] text-mint">
          {t("build.succeeded")} · {result.size} bytes · sha256 {result.checksum}
        </div>
      ) : null}

      {/* Structured logs */}
      <ol
        className="min-h-0 flex-1 space-y-0.5 overflow-y-auto bg-code p-3 font-mono text-[11px] leading-5"
        aria-label="Build log"
      >
        {logs.length === 0 ? (
          <li className="text-mist">{t("build.noOutput")}</li>
        ) : (
          logs.map((entry, i) => (
            <li
              key={i}
              className={
                entry.severity === "error" ? "text-rose"
                  : entry.severity === "warn" ? "text-amber"
                    : "text-fog"
              }
            >
              <span className="text-mist">[{entry.stage}]</span>{" "}
              {entry.code && KNOWN_CODES.has(entry.code) ? (
                <span className="text-mist">
                  ({t(`build.code.${entry.code}` as TranslationKey)}){" "}
                </span>
              ) : null}
              {entry.message}
            </li>
          ))
        )}
      </ol>
    </div>
  );
}