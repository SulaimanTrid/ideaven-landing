"use client";

import { useI18n } from "@/lib/i18n/i18n";
import { EditorVisual } from "@/components/hero/editor-visual";

/**
 * Interactive game showcase. Reuses the REAL EditorVisual + PreviewCanvas
 * runtime (gravity, platform/ground collision, collectibles, live score,
 * keyboard + touch controls) — the same playable platformer the hero uses.
 * No separate fake mini-game is introduced.
 */
export function GameShowcase() {
  const { t } = useI18n();

  return (
    <section
      id="game-showcase"
      aria-labelledby="game-showcase-heading"
      className="border-y border-line bg-panel/40 py-[75px]"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-[32px] max-w-[555px] text-center">
          <p className="mb-[9px] inline-block rounded-full border border-mint/30 bg-mint/10 px-[12px] py-[7px] font-mono text-[10px] font-semibold uppercase tracking-tight text-mint">
            {t("landing.gameShowcaseKicker")}
          </p>
          <h2
            id="game-showcase-heading"
            className="mb-[10px] text-balance text-[32px] font-bold leading-tight text-ink"
          >
            {t("landing.gameShowcaseTitle")}
          </h2>
          <p className="text-pretty text-[14px] leading-7 text-fog">
            {t("landing.gameShowcaseSub")}
          </p>
        </div>

        <div className="mx-auto max-w-[720px]">
          <EditorVisual />
        </div>

        <p className="mt-6 text-center font-mono text-[11px] text-mist">
          {t("landing.gameShowcaseHint")}
        </p>
      </div>
    </section>
  );
}