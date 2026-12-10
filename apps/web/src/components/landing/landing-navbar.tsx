"use client";

import Link from "next/link";
import { useI18n, type TranslationKey } from "@/lib/i18n/i18n";
import { LanguageSwitcher } from "@/components/language-switcher";

/**
 * Landing page navbar — 83px high, transparent on the page background.
 * Brand at left, nav links in the middle, actions at right.
 */
export function LandingNavbar() {
  const { t } = useI18n();

  return (
    <nav className="h-[83px] border-b border-transparent bg-transparent px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1200px] h-full flex items-center justify-between">
        {/* Brand */}
        <Link
          href="/"
          aria-label="Ideaven — home"
          className="flex items-center gap-2.25 rounded-lg"
        >
          <span
            aria-hidden="true"
            className="flex h-[30px] w-[30px] items-center justify-center rounded-lg bg-violet-deep shadow-[0_10px_30px_-10px] shadow-violet/40"
          >
            <span className="text-white font-bold text-[12px]">I</span>
          </span>
          <span className="text-ink font-bold text-[18px] leading-tight">
            IDEAVEN
          </span>
        </Link>

         {/* Nav links */}
         <div className="hidden md:flex items-center gap-7">
           {[
             { key: "landing.navPlatform" as TranslationKey, href: "#platform" },
             { key: "landing.navSolutions" as TranslationKey, href: "#workflow" },
             { key: "landing.navResources" as TranslationKey, href: "/learn" },
             { key: "landing.navPricing" as TranslationKey, href: "/pricing" },
           ].map((item) => (
             <Link
               key={item.key}
               href={item.href}
               className="nav-link text-[13px] font-medium text-fog hover:text-ink"
             >
               {t(item.key)}
             </Link>
           ))}
         </div>

        {/* Actions */}
        <div className="hidden md:flex items-center gap-3">
          <LanguageSwitcher compact />
          <Link href="/login" className="press text-[13px] font-medium text-ink hover:text-ink">
            {t("landing.navLogin")}
          </Link>
          <Link
            href="#waitlist"
            className="press flex h-[43px] min-w-[144px] items-center justify-center rounded-lg bg-violet-deep px-[19px] text-white font-semibold text-[13px] transition-colors hover:bg-violet"
          >
            {t("landing.navEarlyAccess")}
          </Link>
        </div>

        {/* Mobile hamburger */}
        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line text-ink md:hidden"
          aria-label="Open menu"
        >
          <span className="block w-5 h-[0.125rem] currentColor"></span>
          <span className="block w-5 h-[0.125rem] currentColor mt-[0.1875rem]"></span>
          <span className="block w-5 h-[0.125rem] currentColor mt-[0.1875rem]"></span>
        </button>
      </div>
    </nav>
  );
}
