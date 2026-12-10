"use client";

import { useI18n, type TranslationKey } from "@/lib/i18n/i18n";
import { IconSparkle, IconBlocks, IconCode, IconEye, IconArrowUpRight } from "@/components/visuals/icons";

/**
 * How it works — a connected visual workflow showing how an idea becomes a
 * working application. Five distinct steps (AI → Blocks → Code → Preview →
 * Publish) linked by a connector line; the layout reflows to a vertical
 * sequence on small screens. Colors come from the shared design tokens.
 */

type Step = {
  number: string;
  icon: React.ComponentType<{ size?: number }>;
  accent: string;
  titleKey: TranslationKey;
  bodyKey: TranslationKey;
};

const STEPS: Step[] = [
  { number: "01", icon: IconSparkle, accent: "text-mint bg-mint/10", titleKey: "landing.flow1Title", bodyKey: "landing.flow1Body" },
  { number: "02", icon: IconBlocks, accent: "text-violet bg-violet/10", titleKey: "landing.flow2Title", bodyKey: "landing.flow2Body" },
  { number: "03", icon: IconCode, accent: "text-sky bg-sky/10", titleKey: "landing.flow3Title", bodyKey: "landing.flow3Body" },
  { number: "04", icon: IconEye, accent: "text-amber bg-amber/10", titleKey: "landing.flow4Title", bodyKey: "landing.flow4Body" },
  { number: "05", icon: IconArrowUpRight, accent: "text-rose bg-rose/10", titleKey: "landing.flow5Title", bodyKey: "landing.flow5Body" },
];

export function HowItWorks() {
  const { t } = useI18n();

  return (
    <section
      id="workflow"
      aria-labelledby="workflow-heading"
      className="border-y border-line bg-panel/40 py-[75px]"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-[44px] max-w-[555px] text-center">
          <p className="mb-[9px] inline-block rounded-full border border-violet/30 bg-violet/10 px-[12px] py-[7px] font-mono text-[10px] font-semibold uppercase tracking-tight text-violet">
            {t("landing.workflowKicker")}
          </p>
          <h2
            id="workflow-heading"
            className="mb-[10px] text-balance text-[32px] font-bold leading-tight text-ink"
          >
            {t("landing.workflowTitle")}
          </h2>
          <p className="text-pretty text-[13px] leading-6 text-fog">
            {t("landing.workflowSub")}
          </p>
        </div>

        {/* Connected flow */}
        <ol className="relative grid grid-cols-1 gap-[26px] sm:grid-cols-2 lg:grid-cols-5 lg:gap-[16px]">
          {/* Connector line (desktop only) */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 right-0 top-[22px] hidden h-px bg-line lg:block"
          />
          {STEPS.map((step) => (
            <li key={step.number} className="relative flex gap-[14px] lg:flex-col lg:gap-[12px]">
              {/* Node */}
              <span
                className={`relative z-10 inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-line ${step.accent}`}
              >
                <step.icon size={20} />
              </span>
              <div className="min-w-0 lg:pr-[6px]">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-mist">
                  {step.number}
                </p>
                <h3 className="mt-[2px] text-[16px] font-semibold leading-tight text-ink">
                  {t(step.titleKey)}
                </h3>
                <p className="mt-[4px] text-[12px] leading-5 text-fog">
                  {t(step.bodyKey)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}