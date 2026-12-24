"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/auth/auth-provider";
import { authApi } from "@/lib/api";
import { FormAlert, SubmitButton } from "@/components/auth/form-alert";
import { FormField, PasswordInput, TextInput } from "@/components/auth/form-field";
import { Button, ButtonLink } from "@ideaven/ui";
import { MotionButton } from "@/components/ui/motion-primitives";
import { IconGoogle, IconFacebook, IconDiscord, IconGithub, IconGitlab } from "@/icons/icon-registry";
import { ApiError } from "@/types/auth";
import { useI18n, type TranslationKey } from "@/lib/i18n/i18n";
import type { OAuthProvider, OAuthProvidersConfig } from "@/types/auth";

/** Returns a path that is safe to redirect to (same-site, no protocol tricks). */
export function safeNextPath(raw: string | null): string {
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return "/dashboard";
}

const IS_DEV = process.env.NODE_ENV === "development";

export function LoginForm() {
  const { t } = useI18n();
  const { login, loginAsDeveloper, oauthLogin } = useAuth();
  const router = useRouter();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [devPending, setDevPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  // null = unknown (keep buttons enabled); false = provider has no server credentials yet.
  const [providers, setProviders] = useState<OAuthProvidersConfig | null>(null);
  const socialProviders: OAuthProvider[] = ["google", "github", "gitlab", "facebook", "discord"];

  useEffect(() => {
    let cancelled = false;
    authApi
      .oauthProviders()
      .then(({ providers: flags }) => {
        if (!cancelled) setProviders(flags);
      })
      .catch(() => {
        // Keep buttons enabled when the flags cannot be loaded; the backend
        // still rejects unconfigured providers safely.
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

      {/* Social sign-in — each button navigates to the provider's OAuth page. */}
      <div className="mt-6 relative">
        <div className="absolute inset-0 flex items-center pointer-events-none">
          <span className="w-full border-t border-line"></span>
        </div>
        <div className="relative flex justify-center text-[12px] text-mist uppercase tracking-wider px-2">
          {t("auth.orContinueWith")}
        </div>
        <div className="mt-4 flex items-center justify-center gap-3">
          {socialProviders.map((provider) => {
            const configured = providers ? providers[provider] !== false : true;
            const label = `Sign in with ${provider.charAt(0).toUpperCase() + provider.slice(1)}`;
            return (
              <MotionButton
                key={provider}
                type="button"
                disabled={!configured}
                title={configured ? label : t("auth.providerNotConfigured")}
                onClick={() => oauthLogin(provider, safeNextPath(new URLSearchParams(window.location.search).get("next")))}
                className="h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-card text-mist hover:bg-surface hover:text-ink focus-ring-violet disabled:cursor-not-allowed disabled:opacity-40"
                aria-label={label}
              >
                {provider === "google" && <IconGoogle size={18} />}
                {provider === "facebook" && <IconFacebook size={18} />}
                {provider === "discord" && <IconDiscord size={18} />}
                {provider === "github" && <IconGithub size={18} />}
                {provider === "gitlab" && <IconGitlab size={18} />}
              </MotionButton>
            );
          })}
        </div>
      </div>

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
