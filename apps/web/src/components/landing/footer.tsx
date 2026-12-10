"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n/i18n";

/**
 * Landing page footer — brand, link row, copyright, tagline.
 * All text via i18n. Colors come from the shared design tokens.
 */
export function LandingFooter() {
  const { t } = useI18n();

  return (
    <footer className="border-t border-line bg-canvas">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-[25px] py-[30px]">
          <div className="flex items-center gap-[9px]">
            <span
              aria-hidden="true"
              className="flex h-[30px] w-[30px] items-center justify-center rounded-lg bg-violet-deep shadow-[0_10px_30px_-10px] shadow-violet/40"
            >
              <span className="text-[12px] font-bold text-white">I</span>
            </span>
            <span className="text-[18px] font-bold leading-tight text-ink">
              IDEAVEN
            </span>
          </div>

          <div className="flex-1" aria-hidden="true" />

          <div className="hidden items-center gap-[25px] text-[11px] text-fog md:flex">
            <Link
              href="#platform"
              className="nav-link transition-colors hover:text-ink"
            >
              {t("landing.footerPlatform")}
            </Link>
            <Link
              href="#pipeline"
              className="nav-link transition-colors hover:text-ink"
            >
              {t("landing.footerResources")}
            </Link>
            <Link
              href="/docs"
              className="nav-link transition-colors hover:text-ink"
            >
              {t("landing.footerAbout")}
            </Link>
          </div>

          <div className="hidden flex-col gap-[2px] text-right md:flex">
            <p className="text-[10px] text-mist">
              {t("landing.footerCopyright")}
            </p>
            <p className="text-[10px] text-mist">
              {t("landing.footerTagline")}
            </p>
          </div>
        </div>

        {/* Mobile footer row */}
        <div className="flex flex-col items-center gap-[6px] py-[20px] text-center md:hidden">
          <div className="flex items-center justify-center gap-[9px]">
            <span
              aria-hidden="true"
              className="flex h-[24px] w-[24px] items-center justify-center rounded-lg bg-violet-deep shadow-[0_10px_30px_-10px] shadow-violet/40"
            >
              <span className="text-[10px] font-bold text-white">I</span>
            </span>
            <span className="text-[14px] font-bold leading-tight text-ink">
              IDEAVEN
            </span>
          </div>
          <div className="flex items-center gap-[10px] text-[9px] text-fog">
            <Link
              href="#platform"
              className="nav-link transition-colors hover:text-ink"
            >
              {t("landing.footerPlatform")}
            </Link>
            <span className="text-mist">·</span>
            <Link
              href="#pipeline"
              className="nav-link transition-colors hover:text-ink"
            >
              {t("landing.footerResources")}
            </Link>
            <span className="text-mist">·</span>
            <Link
              href="/docs"
              className="nav-link transition-colors hover:text-ink"
            >
              {t("landing.footerAbout")}
            </Link>
          </div>
          <p className="text-[8px] text-mist">
            {t("landing.footerCopyright")}
          </p>
          <p className="text-[9px] text-mist">
            {t("landing.footerTagline")}
          </p>
        </div>
      </div>
    </footer>
  );
}