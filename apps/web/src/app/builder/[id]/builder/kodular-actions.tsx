"use client";

import { Eye, History, Image as ImageIcon, Redo2, Save, Share2, Sparkles, Undo2 } from "lucide-react";
import type { AICredits } from "@/lib/api";
import { ThemeToggle } from "@/theme/theme-toggle";
import { useBuilder } from "./builder-context";
import { ExportButton } from "./export-button";
import { PublishButton } from "./publish-button";

/**
 * Kodular-style right cluster of the white menu bar: compact icon actions
 * (preview, logic graph, export, publish, save, assets, history, Ask AI, undo/redo,
 * theme). Mode switching between Designer and Blocks lives in the project bar.
 */
export function KodularActions({
  aiOpen,
  onAskAI,
  assetsOpen,
  onToggleAssets,
  historyOpen,
  onToggleHistory,
  credits,
}: {
  aiOpen: boolean;
  onAskAI: () => void;
  assetsOpen: boolean;
  onToggleAssets: () => void;
  historyOpen: boolean;
  onToggleHistory: () => void;
  credits: AICredits | null;
}) {
  const { saveState, lastSavedError, actions, saveNow, mode, setMode } = useBuilder();
  const creditsEmpty = credits !== null && credits.remaining === 0;
  const dirty = saveState === "dirty" || saveState === "error";

  return (
    <div className="ik-menubar-actions">
      <button
        type="button"
        className="ik-mb-icon"
        data-active={mode === "preview"}
        aria-pressed={mode === "preview"}
        aria-label="Preview"
        title="Preview — test the app"
        onClick={() => setMode(mode === "preview" ? "design" : "preview")}
      >
        <Eye size={16} />
      </button>
      <button
        type="button"
        className="ik-mb-icon"
        data-active={mode === "code"}
        aria-pressed={mode === "code"}
        aria-label="Logic Graph"
        title="Logic Graph — visual node editor"
        onClick={() => setMode(mode === "code" ? "design" : "code")}
      >
        <Share2 size={16} />
      </button>
      <span className="ik-mb-sep" aria-hidden="true" />
      <div className="ik-mb-compact">
        <ExportButton />
        <PublishButton />
      </div>
      <span className="ik-mb-sep" aria-hidden="true" />
      <button
        type="button"
        className="ik-mb-icon ik-mb-save"
        data-state={saveState}
        disabled={!dirty}
        onClick={() => void saveNow()}
        aria-label={saveState === "error" ? `Retry save: ${lastSavedError ?? "save failed"}` : "Save project"}
        title={
          saveState === "saving"
            ? "Saving…"
            : saveState === "error"
              ? `Save failed${lastSavedError ? `: ${lastSavedError}` : ""} — click to retry`
              : saveState === "dirty"
                ? "Unsaved changes — click to save"
                : "Saved"
        }
      >
        <Save size={16} />
        {dirty ? <span className="ik-mb-dot" aria-hidden="true" /> : null}
      </button>
      <button
        type="button"
        className="ik-mb-icon"
        data-active={assetsOpen}
        aria-pressed={assetsOpen}
        aria-label="Assets"
        title="Assets"
        onClick={onToggleAssets}
      >
        <ImageIcon size={16} />
      </button>
      <button
        type="button"
        className="ik-mb-icon"
        data-active={historyOpen}
        aria-pressed={historyOpen}
        aria-label="History"
        title="History"
        onClick={onToggleHistory}
      >
        <History size={16} />
      </button>
      <button
        type="button"
        className="ik-mb-icon ik-mb-ai"
        aria-pressed={creditsEmpty ? undefined : aiOpen}
        aria-label={creditsEmpty ? "Out of AI tokens — open token packs" : "Ask to AI"}
        title={
          creditsEmpty
            ? "Out of AI tokens — open token packs"
            : credits
              ? `Ask to AI — ${credits.remaining} free token${credits.remaining === 1 ? "" : "s"} left`
              : "Ask to AI"
        }
        onClick={onAskAI}
      >
        <Sparkles size={16} />
        {credits ? <span className="ik-mb-count">{credits.remaining}</span> : null}
      </button>
      <span className="ik-mb-sep" aria-hidden="true" />
      <button
        type="button"
        className="ik-mb-icon"
        aria-label="Undo"
        title="Undo"
        disabled={!actions.canUndo}
        onClick={actions.undo}
      >
        <Undo2 size={16} />
      </button>
      <button
        type="button"
        className="ik-mb-icon"
        aria-label="Redo"
        title="Redo"
        disabled={!actions.canRedo}
        onClick={actions.redo}
      >
        <Redo2 size={16} />
      </button>
      <span className="ik-mb-sep" aria-hidden="true" />
      <ThemeToggle compact />
    </div>
  );
}
