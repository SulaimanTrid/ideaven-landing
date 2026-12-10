import { cn } from "@ideaven/ui";
import { IconBolt, IconPause, IconRun, IconSparkle, IconStop, IconGamepad, IconCode } from "@/components/visuals/icons";
import type { EngineStatus } from "./types";

function controlButtonClasses(disabled: boolean) {
  return cn(
    "inline-flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-fog transition-colors",
    disabled ? "pointer-events-none opacity-35" : "hover:border-white/25 hover:text-ink",
  );
}

type TopBarProps = {
  status: EngineStatus;
  score: number;
  onRun: () => void;
  onPause: () => void;
  onStop: () => void;
  previewMode?: "game" | "app";
  onPreviewModeChange?: (mode: "game" | "app") => void;
};

export function TopBar({ status, score, onRun, onPause, onStop, previewMode = "game", onPreviewModeChange }: TopBarProps) {
  return (
    <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line bg-panel/80 px-3">
      <span className="flex min-w-0 items-center gap-2 rounded-md border border-line bg-surface px-2.5 py-1 font-mono text-[11px] text-fog">
        <IconBolt size={11} className="shrink-0 text-amber" />
        <span className="truncate">{previewMode === "game" ? "coin-run.scene" : "app-main.screen"}</span>
        <span aria-hidden="true" className="h-3.5 w-px bg-line" />
        <span className="shrink-0 tabular-nums text-amber" aria-label={`Score ${score}`}>
          SCORE {String(score).padStart(2, "0")}
        </span>
      </span>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className={controlButtonClasses(status === "running")}
          onClick={onRun}
          disabled={status === "running"}
          aria-label="Run project"
          title="Run"
        >
          <IconRun size={13} />
        </button>
        <button
          type="button"
          className={controlButtonClasses(status !== "running")}
          onClick={onPause}
          disabled={status !== "running"}
          aria-label="Pause project"
          title="Pause"
        >
          <IconPause size={13} />
        </button>
        <button
          type="button"
          className={controlButtonClasses(status === "ready" || status === "stopped")}
          onClick={onStop}
          disabled={status === "ready" || status === "stopped"}
          aria-label="Stop project"
          title="Stop"
        >
          <IconStop size={13} />
        </button>

        <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />

        {onPreviewModeChange && (
          <div className="flex items-center gap-1" role="group" aria-label="Preview mode">
            <button
              type="button"
              onClick={() => onPreviewModeChange("game")}
              aria-pressed={previewMode === "game"}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 font-mono text-[11px] tracking-[0.08em] uppercase transition-colors",
                previewMode === "game"
                  ? "border-violet/40 bg-violet/10 text-violet"
                  : "border-line bg-surface text-fog hover:border-white/25 hover:text-ink"
              )}
              title="Game Engine"
            >
              <IconGamepad size={12} />
            </button>
            <button
              type="button"
              onClick={() => onPreviewModeChange("app")}
              aria-pressed={previewMode === "app"}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 font-mono text-[11px] tracking-[0.08em] uppercase transition-colors",
                previewMode === "app"
                  ? "border-violet/40 bg-violet/10 text-violet"
                  : "border-line bg-surface text-fog hover:border-white/25 hover:text-ink"
              )}
              title="App Builder"
            >
              <IconCode size={12} />
            </button>
          </div>
        )}

        <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />

        <button
          type="button"
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-violet/40 bg-violet/10 px-2.5 font-mono text-[11px] tracking-[0.08em] text-violet uppercase transition-colors hover:bg-violet/20"
          aria-label="Ask Ideaven AI (concept)"
          title="Contextual AI: concept"
        >
          <IconSparkle size={12} />
          AI
        </button>
      </div>
    </div>
  );
}