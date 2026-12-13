"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useI18n, type TranslationKey } from "@/lib/i18n/i18n";
import { LanguageSwitcher } from "@/components/language-switcher";

const NAV_LINKS: { key: TranslationKey; href: string }[] = [
  { key: "landing.navPlatform", href: "#platform" },
  { key: "landing.navSolutions", href: "#workflow" },
  { key: "landing.navResources", href: "/learn" },
  { key: "landing.navPricing", href: "/pricing" },
];

/**
 * Floating pill navbar. The announcement strip stays in normal flow above it;
 * this header sticks with a small top offset so the pill floats below the
 * viewport edge instead of covering page content. The pill deepens its
 * background and shadow once the page scrolls. Motion owns the mobile menu
 * and CTA press feedback; CSS `.nav-link` still owns link underlines.
 */
export function LandingNavbar() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-50 px-3 pt-3 sm:px-5">
      <nav
        aria-label="IDEAVEN"
        className={`floating-pill mx-auto flex h-14 max-w-[1120px] items-center justify-between gap-3 rounded-full border px-4 backdrop-blur-xl sm:px-6 ${
          scrolled
            ? "border-line bg-panel/85 shadow-[0_18px_44px_-16px_rgb(10_10_25/0.5)]"
            : "border-line bg-panel/60 shadow-[0_10px_30px_-14px_rgb(10_10_25/0.35)]"
        }`}
      >
        {/* Brand */}
        <Link
          href="/"
          aria-label="Ideaven — home"
          className="flex shrink-0 items-center gap-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
          onClick={close}
        >
          <span
            aria-hidden="true"
            className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-violet-deep shadow-[0_10px_30px_-10px] shadow-violet/40"
          >
            <span className="text-[12px] font-bold text-white">I</span>
          </span>
          <span className="text-[18px] font-bold leading-tight text-ink">
            IDEAVEN
          </span>
        </Link>

        {/* Nav links */}
        <div className="hidden flex-1 items-center justify-center gap-7 md:flex">
          {NAV_LINKS.map((item) => (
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
        <div className="hidden items-center gap-3 md:flex">
          <LanguageSwitcher compact />
          <Link
            href="/login"
            className="text-[13px] font-medium text-ink transition-colors hover:text-violet"
          >
            {t("landing.navLogin")}
          </Link>
          <motion.a
            href="#waitlist"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
            transition={{ type: "spring", stiffness: 400, damping: 22 }}
            className="flex h-10 items-center justify-center rounded-full bg-violet-deep px-5 text-[13px] font-semibold text-white transition-colors hover:bg-violet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
            aria-label={t("landing.navEarlyAccess")}
          >
            {t("landing.navEarlyAccess")}
          </motion.a>
        </div>

        {/* Mobile toggle */}
        <motion.button
          ref={toggleRef}
          type="button"
          whileTap={{ scale: 0.92 }}
          transition={{ type: "spring", stiffness: 500, damping: 26 }}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet md:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="landing-mobile-menu"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="relative block h-3.5 w-5" aria-hidden="true">
            <span
              className={`absolute left-0 top-0 block h-[2px] w-full bg-current transition-transform duration-standard ease-enter ${
                open ? "translate-y-[6px] rotate-45" : ""
              }`}
            />
            <span
              className={`absolute left-0 top-[6px] block h-[2px] w-full bg-current transition-transform duration-standard ease-enter ${
                open ? "scale-x-0 opacity-0" : ""
              }`}
            />
            <span
              className={`absolute left-0 top-[12px] block h-[2px] w-full bg-current transition-transform duration-standard ease-enter ${
                open ? "-translate-y-[6px] -rotate-45" : ""
              }`}
            />
          </span>
        </motion.button>
      </nav>

      {/* Mobile menu */}
      <AnimatePresence>
        {open && (
          <motion.div
            id="landing-mobile-menu"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 320, damping: 30 }}
            className="absolute inset-x-3 top-full z-50 mt-2 md:hidden"
          >
            <div className="mx-auto max-w-[1120px] rounded-[28px] border border-line bg-panel/95 p-3 shadow-[0_24px_50px_-16px_rgb(10_10_25/0.55)] backdrop-blur-xl">
              <nav aria-label="IDEAVEN" className="flex flex-col">
                {NAV_LINKS.map((item) => (
                  <Link
                    key={item.key}
                    href={item.href}
                    onClick={close}
                    className="rounded-2xl px-4 py-3.5 text-[15px] font-medium text-ink transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-violet"
                  >
                    {t(item.key)}
                  </Link>
                ))}
              </nav>

              <div className="mx-4 my-2 h-px bg-line" aria-hidden="true" />

              <div className="flex items-center justify-between px-4 py-2">
                <LanguageSwitcher compact />
                <Link
                  href="/login"
                  onClick={close}
                  className="text-[14px] font-medium text-ink transition-colors hover:text-violet"
                >
                  {t("landing.navLogin")}
                </Link>
              </div>

              <motion.a
                href="#waitlist"
                onClick={close}
                whileTap={{ scale: 0.98 }}
                transition={{ type: "spring", stiffness: 400, damping: 24 }}
                className="mt-1 flex h-12 items-center justify-center rounded-full bg-violet-deep px-5 text-[14px] font-semibold text-white transition-colors hover:bg-violet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
                aria-label={t("landing.navEarlyAccess")}
              >
                {t("landing.navEarlyAccess")}
              </motion.a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
