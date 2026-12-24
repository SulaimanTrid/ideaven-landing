"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getIssues, getSentryStatus, subscribeIssues } from "@/lib/observability/sentry";

/**
 * Small, non-blocking Sentry indicator. It appears only after an error has
 * been captured, shows the engine/route it came from, and never covers the
 * primary controls (bottom-left, above the footer area). The status dot turns
 * cobalt when the event was delivered to Sentry and amber when Sentry has no
 * DSN configured (local capture only).
 */
const ENGINE_LABEL: Record<string, string> = {
  app: "App Engine",
  game: "2D Game Engine",
  "3d": "3D Game Engine",
  web: "IDEAVEN",
};

export function ErrorIndicator() {
  const issues = useSyncExternalStore(subscribeIssues, getIssues, getIssues);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(getSentryStatus());

  useEffect(() => {
    setStatus(getSentryStatus());
    const timer = window.setInterval(() => setStatus(getSentryStatus()), 2000);
    return () => window.clearInterval(timer);
  }, []);

  if (issues.length === 0) return null;
  const latest = issues[0]!;
  const delivered = Boolean(latest.sentryEventId);

  return (
    <div
      data-sentry-indicator="true"
      className="sentry-indicator fixed bottom-4 left-4 z-[70] max-w-[min(360px,calc(100vw-2rem))]"
      role="status"
      aria-live="polite"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-full border border-line bg-panel/95 px-3 py-2 text-left shadow-[0_18px_40px_-18px_rgb(28_31_38/0.4)] backdrop-blur-md transition-transform hover:-translate-y-0.5 focus-ring-violet"
      >
        <span
          aria-hidden="true"
          className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
            delivered ? "bg-cobalt/15 text-cobalt" : "bg-amber/15 text-amber"
          }`}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
            <path d="M12 8v5M12 16.5v.5" />
            <path d="M12 3 2.5 20h19L12 3Z" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] font-semibold text-ink">
            {delivered ? "Error tercatat di Sentry" : "Error tercatat"}
          </span>
          <span className="block truncate text-[11px] text-mist">
            {ENGINE_LABEL[latest.engine] ?? latest.engine} · {latest.route}
          </span>
        </span>
        {issues.length > 1 ? (
          <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] text-fog">{issues.length}</span>
        ) : null}
      </button>
      {open ? (
        <div className="mt-2 rounded-2xl border border-line bg-panel/97 p-2 shadow-[0_24px_60px_-24px_rgb(28_31_38/0.45)] backdrop-blur-md">
          <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto">
            {issues.map((issue) => (
              <li key={issue.id} className="rounded-xl bg-surface px-2.5 py-2">
                <p className="truncate text-[12px] font-medium text-ink">{issue.message}</p>
                <p className="mt-0.5 text-[10.5px] text-mist">
                  {ENGINE_LABEL[issue.engine] ?? issue.engine} · {new Date(issue.at).toLocaleTimeString()}
                  {issue.sentryEventId ? ` · event ${issue.sentryEventId.slice(0, 8)}` : ""}
                </p>
              </li>
            ))}
          </ul>
          <p className="px-2 pb-1 pt-2 text-[10.5px] leading-4 text-mist">
            {status.configured
              ? "Terkirim ke Sentry dengan tag engine, rute, dan rilis."
              : "Set NEXT_PUBLIC_SENTRY_DSN untuk mengirim event ke Sentry."}
          </p>
        </div>
      ) : null}
    </div>
  );
}
