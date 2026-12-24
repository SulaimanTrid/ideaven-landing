"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createRuntime, screenOf, type ScreenRuntime } from "@/lib/project-model/runtime";
import { RuntimeNode } from "@/components/runtime/runtime-node";
import { SceneStage } from "@/components/runtime/scene-stage";
import { Viewport3D } from "@/components/runtime/viewport-3d";
import { RuntimeBoundary } from "@/components/runtime/runtime-error-boundary";
import { ViewportFrame } from "@/components/builder/viewport";
import { IconPlay } from "@/icons/icon-registry";
import { isSceneScreen } from "@/lib/project-model/scene";
import { useI18n } from "@/lib/i18n/i18n";
import type { ProjectModel, PropsMap } from "@/types/project";

/**
 * The published app (roadmap 19): executes a project's snapshotted model
 * with the same runtime Preview mode uses — a visitor interacts with the
 * real app, not a screenshot. Scene screens (TASK 08) play with the same
 * real game loop as the editor preview. One undo of scope versus the
 * editor: the visitor sees the phone frame and a restart, nothing else.
 */
export function LiveApp({ model, projectId }: { model: ProjectModel; projectId?: string }) {
  const { locale } = useI18n();
  const [screenId, setScreenId] = useState(
    model.navigation.startScreenId || model.screens[0]?.id || "",
  );
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const [, setTick] = useState(0);
  const [runId, setRunId] = useState(0);
  // TASK 66 §36/§44: the real published-run state, shown honestly.
  const [runError, setRunError] = useState<string | null>(null);
  const runtimeRef = useRef<ScreenRuntime | null>(null);
  const canvasesRef = useRef(new Map<string, HTMLCanvasElement>());

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const start = useCallback(() => {
    runtimeRef.current?.dispose();
    const startScreen = model.navigation.startScreenId || model.screens[0]?.id || "";
    try {
      runtimeRef.current = createRuntime(model, startScreen, {
        onMessage: showToast,
        onNavigate: (id) => setScreenId(id),
        onUpdate: () => setTick((t) => t + 1),
        canvases: canvasesRef.current,
        projectId,
        locale,
      });
    } catch (err) {
      // TASK 66 §36: a published runtime that cannot start shows the actual
      // reason — never a blank page pretending success.
      setRunError(err instanceof Error ? err.message : String(err));
      setRunId((r) => r + 1);
      return;
    }
    setRunError(null);
    setScreenId(startScreen);
    setRunId((r) => r + 1);
    setTick((t) => t + 1);
  }, [model, showToast, projectId, locale]);

  useEffect(() => {
    start();
  }, [start]);

  useEffect(() => {
    return () => runtimeRef.current?.dispose();
  }, []);

  const emit = useCallback((componentId: string | null, event: string) => {
    runtimeRef.current?.emit(componentId, event);
    setTick((t) => t + 1);
  }, []);

  const setProps = useCallback((componentId: string, patch: PropsMap) => {
    const props = runtimeRef.current?.getComponentProps(componentId);
    if (props) Object.assign(props, patch);
    setTick((t) => t + 1);
  }, []);

  const screen = screenOf(model, screenId) ?? model.screens[0];
  const isScene = isSceneScreen(screen);

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-[390px] max-w-full items-center justify-between">
        <span className="flex items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] text-mist">
          <IconPlay size={10} />
          {screen?.name ?? "—"}
        </span>
        <button
          type="button"
          onClick={start}
          title="Restart the run with fresh state"
          className="flex h-7 items-center gap-1.5 rounded-md bg-violet-deep px-3 text-[12px] font-medium text-white transition-colors hover:bg-violet focus-ring-violet"
        >
          <IconPlay size={12} />
          Restart
        </button>
      </div>

      <ViewportFrame
        kind={isScene ? "game" : "app"}
        settings={{ device: "phone", orientation: "portrait", safeArea: model.settings.preview?.safeArea }}
        className="max-w-full"
      >
      {/* TASK 66 §37: the same runtime boundary the builder uses — a fault in
          one published project never takes the page down unhandled. */}
      <RuntimeBoundary key={runId} surface="Published" onRetry={start}>
      <div
        data-runtime-state={runError ? "failed" : "running"}
        className="relative overflow-hidden text-[#0b0e16]"
        style={{
          width: 390,
          height: 844,
          background: isScene
            ? typeof screen?.styles?.background === "string"
              ? screen.styles.background
              : "#0c0f17"
            : "#ffffff",
        }}
      >
        {isScene && screen && model.type === "3d" ? (
          <Viewport3D
            model={model}
            screen={screen}
            mode="runtime"
            runtimeEmit={emit}
            getProps={(id) => runtimeRef.current?.getComponentProps(id)}
            getPhysicsCommands={() => runtimeRef.current?.physicsCommands ?? []}
          />
        ) : isScene && screen ? (
          <SceneStage
            key={runId}
            screen={screen}
            runtime={runtimeRef.current}
            emit={emit}
            onRestart={start}
            onTrace={() => undefined}
            width={390}
            height={844}
          />
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              minHeight: "100%",
              width: "100%",
              background:
                typeof screen?.styles?.background === "string" ? screen.styles.background : "#ffffff",
            }}
          >
            {(screen?.components ?? []).map((child) => (
              <RuntimeNode key={child.id} node={child} runtime={runtimeRef.current} emit={emit} setProps={setProps} canvases={canvasesRef.current} />
            ))}
          </div>
        )}

        {runError ? (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0c0f17] p-6 text-center"
          >
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-rose">Runtime failed</p>
            <p className="max-w-[300px] text-[13px] leading-5 text-fog">
              The published app could not start: {runError}
            </p>
          </div>
        ) : null}
        {toast ? (
          <div
            role="status"
            className="absolute inset-x-4 bottom-5 rounded-xl px-4 py-3 text-[13px] font-medium text-white shadow-lg"
            style={{ background: "rgb(14 17 25 / 0.92)" }}
          >
            {toast}
          </div>
        ) : null}
      </div>
      </RuntimeBoundary>
      </ViewportFrame>
    </div>
  );
}
