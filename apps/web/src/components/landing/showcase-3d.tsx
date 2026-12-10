"use client";

import { useEffect, useRef, useState } from "react";
import type { ShowcaseController, ShowcaseKind } from "./showcase-3d-scene";

/**
 * React wrapper for the landing 3D showcase. The three.js scene module is
 * imported dynamically and only mounted when the section approaches the
 * viewport, so three.js never enters the initial landing bundle. Provides
 * honest loading / error / WebGL-unavailable states and a reduced-motion path.
 */
export function Showcase3D({
  active,
  onSelect,
  label,
}: {
  active: ShowcaseKind;
  onSelect: (kind: ShowcaseKind) => void;
  label: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<ShowcaseController | null>(null);
  const activeRef = useRef(active);
  const onSelectRef = useRef(onSelect);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error" | "no-webgl">("idle");

  useEffect(() => {
    activeRef.current = active;
    controllerRef.current?.setActive(active);
  }, [active]);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    // WebGL capability probe — honest fallback instead of a blank canvas.
    let hasWebGL = false;
    try {
      const probe = document.createElement("canvas");
      hasWebGL = !!(probe.getContext("webgl2") || probe.getContext("webgl"));
    } catch {
      hasWebGL = false;
    }
    if (!hasWebGL) {
      setState("no-webgl");
      return;
    }

    let cancelled = false;
    let started = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const start = async () => {
      if (started || cancelled) return;
      started = true;
      setState("loading");
      try {
        const mod = await import("./showcase-3d-scene");
        if (cancelled || !canvas) return;
        const controller = await mod.mountShowcase({
          canvas,
          container: host,
          active: activeRef.current,
          reducedMotion: reduced,
          onSelect: (kind) => onSelectRef.current(kind),
          onContextLoss: () => setState("error"),
        });
        if (cancelled) {
          controller.dispose();
          return;
        }
        controllerRef.current = controller;
        setState("ready");
      } catch {
        if (!cancelled) setState("error");
      }
    };

    // Lazy mount near the viewport.
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            io.disconnect();
            void start();
          }
        }
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(host);

    return () => {
      cancelled = true;
      io.disconnect();
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, []);

  return (
    <div ref={hostRef} className="relative h-[340px] w-full sm:h-[420px]">
      <canvas
        ref={canvasRef}
        className="h-full w-full touch-none rounded-xl"
        role="img"
        aria-label={label}
      />
      {state === "loading" && (
        <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-panel/60 font-mono text-[11px] uppercase tracking-[0.16em] text-mist">
          Loading 3D showcase…
        </div>
      )}
      {(state === "error" || state === "no-webgl") && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-panel px-6 text-center">
          <p className="text-[15px] font-semibold text-ink">3D preview unavailable</p>
          <p className="max-w-[36ch] text-[13px] leading-6 text-fog">
            {state === "no-webgl"
              ? "This browser does not expose WebGL, so the interactive 3D scene cannot run. Everything else on the page works without it."
              : "The 3D scene could not start. The rest of the page is unaffected."}
          </p>
        </div>
      )}
    </div>
  );
}