import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/ui/motion-primitives", () => ({
  MotionButton: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));

import { OAuthButton } from "@/components/auth/oauth-button";
import { IconGitlab } from "@/icons/icon-registry";
import gitlabIcon from "@iconify-icons/logos/gitlab-icon";

describe("OAuthButton", () => {
  it("renders the accessible label", () => {
    const html = renderToStaticMarkup(
      <OAuthButton provider="google" onClick={() => {}} ariaLabel="Sign in with Google" />,
    );
    expect(html).toContain('aria-label="Sign in with Google"');
  });

  it("renders disabled attribute when not configured", () => {
    const html = renderToStaticMarkup(
      <OAuthButton provider="gitlab" configured={false} onClick={() => {}} ariaLabel="Sign in with GitLab" />,
    );
    expect(html).toContain("disabled");
  });

  it("renders optional label text", () => {
    const html = renderToStaticMarkup(
      <OAuthButton provider="google" onClick={() => {}} label="Connect Google" ariaLabel="Connect Google" />,
    );
    expect(html).toContain("Connect Google");
  });

  it("wraps every provider icon in one fixed-size flex-centered box", () => {
    for (const provider of ["google", "github", "gitlab", "facebook", "discord"] as const) {
      const html = renderToStaticMarkup(
        <OAuthButton provider={provider} onClick={() => {}} iconSize={18} ariaLabel={`Sign in with ${provider}`} />,
      );
      expect(html).toContain(`data-oauth-icon-box="${provider}"`);
      expect(html).toContain("inline-flex");
      expect(html).toContain("items-center");
      expect(html).toContain("justify-center");
      // 18px icon inside a 22px fixed box.
      expect(html).toContain("width:22px;height:22px");
      // The button itself is also a centered inline-flex container.
      expect(html).toContain("inline-flex");
    }
  });

  it("uses the square GitLab tanuki icon, not the wide wordmark", () => {
    const html = renderToStaticMarkup(<IconGitlab size={18} />);
    expect(html).toContain('viewBox="0 0 256 247"');
    expect(html).toContain('preserveAspectRatio="xMidYMid meet"');
    expect(html).toContain("block shrink-0");
    // Guard against regressing to the 512×111 wordmark asset.
    expect(gitlabIcon.width).toBeLessThan(300);
    expect(gitlabIcon.height).toBeGreaterThan(200);
  });

  it("keeps every brand SVG centred with its intrinsic aspect ratio", () => {
    for (const provider of ["google", "github", "gitlab", "facebook", "discord"] as const) {
      const html = renderToStaticMarkup(
        <OAuthButton provider={provider} onClick={() => {}} ariaLabel={`Sign in with ${provider}`} />,
      );
      expect(html).toMatch(/<svg[^>]*viewBox="0 0 \d+ \d+"/);
      expect(html).toContain('preserveAspectRatio="xMidYMid meet"');
    }
  });
});
