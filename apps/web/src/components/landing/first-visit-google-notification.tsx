"use client";

import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@/auth/auth-provider";
import { useI18n, type TranslationKey } from "@/lib/i18n/i18n";
import { MotionReveal } from "@/components/ui/motion-primitives";
import { IconGoogle } from "@/icons/icon-registry";
import { Button } from "@ideaven/ui";

const DISMISSED_KEY = "ideaven:first-visit-google-notification-dismissed";
const DELAY_MS = 4000;

export function FirstVisitGoogleNotification() {
  const { t } = useI18n();
  const { status, oauthLogin } = useAuth();
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  // Never show to already-authenticated users.
  if (status === "authenticated") return null;

  const dismiss = useCallback(() => {
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // localStorage may be unavailable in private mode; still hide the banner.
    }
    setDismissed(true);
    setVisible(false);
  }, []);

  useEffect(() => {
    let dismissedFromStorage = false;
    try {
      dismissedFromStorage = window.localStorage.getItem(DISMISSED_KEY) === "1";
    } catch {
      // localStorage unavailable — treat as not dismissed.
    }
    if (dismissedFromStorage) {
      setDismissed(true);
      return;
    }

    const timer = window.setTimeout(() => {
      setVisible(true);
    }, DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") dismiss();
    },
    [dismiss],
  );

  if (dismissed || !visible) return null;

  return (
    <MotionReveal
      className="fixed top-4 right-4 z-50 w-full max-w-xs sm:max-w-sm pointer-events-auto"
    >
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="flex items-start gap-3 rounded-xl border border-line bg-card shadow-xl shadow-black/40 p-3"
        onKeyDown={handleKeyDown}
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-card text-mist">
          <IconGoogle size={18} />
        </div>
        <div className="flex flex-col leading-6">
          <p className="text-sm font-medium text-ink">
            {t("notification.googleFirstVisit.title" as TranslationKey)}
          </p>
          <p className="text-[12px] text-mist">
            {t("notification.googleFirstVisit.body" as TranslationKey)}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => oauthLogin("google", "/dashboard")}
            className="text-[12px] px-2"
          >
            {t("notification.googleFirstVisit.signIn" as TranslationKey)}
          </Button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={dismiss}
            className="rounded p-1 text-mist hover:bg-surface hover:text-ink focus-ring-violet"
          >
            <span className="sr-only">Dismiss</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>
    </MotionReveal>
  );
}
