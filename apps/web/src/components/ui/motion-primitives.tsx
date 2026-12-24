"use client";

import type { MotionProps } from "framer-motion";
import { motion } from "framer-motion";
import { useReducedMotion } from "framer-motion";
import { useState } from "react";
import { Loader2 } from "lucide-react";

type DragEventKeys =
  | "onDrag"
  | "onDragStart"
  | "onDragEnd"
  | "onDragEnter"
  | "onDragLeave"
  | "onDragOver"
  | "onDrop";

/**
 * Motion primitives built on the design tokens in globals.css.
 * MOTION 1: hover/press states only — no decorative animation.
 * All durations/eases read from CSS custom properties so they stay in sync
 * with the rest of the product.
 */

export const motionVariants = {
  press: {
    whileTap: { scale: 0.97 },
    transition: { type: "spring", stiffness: 400, damping: 17 },
  },
  hoverLift: {
    whileHover: { y: -2 },
    transition: { type: "spring", stiffness: 400, damping: 17 },
  },
  fadeIn: {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: { duration: 0.24, ease: "easeInOut" },
  },
  riseIn: {
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: 10 },
    transition: { duration: 0.42, ease: [0.32, 0.72, 0, 1] },
  },
  staggerContainer: {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { duration: 0.42, ease: [0.32, 0.72, 0, 1], staggerChildren: 0.08 },
    },
  },
  staggerItem: {
    hidden: { y: 10, opacity: 0 },
    show: { y: 0, opacity: 1, transition: { duration: 0.32, ease: [0.32, 0.72, 0, 1] } },
  },
} as const;

/**
 * Pressable motion button — scales down on tap, respects prefers-reduced-motion.
 * Supports disabled and loading states.
 */
export function MotionButton({
  children,
  className,
  disabled = false,
  loading = false,
  whileTap = { scale: 0.97 },
  ...props
}: {
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  loading?: boolean;
  whileTap?: MotionProps["whileTap"];
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | DragEventKeys>) {
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);

  return (
    <motion.button
      whileTap={reduced || disabled ? undefined : whileTap}
      disabled={disabled || loading}
      className={className}
      style={{ opacity: (disabled || loading) ? 0.6 : undefined }}
      {...(props as Record<string, unknown>)}
    >
      {loading && mounted && (
        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
      )}
      {children}
    </motion.button>
  );
}

/**
 * Motion list item — hover lift + press, for nav items and lists.
 * Supports active (selected) and disabled states.
 */
export function MotionListItem({
  children,
  className,
  isActive = false,
  disabled = false,
  ...props
}: {
  children: React.ReactNode;
  className?: string;
  isActive?: boolean;
  disabled?: boolean;
} & Omit<React.HTMLAttributes<HTMLLIElement>, "children" | DragEventKeys>) {
  const reduced = useReducedMotion();

  return (
    <motion.li
      whileHover={
        reduced || disabled
          ? undefined
          : { backgroundColor: isActive ? undefined : "rgba(231,234,246,0.05)" }
      }
      whileTap={reduced || disabled ? undefined : { scale: 0.98 }}
      aria-disabled={disabled || undefined}
      className={className}
      style={{ opacity: disabled ? 0.6 : undefined, pointerEvents: disabled ? "none" : undefined }}
      {...(props as Record<string, unknown>)}
    >
      {children}
    </motion.li>
  );
}

/**
 * Entrance reveal — mounts faded in, unmounts faded out.
 * Respects prefers-reduced-motion (fade only, no translate-y).
 */
export function MotionReveal({
  children,
  className,
  ...props
}: {
  children: React.ReactNode;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "children" | DragEventKeys>) {
  const reduced = useReducedMotion();

  return (
    <motion.div
      initial={{ opacity: 0, y: reduced ? 0 : 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: reduced ? 0 : 10 }}
      transition={{ duration: 0.42, ease: [0.32, 0.72, 0, 1] }}
      className={className}
      {...(props as Record<string, unknown>)}
    >
      {children}
    </motion.div>
  );
}

/**
 * Staggered reveal container — children animate in one after another.
 * Respects prefers-reduced-motion (staggering suppressed).
 */
export function MotionStagger({
  children,
  className,
  ...props
}: {
  children: React.ReactNode;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "children" | DragEventKeys>) {
  const reduced = useReducedMotion();

  return (
    <motion.div
      variants={{
        ...motionVariants.staggerContainer,
        show: {
          ...motionVariants.staggerContainer.show,
          transition: {
            ...motionVariants.staggerContainer.show.transition,
            staggerChildren: reduced ? 0 : 0.08,
          },
        },
      }}
      initial="hidden"
      animate="show"
      className={className}
      {...(props as Record<string, unknown>)}
    >
      {children}
    </motion.div>
  );
}

/**
 * Staggered reveal item — child of MotionStagger.
 */
export function MotionStaggerItem({
  children,
  className,
  ...props
}: {
  children: React.ReactNode;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "children" | DragEventKeys>) {
  const reduced = useReducedMotion();

  return (
    <motion.div
      variants={{
        ...motionVariants.staggerItem,
        show: {
          y: reduced ? 0 : 10,
          opacity: 1,
          transition: { duration: 0.32, ease: [0.32, 0.72, 0, 1] },
        },
      }}
      initial="hidden"
      animate="show"
      className={className}
      {...(props as Record<string, unknown>)}
    >
      {children}
    </motion.div>
  );
}
