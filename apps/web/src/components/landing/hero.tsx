"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n/i18n";
import { Reveal } from "@/components/reveal";
import { WorkspaceDashboard } from "./workspace-dashboard";
import { FloatingStatusTile } from "./floating-status-tile";
import { IsometricCube } from "./isometric-cube";

/**
 * Hero section — eyebrow, two-line headline, paragraph, CTA pair, trust
 * notes, and the real HTML/CSS dashboard preview with decorative 3D accents.
 * All text is internationalized via useI18n(). Colors come from the shared
 * design tokens (globals.css) so the section follows the active theme.
 */
export function Hero() {
  const { t } = useI18n();

  return (
    <section
      aria-labelledby="hero-title"
      className="relative pt-[62px] pb-[76px] font-geist text-center"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        {/* Headline — two centered lines */}
        <h1
          id="hero-title"
          className="mb-[12px] text-ink font-bold text-[54px] leading-[1.05] tracking-tight sm:text-[64px]"
        >
          {t("landing.heroTitleLine1")}
          <br />
          {t("landing.heroTitleLine2")}
        </h1>

        {/* Paragraph */}
        <p className="mx-auto mb-[26px] max-w-[800px] text-fog text-[16px] leading-8">
          {t("landing.heroSub")}
        </p>

        {/* CTA pair */}
        <div className="flex items-center justify-center gap-[12px] mb-[20px]">
          <Link
            href="#waitlist"
            className="press flex h-[43px] min-w-[160px] items-center justify-center rounded-lg bg-violet-deep px-[19px] text-white font-semibold text-[13px] transition-colors hover:bg-violet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
            aria-label={t("landing.navEarlyAccess")}
          >
            {t("landing.heroCtaPrimary")} <span aria-hidden="true">&rarr;</span>
          </Link>
          <Link
            href="#platform"
            className="press flex h-[45px] min-w-[168px] items-center justify-center rounded-lg border border-line bg-panel px-[16px] text-ink font-semibold text-[13px] transition-colors hover:border-violet/40 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
            aria-label={t("landing.heroCtaSecondary")}
          >
            {t("landing.heroCtaSecondary")}
          </Link>
        </div>

        {/* Trust notes */}
        <p className="text-mist text-[10px] leading-5">
          <span className="text-mint" aria-hidden="true">&#10003;</span>{" "}
          {t("landing.heroTrust1")}
          <span className="mx-[6px] text-mist" aria-hidden="true">&middot;</span>
          {t("landing.heroTrust2")}
          <span className="mx-[6px] text-mist" aria-hidden="true">&middot;</span>
          {t("landing.heroTrust3")}
        </p>
      </div>

      {/* Hero visual wrapper — centered, constrained to the dashboard width so
          the floating accents sit on the frame instead of the page edges.
          Revealed with the viewport-triggered slice wipe. */}
      <Reveal
        variant="slice"
        className="relative mx-auto mt-[34px] w-full max-w-[988px] px-2 sm:px-4"
      >
        <WorkspaceDashboard className="w-full" scale="desktop" />
        <FloatingStatusTile className="top-[-30px] right-[10px] hidden sm:block" />
        <IsometricCube className="bottom-[-6px] left-[6px] hidden sm:block" />
      </Reveal>
    </section>
  );
}