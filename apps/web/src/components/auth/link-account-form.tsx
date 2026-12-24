"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/auth/auth-provider";
import { authApi } from "@/lib/api";
import { FormAlert, SubmitButton } from "@/components/auth/form-alert";
import { FormField, PasswordInput } from "@/components/auth/form-field";
import { ApiError } from "@/types/auth";
import { useI18n } from "@/lib/i18n/i18n";

/**
 * Account linking confirmation: the OAuth callback redirects here with a
 * single-use token when the verified provider email matches an existing local
 * account. The user must prove ownership with the local account password.
 */
export function LinkAccountForm() {
  const params = useSearchParams();
  const provider = params.get("provider") ?? "";
  const token = params.get("token") ?? "";
  const { t } = useI18n();
  const { refresh } = useAuth();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [done, setDone] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  if (!token) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert tone="error">This link is not valid. Start sign-in again.</FormAlert>
        <Link
          href="/login"
          className="text-center text-sm font-medium text-violet underline-offset-4 hover:underline"
        >
          {t("auth.backToLogin")}
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert tone="success">{t("auth.linkAccountSuccess")}</FormAlert>
        <Link
          href="/dashboard"
          className="text-center text-sm font-medium text-violet underline-offset-4 hover:underline"
        >
          {t("auth.goToDashboard")}
        </Link>
      </div>
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      await authApi.oauthLinkComplete(token, password);
      await refresh();
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.code === "LINK_NEEDS_SIGN_IN") setNeedsSignIn(true);
        if (err.details) {
          setFieldErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
        }
      } else {
        setError(t("errors.INTERNAL_ERROR"));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {provider ? (
        <p className="text-center text-[13px] text-fog">
          Provider: <span className="font-medium text-ink capitalize">{provider}</span>
        </p>
      ) : null}
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      {needsSignIn ? (
        <Link
          href={`/login?next=${encodeURIComponent("/settings/security")}`}
          className="text-center text-sm font-medium text-violet underline-offset-4 hover:underline"
        >
          {t("auth.signIn")}
        </Link>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <FormField label={t("auth.linkAccountPassword")} error={fieldErrors.password}>
            {({ id, describedBy, invalid }) => (
              <PasswordInput
                id={id}
                name="password"
                autoComplete="current-password"
                autoFocus
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                describedBy={describedBy}
                invalid={invalid}
              />
            )}
          </FormField>
          <SubmitButton pending={pending} pendingLabel={t("common.saving")}>
            {t("auth.linkAccountButton")}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
