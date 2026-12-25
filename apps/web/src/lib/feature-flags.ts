/**
 * Centralized, testable feature flags for IDEAVEN.
 *
 * The 3D Engine is "Coming Soon" by default in every environment, including
 * development. It turns on only with an explicit, developer-only opt-in:
 *   web:     NEXT_PUBLIC_IDEAVEN_3D_ENABLED=true
 *   api:     IDEAVEN_3D_ENABLED=true
 * Both defaults are false; the API flag is the authoritative gate (the web
 * flag only controls the UI).
 */
export function is3DEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED === "true";
}
