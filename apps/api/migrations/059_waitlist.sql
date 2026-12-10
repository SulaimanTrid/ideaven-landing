-- BATCH 3: Early Access waitlist — ONE canonical signup model behind the
-- landing page's "Get Early Access" CTA. The email is the natural key and is
-- stored lowercased by the handler, so a repeat signup is idempotent (the
-- unique constraint turns a duplicate into a no-op instead of a second row).
-- Only the email is stored: no IP, no fingerprinting — abuse is bounded by the
-- per-IP rate limiter on the route, not by retaining personal data.
CREATE TABLE waitlist_signups (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email      TEXT NOT NULL UNIQUE,
    source     TEXT NOT NULL DEFAULT 'landing',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX waitlist_signups_created_idx ON waitlist_signups (created_at DESC);