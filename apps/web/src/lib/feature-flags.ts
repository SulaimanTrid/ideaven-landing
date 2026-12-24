/** Centralized, testable feature flags for IDEAVEN. */

export function is3DEnabled(): boolean {
  return (
    process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED === "true" ||
    process.env.NODE_ENV !== "production"
  );
}
