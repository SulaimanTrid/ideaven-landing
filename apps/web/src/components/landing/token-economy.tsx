"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n/i18n";

/**
 * Token economy band (BATCH 3, Phase 4). Explains the REAL model only:
 * building is free, only AI commands draw tokens, the free allowance is 20
 * commands/day, and the balance is derived from the usage ledger. Credit packs
 * are honestly labelled as designed-but-not-sold — no prices are invented and
 * no payment is implied. CTAs enter the real /register and /pricing surfaces.
 */
export function TokenEconomy() {
  const { t } = useI18n();

  const cards = [
    { title: t("landing.tokensWhatTitle"), body: t("landing.tokensWhatBody") },
    { title: t("landing.tokensMonitorTitle"), body: t("landing.tokensMonitorBody") },
    { title: t("landing.tokensLimitsTitle"), body: t("landing.tokensLimitsBody") },
  ];

  return (
    <section
      id="tokens"
      aria-labelledby="tokens-heading"
      className="border-t border-line bg-canvas py-[60px] font-geist"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-[36px] lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <p className="mb-[12px] inline-block rounded-full bg-mint/10 px-[12px] py-[6px] font-semibold text-[10px] uppercase tracking-tight text-mint">
              {t("landing.tokensKicker")}
            </p>
            <h2
              id="tokens-heading"
              className="text-balance text-[30px] font-bold leading-tight text-ink"
            >
              {t("landing.tokensTitle")}
            </h2>
            <p className="mt-[12px] max-w-[460px] text-pretty text-[14px] leading-7 text-fog">
              {t("landing.tokensSub")}
            </p>
            <div className="mt-[24px] flex flex-col gap-[10px] sm:flex-row">
              <Link
                href="/register"
                className="press flex h-[43px] min-w-[168px] items-center justify-center rounded-lg bg-violet-deep px-[19px] text-[13px] font-semibold text-white transition-colors hover:bg-violet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
              >
                {t("landing.tokensCtaPrimary")}
              </Link>
              <Link
                href="/pricing"
                className="press flex h-[43px] min-w-[150px] items-center justify-center rounded-lg border border-line bg-panel px-[16px] text-[13px] font-semibold text-ink transition-colors hover:border-violet/40 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
              >
                {t("landing.tokensCtaSecondary")}
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-line bg-panel p-[24px]">
              <div className="flex items-baseline justify-between gap-4 border-b border-line pb-[16px]">
                <span className="text-[13px] font-medium text-fog">
                  {t("landing.tokensFreeLabel")}
                </span>
                <span className="text-[22px] font-bold text-mint">
                  {t("landing.tokensFreeValue")}
                </span>
              </div>
              <p className="mt-[12px] text-[12px] leading-6 text-mist">
                {t("landing.tokensFreeDesc")}
              </p>
              <dl className="mt-[20px] grid grid-cols-1 gap-[12px] sm:grid-cols-3">
                {cards.map((card) => (
                  <div
                    key={card.title}
                    className="rounded-xl border border-line bg-card p-[14px] card-lift"
                  >
                    <dt className="text-[12px] font-semibold text-ink">
                      {card.title}
                    </dt>
                    <dd className="mt-[6px] text-[11px] leading-5 text-fog">
                      {card.body}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}