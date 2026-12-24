-- Phase 7: third-party (OAuth) account linking.
-- Maps an external provider account to a local Ideaven user. A user may link
-- multiple providers; each (provider, provider_user_id) pair is unique.
-- provider_email is the verified email from the provider, used to detect
-- pre-existing local accounts (email-based account linking).
-- Tokens are stored encrypted-at-rest by the application layer (not here).

CREATE TABLE provider_accounts (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider         TEXT NOT NULL,          -- google, facebook, discord, github, gitlab
    provider_user_id TEXT NOT NULL,          -- the provider's opaque user id
    provider_email   TEXT,                   -- verified email from provider, if any
    access_token     TEXT,                   -- current access token (encrypted at rest)
    refresh_token    TEXT,                   -- refresh token, if provider issues one
    token_expires_at TIMESTAMPTZ,            -- when the access token expires
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX provider_accounts_provider_user_idx ON provider_accounts (provider, provider_user_id);
CREATE INDEX provider_accounts_user_id_idx ON provider_accounts (user_id);
CREATE INDEX provider_accounts_email_idx ON provider_accounts (lower(provider_email)) WHERE provider_email IS NOT NULL;
