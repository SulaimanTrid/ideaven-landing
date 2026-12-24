import { afterEach, describe, expect, it, vi } from "vitest";

async function loadServerApiBaseUrl(env: {
  nodeEnv: "development" | "production";
  apiUrl?: string;
  siteUrl?: string;
  proxyTarget?: string;
  browser?: boolean;
}) {
  vi.resetModules();
  vi.unstubAllGlobals();
  vi.stubEnv("NODE_ENV", env.nodeEnv);
  vi.stubEnv("NEXT_PUBLIC_API_URL", env.apiUrl ?? "");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", env.siteUrl ?? "");
  vi.stubEnv("IDEAVEN_API_PROXY_TARGET", env.proxyTarget ?? "");
  if (!env.browser) vi.stubGlobal("window", undefined);
  const mod = await import("@/lib/api");
  return mod.serverApiBaseUrl;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("serverApiBaseUrl", () => {
  it("uses the local API in development when no URL is configured", async () => {
    const base = await loadServerApiBaseUrl({ nodeEnv: "development" });
    expect(base()).toBe("http://127.0.0.1:8090");
  });

  it("uses IDEAVEN_API_PROXY_TARGET in development", async () => {
    const base = await loadServerApiBaseUrl({
      nodeEnv: "development",
      proxyTarget: "http://127.0.0.1:9999/",
    });
    expect(base()).toBe("http://127.0.0.1:9999");
  });

  it("prefers NEXT_PUBLIC_API_URL when set", async () => {
    const base = await loadServerApiBaseUrl({
      nodeEnv: "production",
      apiUrl: "https://api.ideaven.example/",
      siteUrl: "https://ideaven.example",
    });
    expect(base()).toBe("https://api.ideaven.example");
  });

  it("uses NEXT_PUBLIC_SITE_URL in production when no API URL is set", async () => {
    const base = await loadServerApiBaseUrl({
      nodeEnv: "production",
      siteUrl: "https://ideaven.example/",
    });
    expect(base()).toBe("https://ideaven.example");
  });

  it("throws a clear error in production when no valid URL is configured", async () => {
    const base = await loadServerApiBaseUrl({ nodeEnv: "production" });
    expect(() => base()).toThrow(/NEXT_PUBLIC_API_URL or NEXT_PUBLIC_SITE_URL/);
  });

  it("rejects a relative site URL in production", async () => {
    const base = await loadServerApiBaseUrl({ nodeEnv: "production", siteUrl: "/relative" });
    expect(() => base()).toThrow(/absolute http/);
  });

  it("returns an empty base in the browser so calls stay same-origin", async () => {
    const base = await loadServerApiBaseUrl({ nodeEnv: "production", browser: true });
    expect(base()).toBe("");
  });
});
