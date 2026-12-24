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
  return (
    <MotionButton
      type="button"
      disabled={!configured}
      title={configured ? (title ?? accessibleLabel) : "This sign-in provider is not configured yet."}
      onClick={onClick}
      aria-label={accessibleLabel}
      className={
        className ??
        "h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-card text-mist hover:bg-surface hover:text-ink focus-ring-violet disabled:cursor-not-allowed disabled:opacity-40"
      }
      style={size ? { width: size, height: size } : undefined}
    >
      <Icon size={iconSize} />
      {label ? <span className="ml-2">{label}</span> : null}
    </MotionButton>
  );
}

export { PROVIDER_ICON, PROVIDER_LABEL };
