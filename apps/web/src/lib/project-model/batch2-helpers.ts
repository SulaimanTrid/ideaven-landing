import type { PropsMap } from "@/types/project";

/** Shared pure helpers for Batch 2 (Media, Drawing, Animation). */

export function b2Number(value: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  const n = typeof value === "number" ? value : Number(value);
  const safe = Number.isFinite(n) ? n : fallback;
  return Math.max(min, Math.min(max, safe));
}

export function b2FilterCss(filter: unknown): string {
  switch (String(filter ?? "none")) {
    case "grayscale": return "grayscale(1)";
    case "sepia": return "sepia(1)";
    case "invert": return "invert(1)";
    case "contrast": return "contrast(1.6)";
    case "blur": return "blur(3px)";
    default: return "none";
  }
}

export function b2NormalizeRotation(value: unknown): number {
  const n = Math.round(b2Number(value, 0) / 90) * 90;
  return ((n % 360) + 360) % 360;
}

/**
 * Builds the validated body for the server-side Yandex Translate proxy
 * (POST /api/translate). No credential ever enters the browser, Project IR,
 * or an export: the API key lives only in the server environment.
 */
export const B2_TRANSLATE_ENDPOINT = "/api/translate";

export function b2TranslateRequest(args: {
  text?: unknown; sourceLang?: unknown; targetLang?: unknown;
}): { ok: true; body: { text: string; sourceLang: string; targetLang: string } } | { ok: false; error: string } {
  const text = String(args.text ?? "").trim();
  const source = String(args.sourceLang ?? "").trim().toLowerCase();
  const target = String(args.targetLang ?? "en").trim().toLowerCase();
  if (!text) return { ok: false, error: "Enter text to translate" };
  const langRe = /^[a-z]{2}(-[a-z]{2,4})?$/;
  if (source !== "auto" && source !== "" && !langRe.test(source)) return { ok: false, error: "Invalid source language" };
  if (!langRe.test(target)) return { ok: false, error: "Invalid target language" };
  return { ok: true, body: { text, sourceLang: source || "auto", targetLang: target } };
}

export function b2TranslateResult(json: unknown): { text: string } | { error: string } {
  if (!json || typeof json !== "object") return { error: "Invalid translation response" };
  const obj = json as { translatedText?: unknown; error?: { message?: string }; message?: string };
  if (typeof obj.error?.message === "string" && obj.error.message) return { error: obj.error.message };
  if (typeof obj.message === "string" && obj.message) return { error: obj.message };
  if (typeof obj.translatedText === "string") return { text: obj.translatedText };
  return { error: "Translation response has no text" };
}

/** Maps browser media errors to clear, permission-aware messages. */
export function b2MediaErrorMessage(err: unknown, resource: "camera" | "microphone" | "media" = "media"): string {
  const name = err && typeof err === "object" && "name" in err ? String((err as { name?: unknown }).name ?? "") : "";
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const label = resource === "camera" ? "Camera" : resource === "microphone" ? "Microphone" : "Media device";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return `${label} permission was denied. Allow access in the browser or app settings and try again.`;
    case "NotFoundError":
    case "DevicesNotFoundError":
      return `No ${resource === "microphone" ? "microphone" : "camera"} was found on this device.`;
    case "NotReadableError":
    case "TrackStartError":
      return `${label} is busy or cannot be read. Close other apps using it and try again.`;
    case "OverconstrainedError":
      return `The requested ${resource === "microphone" ? "microphone" : "camera"} is not available on this device.`;
    case "AbortError":
      return `${label} access was cancelled.`;
    default:
      return raw || `${label} is not available.`;
  }
}

/** Maps Web Speech API error codes to clear messages. */
export function b2SpeechErrorMessage(code: string | undefined): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Speech recognition permission was denied or is disabled for this app.";
    case "no-speech":
      return "No speech was detected. Try again and speak clearly.";
    case "audio-capture":
      return "No microphone was found for speech recognition.";
    case "network":
      return "Speech recognition needs a network connection in this browser.";
    case "language-not-supported":
      return "This language is not supported by speech recognition.";
    case "aborted":
      return "Speech recognition was stopped.";
    default:
      return `Speech error: ${code ?? "unknown"}`;
  }
}

export function b2ReadFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read the selected file"));
    reader.readAsDataURL(file);
  });
}

export function b2FileError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function b2CapabilityError(api: string): string {
  return `${api} is not supported in this browser`;
}

/** All 17 live Batch 2 component types. */
export const BATCH2_TYPES: ReadonlySet<string> = new Set([
  // Media
  "audio-picker", "camcorder", "device-camera", "image-picker", "metadata", "ocr", "qr-code",
  "sound-recorder", "speech-recognizer", "video-picker", "video-player", "yandex-translate",
  // Drawing and Animation
  "ball", "image-editor", "image-sprite", "lottie", "animation-utilities",
]);

/** Lottie subset support: shape layers with ellipse/rect, solid fill and basic transform keyframes. */
export interface LottieShapeFrame {
  id: string;
  kind: "ellipse" | "rect";
  color: string;
  opacity: number;
  x: number; y: number;
  ax: number; ay: number;
  sx: number; sy: number;
  rot: number;
  w: number; h: number;
  radius: number;
}

export interface LottieInfo {
  width: number;
  height: number;
  durationMs: number;
  /** Features present in the file that this documented subset renderer ignores. */
  unsupported: string[];
}

function lottieUnsupported(anim: Record<string, unknown>): string[] {
  const found = new Set<string>();
  const layers = Array.isArray(anim.layers) ? (anim.layers as Record<string, unknown>[]) : [];
  const layerNames: Record<number, string> = {
    0: "precompositions", 1: "solid layers", 2: "image layers", 5: "text layers",
    6: "audio layers", 13: "camera layers",
  };
  const shapeNames: Record<string, string> = {
    sh: "vector paths", sr: "polystars", st: "strokes", gf: "gradient fills", gs: "gradient strokes",
    tm: "trim paths", tr: "shape transforms", gr: "shape groups", mm: "merge paths", rp: "repeaters",
  };
  for (const layer of layers) {
    if (!layer || typeof layer !== "object") continue;
    const ty = b2Number(layer.ty, -1);
    if (ty !== 4 && ty !== 3) found.add(layerNames[ty] ?? `layer type ${ty}`);
    if (ty === 4) {
      if (layer.hasMask === true) found.add("masks");
      if (typeof layer.tt === "number" && layer.tt !== 0) found.add("track mattes");
      if (typeof layer.refId === "string" && layer.refId) found.add("referenced assets");
      if (layer.parent !== undefined) found.add("parented layers");
      if (Array.isArray(layer.ef) && layer.ef.length > 0) found.add("layer effects");
      const shapes = Array.isArray(layer.shapes) ? (layer.shapes as Record<string, unknown>[]) : [];
      for (const shape of shapes) {
        if (!shape || typeof shape !== "object") continue;
        const sty = String(shape.ty ?? "");
        if (sty !== "el" && sty !== "rc" && sty !== "fl") found.add(shapeNames[sty] ?? `shape type ${sty}`);
      }
    }
  }
  return [...found];
}

function lottieColor(value: unknown): string {
  const arr = Array.isArray(value) ? value : [];
  const r = Math.round(b2Number(arr[0], 0, 0, 1) * 255);
  const g = Math.round(b2Number(arr[1], 0, 0, 1) * 255);
  const b = Math.round(b2Number(arr[2], 0, 0, 1) * 255);
  return `rgb(${r}, ${g}, ${b})`;
}

function lottieNumProp(prop: unknown, frame: number, fallback: number): number {
  if (!prop || typeof prop !== "object") return fallback;
  const k = (prop as { k?: unknown }).k;
  if (typeof k === "number") return k;
  if (Array.isArray(k) && k.length > 0) {
    if (typeof k[0] === "number") return b2Number(k[0], fallback);
    const keys = (k as { t?: number; s?: unknown }[]).filter((kf) => typeof kf.t === "number");
    if (keys.length === 0) return fallback;
    const read = (v: unknown) => (Array.isArray(v) ? b2Number(v[0], fallback) : b2Number(v, fallback));
    let prev = keys[0]!;
    if (frame <= (prev.t ?? 0)) return read(prev.s);
    for (const key of keys) {
      if ((key.t ?? 0) <= frame) prev = key; else {
        const span = (key.t ?? 0) - (prev.t ?? 0);
        const u = span > 0 ? (frame - (prev.t ?? 0)) / span : 1;
        return read(prev.s) + (read(key.s) - read(prev.s)) * u;
      }
    }
    return read(prev.s);
  }
  return fallback;
}

function lottieVecProp(prop: unknown, frame: number, fallback: number[]): number[] {
  if (!prop || typeof prop !== "object") return fallback;
  const k = (prop as { k?: unknown }).k;
  if (Array.isArray(k)) {
    if (typeof k[0] === "number") return k.map((v) => b2Number(v, 0));
    const keys = (k as { t?: number; s?: unknown }[]).filter((kf) => typeof kf.t === "number");
    if (keys.length === 0) return fallback;
    const read = (v: unknown) => (Array.isArray(v) ? v.slice(0, 3).map((x) => b2Number(x, 0)) : fallback);
    let prev = keys[0]!;
    if (frame <= (prev.t ?? 0)) return read(prev.s);
    for (const key of keys) {
      if ((key.t ?? 0) <= frame) prev = key; else {
        const span = (key.t ?? 0) - (prev.t ?? 0);
        const u = span > 0 ? (frame - (prev.t ?? 0)) / span : 1;
        const a = read(prev.s); const b = read(key.s);
        return fallback.map((_, i) => (a[i] ?? 0) + ((b[i] ?? 0) - (a[i] ?? 0)) * u);
      }
    }
    return read(prev.s);
  }
  return fallback;
}

export function b2ParseLottie(raw: unknown): { anim: Record<string, unknown>; info: LottieInfo } | { error: string } {
  let value = raw;
  if (typeof raw === "string") {
    try { value = JSON.parse(raw); } catch { return { error: "Invalid Lottie JSON" }; }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Invalid Lottie JSON" };
  const anim = value as Record<string, unknown>;
  if (!Array.isArray(anim.layers)) return { error: "Lottie JSON has no layers array" };
  const fr = b2Number(anim.fr, 30, 1, 240);
  const ip = b2Number(anim.ip, 0);
  const op = Math.max(ip + 1, b2Number(anim.op, ip + fr));
  return {
    anim,
    info: {
      width: b2Number(anim.w, 200, 1, 4096),
      height: b2Number(anim.h, 200, 1, 4096),
      durationMs: Math.max(1, ((op - ip) / fr) * 1000),
      unsupported: lottieUnsupported(anim),
    },
  };
}

export function b2LottieSample(anim: Record<string, unknown>, timeMs: number): LottieShapeFrame[] {
  const parsed = b2ParseLottie(anim);
  if ("error" in parsed) return [];
  const { info } = parsed;
  const fr = b2Number(anim.fr, 30, 1, 240);
  const ip = b2Number(anim.ip, 0);
  const frame = ip + (b2Number(timeMs, 0) / 1000) * fr;
  const layers = anim.layers as Record<string, unknown>[];
  const out: LottieShapeFrame[] = [];
  for (let li = 0; li < layers.length; li++) {
    const layer = layers[li]!;
    if (layer.ty !== 4) continue;
    const shapes = Array.isArray(layer.shapes) ? (layer.shapes as Record<string, unknown>[]) : [];
    const ks = (layer.ks && typeof layer.ks === "object" ? layer.ks : {}) as Record<string, unknown>;
    const pos = lottieVecProp(ks.p, frame, [info.width / 2, info.height / 2, 0]);
    const anchor = lottieVecProp(ks.a, frame, [0, 0, 0]);
    const scale = lottieVecProp(ks.s, frame, [100, 100, 100]);
    const rot = lottieNumProp(ks.r, frame, 0);
    const opacity = b2Number(lottieNumProp(ks.o, frame, 100), 100, 0, 100) / 100;
    const fill = shapes.find((s) => s.ty === "fl");
    const color = lottieColor((fill?.c as { k?: unknown } | undefined)?.k ?? [0.35, 0.26, 0.85, 1]);
    for (const shape of shapes) {
      if (shape.ty !== "el" && shape.ty !== "rc") continue;
      const size = lottieVecProp(shape.s, frame, shape.ty === "el" ? [40, 40] : [40, 40]);
      const sp = lottieVecProp(shape.p, frame, [0, 0, 0]);
      out.push({
        id: `${li}-${out.length}`,
        kind: shape.ty === "el" ? "ellipse" : "rect",
        color,
        opacity,
        x: (pos[0] ?? 0) + (sp[0] ?? 0),
        y: (pos[1] ?? 0) + (sp[1] ?? 0),
        ax: anchor[0] ?? 0,
        ay: anchor[1] ?? 0,
        sx: b2Number(scale[0], 100) / 100,
        sy: b2Number(scale[1], 100) / 100,
        rot,
        w: Math.max(1, size[0] ?? 40),
        h: Math.max(1, size[1] ?? 40),
        radius: b2Number(shape.r, 0, 0, 1000),
      });
    }
  }
  return out;
}

/** Source resolution helper that mirrors Batch 1 (assets and external URLs). */
export function b2ResolveSrc(raw: unknown, assets: { id: string; name: string }[] | undefined, assetUrl: (ref: string) => string): string {
  const value = String(raw ?? "").trim();
  if (!value) return "";
  if (value.startsWith("data:")) return value;
  if (value.startsWith("asset:")) return assetUrl(value);
  const asset = (assets ?? []).find((a) => a.name === value || a.id === value);
  if (asset) return assetUrl(`asset:${asset.id}`);
  return value;
}

export function b2IsHttpUrl(raw: unknown): boolean {
  return /^(https?:|data:|blob:)/i.test(String(raw ?? "").trim());
}

export function b2PropsNumber(props: PropsMap, key: string, fallback: number, min = -Infinity, max = Infinity): number {
  return b2Number(props[key], fallback, min, max);
}
