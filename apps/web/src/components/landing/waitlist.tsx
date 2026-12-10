"use client";

import { useCallback, useId, useState } from "react";
import { useI18n } from "@/lib/i18n/i18n";
import {
  subscribeToWaitlist,
  isValidEmail,
  type WaitlistStatus,
} from "@/lib/waitlist";

type WaitlistState = "idle" | "submitting" | "success" | "error";

/**
 * Waitlist conversion card — early-access registration surface.
 * Validates the email client-side, submits to the real waitlist endpoint, and
 * shows an inline success state only after the backend confirms registration.
 * A duplicate email is an idempotent success with its own confirmation. A
 * hidden honeypot field silently drops naive bots. All text is internationalized
 * via useI18n(); the email field is labelled for assistive tech and errors are
 * announced through a polite live region.
 */
export function Waitlist() {
  const { t } = useI18n();
  const emailId = useId();
  const errorId = `${emailId}-error`;
  const [state, setState] = useState<WaitlistState>("idle");
  const [status, setStatus] = useState<WaitlistStatus>("new");
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot — must stay empty

  const handleSubmit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      setError(null);

      if (!isValidEmail(email)) {
        setState("error");
        setError(t("landing.waitlistErrorInvalid"));
        return;
      }

      setState("submitting");
      try {
        const result = await subscribeToWaitlist(email, "landing");
        setStatus(result.status);
        setState("success");
      } catch (err) {
        setState("error");
        setError(
          err instanceof Error && err.message
            ? err.message
            : t("landing.waitlistErrorFailed"),
        );
      }
    },
    [email, t],
  );

  const invalid = state === "error";

  return (
    <section
      id="waitlist"
      aria-labelledby="waitlist-heading"
      className="py-[45px] pb-[75px] font-geist"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[900px] rounded-[20px] border border-violet/30 bg-panel p-[44px] text-center">
          <p className="mb-[12px] inline-block rounded-full bg-violet/10 px-[12px] py-[6px] font-semibold text-[10px] uppercase tracking-tight text-violet">
            {t("landing.waitlistKicker")}
          </p>
          <h2
            id="waitlist-heading"
            className="mb-[10px] text-balance text-[32px] font-bold leading-tight text-ink"
          >
            {t("landing.waitlistTitle")}
          </h2>
          <p className="mx-auto mb-[26px] max-w-[640px] text-pretty text-[14px] leading-7 text-fog">
            {t("landing.waitlistSub")}
          </p>

          {state === "success" ? (
            <div
              className="flex flex-col items-center gap-[10px]"
              role="status"
              aria-live="polite"
            >
              <span
                className="flex h-[28px] w-[28px] items-center justify-center rounded-full bg-mint/15 text-[13px] font-medium text-mint"
                aria-hidden="true"
              >
                &#10003;
              </span>
              <p className="text-[13px] font-medium text-ink">
                {status === "duplicate"
                  ? t("landing.waitlistSuccessDuplicate")
                  : t("landing.waitlistSuccess")}
              </p>
              <p className="max-w-[420px] text-[11px] leading-5 text-fog">
                {t("landing.waitlistNext")}
              </p>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="mx-auto w-full max-w-[515px]"
              noValidate
            >
              {/* Honeypot: hidden from people and assistive tech, filled only by bots. */}
              <div className="absolute left-[-9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
                <label htmlFor={`${emailId}-website`}>
                  Leave this field empty
                </label>
                <input
                  id={`${emailId}-website`}
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-[10px] sm:flex-row">
                <label htmlFor={emailId} className="sr-only">
                  {t("landing.waitlistEmailLabel")}
                </label>
                <input
                  id={emailId}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("landing.waitlistEmailPlaceholder")}
                  aria-invalid={invalid}
                  aria-describedby={invalid ? errorId : undefined}
                  required
                  className="h-[44px] flex-1 rounded-lg border border-line bg-canvas pl-[14px] pr-[10px] text-[13px] font-normal text-ink transition-colors placeholder:text-mist focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-violet aria-[invalid=true]:border-rose"
                  disabled={state === "submitting"}
                />
                <button
                  type="submit"
                  disabled={state === "submitting" || !isValidEmail(email)}
                  className="press h-[44px] min-w-[155px] rounded-lg bg-violet-deep px-[18px] text-[13px] font-semibold text-white transition-colors hover:bg-violet focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-violet disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {state === "submitting"
                    ? t("landing.waitlistCtaSubmitting")
                    : t("landing.waitlistCta")}
                  <span aria-hidden="true">&rarr;</span>
                </button>
              </div>

              {error && (
                <p
                  id={errorId}
                  role="alert"
                  className="mt-[10px] text-left text-[11px] leading-5 text-rose"
                >
                  {error}
                </p>
              )}
              <p className="mt-[14px] text-[10px] leading-5 text-fog">
                {t("landing.waitlistTrust1")}
                <span className="mx-[6px] text-mist" aria-hidden="true">
                  &middot;
                </span>
                {t("landing.waitlistTrust2")}
              </p>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}