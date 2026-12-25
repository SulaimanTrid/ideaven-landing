"use client";

import { MotionButton } from "@/components/ui/motion-primitives";
import {
  IconGoogle,
  IconFacebook,
  IconDiscord,
  IconGithub,
  IconGitlab,
} from "@/icons/icon-registry";
import type { ComponentType } from "react";
import type { OAuthProvider } from "@/types/auth";

const PROVIDER_ICON: Record<OAuthProvider, ComponentType<{ size?: number }>> = {
  google: IconGoogle,
  facebook: IconFacebook,
  discord: IconDiscord,
  github: IconGithub,
  gitlab: IconGitlab,
};

const PROVIDER_LABEL: Record<OAuthProvider, string> = {
  google: "Google",
  facebook: "Facebook",
  discord: "Discord",
  github: "GitHub",
  gitlab: "GitLab",
};

export interface OAuthButtonProps {
  provider: OAuthProvider;
  configured?: boolean;
  size?: number;
  iconSize?: number;
  onClick: () => void;
  className?: string;
  ariaLabel?: string;
  title?: string;
  /** Optional text shown after the brand icon (e.g. "Connect Google"). */
  label?: string;
}

/** Reusable brand OAuth button used across login, register, and linking flows. */
export function OAuthButton({
  provider,
  configured = true,
  size,
  iconSize = 18,
  onClick,
  className,
  ariaLabel,
  title,
  label,
}: OAuthButtonProps) {
  const Icon = PROVIDER_ICON[provider];
  const accessibleLabel = ariaLabel ?? `Sign in with ${PROVIDER_LABEL[provider]}`;
  // Fixed-size, flex-centered icon box shared by login and connected-accounts.
  // The SVG keeps its intrinsic aspect ratio inside the box, so every brand
  // mark (including GitLab's near-square tanuki) is optically centered.
  const box = iconSize + 4;
  return (
    <MotionButton
      type="button"
      disabled={!configured}
      title={configured ? (title ?? accessibleLabel) : "This sign-in provider is not configured yet."}
      onClick={onClick}
      aria-label={accessibleLabel}
      data-oauth-provider={provider}
      className={
        className ??
        "inline-flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-line bg-card text-mist hover:bg-surface hover:text-ink focus-ring-violet disabled:cursor-not-allowed disabled:opacity-40"
      }
      style={size ? { width: size, height: size } : undefined}
    >
      <span
        aria-hidden="true"
        data-oauth-icon-box={provider}
        className="inline-flex shrink-0 items-center justify-center overflow-visible"
        style={{ width: box, height: box }}
      >
        <Icon size={iconSize} />
      </span>
      {label ? <span className="truncate">{label}</span> : null}
    </MotionButton>
  );
}

export { PROVIDER_ICON, PROVIDER_LABEL };
