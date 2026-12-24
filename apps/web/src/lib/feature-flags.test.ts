import { describe, expect, it } from "vitest";
import { is3DEnabled } from "@/lib/feature-flags";

describe("feature flags", () => {
  it("enables 3D in development by default", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFlag = process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
    (process.env as any).NODE_ENV = "development";
    delete process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
    expect(is3DEnabled()).toBe(true);
    (process.env as any).NODE_ENV = prevNodeEnv;
    if (prevFlag !== undefined) process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED = prevFlag;
  });

  it("disables 3D in production without flag", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFlag = process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
    (process.env as any).NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
    expect(is3DEnabled()).toBe(false);
    (process.env as any).NODE_ENV = prevNodeEnv;
    if (prevFlag !== undefined) process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED = prevFlag;
  });

  it("enables 3D in production with flag", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFlag = process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
    (process.env as any).NODE_ENV = "production";
    process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED = "true";
    expect(is3DEnabled()).toBe(true);
    (process.env as any).NODE_ENV = prevNodeEnv;
    if (prevFlag !== undefined) process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED = prevFlag;
    else delete process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
  });
});
