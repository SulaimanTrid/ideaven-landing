"use client";

import { useEffect, useState } from "react";

/**
 * Prefers-reduced-motion flag that is SAFE for hydration: it returns false
 * during SSR and the first client render (identical to the server HTML),
 * then syncs with the media query in an effect. Motion's useReducedMotion
 * reads the media query during the first client render, which mismatches
 * the server HTML and throws React hydration error #418 for reduced-motion
 * users — this hook avoids that.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(query.matches);
    const onChange = () => setReduceMotion(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return reduceMotion;
}
