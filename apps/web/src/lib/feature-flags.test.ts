import { describe, expect, it } from "vitest";
import { is3DEnabled } from "@/lib/feature-flags";

describe("feature flags", () => {
  it("disables 3D in development by default", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFlag = process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
    (process.env as any).NODE_ENV = "development";
    delete process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
    expect(is3DEnabled()).toBe(false);
    (process.env as any).NODE_ENV = prevNodeEnv;
    if (prevFlag !== undefined) process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED = prevFlag;
  });

  it("disables 3D in production by default", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFlag = process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
    (process.env as any).NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
    expect(is3DEnabled()).toBe(false);
    (process.env as any).NODE_ENV = prevNodeEnv;
    if (prevFlag !== undefined) process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED = prevFlag;
  });

  it("enables 3D only with the explicit developer flag", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFlag = process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
    (process.env as any).NODE_ENV = "production";
    process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED = "true";
    expect(is3DEnabled()).toBe(true);
    (process.env as any).NODE_ENV = prevNodeEnv;
    if (prevFlag !== undefined) process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED = prevFlag;
    else delete process.env.NEXT_PUBLIC_IDEAVEN_3D_ENABLED;
  });

  it("treats any value other than 'true' as disabled", () => {
    expect(is3DEnabled({ NEXT_PUBLIC_IDEAVEN_3D_ENABLED: "1" })).toBe(false);
    expect(is3DEnabled({ NEXT_PUBLIC_IDEAVEN_3D_ENABLED: "false" })).toBe(false);
    expect(is3DEnabled({ NEXT_PUBLIC_IDEAVEN_3D_ENABLED: "" })).toBe(false);
    expect(is3DEnabled({})).toBe(false);
  });
});
