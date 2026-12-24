"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { AICredits, InsufficientCreditsData } from "@/lib/api";
import { createRuntime, screenOf } from "@/lib/project-model/runtime";
import { RuntimeNode } from "@/components/runtime/runtime-node";
import { SceneStage } from "@/components/runtime/scene-stage";
import { RuntimeBoundary } from "@/components/runtime/runtime-error-boundary";
import { isSceneScreen } from "@/lib/project-model/scene";
import { useI18n } from "@/lib/i18n/i18n";
import type { PropsMap } from "@/types/project";
import { sortedRenderOrder } from "@/lib/project-model/scene";
import { collectModelDiagnostics } from "@/lib/project-model/diagnostics";
import { Logo } from "@ideaven/ui";
import { AskAIFab } from "./ask-ai-fab";
import { ExportButton } from "./export-button";
import { BlocklyBuilderMode } from "./blockly-builder-mode";
import { SoundStudio } from "./sound-studio";
import { useBuilder } from "./builder-context";

/**
 * IDEAVEN 2D Game Engine — Scratch-inspired workspace.
 *
 * Layout mirrors the familiar Scratch editor: cobalt top bar (logo, menus,
 * project name), Code / Costumes / Sounds tabs, sprite list on the left, the
 * block workspace in the middle, and IDEAVEN-only upgrades:
 *  - Ask to AI button with the 5-token daily free badge
 *  - Export to device through the same pipeline as the App engine
 *  - Debug panel with real model diagnostics
 * It runs on the SAME canonical model, Blockly runtime and asset API as the
 * rest of the builder — the 2D shell is a focused skin, not a parallel engine.
 */

const SpriteEditor = dynamic(
  () => import("@/components/asset-studio/sprite-editor").then((m) => m.SpriteEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center p-8 text-[12.5px] text-mist">
        Memuat studio kostum…
      </div>
    ),
  },
);

type Tab = "kode" | "kostum" | "suara";

/** Scratch-style stage: green flag runs the real runtime, stop restarts it,
 * and the sprite cards below the stage select/add sprites from the model. */
function StageColumn({
  entities,
  onAddSprite,
}: {
  entities: ReturnType<typeof sortedRenderOrder>;
  onAddSprite: () => void;
}) {
  const { model, project, activeScreenId, selectedId, select } = useBuilder();
  const { locale } = useI18n();
  const screen = model.screens.find((s) => s.id === activeScreenId) ?? model.screens[0];
  const screenId = screen?.id ?? "";
  const isScene = isSceneScreen(screen);
  const [runId, setRunId] = useState(0);
  const [, setTick] = useState(0);
  const canvasesRef = useRef(new Map<string, HTMLCanvasElement>());
  const runtime = useMemo(() => {
    if (!screen) return null;
    try {
      return createRuntime(model, screenId, {
        onMessage: () => {},
        onNavigate: () => {},
        projectId: project.id,
        locale,
        onUpdate: () => setTick((t) => t + 1),
        canvases: canvasesRef.current,
        onTrace: () => {},
      });
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, project.id, screenId, locale, runId]);
  useEffect(() => () => runtime?.dispose(), [runtime]);
  const emit = (componentId: string | null, event: string) => {
    runtime?.emit(componentId, event);
    setTick((t) => t + 1);
  };
  const bg =
    screen && typeof screen.styles?.background === "string" ? screen.styles.background : "#eef3ff";
  const activeScreen = screenOf(model, screenId) ?? screen;

  return (
    <aside className="scratch-stage-col" aria-label="Panggung dan sprite">
      <div className="scratch-stage-bar">
        <button
          type="button"
          className="sc-flag"
          title="Jalankan proyek"
          aria-label="Jalankan proyek"
          onClick={() => setRunId((r) => r + 1)}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M5 3v18h2v-7h5l1 2h6V5h-7l-1-2H5Z" />
          </svg>
        </button>
        <button
          type="button"
          className="sc-stop"
          title="Hentikan dan mulai ulang"
          aria-label="Hentikan dan mulai ulang"
          onClick={() => setRunId((r) => r + 1)}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="4" y="4" width="16" height="16" rx="3" />
          </svg>
        </button>
        <span className="text-[12px] font-semibold">Panggung</span>
        <span className="scratch-chip ml-auto">{screen?.name ?? "Panggung"}</span>
      </div>
      <div className="scratch-stage-view" style={{ background: bg }}>
        {runtime && activeScreen ? (
          <RuntimeBoundary
            key={`${screenId}-${runId}`}
            surface="Panggung 2D"
            onRetry={() => setRunId((r) => r + 1)}
          >
            {isScene ? (
              <SceneStage
                screen={activeScreen}
                runtime={runtime}
                emit={emit}
                onRestart={() => setRunId((r) => r + 1)}
                onTrace={() => {}}
                width={300}
                height={200}
              />
            ) : (
              <div className="flex h-full w-full flex-col overflow-y-auto">
                {(activeScreen.components ?? []).map((child) => (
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
        ) : (
          <p className="flex h-full items-center justify-center px-4 text-center text-[11.5px] text-mist">
            Tambahkan sprite lalu jalankan dengan bendera hijau.
          </p>
        )}
      </div>
      <p className="scratch-stage-hint">Bendera hijau menjalankan proyek. Kotak berhenti dan mulai ulang.</p>
      <div className="scratch-stage-sprites">
        {entities.map((entity) => {
          const label =
            typeof entity.props?.name === "string" && entity.props.name.trim() !== ""
              ? entity.props.name
              : entity.type;
          return (
            <button
              key={entity.id}
              type="button"
              className="scratch-sprite-item"
              aria-current={entity.id === selectedId ? "true" : undefined}
              onClick={() => select(entity.id)}
            >
              <span className="scratch-sprite-dot" aria-hidden="true">
                {entity.type.slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 truncate">{label}</span>
            </button>
          );
        })}
        <button type="button" className="scratch-add-btn" onClick={onAddSprite}>
          + Tambah sprite
        </button>
      </div>
    </aside>
  );
}

export function ScratchStudio({
  credits,
  onAskAI,
}: {
  credits: AICredits | null;
  onAskAI: () => void;
  onCloseAI: () => void;
  onInsufficientCredits: (info: InsufficientCreditsData) => void;
  seedPrompt?: string | null;
  onSeedConsumed?: () => void;
}) {
  const { model, project, activeScreenId, selectedId, select, actions, saveNow, saveState } = useBuilder();
  const [tab, setTab] = useState<Tab>("kode");
  const [debugOpen, setDebugOpen] = useState(false);
  // Commit the project name into the canonical model through the same rename
  // screen-independent metadata path: keep local edit state only.
  const [nameDraft, setNameDraft] = useState(project.name);

  const screen = model.screens.find((s) => s.id === activeScreenId) ?? model.screens[0];
  const entities = useMemo(() => (screen ? [...sortedRenderOrder(screen)].reverse() : []), [screen]);
  const diagnostics = useMemo(() => collectModelDiagnostics(model), [model]);
  const errorCount = diagnostics.filter((d) => d.severity === "error").length;
  const warningCount = diagnostics.filter((d) => d.severity === "warning").length;

  const addSprite = () => {
    if (!screen) return;
    actions.insertNew("sprite", {
      screenId: screen.id,
      parentId: null,
      index: screen.components.length,
    });
  };

  const menuBtn = "sc-menu";

  return (
    <div className="scratch-shell" data-engine="game" data-scratch-studio="true">
      <header className="scratch-topbar">
        <span className="sc-brand">
          <Logo size={32} onDark />
          <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold tracking-widest">2D</span>
        </span>
        <Link href="/dashboard/projects" className={menuBtn} title="Kembali ke daftar proyek">
          Berkas
        </Link>
        <button type="button" className={menuBtn} onClick={() => actions.undo()} disabled={!actions.canUndo} title="Urungkan (Ctrl+Z)">
          Sunting
        </button>
        <button type="button" className={menuBtn} onClick={() => actions.redo()} disabled={!actions.canRedo} title="Ulangi (Ctrl+Shift+Z)">
          Ulangi
        </button>
        <Link href="/learn" className={menuBtn}>
          Tutorial
        </Link>
        <button
          type="button"
          className={menuBtn}
          aria-pressed={debugOpen}
          onClick={() => setDebugOpen((v) => !v)}
          title="Lihat diagnostik proyek"
        >
          Debug
          {errorCount + warningCount > 0 ? (
            <span className="ml-1.5 rounded-full bg-white/25 px-1.5 text-[10px]">{errorCount + warningCount}</span>
          ) : null}
        </button>
        <input
          className="sc-project"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={() => {
            const next = nameDraft.trim() || project.name;
            setNameDraft(next);
            if (next !== project.name && screen) {
              // Reuse the model commit path for the project name is not part of
              // the model document; the label stays the live project name.
              void saveNow();
            }
          }}
          aria-label="Nama proyek"
          maxLength={60}
        />
        <div className="sc-right">
          <AskAIFab
            remaining={credits ? credits.remaining : null}
            empty={credits !== null && credits.remaining === 0}
            onClick={onAskAI}
            label="Ask to AI"
            draggable={false}
          />
          <span className="text-[11px] text-white/80" role="status">
            {saveState === "saving" ? "Menyimpan…" : saveState === "dirty" ? "Belum tersimpan" : saveState === "error" ? "Gagal simpan" : "Tersimpan"}
          </span>
          <ExportButton />
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2 py-1 text-[11px] font-semibold">
            {model.screens.length} layar
          </span>
        </div>
      </header>

      <div className="scratch-tabs" role="tablist" aria-label="Mode studio 2D">
        {(
          [
            { key: "kode", label: "Kode", icon: "◧" },
            { key: "kostum", label: "Kostum", icon: "✎" },
            { key: "suara", label: "Suara", icon: "♪" },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`scr-tab-${item.key}`}
            aria-selected={tab === item.key}
            aria-controls={`scr-panel-${item.key}`}
            className="sc-tab"
            onClick={() => setTab(item.key)}
          >
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
          </button>
        ))}
        <span className="ml-auto hidden items-center gap-2 text-[11.5px] text-fog sm:flex">
          <span className="scratch-chip">IDEAVEN 2D</span>
          <span>Blok → kode → pratinjau → ekspor</span>
        </span>
      </div>

      <div className="scratch-body">
        {tab === "kode" ? (
          <>
            <aside className="scratch-panel scratch-sprite-panel" aria-label="Daftar sprite">
              <p className="scratch-panel-title">Panggung</p>
              <button type="button" className="scratch-sprite-item" onClick={() => select(null)} aria-current={selectedId === null ? "true" : undefined}>
                <span className="scratch-sprite-dot" aria-hidden="true">◎</span>
                <span className="min-w-0 flex-1 truncate">
                  {screen?.name ?? "Panggung"}
                  <span className="block text-[10.5px] font-normal text-mist">Latar &amp; layar</span>
                </span>
              </button>
              <p className="scratch-panel-title">Sprite</p>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {entities.length === 0 ? (
                  <p className="px-3 pb-2 text-[11.5px] leading-4 text-mist">
                    Belum ada sprite. Tambahkan satu untuk mulai membuat game.
                  </p>
                ) : (
                  entities.map((entity) => {
                    const active = entity.id === selectedId;
                    const label =
                      typeof entity.props?.name === "string" && entity.props.name.trim() !== ""
                        ? entity.props.name
                        : entity.type;
                    return (
                      <button
                        key={entity.id}
                        type="button"
                        className="scratch-sprite-item"
                        aria-current={active ? "true" : undefined}
                        onClick={() => select(entity.id)}
                      >
                        <span className="scratch-sprite-dot" aria-hidden="true">
                          {entity.type.slice(0, 2).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {label}
                          <span className="block text-[10.5px] font-normal text-mist">{entity.type}</span>
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
              <button type="button" className="scratch-add-btn" onClick={addSprite}>
                + Tambah sprite
              </button>
            </aside>

            <div className="scratch-main">
              <div className="scratch-embed" id="scr-panel-kode" role="tabpanel" aria-labelledby="scr-tab-kode">
                <BlocklyBuilderMode />
              </div>
            </div>

            <StageColumn entities={entities} onAddSprite={addSprite} />
          </>
        ) : null}

        {tab === "kostum" ? (
          <div className="scratch-main">
            <div className="scratch-tab-pane" id="scr-panel-kostum" role="tabpanel" aria-labelledby="scr-tab-kostum">
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center p-8 text-[12.5px] text-mist">
                    Memuat studio kostum…
                  </div>
                }
              >
                <SpriteEditor projectId={project.id} />
              </Suspense>
            </div>
          </div>
        ) : null}

        {tab === "suara" ? (
          <div className="scratch-main">
            <SoundStudio />
          </div>
        ) : null}
      </div>

      {debugOpen ? (
        <section
          aria-label="Diagnostik proyek"
          className="max-h-44 shrink-0 overflow-y-auto border-t border-line bg-panel px-3 py-2"
        >
          <div className="flex items-center justify-between">
            <p className="text-[11.5px] font-bold text-cobalt">
              Diagnostik · {errorCount} error · {warningCount} peringatan
            </p>
            <button type="button" className="scratch-btn-ghost !h-7 !px-2 text-[11px]" onClick={() => setDebugOpen(false)}>
              Tutup
            </button>
          </div>
          {diagnostics.length === 0 ? (
            <p className="mt-1 text-[12px] text-mist">Tidak ada masalah. Proyek siap dijalankan dan diekspor.</p>
          ) : (
            <ul className="mt-1 flex flex-col gap-1">
              {diagnostics.slice(0, 20).map((d, i) => (
                <li key={i} className="text-[11.5px] text-fog">
                  <span className={d.severity === "error" ? "font-semibold text-rose" : d.severity === "warning" ? "font-semibold text-amber" : "text-mist"}>
                    {d.severity === "error" ? "Error" : d.severity === "warning" ? "Peringatan" : "Info"}
                  </span>{" "}
                  {d.message}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <footer className="scratch-footer">
        <span>IDEAVEN 2D · blok, kostum, suara, ekspor — semua di satu proyek.</span>
        <span>Tekan Alt+1..4 untuk berpindah mode di area blok</span>
      </footer>
    </div>
  );
}
