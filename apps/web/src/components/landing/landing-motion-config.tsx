"use client";

import type { ReactNode } from "react";
import { MotionConfig } from "motion/react";

/**
 * Landing-scoped Motion configuration. `reducedMotion="user"` makes every
 * Motion transform/layout animation on the landing page instant for users
 * who prefer reduced motion (opacity fades still run), matching the GSAP
 * and Lenis guards that skip their work entirely under the same preference.
 * Mounted only from the landing page — app surfaces are unaffected.
 */
export function LandingMotionConfig({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
