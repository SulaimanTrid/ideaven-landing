"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@ideaven/ui";
import { authApi } from "@/lib/api";
import { FormAlert } from "@/components/auth/form-alert";
import { OAuthButton } from "@/components/auth/oauth-button";
import { ApiError, type LinkedProvider, type OAuthProvider } from "@/types/auth";

const PROVIDERS: { id: OAuthProvider; label: string }[] = [
  { id: "google", label: "Google" },
  { id: "github", label: "GitHub" },
  { id: "gitlab", label: "GitLab" },
];

/** Lists connected social providers and lets the user link/unlink them. */
export function ConnectedAccounts() {
  const [linked, setLinked] = useState<LinkedProvider[] | null>(null);
  const [configured, setConfigured] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [{ providers }, { providers: flags }] = await Promise.all([
        authApi.linkedProviders(),
        authApi.oauthProviders(),
      ]);
      setLinked(providers);
      setConfigured(flags as unknown as Record<string, boolean>);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load connected accounts.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onUnlink(provider: string) {
    setBusy(provider);
    setError(null);
    try {
      await authApi.unlinkProvider(provider);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not disconnect that provider.");
    } finally {
      setBusy(null);
    }
  }

  const linkedIds = new Set((linked ?? []).map((item) => item.provider));

  return (
    <div className="flex flex-col gap-4">
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      {linked === null ? (
        <p className="text-[13px] text-mist" role="status">
          Loading connected accounts…
        </p>
      ) : linked.length === 0 ? (
        <p className="text-[13px] leading-5 text-mist">
          No social provider is connected yet. Link Google, GitHub, or GitLab to sign in with it.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {linked.map((item) => (
            <li
              key={item.provider}
              className="flex flex-col gap-2 rounded-xl border border-line bg-panel px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium capitalize">{item.provider}</p>
                {item.providerEmail ? (
                  <p className="truncate text-[12px] text-mist">{item.providerEmail}</p>
                ) : null}
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onUnlink(item.provider)}
                disabled={busy === item.provider}
                className="sm:self-start"
              >
                {busy === item.provider ? "Disconnecting…" : "Disconnect"}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        {PROVIDERS.filter((provider) => !linkedIds.has(provider.id)).map((provider) => {
          const isConfigured = configured[provider.id] !== false;
          return (
            <OAuthButton
              key={provider.id}
              provider={provider.id}
              configured={isConfigured}
              iconSize={16}
              label={"Connect " + provider.label}
              ariaLabel={"Connect " + provider.label}
              title={isConfigured ? "Connect " + provider.label : "This sign-in provider is not configured yet."}
              onClick={() => authApi.oauthLinkAuthorize(provider.id)}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line bg-card px-3 text-[13px] text-mist hover:bg-surface hover:text-ink focus-ring-violet disabled:cursor-not-allowed disabled:opacity-40"
            />
          );
        })}
        {PROVIDERS.every((provider) => linkedIds.has(provider.id)) ? (
          <p className="text-[13px] text-mist">All supported providers are connected.</p>
        ) : null}
      </div>
    </div>
  );
}
