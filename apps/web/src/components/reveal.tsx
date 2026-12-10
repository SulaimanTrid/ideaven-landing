"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Entrance transition for section content. Renders fully visible without JS
 * (see globals.css — hiding only applies once the document has the `js` class)
 * and skips itself entirely for users who prefer reduced motion.
 */
export function Reveal({
  children,
  delay = 0,
  variant = "fade",
  className,
}: {
  children: ReactNode;
  /** Stagger delay in milliseconds. */
  delay?: number;
  /** "fade" (default rise+fade) or "slice" (viewport clip wipe). */
  variant?: "fade" | "slice";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.classList.add("is-visible");
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-reveal={variant === "slice" ? "slice" : ""}
      className={className}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}
