"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/auth/auth-provider";
import { authApi } from "@/lib/api";
import { FormAlert, SubmitButton } from "@/components/auth/form-alert";
import { FormField, TextInput } from "@/components/auth/form-field";
import { ApiError } from "@/types/auth";
import { useI18n } from "@/lib/i18n/i18n";

const PHONE_E164_RE = /^\+[1-9][0-9]{6,14}$/;

/** Phone verification page: request a 6-digit SMS code, then verify it. */
export function VerifyPhoneForm() {
  const params = useSearchParams();
  const { t } = useI18n();
  const { status, user, refresh } = useAuth();
  const [phone, setPhone] = useState(params.get("phone") ?? user?.phone ?? "");
  const [code, setCode] = useState("");
  const [sendPending, setSendPending] = useState(false);
  const [verifyPending, setVerifyPending] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  if (status === "loading") {
    return (
      <p className="text-center text-sm text-fog" role="status">
        {t("common.loading")}
      </p>
    );
  }

  if (status !== "authenticated") {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert tone="error">
          Sign in first, then verify your phone number from this page or from Settings → Security.
        </FormAlert>
        <Link
          href={`/login?next=${encodeURIComponent(`/verify-phone?phone=${encodeURIComponent(phone)}`)}`}
          className="text-center text-sm font-medium text-violet underline-offset-4 hover:underline"
        >
          {t("auth.signIn")}
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert tone="success">{t("auth.verifyPhoneSuccess")}</FormAlert>
        <Link
          href="/dashboard"
          className="text-center text-sm font-medium text-violet underline-offset-4 hover:underline"
        >
          {t("auth.goToDashboard")}
        </Link>
      </div>
    );
  }

  async function onSend(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    const trimmed = phone.trim();
    if (!PHONE_E164_RE.test(trimmed)) {
      setFieldErrors({ phone: t("auth.phonePlaceholder") });
      return;
    }
    setSendPending(true);
    try {
      await authApi.sendPhoneOtp(trimmed);
      setOtpSent(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.details) {
          setFieldErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
        }
      } else {
        setFormError(t("errors.INTERNAL_ERROR"));
      }
    } finally {
      setSendPending(false);
    }
  }

  async function onVerify(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    if (!/^[0-9]{6}$/.test(code.trim())) {
      setFieldErrors({ code: "Enter the 6-digit code." });
      return;
    }
    setVerifyPending(true);
    try {
      await authApi.verifyPhone(phone.trim(), code.trim());
      await refresh();
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.details) {
          setFieldErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
        }
      } else {
        setFormError(t("errors.INTERNAL_ERROR"));
      }
    } finally {
      setVerifyPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      {otpSent ? (
        <FormAlert tone="success">
          {t("auth.otpSentTo")} {phone.trim()}.
        </FormAlert>
      ) : null}

      <form onSubmit={onSend} className="flex flex-col gap-4" noValidate>
        <FormField label={t("auth.phoneNumber")} error={fieldErrors.phone} hint={t("auth.phoneHint")}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id}
              name="phone"
              type="tel"
              autoComplete="tel"
              autoFocus
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              describedBy={describedBy}
              invalid={invalid}
              placeholder={t("auth.phonePlaceholder")}
            />
          )}
        </FormField>
        <SubmitButton pending={sendPending} pendingLabel={t("auth.sendingCode")}>
          {t("auth.sendCode")}
        </SubmitButton>
      </form>

      {otpSent ? (
        <form onSubmit={onVerify} className="flex flex-col gap-4 border-t border-line pt-5" noValidate>
          <FormField label={t("auth.otpLabel")} error={fieldErrors.code}>
            {({ id, describedBy, invalid }) => (
              <TextInput
                id={id}
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                describedBy={describedBy}
                invalid={invalid}
                placeholder={t("auth.otpPlaceholder")}
              />
            )}
          </FormField>
          <SubmitButton pending={verifyPending} pendingLabel={t("common.saving")}>
            {t("auth.verifyPhoneButton")}
          </SubmitButton>
        </form>
      ) : null}
    </div>
  );
}
