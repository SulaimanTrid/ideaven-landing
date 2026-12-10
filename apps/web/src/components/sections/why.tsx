"use client";

import { Container, SectionHeader } from "@ideaven/ui";
import { Reveal } from "@/components/reveal";
import { useI18n } from "@/lib/i18n/i18n";
import {
  IconBlocks,
  IconCode,
  IconEye,
  IconShare,
} from "@/components/visuals/icons";

const FEATURES = [
  {
    titleKey: "landing.whyVisualFirst",
    descKey: "landing.whyVisualFirstDesc",
    Icon: IconBlocks,
  },
  {
    titleKey: "landing.whyRealCode",
    descKey: "landing.whyRealCodeDesc",
    Icon: IconCode,
  },
  {
    titleKey: "landing.whyLivePreview",
    descKey: "landing.whyLivePreviewDesc",
    Icon: IconEye,
  },
  {
    titleKey: "landing.whyOpenCreation",
    descKey: "landing.whyOpenCreationDesc",
    Icon: IconShare,
  },
] as const;

export function WhyIdeaven() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="why-title" className="py-24 sm:py-32">
      <Container>
        <Reveal>
          <SectionHeader
            index="10"
            kicker="Why Ideaven"
            title={<span id="why-title">Why Ideaven</span>}
            lead="Five principles, each tied to something concrete in the product roadmap: not a checklist of buzzwords."
          />
        </Reveal>

        <div className="mt-12 space-y-6">
          {FEATURES.map(({ titleKey, descKey, Icon }, index) => (
            <Reveal key={titleKey} delay={index * 80}>
              <article className="flex items-start gap-4 rounded-2xl border border-line bg-card p-5 transition-colors hover:border-white/15">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-violet">
                  <Icon size={17} />
                </span>
                <div>
                  <h3 className="text-[15px] font-medium tracking-tight text-ink">
                    {t(titleKey as Parameters<typeof t>[0])}
                  </h3>
                  <p className="mt-1.5 text-sm leading-6 text-fog">
                    {t(descKey as Parameters<typeof t>[0])}
                  </p>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
