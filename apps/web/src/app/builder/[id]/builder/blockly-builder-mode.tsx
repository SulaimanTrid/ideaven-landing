"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { projectApi } from "@/lib/api";
import { BlocklyMode, type BlocklyPersistence, type BlocklyWorkspaceHandle } from "@/components/blockly/blockly-mode";
import { createRuntime, screenOf, type ScreenRuntime } from "@/lib/project-model/runtime";
import { RuntimeNode } from "@/components/runtime/runtime-node";
import { SceneStage } from "@/components/runtime/scene-stage";
import { Viewport3D } from "@/components/runtime/viewport-3d";
import { RuntimeBoundary } from "@/components/runtime/runtime-error-boundary";
import { isSceneScreen } from "@/lib/project-model/scene";
import { applyCommand, createBridgeState, type BridgeCommand } from "@/lib/blockly/runtime-bridge";
import { useI18n } from "@/lib/i18n/i18n";
import type { PropsMap } from "@/types/project";
import { useBuilder } from "./builder-context";
import { adapterRegistry } from "@/lib/project-model/adapters/contracts";
import type { AdapterContext } from "@/lib/project-model/adapters/contracts";
import type { BlocklyWorkspaceSerialization } from "@/lib/project-model/adapters/blockly-adapter";
import { toAdapterBlocklyWorkspace, toModernBlocklyWorkspace } from "@/lib/project-model/adapters/blockly-workspace-format";
import { projectApi as projectApiClient } from "@/lib/api";

/**
 * Builder Blockly mode: the shared BlocklyMode wired to the project's workspace
 * endpoints AND to the REAL project runtime. Generated JavaScript runs in the
 * sandboxed iframe and emits validated bridge commands; those mutate the live
 * component props the existing SceneStage / Viewport3D / app renderers read —
 * one scene, one runtime, no parallel engine. Runtime changes are transient and
 * never touch persisted design data.
 */
export function BlocklyBuilderMode() {
  const { model, project, actions, activeScreenId } = useBuilder();
  const { locale } = useI18n();
  const [, setTick] = useState(0);
  const canvasesRef = useRef(new Map<string, HTMLCanvasElement>());
  const stateRef = useRef(createBridgeState());
  const startScreen = model.navigation.startScreenId || model.screens[0]?.id || "";
  const [screenId, setScreenId] = useState(startScreen);
  const session = useMemo(() => `s_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`, []);
  const workspaceHandleRef = useRef<BlocklyWorkspaceHandle | null>(null);
  const lastLoadedScreenRef = useRef<string | null>(null);
  const [migrationStatus, setMigrationStatus] = useState<Record<string, "idle" | "migrating" | "done" | "failed">>({});

  // Load Blockly workspace for a specific screen from canonical IR via adapter
  const loadWorkspaceForScreen = useCallback(async (targetScreenId: string) => {
    const blocklyAdapter = adapterRegistry.getBlocklyAdapter();
    if (!blocklyAdapter || !workspaceHandleRef.current) return;
    const context: AdapterContext = {
      projectId: project.id,
      ownerId: "",
      screenId: targetScreenId,
    };
    const result = await blocklyAdapter.fromCanonical(model, context);
    if (result.data) {
      workspaceHandleRef.current.load(toModernBlocklyWorkspace(result.data));
      lastLoadedScreenRef.current = targetScreenId;
    }
  }, [model, project.id]);

  // Load initial workspace and handle screen changes
  useEffect(() => {
    if (activeScreenId !== lastLoadedScreenRef.current) {
      loadWorkspaceForScreen(activeScreenId);
    }
  }, [activeScreenId, loadWorkspaceForScreen]);

  // Migration: if active screen has no logic, try to migrate from legacy workspace
  const migrationDoneRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const screen = model.screens.find(s => s.id === activeScreenId);
    const handlers = screen?.logic?.handlers ?? [];
    const hasLogic = handlers.length > 0;
    const alreadyTried = migrationDoneRef.current.has(activeScreenId);
    const status = migrationStatus[activeScreenId];
    const isMigratingOrDone = status === "migrating" || status === "done";

    // Only attempt migration if:
    // - Screen has no logic in canonical IR
    // - Migration hasn't been attempted for this screen
    // - Migration isn't already in progress or done
    if (!hasLogic && !alreadyTried && !isMigratingOrDone) {
      migrationDoneRef.current.add(activeScreenId);
      setMigrationStatus(prev => ({ ...prev, [activeScreenId]: "migrating" }));

      // Call migration endpoint and await result
      projectApiClient.migrateWorkspace?.(project.id)
        .then((res) => {
          // Migration succeeded - adopt the server revision, then reload the
          // workspace from canonical IR.
          if (res && typeof res.revision === "number") actions.setServerRevision(res.revision);
          setMigrationStatus(prev => ({ ...prev, [activeScreenId]: "done" }));
          loadWorkspaceForScreen(activeScreenId);
        })
        .catch((err) => {
          // Migration failed - log error but don't block the editor
          console.warn("Workspace migration failed:", err);
          setMigrationStatus(prev => ({ ...prev, [activeScreenId]: "failed" }));
        });
    }
  }, [activeScreenId, model, project.id, migrationStatus, loadWorkspaceForScreen, actions]);

  const persistence = useMemo<BlocklyPersistence>(
    () => ({
      load: async () => {
        // Initial load for the first screen
        const blocklyAdapter = adapterRegistry.getBlocklyAdapter();
        if (!blocklyAdapter) return null;
        const context: AdapterContext = {
          projectId: project.id,
          ownerId: "",
          screenId: activeScreenId,
        };
        const result = await blocklyAdapter.fromCanonical(model, context);
        if (result.data) {
          lastLoadedScreenRef.current = activeScreenId;
          return toModernBlocklyWorkspace(result.data);
        }
        return null;
      },
      save: async (workspace) => {
        // Sync Blockly workspace to canonical IR. Blockly serialize() emits the
        // native nested format; convert it to the canonical flat adapter map.
        await actions.syncBlocklyToCanonical(activeScreenId, toAdapterBlocklyWorkspace(workspace) as unknown as Record<string, unknown>);
      },
    }),
    [actions, activeScreenId, model, project.id],
  );

  const handleReady = useCallback((handle: BlocklyWorkspaceHandle) => {
    workspaceHandleRef.current = handle;
  }, []);

  // The real runtime is created synchronously (during render) so it exists
  // BEFORE the sandboxed iframe runs onStart — otherwise early bridge commands
  // would find no runtime. Disposed on model change / unmount.
  const runtime = useMemo(
    () =>
      createRuntime(model, startScreen, {
        onMessage: (text) => window.dispatchEvent(new CustomEvent("ideaven:blockly-message", { detail: { text } })),
        onNavigate: (id) => setScreenId(id),
        projectId: project.id,
        locale,
        onUpdate: () => setTick((t) => t + 1),
        canvases: canvasesRef.current,
        onTrace: () => {},
      }),
    [model, project.id, startScreen, locale],
  );
  useEffect(() => {
    stateRef.current = createBridgeState();
    setScreenId(startScreen);
    return () => runtime.dispose();
  }, [runtime, startScreen]);

  const onCommand = useCallback(
    (cmd: BridgeCommand) => {
      const navigated = applyCommand(runtime, cmd, stateRef.current);
      if (navigated) setScreenId(runtime.currentScreenId);
      setTick((t) => t + 1);
    },
    [runtime],
  );

  const emit = useCallback(
    (componentId: string | null, event: string) => {
      runtime.emit(componentId, event);
      if (event === "click" && componentId)
        window.dispatchEvent(new CustomEvent("ideaven:runtime-click", { detail: { id: componentId } }));
      window.dispatchEvent(
        new CustomEvent("ideaven:runtime-event", { detail: { componentId, event } }),
      );
      setTick((t) => t + 1);
    },
    [runtime],
  );

  const screen = screenOf(model, screenId) ?? model.screens[0];
  const isScene = screen ? isSceneScreen(screen) : false;
  const frame = isScene ? { width: 800, height: 450 } : { width: 360, height: 640 };

  const realPreview = (
    <div className="flex h-full w-full items-center justify-center overflow-auto p-4">
      <div
        className="relative overflow-hidden rounded-lg border border-line text-[#0b0e16]"
        style={{
          width: frame.width,
          height: frame.height,
          background:
            screen && typeof screen.styles?.background === "string"
              ? screen.styles.background
              : isScene
                ? "#0c0f17"
                : "#ffffff",
        }}
      >
        <RuntimeBoundary key={screenId} surface="Blockly Preview" onRetry={() => setTick((t) => t + 1)}>
          {isScene && screen && model.type === "3d" ? (
            <Viewport3D
              model={model}
              screen={screen}
              mode="runtime"
              runtimeEmit={emit}
              getProps={(id) => runtime.getComponentProps(id)}
              getPhysicsCommands={() => runtime.physicsCommands}
            />
          ) : isScene && screen ? (
            <SceneStage
              screen={screen}
              runtime={runtime}
              emit={emit}
              onRestart={() => setTick((t) => t + 1)}
              onTrace={() => {}}
              width={frame.width}
              height={frame.height}
            />
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                minHeight: "100%",
                width: "100%",
                maxHeight: "100%",
                overflowY: screen?.styles?.scrollable === true ? "auto" : undefined,
              }}
            >
              {(screen?.components ?? []).map((child) => (
                <RuntimeNode
                  key={child.id}
                  node={child}
                  runtime={runtime}
                  emit={emit}
                  setProps={(id: string, patch: PropsMap) => {
                    const props = runtime.getComponentProps(id);
                    if (props) Object.assign(props, patch);
                    setTick((t) => t + 1);
                  }}
                  canvases={canvasesRef.current}
                />
              ))}
            </div>
          )}
        </RuntimeBoundary>
      </div>
    </div>
  );

  return (
    <BlocklyMode
      persistence={persistence}
      projectId={project.id}
      projectType={project.type}
      locale={locale}
      session={session}
      bridge={{ onCommand }}
      realPreview={realPreview}
      onReady={handleReady}
    />
  );
}