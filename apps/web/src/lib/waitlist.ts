"use client";

import { API_BASE_URL } from "@/lib/api";

/**
 * Waitlist integration adapter — isolated from the UI layer.
 *
 * Posts to the repository's real waitlist endpoint (the Go API's
 * POST /api/waitlist, the same service that backs auth and pricing). Nothing
 * is faked: a signup is treated as confirmed only when the backend responds
 * 2xx. A duplicate email is an idempotent success (the backend returns 200
 * with status "duplicate"); any network or non-2xx response rejects so the UI
 * surfaces an inline error instead of a false success.
 */

const WAITLIST_ENDPOINT = "/api/waitlist";

export type WaitlistStatus = "new" | "duplicate";

export interface WaitlistResponse {
  ok: boolean;
  email: string;
  status: WaitlistStatus;
}

export async function subscribeToWaitlist(
  email: string,
  source = "landing",
): Promise<WaitlistResponse> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${WAITLIST_ENDPOINT}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, source }),
    });
  } catch {
    throw new Error("Network error — check your connection and try again.");
  }

  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;

  if (!res.ok) {
    throw new Error(
      typeof body.message === "string" ? body.message : "Registration failed.",
    );
  }

  return {
    ok: true,
    email: String(body.email ?? email),
    status: body.status === "duplicate" ? "duplicate" : "new",
  };
}

export function isValidEmail(value: string): boolean {
  const email = value.trim();
  if (email.length === 0 || email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}