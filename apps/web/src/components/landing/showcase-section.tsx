"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { useI18n } from "@/lib/i18n/i18n";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";
import { Reveal } from "@/components/reveal";
import { Showcase3D } from "@/components/landing/showcase-3d";
import type { ShowcaseKind } from "@/components/landing/showcase-3d-scene";

const ORDER: ShowcaseKind[] = ["app", "game", "3d"];

/**
 * Landing section for the interactive Three.js showcase. The 3D scene is a
 * marketing visualization of the three IDEAVEN project types; the copy and tab
 * state live here. The heavy three.js module is only pulled in by <Showcase3D>
 * when this section nears the viewport.
 */
export function ShowcaseSection() {
  const { t } = useI18n();
  const reduceMotion = usePrefersReducedMotion();
  const [active, setActive] = useState<ShowcaseKind>("app");

  const tabKey: Record<ShowcaseKind, "landing.showcaseAppTab" | "landing.showcaseGameTab" | "landing.showcase3dTab"> = {
    app: "landing.showcaseAppTab",
    game: "landing.showcaseGameTab",
    "3d": "landing.showcase3dTab",
  };
  const titleKey: Record<ShowcaseKind, "landing.showcaseAppTitle" | "landing.showcaseGameTitle" | "landing.showcase3dTitle"> = {
    app: "landing.showcaseAppTitle",
    game: "landing.showcaseGameTitle",
    "3d": "landing.showcase3dTitle",
  };
  const bodyKey: Record<ShowcaseKind, "landing.showcaseAppBody" | "landing.showcaseGameBody" | "landing.showcase3dBody"> = {
    app: "landing.showcaseAppBody",
    game: "landing.showcaseGameBody",
    "3d": "landing.showcase3dBody",
  };

  return (
    <section
      id="showcase"
      aria-labelledby="showcase-heading"
      className="border-y border-line bg-panel/40 py-[75px]"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-[32px] max-w-[555px] text-center">
          <p className="mb-[9px] inline-block rounded-full border border-violet/30 bg-violet/10 px-[12px] py-[7px] font-mono text-[10px] font-semibold uppercase tracking-tight text-violet">
            {t("landing.showcaseKicker")}
          </p>
          <h2
            id="showcase-heading"
            className="mb-[10px] text-balance text-[32px] font-bold leading-tight text-ink"
          >
            {t("landing.showcaseTitle")}
          </h2>
          <p className="text-pretty text-[14px] leading-7 text-fog">
            {t("landing.showcaseSub")}
          </p>
        </div>

        <div className="mx-auto max-w-[820px]">
          <div
            role="tablist"
            aria-label={t("landing.showcaseTitle")}
            className="mb-4 flex justify-center gap-2"
          >
             {ORDER.map((kind) => {
               const on = kind === active;
               return (
                 <button
                   key={kind}
                   type="button"
                   role="tab"
                   aria-selected={on}
                   onClick={() => setActive(kind)}
                   className={`press relative rounded-lg border px-4 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors ${
                     on
                       ? reduceMotion
                         ? "border-violet/50 bg-violet/15 text-ink"
                         : "border-transparent text-ink"
                       : "border-line bg-surface text-mist hover:text-ink"
                   }`}
                 >
                   {on && !reduceMotion && (
                     <motion.span
                       layoutId="showcase-tab-pill"
                       transition={{ type: "spring", stiffness: 420, damping: 34 }}
                       className="absolute inset-0 rounded-lg border border-violet/50 bg-violet/15"
                       aria-hidden="true"
                     />
                   )}
                   <span className="relative">{t(tabKey[kind])}</span>
                 </button>
               );
             })}
          </div>

          <Reveal variant="slice" className="overflow-hidden rounded-xl border border-line bg-canvas">
            <Showcase3D active={active} onSelect={setActive} label={t("landing.showcaseLabel")} />
          </Reveal>

          <div className="mt-5 text-center">
            <h3 className="text-[18px] font-semibold text-ink">{t(titleKey[active])}</h3>
            <p className="mx-auto mt-2 max-w-[52ch] text-pretty text-[13px] leading-6 text-fog">
              {t(bodyKey[active])}
            </p>
          </div>

          <p className="mt-4 text-center font-mono text-[11px] text-mist">
            {t("landing.showcaseHint")}
          </p>
        </div>
      </div>
    </section>
  );
}