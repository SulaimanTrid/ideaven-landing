"use client";

import { useI18n } from "@/lib/i18n/i18n";
import { Block, BlockInput } from "@/components/visuals/block";
import { IconBlocks, IconCode, IconSparkle, IconPen, IconArrowRight } from "@/components/visuals/icons";

/**
 * Platform features — an editorial, product-focused bento that demonstrates
 * the real hybrid building experience: Visual Blocks, editable Text, real
 * TypeScript Code, and contextual AI. The blocks and code shown are the real
 * product vocabulary (Block component + tokenized TypeScript), not marketing
 * decoration. Colors come from the shared design tokens.
 */
export function PlatformFeatures() {
  const { t } = useI18n();

  return (
    <section
      id="platform"
      aria-labelledby="platform-heading"
      className="py-[75px]"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        {/* Editorial header — left aligned, asymmetric */}
        <div className="mb-[40px] max-w-[640px]">
          <p className="mb-[9px] inline-block rounded-full border border-violet/30 bg-violet/10 px-[12px] py-[7px] font-mono text-[10px] font-semibold uppercase tracking-tight text-violet">
            {t("landing.featuresKicker")}
          </p>
          <h2
            id="platform-heading"
            className="mb-[10px] text-balance text-[34px] font-bold leading-tight text-ink"
          >
            {t("landing.featuresTitle")}
          </h2>
          <p className="text-pretty text-[14px] leading-7 text-fog">
            {t("landing.featuresSub")}
          </p>
        </div>

        {/* Bento grid */}
        <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-12">
          {/* Visual Blocks — large tile with the real block language */}
          <article className="lg:col-span-7 flex flex-col rounded-[16px] border border-line bg-card p-[24px] card-lift">
            <div className="mb-[14px] flex items-center gap-[10px]">
              <span className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg bg-violet/10 text-violet">
                <IconBlocks size={18} />
              </span>
              <h3 className="text-[19px] font-semibold leading-tight text-ink">
                {t("landing.modeBlocksTitle")}
              </h3>
            </div>
            <p className="mb-[18px] text-[13px] leading-6 text-fog">
              {t("landing.modeBlocksDesc")}
            </p>
            <div className="mt-auto flex flex-col items-start gap-[6px] rounded-xl border border-line bg-panel p-[16px]">
              <Block color="var(--color-violet-deep)" width={248} textClassName="text-white">
                <IconArrowRight size={13} />
                when <BlockInput>start</BlockInput> clicked
              </Block>
              <Block color="var(--color-mint)" width={210} textClassName="text-[#0b0e16]">
                move <BlockInput>10</BlockInput> steps
              </Block>
              <Block color="var(--color-sky)" width={228} textClassName="text-[#0b0e16]">
                set <BlockInput>score</BlockInput> to <BlockInput>0</BlockInput>
              </Block>
              <Block color="var(--color-card)" width={236} textClassName="text-fog">
                say <BlockInput>Hello, world</BlockInput>
              </Block>
            </div>
          </article>

          {/* Real TypeScript Code */}
          <article className="lg:col-span-5 flex flex-col rounded-[16px] border border-line bg-card p-[24px] card-lift">
            <div className="mb-[14px] flex items-center gap-[10px]">
              <span className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg bg-sky/10 text-sky">
                <IconCode size={18} />
              </span>
              <h3 className="text-[19px] font-semibold leading-tight text-ink">
                {t("landing.modeCodeTitle")}
              </h3>
            </div>
            <p className="mb-[18px] text-[13px] leading-6 text-fog">
              {t("landing.modeCodeDesc")}
            </p>
            <pre className="mt-auto overflow-x-auto rounded-xl border border-line bg-code p-[16px] font-mono text-[12px] leading-6">
              <code>
                <span className="text-mint">api</span>
                <span className="text-mist">.</span>
                <span className="text-sky">onEvent</span>
                <span className="text-mist">(</span>
                <span className="text-mint">screen</span>
                <span className="text-mist">, </span>
                <span className="text-amber">"initialize"</span>
                <span className="text-mist">, () </span>
                <span className="text-violet">=&gt;</span>
                <span className="text-mist"> {"{"}</span>
                {"\n"}
                <span className="text-mist">{"  "}api.</span>
                <span className="text-sky">setVariable</span>
                <span className="text-mist">(</span>
                <span className="text-amber">"score"</span>
                <span className="text-mist">, </span>
                <span className="text-rose">0</span>
                <span className="text-mist">);</span>
                {"\n"}
                <span className="text-mist">{"}"}</span>
              </code>
            </pre>
          </article>

          {/* Contextual AI */}
          <article className="lg:col-span-5 flex flex-col rounded-[16px] border border-line bg-card p-[24px] card-lift">
            <div className="mb-[14px] flex items-center gap-[10px]">
              <span className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg bg-mint/10 text-mint">
                <IconSparkle size={18} />
              </span>
              <h3 className="text-[19px] font-semibold leading-tight text-ink">
                {t("landing.modeAiTitle")}
              </h3>
            </div>
            <p className="mb-[18px] text-[13px] leading-6 text-fog">
              {t("landing.modeAiDesc")}
            </p>
            <div className="mt-auto flex flex-col gap-[8px]">
              <div className="self-end rounded-xl rounded-br-sm border border-line bg-surface-strong px-[14px] py-[10px] text-[13px] text-ink">
                Add a red button below the login form.
              </div>
              <div className="self-start rounded-xl border border-violet/25 bg-violet/[0.07] px-[14px] py-[10px]">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-violet">
                  {t("landing.modeAiPlanLabel")}
                </p>
                <ul className="mt-[6px] flex flex-col gap-[4px] font-mono text-[12px] text-fog">
                  <li><span className="text-mint">+</span> Button</li>
                  <li>Position: <span className="text-ink">Below Login Form</span></li>
                  <li>Color: <span className="text-rose">Red</span></li>
                </ul>
              </div>
            </div>
          </article>

          {/* Editable Text + live preview */}
          <article className="lg:col-span-7 flex flex-col rounded-[16px] border border-line bg-card p-[24px] card-lift">
            <div className="mb-[14px] flex items-center gap-[10px]">
              <span className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg bg-amber/10 text-amber">
                <IconPen size={18} />
              </span>
              <h3 className="text-[19px] font-semibold leading-tight text-ink">
                {t("landing.modeTextTitle")}
              </h3>
            </div>
            <p className="mb-[18px] text-[13px] leading-6 text-fog">
              {t("landing.modeTextDesc")}
            </p>
            <div className="mt-auto grid gap-[12px] sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-panel p-[14px]">
                <p className="mb-[6px] font-mono text-[10px] uppercase tracking-[0.14em] text-mist">
                  {t("landing.modeTextEditorLabel")}
                </p>
                <p className="text-[15px] font-medium text-ink">
                  {t("landing.modeTextSample")}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-canvas p-[14px]">
                <p className="mb-[6px] font-mono text-[10px] uppercase tracking-[0.14em] text-mist">
                  {t("landing.modeTextPreviewLabel")}
                </p>
                <p className="text-[15px] font-semibold text-ink">
                  {t("landing.modeTextSample")}
                </p>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}