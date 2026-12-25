"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/**
 * The one global theme system (roadmap 2.0-I): light / dark / system,
 * persisted in localStorage, applied via `data-theme` on <html>. Pages never
 * implement theme logic — they read the same Tailwind tokens, which resolve
 * differently per theme. The inline script in the root layout sets
 * `data-theme` before hydration to avoid a flash.
 */

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "ideaven-theme";

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setTheme: (theme: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function systemTheme(): ResolvedTheme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Default is the landing's warm-white theme; dark is an explicit choice.
  // The initial preference is read synchronously on the client from the same
  // localStorage key the pre-paint bootstrap script uses. Without this, the
  // first effect would overwrite the bootstrap's dark attribute with light
  // for one render, which shows up as a light flash on reload.
  const [preference, setPreference] = useState<ThemePreference>(() => {
    if (typeof window === "undefined") return "light";
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "light" || stored === "dark" || stored === "system") return stored;
    } catch {
      // Storage can be unavailable (private mode); fall back to light.
    }
    return "light";
  });
  const [resolved, setResolved] = useState<ResolvedTheme>("light");

  useEffect(() => {
    const apply = () => {
      const next = preference === "system" ? systemTheme() : preference;
      document.documentElement.dataset.theme = next;
      setResolved(next);
    };
    apply();
    if (preference !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: light)");
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [preference]);

  const setTheme = useCallback((theme: ThemePreference) => {
    window.localStorage.setItem(STORAGE_KEY, theme);
    setPreference(theme);
  }, []);

  const value = useMemo(() => ({ preference, resolved, setTheme }), [preference, resolved, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return context;
}

/** Runs before hydration so the first paint already has the right theme. */
export const THEME_BOOTSTRAP_SCRIPT = `try{(function(){var t=localStorage.getItem("ideaven-theme");if(t!=="light"&&t!=="dark"&&t!=="system")t="light";var d=t==="system"?(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t;document.documentElement.dataset.theme=d;})()}catch(e){document.documentElement.dataset.theme="light"}`;
