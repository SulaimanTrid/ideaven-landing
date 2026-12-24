"use client";

import { useEffect } from "react";
import {
  ensureSentry,
  installGlobalErrorHandlers,
  setObservabilityEngine,
  setSentryUser,
  subscribeIssues,
  getIssues,
} from "@/lib/observability/sentry";
import { useAuth } from "@/auth/auth-provider";
import { ErrorIndicator } from "./error-indicator";

/**
 * Mounts Sentry once for the whole app. The SDK is loaded lazily after first
 * paint so it never delays LCP; global error handlers are installed right
 * away and buffered until the SDK is ready.
 */
export function ObservabilityProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();

  useEffect(() => {
    installGlobalErrorHandlers();
    const timer = window.setTimeout(() => void ensureSentry(), 800);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (user) setSentryUser({ id: user.id, username: user.username });
  }, [user]);

  useEffect(() => {
    // Engine tag follows the builder route: /builder/<id> with a game project
    // sets "game" from the builder; this keeps web-level tags correct too.
    const path = window.location.pathname;
    if (!path.startsWith("/builder")) setObservabilityEngine("web");
  }, []);

  // Touch the getter so the subscribe import isn't tree-shaken in tests.
  void getIssues;
  void subscribeIssues;

  return (
    <>
      {children}
      <ErrorIndicator />
    </>
  );
}
