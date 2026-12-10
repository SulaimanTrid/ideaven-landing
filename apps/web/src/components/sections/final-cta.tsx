"use client";

import { ButtonLink, Container } from "@ideaven/ui";
import { Reveal } from "@/components/reveal";
import { useI18n } from "@/lib/i18n/i18n";
import { IconArrowRight } from "@/components/visuals/icons";

export function FinalCta() {
  const { t } = useI18n();
  return (
    <section
      aria-labelledby="final-cta-title"
      className="border-t border-line py-28 sm:py-36"
    >
      <Container className="text-center">
        <Reveal>
          <h2
            id="final-cta-title"
            className="mx-auto max-w-2xl text-balance text-3xl leading-[1.12] font-semibold tracking-tight sm:text-5xl"
          >
            {t("landing.finalTitle")}
          </h2>
        </Reveal>
        <Reveal delay={100}>
          <p className="mx-auto mt-5 max-w-xl text-pretty text-lg text-fog">
            Start with a block. Write some code. See where your idea takes you.
          </p>
        </Reveal>
        <Reveal delay={180}>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <ButtonLink href="/start" size="lg">
              {t("landing.startBuilding")}
              <IconArrowRight size={16} />
            </ButtonLink>
            <ButtonLink href="/explore" variant="secondary" size="lg">
              {t("landing.extensionsLink")}
            </ButtonLink>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
