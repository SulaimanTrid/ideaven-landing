"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n/i18n";

/**
 * Announcement strip — full-width 32px high strip above the navbar.
 * One compact inline row linking to the early-access / waitlist area.
 */
export function AnnouncementStrip() {
  const { t } = useI18n();

  return (
    <div className="w-full border-b border-line bg-surface">
      <div className="mx-auto max-w-[1200px] px-4 h-[32px] flex items-center justify-between sm:px-6 lg:px-8">
        <Link
          href="#waitlist"
          aria-label={t("landing.announceKicker")}
          className="press flex items-center gap-1.5 text-[9px] font-semibold tracking-tight text-violet hover:text-ink"
        >
          <span aria-hidden="true">✦</span>
          {t("landing.announceKicker")}
        </Link>
        <span className="text-[9px] text-fog">
          &middot; {t("landing.announceDesc")} &rarr;
        </span>
      </div>
    </div>
  );
}
