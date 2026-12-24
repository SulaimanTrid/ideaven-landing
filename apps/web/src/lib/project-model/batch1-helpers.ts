import type { PropsMap } from "@/types/project";

/** Shared pure helpers for Batch 1 components (designer, runtime, tests). */

export function b1Lines(value: unknown): string[] {
  return String(value ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

export function b1Number(value: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  const n = typeof value === "number" ? value : Number(value);
  const safe = Number.isFinite(n) ? n : fallback;
  return Math.max(min, Math.min(max, safe));
}

export function b1Items(value: unknown): { title: string; subtitle: string }[] {
  return b1Lines(value).map((line) => {
    const [title, ...rest] = line.split("|");
    return { title: (title ?? "").trim(), subtitle: rest.join("|").trim() };
  });
}

export function b1Percent(value: unknown): number {
  return b1Number(value, 0, 0, 100);
}

export function b1HexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  let h = match[1]!;
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

export function b1ColorInfo(hex: string): { hex: string; rgb: string; luminance: number; text: string } {
  const rgb = b1HexToRgb(hex) ?? { r: 0, g: 0, b: 0 };
  const norm = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * norm(rgb.r) + 0.7152 * norm(rgb.g) + 0.0722 * norm(rgb.b);
  return {
    hex: `#${[rgb.r, rgb.g, rgb.b].map((v) => v.toString(16).padStart(2, "0")).join("")}`,
    rgb: `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`,
    luminance: Math.round(luminance * 1000) / 1000,
    text: luminance > 0.6 ? "#0b0e16" : "#ffffff",
  };
}

export function b1Base64Encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function b1Base64Decode(text: string): string {
  const binary = atob(text);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export async function b1Sha256(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function b1CryptoRun(
  algorithm: string,
  input: string,
): Promise<{ result: string; error: string }> {
  try {
    switch (algorithm) {
      case "Base64 encode":
        return { result: b1Base64Encode(input), error: "" };
      case "Base64 decode":
        return { result: b1Base64Decode(input), error: "" };
      case "UUID":
        return { result: crypto.randomUUID(), error: "" };
      case "SHA-256":
        return { result: await b1Sha256(input), error: "" };
      default:
        return { result: "", error: `Unknown algorithm “${algorithm}”` };
    }
  } catch (err) {
    return { result: "", error: err instanceof Error ? err.message : String(err) };
  }
}

/** Plays a short Web Audio tone. Returns false when Web Audio is unavailable. */
export function b1Beep(props: PropsMap): boolean {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;
    const ctx = new Ctor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq = b1Number(props.frequency, 440, 40, 8000);
    const duration = b1Number(props.durationMs, 220, 20, 4000);
    const volume = b1Number(props.volume, 20, 0, 100) / 100;
    osc.frequency.value = freq;
    gain.gain.value = Math.max(0, Math.min(1, volume));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration / 1000);
    osc.onended = () => void ctx.close().catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

export function b1WakeSupported(): boolean {
  return typeof navigator !== "undefined" && "wakeLock" in navigator;
}

export async function b1WakeRequest(): Promise<{ ok: boolean; error: string; release?: () => void }> {
  if (!b1WakeSupported()) return { ok: false, error: "Screen Wake Lock is not supported in this browser" };
  try {
    const wl = await (navigator as unknown as { wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock.request("screen");
    return { ok: true, error: "", release: () => void wl.release().catch(() => undefined) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export interface BatteryLike {
  level: number;
  charging: boolean;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

/** All 42 live Batch 1 component types (UI, Layout, Dynamic, Utilities). */
export const BATCH1_TYPES: ReadonlySet<string> = new Set([
  // UI
  "circular-progress", "custom-progress", "date-picker", "floating-action-button",
  "linear-progressbar", "list-picker", "radio-button", "rating-bar", "slider", "snackbar",
  "spinner", "spotlight", "state-progress-bar", "time-picker",
  // Layout
  "grid-view", "swipe-refresh-layout", "list-view-image-text", "bottom-navigation",
  "slide-menu-layout", "tab-layout", "view-pager", "view-flipper", "bottom-sheet",
  "chat-view", "gallery-viewer", "surface-view", "web-viewer",
  // Dynamic Components
  "dynamic-button", "dynamic-label", "dynamic-image", "dynamic-text-box",
  "dynamic-card-view", "dynamic-space",
  // Utilities
  "battery-utilities", "device-utilities", "keyguard-manager", "color-utilities",
  "resource-utilities", "cryptography", "audio-utilities", "image-utilities", "decoration",
]);

export function b1BatteryApi(): { getBattery: () => Promise<BatteryLike> } | null {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as unknown as { getBattery?: () => Promise<BatteryLike> };
  return typeof nav.getBattery === "function" ? { getBattery: () => nav.getBattery!() } : null;
}
