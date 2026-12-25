"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useTheme, type ThemePreference } from "@/theme/theme-provider";

/**
 * Global theme switcher: one rounded track with three segments
 * (Light / System / Dark) and a single animated thumb that slides between
 * them. The whole control is one piece — no half-dark / half-light split —
 * and every color comes from the theme tokens so it reads correctly in both
 * themes. Motion is 240ms (inside the 200–300ms target) and is disabled when
 * the user prefers reduced motion or before hydration (no load flash).
 */

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "light", label: "Light theme" },
  { value: "system", label: "System theme" },
  { value: "dark", label: "Dark theme" },
];

/** Thumb + segment size in px. Kept in sync with the inline styles below. */
const SEGMENT_PX = 30;

function SunIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function SystemIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="4" width="20" height="13" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  );
}

const ICONS: Record<ThemePreference, () => React.ReactElement> = {
  light: SunIcon,
  system: SystemIcon,
  dark: MoonIcon,
};

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { preference, setTheme } = useTheme();
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Stable markup before hydration: the thumb waits at the default position
  // and moves to the stored preference only after mount, with no slide-in
  // animation on first paint.
  const active: ThemePreference = mounted ? preference : "light";
  const activeIndex = OPTIONS.findIndex((option) => option.value === active);

  return (
    <div
      role="group"
      aria-label="Theme"
      data-theme-toggle="true"
      data-compact={compact ? "true" : "false"}
      className="relative inline-flex h-9 shrink-0 items-center rounded-full border border-line bg-panel p-0.5 text-mist"
    >
      <motion.span
        aria-hidden="true"
        data-theme-thumb="true"
        className="pointer-events-none absolute inset-y-0.5 left-0.5 rounded-full bg-cobalt shadow-[0_2px_8px_-2px_rgb(31_71_198/0.55)]"
        style={{ width: SEGMENT_PX }}
        initial={false}
        animate={{ x: activeIndex * SEGMENT_PX }}
        transition={
          mounted && !reduced
            ? { type: "tween", duration: 0.24, ease: [0.22, 1, 0.36, 1] }
            : { duration: 0 }
        }
      />
      {OPTIONS.map((option) => {
        const Icon = ICONS[option.value];
        const selected = active === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-label={option.label}
            aria-pressed={selected}
            title={option.label}
            onClick={() => setTheme(option.value)}
            data-theme-option={option.value}
            className={`relative z-10 inline-flex items-center justify-center rounded-full transition-colors focus-ring-violet ${
              selected ? "text-white" : "text-mist hover:text-ink"
            }`}
            style={{ width: SEGMENT_PX, height: SEGMENT_PX - 2 }}
          >
            <Icon />
          </button>
        );
      })}
    </div>
  );
}
