"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/auth/auth-provider";
import { FormAlert, SubmitButton } from "@/components/auth/form-alert";
import { FormField, PasswordInput, TextInput } from "@/components/auth/form-field";
import { ApiError } from "@/types/auth";
import { useI18n, type TranslationKey } from "@/lib/i18n/i18n";

/** Returns a path that is safe to redirect to (same-site, no protocol tricks). */
export function safeNextPath(raw: string | null): string {
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return "/dashboard";
}

const IS_DEV = process.env.NODE_ENV === "development";

export function LoginForm() {
  const { t } = useI18n();
  const { login, loginAsDeveloper } = useAuth();
  const router = useRouter();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [devPending, setDevPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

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

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setFormError(null);
    setFieldErrors({});
    try {
      await login({ identifier: identifier.trim(), password });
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

      <FormField label={t("auth.identifier")} error={fieldErrors.identifier}>
        {({ id, describedBy, invalid }) => (
          <TextInput
            id={id}
            name="identifier"
            autoComplete="username"
            autoFocus
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            describedBy={describedBy}
            invalid={invalid}
            placeholder={t("auth.identifierPlaceholder")}
          />
        )}
      </FormField>

      <FormField label={t("auth.password")} error={fieldErrors.password}>
        {({ id, describedBy, invalid }) => (
          <PasswordInput
            id={id}
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            describedBy={describedBy}
            invalid={invalid}
            placeholder={t("auth.passwordPlaceholder")}
          />
        )}
      </FormField>

      <div className="text-right">
        <Link
          href="/forgot-password"
          className="text-[13px] text-fog underline-offset-4 transition-colors hover:text-ink hover:underline"
        >
          {t("auth.forgot")}
        </Link>
      </div>

      <SubmitButton pending={pending} pendingLabel={t("common.saving")}>
        {t("auth.signIn")}
      </SubmitButton>

      {IS_DEV ? (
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
      {/* TASK 69: the signup pointer lives in the shell footer — the
          duplicated in-form copy removed (it rendered twice on the page). */}
    </form>
  );
}
