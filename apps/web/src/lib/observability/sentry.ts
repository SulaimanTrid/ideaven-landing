"use client";

/**
 * Sentry error observability for every IDEAVEN surface.
 *
 * The browser SDK is loaded lazily (dynamic import) so it adds nothing to the
 * initial page payload, and only when NEXT_PUBLIC_SENTRY_DSN is configured.
 * Errors raised before the SDK finishes loading are buffered and flushed after
 * init, so nothing is lost. Every event carries the engine tag (app | game |
 * 3d | web) plus the current route, which is what lets the Sentry dashboard
 * show WHERE a user hit an error (engine, screen, release, browser).
 *
 * The in-app Sentry indicator (ErrorIndicator) subscribes to the same store,
 * so a user sees "error recorded" while the event is on its way to Sentry.
 */

export type EngineTag = "app" | "game" | "3d" | "web";

export interface CapturedIssue {
  id: string;
  message: string;
  engine: EngineTag;
  route: string;
  at: number;
  sentryEventId: string | null;
}

interface SentryLike {
  init: (options: Record<string, unknown>) => void;
  captureException: (error: unknown, hint?: Record<string, unknown>) => string;
  captureMessage: (message: string, hint?: Record<string, unknown>) => string;
  addBreadcrumb: (breadcrumb: Record<string, unknown>) => void;
  setTag: (key: string, value: string) => void;
  setUser: (user: Record<string, unknown> | null) => void;
  withScope: (cb: (scope: { setTag: (k: string, v: string) => void; setLevel: (l: string) => void }) => void) => void;
}

interface SentryState {
  started: boolean;
  configured: boolean;
  sdk: SentryLike | null;
  issues: CapturedIssue[];
  pending: { error: unknown; engine: EngineTag; route: string; context?: Record<string, unknown> }[];
}

const state: SentryState = {
  started: false,
  configured: false,
  sdk: null,
  issues: [],
  pending: [],
};

const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* never let a UI listener break error reporting */
    }
  }
}

export function subscribeIssues(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getIssues(): CapturedIssue[] {
  return state.issues;
}

export function getSentryStatus(): { configured: boolean; started: boolean; sdkLoaded: boolean } {
  return { configured: state.configured, started: state.started, sdkLoaded: state.sdk !== null };
}

function pushIssue(issue: CapturedIssue) {
  state.issues = [issue, ...state.issues].slice(0, 20);
  notify();
}

/** Tag the active engine (called by the builder when the project type is known). */
let currentEngine: EngineTag = "web";
export function setObservabilityEngine(engine: EngineTag) {
  currentEngine = engine;
  if (state.sdk) {
    try {
      state.sdk.setTag("ideaven.engine", engine);
    } catch {
      /* ignore */
    }
  }
}
export function getObservabilityEngine(): EngineTag {
  return currentEngine;
}

function engineFromPath(path: string): EngineTag {
  if (path.startsWith("/builder")) return currentEngine === "web" ? "app" : currentEngine;
  return "web";
}

function routeNow(): string {
  if (typeof window === "undefined") return "/";
  return window.location.pathname + window.location.search;
}

export function captureError(
  error: unknown,
  options?: { engine?: EngineTag; context?: Record<string, unknown>; level?: "error" | "warning" | "info" },
): string | null {
  const engine = options?.engine ?? engineFromPath(routeNow());
  const route = routeNow();
  const message =
    error instanceof Error
      ? error.message || error.name
      : typeof error === "string"
        ? error
        : "Unknown error";

  const issue: CapturedIssue = {
    id: `issue_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    message: message.slice(0, 240),
    engine,
    route,
    at: Date.now(),
    sentryEventId: null,
  };

  if (!state.sdk) {
    state.pending.push({ error, engine, route, context: options?.context });
    pushIssue(issue);
    void ensureSentry();
    return null;
  }

  try {
    let eventId: string | null = null;
    state.sdk.withScope((scope) => {
      scope.setTag("ideaven.engine", engine);
      scope.setTag("ideaven.route", route);
      if (options?.level) scope.setLevel(options.level);
      if (error instanceof Error) eventId = state.sdk!.captureException(error, { extra: options?.context });
      else eventId = state.sdk!.captureMessage(message, { level: options?.level ?? "error", extra: options?.context });
    });
    if (eventId) {
      const updated = { ...issue, sentryEventId: eventId };
      state.issues = [updated, ...state.issues.filter((i) => i.id !== issue.id)].slice(0, 20);
      notify();
    }
    return eventId;
  } catch {
    pushIssue(issue);
    return null;
  }
}

export function addBreadcrumb(category: string, message: string, data?: Record<string, unknown>) {
  if (!state.sdk) return;
  try {
    state.sdk.addBreadcrumb({ category, message, level: "info", data });
  } catch {
    /* ignore */
  }
}

let initPromise: Promise<void> | null = null;

export function ensureSentry(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (initPromise) return initPromise;
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN ?? "";
  state.configured = Boolean(dsn);
  state.started = true;
  if (!dsn) {
    notify();
    return Promise.resolve();
  }
  initPromise = (async () => {
    try {
      const Sentry = (await import("@sentry/browser")) as unknown as SentryLike;
      Sentry.init({
        dsn,
        environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? (process.env.NODE_ENV === "production" ? "production" : "development"),
        release: process.env.NEXT_PUBLIC_SENTRY_RELEASE ?? "ideaven-web",
        tracesSampleRate: 0.1,
        replaysSessionSampleRate: 0,
        replaysOnErrorSampleRate: 0,
        sendDefaultPii: false,
        initialScope: {
          tags: { "ideaven.engine": currentEngine, "ideaven.surface": "web" },
        },
        beforeSend(event: Record<string, unknown>) {
          // Strip query strings from URLs so tokens never reach Sentry.
          const request = event.request as { url?: string } | undefined;
          if (request?.url) request.url = request.url.split("?")[0];
          return event;
        },
      });
      state.sdk = Sentry;
      try {
        Sentry.setTag("ideaven.engine", currentEngine);
      } catch {
        /* ignore */
      }
      // Flush anything that happened before the SDK finished loading.
      const queued = state.pending.splice(0);
      for (const item of queued) {
        captureError(item.error, { engine: item.engine, context: item.context });
      }
      notify();
    } catch {
      /* Sentry must never break the app */
    }
  })();
  return initPromise;
}

export function setSentryUser(user: { id?: string; username?: string } | null) {
  if (!state.sdk) return;
  try {
    state.sdk.setUser(user ? { id: user.id, username: user.username } : null);
  } catch {
    /* ignore */
  }
}

/** Attach global listeners once (route errors outside React boundaries). */
export function installGlobalErrorHandlers() {
  if (typeof window === "undefined") return;
  if ((window as unknown as { __ideavenSentryInstalled?: boolean }).__ideavenSentryInstalled) return;
  (window as unknown as { __ideavenSentryInstalled?: boolean }).__ideavenSentryInstalled = true;
  window.addEventListener("error", (event) => {
    if (event.error) captureError(event.error, { context: { source: "window.onerror" } });
  });
  window.addEventListener("unhandledrejection", (event) => {
    captureError(event.reason, { context: { source: "unhandledrejection" } });
  });
}

/** Manual test hook so the indicator can be verified: window.__ideavenReportError() */
if (typeof window !== "undefined") {
  (window as unknown as { __ideavenReportError?: (message?: string) => void }).__ideavenReportError = (message) => {
    captureError(new Error(message ?? "IDEAVEN diagnostic test error"));
  };
}
