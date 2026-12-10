"use client";

import { useI18n, type TranslationKey } from "@/lib/i18n/i18n";

/**
 * Build pipeline — left narrative + right pipeline UI card. All text via i18n.
 * Colors come from the shared design tokens.
 */
export function BuildPipeline() {
  const { t } = useI18n();

  const stages: { number: string; nameKey: TranslationKey; descKey: TranslationKey }[] = [
    { number: "01", nameKey: "landing.pipelineStage1Name", descKey: "landing.pipelineStage1Desc" },
    { number: "02", nameKey: "landing.pipelineStage2Name", descKey: "landing.pipelineStage2Desc" },
    { number: "03", nameKey: "landing.pipelineStage3Name", descKey: "landing.pipelineStage3Desc" },
    { number: "04", nameKey: "landing.pipelineStage4Name", descKey: "landing.pipelineStage4Desc" },
    { number: "05", nameKey: "landing.pipelineStage5Name", descKey: "landing.pipelineStage5Desc" },
  ];

  const benefits = [t("landing.pipelineBenefit1"), t("landing.pipelineBenefit2")];

  return (
    <section
      id="pipeline"
      aria-labelledby="pipeline-heading"
      className="py-[78px]"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="grid gap-[40px] lg:grid-cols-2 lg:items-start">
          {/* Left narrative */}
          <div className="space-y-[14px] lg:pr-[40px]">
            <p className="inline-block rounded-full border border-violet/30 bg-violet/10 px-[12px] py-[7px] font-mono text-[10px] font-semibold uppercase tracking-tight text-violet">
              {t("landing.pipelineKicker")}
            </p>
            <h2
              id="pipeline-heading"
              className="mt-[6px] text-balance text-[34px] font-bold leading-tight text-ink"
            >
              {t("landing.pipelineTitle")}
            </h2>
            <p className="text-pretty text-[13px] leading-6 text-fog">
              {t("landing.pipelineSub")}
            </p>
            <div className="mt-[18px] space-y-[10px]">
              {benefits.map((benefit) => (
                <div key={benefit} className="flex items-start gap-[8px]">
                  <span className="flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-full border border-mint/40 bg-mint/10 px-1 text-[9px] font-medium leading-none text-mint">
                    &#10003;
                  </span>
                  <p className="text-[11px] font-medium leading-5 text-ink">
                    {benefit}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Right pipeline UI card */}
          <div className="rounded-[16px] border border-line bg-card p-[22px]">
            <div className="mb-[14px] flex items-center justify-between gap-[12px]">
              <div className="flex flex-col">
                <p className="text-[9px] font-bold uppercase tracking-wider text-mist">
                  {t("landing.pipelineCardLabel")}
                </p>
                <p className="text-[14px] font-semibold leading-tight text-ink">
                  {t("landing.pipelineCardProject")}
                </p>
              </div>
              <span className="rounded-full bg-violet/10 px-[10px] py-[1px] text-[11px] font-medium uppercase tracking-tight text-violet">
                {t("landing.pipelineCardStatus")}
              </span>
            </div>
            <div className="mb-[14px] h-[1px] w-full bg-line" aria-hidden="true" />
            <div className="mb-[20px] space-y-[8px]">
              {stages.map((stage) => (
                <div key={stage.number} className="flex items-baseline gap-[10px]">
                  <span className="shrink-0 text-[10px] font-bold text-violet">
                    {stage.number}
                  </span>
                  <div className="flex flex-col">
                    <p className="text-[11px] font-semibold leading-none text-ink">
                      {t(stage.nameKey)}
                    </p>
                    <p className="mt-[1px] text-[9px] leading-4 text-mist">
                      {t(stage.descKey)}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Progress track */}
            <div className="mb-[14px] h-[5px] w-full max-w-[520px] overflow-hidden rounded-full bg-line">
              <div className="h-full w-[2/5] bg-violet-deep" aria-hidden="true" />
            </div>
            <div className="flex justify-between">
              <span className="text-[9px] text-fog">
                {t("landing.pipelineBuildNumber")}
              </span>
              <span className="text-[9px] font-medium text-violet">
                {t("landing.pipelineStagesComplete")}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}