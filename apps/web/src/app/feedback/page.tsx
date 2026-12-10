"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button, ButtonLink, Container } from "@ideaven/ui";
import { feedbackApi, FEEDBACK_TYPES, type FeedbackType } from "@/lib/api";
import { ApiError } from "@/types/auth";
import { useI18n } from "@/lib/i18n/i18n";
import { IconCheck, IconClose } from "@/components/visuals/icons";

/**
 * TASK 69 — the Feedback Center ("Kritik & Saran"). ONE canonical form over
 * the real POST /api/feedback backend: type whitelist, bounded subject/
 * message, optional contact email, optional page context. Every state is
 * real — the success screen appears only after the server accepted the
 * submission, and failures say so plainly.
 */

type Phase = "idle" | "submitting" | "success" | "error";

export default function FeedbackPage() {
  const { t } = useI18n();
  const pathname = usePathname();
  const [type, setType] = useState<FeedbackType>("saran");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [pageContext, setPageContext] = useState("");
  const [showContext, setShowContext] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ id: string; status: string } | null>(null);

  // The current route is the honest default page context (editable).
  useEffect(() => {
    setPageContext(pathname ?? "");
  }, [pathname]);

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (subject.trim().length < 4) errors.subject = t("feedback.subjectShort");
    if (subject.trim().length > 140) errors.subject = t("feedback.subjectLong");
    if (message.trim().length < 10) errors.message = t("feedback.messageShort");
    if (message.trim().length > 4000) errors.message = t("feedback.messageLong");
    if (contactEmail.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      errors.contactEmail = t("feedback.contactInvalid");
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (phase === "submitting") return; // duplicate-submit guard
    setServerError(null);
    if (!validate()) return;
    setPhase("submitting");
    try {
      const result = await feedbackApi.submit({
        type,
        subject: subject.trim(),
        message: message.trim(),
        contactEmail: contactEmail.trim() || undefined,
        pageContext: pageContext.trim() || undefined,
      });
      setReceipt(result);
      setPhase("success");
    } catch (err) {
      if (err instanceof ApiError && err.details && err.details.length > 0) {
        setFieldErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      } else {
        setServerError(err instanceof ApiError ? err.message : t("feedback.errorBody"));
      }
      setPhase("error");
    }
  };

  const reset = () => {
    setPhase("idle");
    setReceipt(null);
    setSubject("");
    setMessage("");
    setFieldErrors({});
    setServerError(null);
  };

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-16">
      <p className="font-mono text-[11px] tracking-[0.16em] text-mist uppercase">{t("feedback.kicker")}</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">{t("feedback.heading")}</h1>
      <p className="mt-2 text-[15px] leading-7 text-fog">{t("feedback.tagline")} {t("feedback.sub")}</p>

      {phase === "success" && receipt ? (
        <div
          role="status"
          className="mt-10 rounded-2xl border border-mint/40 bg-mint/[0.06] p-8 text-center"
        >
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-mint/15 text-mint">
            <IconCheck size={20} />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-ink">{t("feedback.successTitle")}</h2>
          <p className="mx-auto mt-2 max-w-md text-[13.5px] leading-6 text-fog">{t("feedback.successBody")}</p>
          <p className="mt-3 font-mono text-[11px] text-mist">
            #{receipt.id.slice(0, 8)} · {receipt.status}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Button variant="secondary" size="sm" onClick={reset}>
              {t("feedback.successAnother")}
            </Button>
            <ButtonLink href="/" variant="ghost" size="sm">
              {t("feedback.backHome")}
            </ButtonLink>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-8 flex flex-col gap-5" noValidate>
          {phase === "error" && serverError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose/40 bg-rose/[0.07] p-3.5 text-[13px] leading-5 text-rose"
            >
              <IconClose size={15} className="mt-0.5 shrink-0" />
              <span>
                <strong className="font-medium">{t("feedback.errorTitle")}</strong> {serverError || t("feedback.errorBody")}
              </span>
            </div>
          ) : null}

          {/* Feedback type — a real choice, not an unstyled select. */}
          <fieldset>
            <legend className="text-sm font-medium text-ink">{t("feedback.typeLabel")}</legend>
            <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("feedback.typeLabel")}>
              {FEEDBACK_TYPES.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={type === value}
                  onClick={() => setType(value)}
                  className={`h-9 rounded-lg border px-3.5 text-[13px] font-medium transition-colors focus-ring-violet ${
                    type === value
                      ? "border-violet bg-violet/10 text-violet"
                      : "border-line bg-card text-fog hover:border-violet/40 hover:text-ink"
                  }`}
                >
                  {t(`feedback.type.${value}` as Parameters<typeof t>[0])}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="feedback-subject" className="text-sm font-medium text-ink">
              {t("feedback.subjectLabel")}
            </label>
            <input
              id="feedback-subject"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              maxLength={140}
              placeholder={t("feedback.subjectPlaceholder")}
              aria-invalid={Boolean(fieldErrors.subject) || undefined}
              aria-describedby={fieldErrors.subject ? "feedback-subject-error" : undefined}
              className="h-11 w-full rounded-lg border border-line bg-panel px-3.5 text-[14px] text-ink transition-colors placeholder:text-mist focus-ring-violet"
            />
            {fieldErrors.subject ? (
              <p id="feedback-subject-error" role="alert" className="text-[12.5px] text-rose">
                {fieldErrors.subject}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="feedback-message" className="text-sm font-medium text-ink">
              {t("feedback.messageLabel")}
            </label>
            <textarea
              id="feedback-message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              maxLength={4000}
              rows={6}
              placeholder={t("feedback.messagePlaceholder")}
              aria-invalid={Boolean(fieldErrors.message) || undefined}
              aria-describedby={fieldErrors.message ? "feedback-message-error" : undefined}
              className="w-full resize-y rounded-lg border border-line bg-panel px-3.5 py-2.5 text-[14px] leading-6 text-ink transition-colors placeholder:text-mist focus-ring-violet"
            />
            {fieldErrors.message ? (
              <p id="feedback-message-error" role="alert" className="text-[12.5px] text-rose">
                {fieldErrors.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="feedback-contact" className="text-sm font-medium text-ink">
              {t("feedback.contactLabel")}
            </label>
            <input
              id="feedback-contact"
              type="email"
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
              maxLength={254}
              placeholder={t("feedback.contactPlaceholder")}
              aria-invalid={Boolean(fieldErrors.contactEmail) || undefined}
              aria-describedby={fieldErrors.contactEmail ? "feedback-contact-error" : "feedback-contact-hint"}
              className="h-11 w-full rounded-lg border border-line bg-panel px-3.5 text-[14px] text-ink transition-colors placeholder:text-mist focus-ring-violet"
            />
            {fieldErrors.contactEmail ? (
              <p id="feedback-contact-error" role="alert" className="text-[12.5px] text-rose">
                {fieldErrors.contactEmail}
              </p>
            ) : (
              <p id="feedback-contact-hint" className="text-[12px] leading-5 text-mist">
                {t("feedback.contactHint")}
              </p>
            )}
          </div>

          {/* Page context: optional, collapsed by default — only collect what
              the sender wants to share. */}
          {showContext ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="feedback-context" className="text-sm font-medium text-ink">
                {t("feedback.contextLabel")}
              </label>
              <input
                id="feedback-context"
                value={pageContext}
                onChange={(event) => setPageContext(event.target.value)}
                maxLength={300}
                className="h-11 w-full rounded-lg border border-line bg-panel px-3.5 font-mono text-[12.5px] text-ink focus-ring-violet"
              />
              <p className="text-[12px] text-mist">{t("feedback.contextHint")}</p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowContext(true)}
              className="self-start text-[12.5px] text-mist underline-offset-4 transition-colors hover:text-ink hover:underline focus-ring-violet"
            >
              + {t("feedback.contextLabel")}
            </button>
          )}

          <div className="mt-2 flex items-center gap-3">
            <Button type="submit" size="lg" disabled={phase === "submitting"}>
              {phase === "submitting" ? t("feedback.submitting") : t("feedback.submit")}
            </Button>
          </div>
        </form>
      )}
    </main>
  );
}
