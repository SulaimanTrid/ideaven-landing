"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/auth/auth-provider";
import { FormAlert, SubmitButton } from "@/components/auth/form-alert";
import { FormField, PasswordInput, TextInput } from "@/components/auth/form-field";
import { ApiError } from "@/types/auth";
import { safeNextPath } from "@/components/auth/login-form";
import { useI18n, type TranslationKey } from "@/lib/i18n/i18n";

/** Mirrors the backend's rules (apps/api/internal/auth/validate.go). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9_-]{3,32}$/;
const PHONE_E164_RE = /^\+[1-9][0-9]{6,14}$/;

export function validateRegisterForm(input: {
  email: string;
  username: string;
  password: string;
  confirmPassword: string;
  displayName: string;
  phone?: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const email = input.email.trim();
  const username = input.username.trim();
  const phone = (input.phone ?? "").trim();

  if (!email) errors.email = "Enter your email address.";
  else if (email.length > 254 || !EMAIL_RE.test(email)) errors.email = "Enter a valid email address.";

  if (!username) errors.username = "Choose a username.";
  else if (!USERNAME_RE.test(username))
    errors.username = "3–32 characters: letters, numbers, underscores, hyphens.";

  if (phone && !PHONE_E164_RE.test(phone))
    errors.phone = "Use international format, e.g. +6281234567890.";

  if (input.password.length < 8) errors.password = "Passwords are at least 8 characters.";
  else if (input.password.length > 128) errors.password = "Passwords are at most 128 characters.";
  else if (input.password.trim() !== input.password)
    errors.password = "Passwords cannot start or end with whitespace.";

  if (!errors.password && input.confirmPassword !== input.password)
    errors.confirmPassword = "Passwords do not match.";

  if (input.displayName.trim().length > 50)
    errors.displayName = "Display names are at most 50 characters.";

  return errors;
}

export function RegisterForm() {
  const { t } = useI18n();
  const { register, loginAsDeveloper } = useAuth();
  const router = useRouter();

  const [form, setForm] = useState({
    email: "",
    username: "",
    password: "",
    confirmPassword: "",
    displayName: "",
    phone: "",
  });
  const [verifyPhone, setVerifyPhone] = useState(true);
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const isDev = process.env.NODE_ENV === "development";
  const phoneVerificationEnabled =
    process.env.NEXT_PUBLIC_PHONE_VERIFICATION_ENABLED === "true";
  const [devPending, setDevPending] = useState(false);

  async function onDevLogin() {
    setDevPending(true);
    setFormError(null);
    const ok = await loginAsDeveloper();
    if (ok) {
      router.replace(safeNextPath(new URLSearchParams(window.location.search).get("next")));
      return;
    }
    setDevPending(false);
  }

  function setField(field: keyof typeof form) {
    return (value: string) => {
      setForm((current) => ({ ...current, [field]: value }));
      setFieldErrors((errors) => {
        if (!(field in errors)) return errors;
        const { [field]: _omit, ...rest } = errors;
        return rest;
      });
    };
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const localErrors = validateRegisterForm(form);
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      setFormError("Please fix the highlighted fields.");
      return;
    }

    setPending(true);
    setFormError(null);
    setFieldErrors({});
    try {
      const phone = form.phone.trim();
      await register({
        email: form.email.trim(),
        username: form.username.trim(),
        password: form.password,
        displayName: form.displayName.trim() || undefined,
        phone: phone || undefined,
      });
      // Optional phone step: continue to OTP verification after sign-up.
      if (phoneVerificationEnabled && phone && verifyPhone) {
        router.replace(`/verify-phone?phone=${encodeURIComponent(phone)}`);
        return;
      }
      // TASK 65: honor ?next= (the /start router sends creation intent here)
      // so "Start 2D Game" continues into the hub after sign-up.
      router.replace(safeNextPath(new URLSearchParams(window.location.search).get("next")));
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.details) {
          setFieldErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
        }
      } else {
        setFormError(t("errors.INTERNAL_ERROR"));
      }
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}

      <FormField label={t("auth.email")} error={fieldErrors.email}>
        {({ id, describedBy, invalid }) => (
          <TextInput
            id={id}
            name="email"
            type="email"
            autoComplete="email"
            autoFocus
            required
            value={form.email}
            onChange={(e) => setField("email")(e.target.value)}
            describedBy={describedBy}
            invalid={invalid}
            placeholder={t("auth.emailPlaceholder")}
          />
        )}
      </FormField>

      <FormField label={t("auth.username")} error={fieldErrors.username} hint={t("auth.usernameHint")}>
        {({ id, describedBy, invalid }) => (
          <TextInput
            id={id}
            name="username"
            autoComplete="username"
            required
            value={form.username}
            onChange={(e) => setField("username")(e.target.value)}
            describedBy={describedBy}
            invalid={invalid}
            placeholder={t("auth.usernamePlaceholder")}
          />
        )}
      </FormField>

      <FormField label={t("auth.password")} error={fieldErrors.password} hint={t("auth.passwordHint")}>
        {({ id, describedBy, invalid }) => (
          <PasswordInput
            id={id}
            name="new-password"
            autoComplete="new-password"
            required
            value={form.password}
            onChange={(e) => setField("password")(e.target.value)}
            describedBy={describedBy}
            invalid={invalid}
            placeholder={t("auth.passwordCreatePlaceholder")}
          />
        )}
      </FormField>

      <FormField label={t("auth.confirmPassword")} error={fieldErrors.confirmPassword}>
        {({ id, describedBy, invalid }) => (
          <PasswordInput
            id={id}
            name="confirm-password"
            autoComplete="new-password"
            required
            value={form.confirmPassword}
            onChange={(e) => setField("confirmPassword")(e.target.value)}
            describedBy={describedBy}
            invalid={invalid}
            placeholder={t("auth.passwordRepeatPlaceholder")}
          />
        )}
      </FormField>

      <FormField label={t("auth.displayName")} error={fieldErrors.displayName} hint={t("auth.displayNameHint")}>
        {({ id, describedBy, invalid }) => (
          <TextInput
            id={id}
            name="displayName"
            value={form.displayName}
            onChange={(e) => setField("displayName")(e.target.value)}
            describedBy={describedBy}
            invalid={invalid}
            placeholder={t("auth.displayNamePlaceholder")}
          />
        )}
      </FormField>

      {phoneVerificationEnabled ? (
        <FormField label={t("auth.phone")} error={fieldErrors.phone} hint={t("auth.phoneHint")}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id}
              name="phone"
              type="tel"
              autoComplete="tel"
              value={form.phone}
              onChange={(e) => setField("phone")(e.target.value)}
              describedBy={describedBy}
              invalid={invalid}
              placeholder={t("auth.phonePlaceholder")}
            />
          )}
        </FormField>
      ) : null}

      <fieldset className="flex flex-col gap-2 rounded-xl border border-line bg-panel/60 p-3.5">
        <legend className="px-1 text-[12px] font-medium uppercase tracking-wider text-mist">
          {t("auth.verification")}
        </legend>
        <label className="flex items-start gap-2.5 text-[13px] leading-5 text-fog">
          <input type="checkbox" checked readOnly className="mt-0.5 h-4 w-4 accent-violet" aria-label={t("auth.verifyEmailOption")} />
          <span>{t("auth.verifyEmailOption")}</span>
        </label>
        {phoneVerificationEnabled ? (
          <label className="flex items-start gap-2.5 text-[13px] leading-5 text-fog">
            <input
              type="checkbox"
              checked={verifyPhone}
              disabled={!form.phone.trim()}
              onChange={(e) => setVerifyPhone(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-violet disabled:opacity-40"
            />
            <span>{t("auth.verifyPhoneOption")}</span>
          </label>
        ) : null}
      </fieldset>

      <SubmitButton pending={pending} pendingLabel={t("common.loading")}>
        {t("auth.join")}
      </SubmitButton>

      {isDev ? (
        <div className="mt-1 rounded-xl border border-dashed border-amber/50 bg-amber/10 p-3">
          <button
            type="button"
            onClick={onDevLogin}
            disabled={devPending || pending}
            className="flex w-full items-center justify-center rounded-lg border border-line bg-card px-4 py-2.5 text-sm font-medium text-ink transition-colors focus-ring-violet hover:bg-surface disabled:opacity-60"
          >
            {devPending ? t("common.saving") : t("auth.devLogin")}
          </button>
          <p className="mt-2 text-[12px] leading-5 text-fog">{t("auth.devLoginNote")}</p>
        </div>
      ) : null}

    </form>
  );
}
