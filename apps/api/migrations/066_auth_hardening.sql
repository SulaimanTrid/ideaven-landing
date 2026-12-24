-- Authentication hardening (Batch auth): additive only, no destructive changes.
-- Existing users, password hashes, sessions, and provider accounts stay intact.

-- Optional phone number stored in international E.164 format. A phone number is
-- usable for password login only after phone_verified = TRUE.
ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN phone_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX users_phone_key ON users (phone) WHERE phone <> '';

-- Email change verification: a pending address is stored on the token and only
-- applied after the token is consumed. Empty means "verify the current email".
ALTER TABLE email_verification_tokens ADD COLUMN pending_email TEXT NOT NULL DEFAULT '';

-- Phone OTP challenges. Only an HMAC of the six-digit code is stored; attempts
-- are capped and every row expires.
CREATE TABLE phone_verification_otps (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    phone        TEXT NOT NULL,
    code_hash    TEXT NOT NULL,
    expires_at   TIMESTAMPTZ NOT NULL,
    attempts     INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    consumed_at  TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX phone_verification_otps_user_id_idx ON phone_verification_otps (user_id);
CREATE INDEX phone_verification_otps_created_at_idx ON phone_verification_otps (created_at);

-- Pending OAuth account links. Created when a provider-verified email matches
-- an existing local account; the user must prove ownership (password or an
-- already-authenticated session) before the provider is linked. The raw token
-- is never stored: only its selector and HMAC verifier hash.
CREATE TABLE oauth_pending_links (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider         TEXT NOT NULL,
    provider_user_id TEXT NOT NULL,
    provider_email   TEXT NOT NULL DEFAULT '',
    display_name     TEXT NOT NULL DEFAULT '',
    avatar_url       TEXT NOT NULL DEFAULT '',
    selector         TEXT NOT NULL UNIQUE,
    verifier_hash    TEXT NOT NULL,
    expires_at       TIMESTAMPTZ NOT NULL,
    used_at          TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX oauth_pending_links_user_id_idx ON oauth_pending_links (user_id);
CREATE INDEX oauth_pending_links_expires_at_idx ON oauth_pending_links (expires_at);
