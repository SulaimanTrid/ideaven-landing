import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/ui/motion-primitives", () => ({
  MotionButton: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));

import { OAuthButton } from "@/components/auth/oauth-button";

describe("OAuthButton", () => {
  it("renders the accessible label", () => {
    const html = renderToStaticMarkup(
      <OAuthButton provider="google" onClick={() => {}} ariaLabel="Sign in with Google" />
    );
    expect(html).toContain('aria-label="Sign in with Google"');
  });

  it("renders disabled attribute when not configured", () => {
    const html = renderToStaticMarkup(
      <OAuthButton provider="gitlab" configured={false} onClick={() => {}} ariaLabel="Sign in with GitLab" />
    );
    expect(html).toContain("disabled");
  });

  it("renders optional label text", () => {
    const html = renderToStaticMarkup(
      <OAuthButton provider="google" onClick={() => {}} label="Connect Google" ariaLabel="Connect Google" />
    );
    expect(html).toContain("Connect Google");
  });
});
