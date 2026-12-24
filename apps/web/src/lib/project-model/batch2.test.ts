import { afterEach, describe, expect, it, vi } from "vitest";
import { type ComponentType, act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { COMPONENT_DEFS, EVENT_LABELS, eventsFor, getDef } from "@/lib/project-model/registry";
import { KODULAR_CATEGORIES } from "@/lib/project-model/kodular-catalog";
import { newComponent } from "@/lib/project-model/ops";
import { createRuntime } from "@/lib/project-model/runtime";
import {
  BATCH2_TYPES, b2FilterCss, b2LottieSample, b2MediaErrorMessage, b2NormalizeRotation, b2ParseLottie,
  b2SpeechErrorMessage, b2TranslateRequest, b2TranslateResult,
} from "@/lib/project-model/batch2-helpers";
import {
  convertBlocklyWorkspaceToIR, convertIRToBlocklyWorkspace,
  type BlocklyWorkspaceSerialization,
} from "@/lib/project-model/adapters/blockly-adapter";
import { APP_EVENTS } from "@/lib/blockly/runtime-bridge";
import { IDEAVEN_EVENT_OPTIONS } from "@/lib/blockly/ideaven-blocks";
import { RuntimeNode } from "@/components/runtime/runtime-node";
import { Batch2RuntimeNode } from "@/components/runtime/batch2-runtime";
import type { ProjectModel, ProjectModelComponent, PropsMap } from "@/types/project";

const MEDIA = ["audio-picker", "camcorder", "device-camera", "image-picker", "metadata", "ocr", "qr-code", "sound-recorder", "speech-recognizer", "video-picker", "video-player", "yandex-translate"];
const DRAWING = ["ball", "image-editor", "image-sprite", "lottie"];
const EXTRA = ["animation-utilities"];
const ALL = [...MEDIA, ...DRAWING, ...EXTRA];

function emptyModel(components: ProjectModelComponent[] = [], logic?: ProjectModel["screens"][number]["logic"]): ProjectModel {
  return {
    schemaVersion: 1, revision: 1, type: "app", settings: { theme: "light" },
    screens: [{ id: "screen-home", name: "Home", components, ...(logic ? { logic } : {}) }],
    navigation: { startScreenId: "screen-home" }, variables: [], assets: [],
  };
}

function mount(node: ProjectModelComponent, overrides?: { runtime?: ReturnType<typeof createRuntime> | null; props?: PropsMap }) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const emit = vi.fn();
  const setProps = vi.fn();
  const runtime = overrides?.runtime ?? null;
  const effective = overrides?.props ? { ...node, props: { ...node.props, ...overrides.props } } : node;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(createElement(
      (runtime ? RuntimeNode : Batch2RuntimeNode) as unknown as ComponentType<Record<string, unknown>>,
      runtime
        ? { node: effective, runtime, emit, setProps }
        : { node: effective, props: effective.props ?? {}, styles: effective.styles ?? {}, base: {}, runtime: null, emit, setProps, childNodes: [] },
    ));
  });
  return {
    container, emit, setProps, runtime,
    rerender: (patch: PropsMap) => {
      const next = { ...effective, props: { ...effective.props, ...patch } };
      act(() => {
        root.render(createElement(
          (runtime ? RuntimeNode : Batch2RuntimeNode) as unknown as ComponentType<Record<string, unknown>>,
          runtime
            ? { node: next, runtime, emit, setProps }
            : { node: next, props: next.props ?? {}, styles: next.styles ?? {}, base: {}, runtime: null, emit, setProps, childNodes: [] },
        ));
      });
    },
    unmount: () => { act(() => root.unmount()); container.remove(); },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Batch 2 registry and catalog", () => {
  it("registers all 17 Batch 2 live components once in the correct categories", () => {
    expect([...BATCH2_TYPES].sort()).toEqual([...ALL].sort());
    const expectedCategory: Record<string, string> = {};
    MEDIA.forEach((t) => { expectedCategory[t] = "media"; });
    DRAWING.forEach((t) => { expectedCategory[t] = "drawing"; });
    EXTRA.forEach((t) => { expectedCategory[t] = "utilities"; });
    for (const type of ALL) {
      const def = getDef(type);
      expect(def, type).toBeDefined();
      expect(def!.designed, type).toBeUndefined();
      expect(def!.category, type).toBe(expectedCategory[type]);
      expect(def!.container, type).toBe(false);
      expect(COMPONENT_DEFS.filter((d) => d.type === type), type).toHaveLength(1);
    }
  });

  it("ships designer defaults, props and styles for every live Batch 2 component", () => {
    for (const type of ALL) {
      const comp = newComponent(type)!;
      expect(comp, type).toBeDefined();
      expect(Object.keys(comp.props ?? {}).length, type).toBeGreaterThan(0);
      expect(getDef(type)!.propFields.length, type).toBeGreaterThan(0);
      expect(Object.keys(comp.styles ?? {}).length, type).toBeGreaterThan(0);
    }
    // Existing Canvas has pen props and ImageSprite is no longer designed.
    expect(getDef("canvas")!.designed).toBeUndefined();
    expect(getDef("canvas")!.propFields.map((p) => p.key)).toEqual(expect.arrayContaining(["background", "strokeColor", "strokeWidth"]));
    expect(getDef("image-sprite")!.designed).toBeUndefined();
  });

  it("maps every Media and Drawing catalog row to a live registry component", () => {
    const byType = new Map<string, string>();
    for (const cat of KODULAR_CATEGORIES) {
      for (const grp of cat.groups) {
        for (const item of grp.items) byType.set(item.type, cat.id);
      }
    }
    for (const type of MEDIA) {
      expect(byType.get(type), type).toBe("media");
      expect(getDef(type)?.designed, type).toBeUndefined();
    }
    for (const type of DRAWING) {
      expect(byType.get(type), type).toBe("drawing");
      expect(getDef(type)?.designed, type).toBeUndefined();
    }
    const util = KODULAR_CATEGORIES.find((c) => c.id === "utilities")!;
    const rows = util.groups.flatMap((g) => g.items).filter((i) => i.type !== "__import-extension");
    const designed = rows.filter((i) => !!getDef(i.type)?.designed);
    expect(designed.map((i) => i.type).sort()).toEqual(["audio", "package-utilities", "screenshot", "shell", "wallpaper"]);
  });

  it("exposes events with labels for Batch 2 components", () => {
    const expected: Record<string, string[]> = {
      "audio-picker": ["change"],
      "image-picker": ["change"],
      "video-picker": ["change"],
      "video-player": ["play", "pause", "ended", "change", "error"],
      "device-camera": ["change"],
      camcorder: ["change"],
      "sound-recorder": ["change", "done"],
      "speech-recognizer": ["change", "done"],
      metadata: ["load", "done"],
      ocr: ["done"],
      "qr-code": ["done"],
      "yandex-translate": ["done"],
      ball: ["collide", "click", "change"],
      "image-sprite": ["collide", "click", "change"],
      "image-editor": ["change", "done"],
      lottie: ["load", "done", "click"],
      "animation-utilities": ["done"],
    };
    for (const [type, events] of Object.entries(expected)) {
      expect(eventsFor(type), type).toEqual(events);
      for (const ev of events) expect(EVENT_LABELS[ev], ev).toBeTruthy();
    }
    for (const ev of ["play", "pause", "ended", "error", "collide"]) {
      expect(APP_EVENTS.has(ev), ev).toBe(true);
      expect(IDEAVEN_EVENT_OPTIONS.some(([value]) => value === ev), ev).toBe(true);
    }
  });
});

describe("Batch 2 helpers", () => {
  it("builds validated proxy translation requests without credentials", () => {
    const built = b2TranslateRequest({ text: "Hello world", sourceLang: "en", targetLang: "id" });
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.body).toEqual({ text: "Hello world", sourceLang: "en", targetLang: "id" });
      expect(JSON.stringify(built.body)).not.toContain("apiKey");
    }
    expect(b2TranslateRequest({ text: "Hi", sourceLang: "auto", targetLang: "id" })).toEqual({ ok: true, body: { text: "Hi", sourceLang: "auto", targetLang: "id" } });
    expect(b2TranslateRequest({ text: "", targetLang: "id" }).ok).toBe(false);
    expect(b2TranslateRequest({ text: "Hi", targetLang: "bad lang!" }).ok).toBe(false);
    expect(b2TranslateResult({ translatedText: "Halo dunia" })).toEqual({ text: "Halo dunia" });
    expect("error" in b2TranslateResult({ error: { message: "Translation is not configured" } })).toBe(true);
    expect("error" in b2TranslateResult({ translatedText: 5 })).toBe(true);
  });

  it("maps media permission and speech errors to clear messages", () => {
    expect(b2MediaErrorMessage({ name: "NotAllowedError" }, "camera")).toContain("Camera permission was denied");
    expect(b2MediaErrorMessage({ name: "NotFoundError" }, "microphone")).toContain("No microphone was found");
    expect(b2MediaErrorMessage({ name: "NotReadableError" }, "camera")).toContain("busy or cannot be read");
    expect(b2SpeechErrorMessage("not-allowed")).toContain("permission was denied");
    expect(b2SpeechErrorMessage("no-speech")).toContain("No speech was detected");
    expect(b2SpeechErrorMessage("network")).toContain("network connection");
  });

  it("reports unsupported Lottie features instead of claiming full compatibility", () => {
    const anim = {
      fr: 30, ip: 0, op: 30, w: 100, h: 100,
      layers: [
        { ty: 5, ks: {} },
        { ty: 4, hasMask: true, tt: 1, ks: { p: { k: [50, 50, 0] }, a: { k: [0, 0, 0] }, s: { k: [100, 100, 100] }, r: { k: 0 }, o: { k: 100 } }, shapes: [{ ty: "el", s: { k: [20, 20] }, p: { k: [0, 0, 0] } }, { ty: "sh" }, { ty: "fl", c: { k: [0, 0, 1, 1] } }] },
      ],
    };
    const parsed = b2ParseLottie(anim);
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    expect(parsed.info.unsupported).toEqual(expect.arrayContaining(["text layers", "masks", "track mattes", "vector paths"]));
    expect(b2ParseLottie({ fr: 30, ip: 0, op: 30, w: 10, h: 10, layers: [] })).toMatchObject({ info: { unsupported: [] } });
  });

  it("normalizes filters and rotation for the Image Editor", () => {
    expect(b2FilterCss("grayscale")).toBe("grayscale(1)");
    expect(b2FilterCss("sepia")).toBe("sepia(1)");
    expect(b2FilterCss("unknown")).toBe("none");
    expect(b2NormalizeRotation(450)).toBe(90);
    expect(b2NormalizeRotation(-90)).toBe(270);
  });

  it("parses Lottie JSON and samples shape keyframes", () => {
    const anim = {
      v: "5.7.4", fr: 30, ip: 0, op: 60, w: 200, h: 100,
      layers: [{
        ty: 4, nm: "Dot",
        ks: { p: { k: [{ t: 0, s: [20, 50, 0] }, { t: 30, s: [180, 50, 0] }] }, a: { k: [0, 0, 0] }, s: { k: [100, 100, 100] }, r: { k: 0 }, o: { k: 100 } },
        shapes: [
          { ty: "el", s: { k: [20, 20] }, p: { k: [0, 0, 0] } },
          { ty: "fl", c: { k: [1, 0, 0, 1] } },
        ],
      }],
    };
    const parsed = b2ParseLottie(anim);
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    expect(parsed.info.durationMs).toBe(2000);
    const start = b2LottieSample(anim, 0);
    const mid = b2LottieSample(anim, 500);
    expect(start).toHaveLength(1);
    expect(start[0]!.kind).toBe("ellipse");
    expect(start[0]!.x).toBeCloseTo(20, 1);
    expect(mid[0]!.x).toBeCloseTo(100, 1);
    expect("error" in b2ParseLottie("not json")).toBe(true);
    expect("error" in b2ParseLottie({ w: 10 })).toBe(true);
  });
});

describe("Batch 2 Project IR save/load and Blockly", () => {
  it("round-trips all Batch 2 components through JSON (props, styles, events, handlers)", () => {
    const components = ALL.map((type) => {
      const comp = newComponent(type)!;
      if (type === "yandex-translate") {
        comp.props = { ...comp.props, text: "Selamat pagi" };
        expect(comp.props).not.toHaveProperty("apiKey");
        expect(getDef(type)!.propFields.map((f) => f.key)).not.toContain("apiKey");
      }
      if (type === "lottie") comp.props = { ...comp.props, animation: "{\"layers\":[]}" };
      return comp;
    });
    const ball = components.find((c) => c.type === "ball")!;
    const label = newComponent("dynamic-label")!;
    components.push(label);
    const model = emptyModel(components, {
      handlers: [{
        id: "h2", componentId: ball.id, event: "collide",
        body: [{ id: "b2", kind: "statement", type: "set-property", inputs: { componentId: label.id, property: "text" }, slots: { value: { id: "v2", kind: "expression", type: "text", inputs: { value: "Bounce!" } } } }],
      }],
    });
    const loaded = JSON.parse(JSON.stringify(model)) as ProjectModel;
    expect(loaded).toEqual(model);
    const tr = loaded.screens[0]!.components.find((c) => c.type === "yandex-translate")!;
    expect(tr.props!.text).toBe("Selamat pagi");
    expect(loaded.screens[0]!.logic?.handlers?.[0]?.event).toBe("collide");
  });

  it("syncs a Batch 2 generic event block (video ended / ball collide) through Blockly ↔ IR", () => {
    const model = emptyModel([newComponent("video-player")!, newComponent("ball")!, newComponent("dynamic-label")!]);
    const video = model.screens[0]!.components[0]!;
    const label = model.screens[0]!.components[2]!;
    model.screens[0]!.logic = {
      handlers: [
        {
          id: "h-video", componentId: video.id, event: "ended",
          body: [{ id: "b1", kind: "statement", type: "set-property", inputs: { componentId: label.id, property: "text" }, slots: { value: { id: "v1", kind: "expression", type: "text", inputs: { value: "Video ended" } } } }],
        },
        { id: "h-ball", componentId: model.screens[0]!.components[1]!.id, event: "collide", body: [] },
      ],
    };
    const ws = convertIRToBlocklyWorkspace(model, "screen-home");
    expect(ws.diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
    const round = convertBlocklyWorkspaceToIR(ws.workspaceJson as unknown as BlocklyWorkspaceSerialization, model, "screen-home");
    expect(round.logic.handlers.map((h) => [h.componentId, h.event])).toEqual([
      [video.id, "ended"], [model.screens[0]!.components[1]!.id, "collide"],
    ]);
    expect(round.logic.handlers[0]!.body[0]!.slots?.value?.inputs?.value).toBe("Video ended");
  });
});

describe("Batch 2 runtime interaction", () => {
  it("renders every Batch 2 component to HTML without Unknown/designed fallback", () => {
    const model = emptyModel(ALL.map((t) => newComponent(t)!));
    const runtime = createRuntime(model, "screen-home", { onMessage: () => undefined, onNavigate: () => undefined });
    const html = model.screens[0]!.components.map((node) => renderToStaticMarkup(
      createElement(RuntimeNode, { node, runtime, emit: () => undefined, setProps: () => undefined }),
    )).join("");
    expect(html).not.toContain("Unknown");
    for (const marker of ["Audio Picker", "Image Picker", "Video Picker", "Video Player", "Camera", "Camcorder", "Sound Recorder", "Speech Recognizer", "Metadata", "OCR", "QR Code", "Yandex Translate", "Ball stage", "Image Editor", "Image Sprite stage", "Lottie animation", "Animation Utilities"]) {
      expect(html, marker).toContain(marker);
    }
    runtime.dispose();
  });

  it("wires video-player, canvas, and ball runtime events through handlers (set-property)", () => {
    const video = { ...newComponent("video-player")!, props: { src: "https://example.com/a.mp4", volume: 100, muted: false, loop: false } };
    const ball = { ...newComponent("ball")!, props: { x: 20, y: 20, vx: 100, vy: 80, radius: 20, color: "#5743d9", gravity: 0, bounce: 0.8, playing: false } };
    const label = newComponent("dynamic-label")!;
    const model = emptyModel([video, ball, label], {
      handlers: [
        { id: "h1", componentId: video.id, event: "ended", body: [{ id: "b1", kind: "statement", type: "set-property", inputs: { componentId: label.id, property: "text" }, slots: { value: { id: "v1", kind: "expression", type: "text", inputs: { value: "Ended" } } } }] },
        { id: "h2", componentId: ball.id, event: "collide", body: [{ id: "b2", kind: "statement", type: "set-property", inputs: { componentId: label.id, property: "text" }, slots: { value: { id: "v2", kind: "expression", type: "text", inputs: { value: "Bounce" } } } }] },
      ],
    });
    const runtime = createRuntime(model, "screen-home", { onMessage: () => undefined, onNavigate: () => undefined });
    runtime.emit(video.id, "ended");
    expect(runtime.getComponentProps(label.id)?.text).toBe("Ended");
    runtime.emit(ball.id, "collide");
    expect(runtime.getComponentProps(label.id)?.text).toBe("Bounce");
    runtime.dispose();
  });

  it("runs picker file selection, updates props and fires change", async () => {
    const picker = newComponent("image-picker")!;
    const m = mount(picker);
    const input = m.container.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.accept).toBe("image/*");
    const file = new File(["fake-png"], "photo.png", { type: "image/png" });
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); await new Promise((r) => setTimeout(r, 30)); });
    expect(m.setProps).toHaveBeenCalledWith(picker.id, expect.objectContaining({ fileName: "photo.png", fileType: "image/png", src: expect.stringContaining("data:image/png") }));
    expect(m.emit).toHaveBeenCalledWith(picker.id, "change");
    m.unmount();
  });

  it("shows honest permission and capability errors for camera, speech, OCR and QR", async () => {
    const cameraM = mount({ ...newComponent("device-camera")!, props: { ...newComponent("device-camera")!.props, facing: "environment", active: false, photo: "", lastError: "" } });
    await act(async () => { cameraM.container.querySelector<HTMLButtonElement>("button")!.click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(cameraM.setProps).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ lastError: expect.stringContaining("not supported") }));
    cameraM.unmount();

    // A denied camera permission produces a clear message, not a raw DOMException.
    const denied = Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
    const originalMedia = navigator.mediaDevices;
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: vi.fn().mockRejectedValue(denied) }, configurable: true });
    const deniedM = mount({ ...newComponent("device-camera")!, props: { ...newComponent("device-camera")!.props, facing: "environment", active: false, photo: "", lastError: "" } });
    await act(async () => { deniedM.container.querySelector<HTMLButtonElement>("button")!.click(); await new Promise((r) => setTimeout(r, 10)); });
    expect(deniedM.setProps).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ lastError: expect.stringContaining("Camera permission was denied") }));
    deniedM.unmount();
    Object.defineProperty(navigator, "mediaDevices", { value: originalMedia, configurable: true });

    const speech = { ...newComponent("speech-recognizer")!, props: { ...newComponent("speech-recognizer")!.props, language: "en-US", transcript: "", listening: false, lastError: "" } };
    const speechM = mount(speech);
    act(() => { speechM.container.querySelector<HTMLButtonElement>("button")!.click(); });
    expect(speechM.setProps).toHaveBeenCalledWith(speech.id, expect.objectContaining({ lastError: expect.stringContaining("not supported") }));
    const fallback = speechM.container.querySelector<HTMLInputElement>('input[aria-label="Transcript fallback"]');
    expect(fallback).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(fallback!, "typed words");
      fallback!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(speechM.setProps).toHaveBeenCalledWith(speech.id, expect.objectContaining({ transcript: "typed words" }));
    speechM.unmount();

    for (const type of ["ocr", "qr-code"] as const) {
      const comp = { ...newComponent(type)!, props: { ...newComponent(type)!.props, src: "https://example.com/x.png", text: "", result: "", lastError: "" } };
      const m = mount(comp);
      const scan = Array.from(m.container.querySelectorAll<HTMLButtonElement>("button")).find((b) => /Recognize|Scan/.test(b.textContent ?? ""))!;
      await act(async () => { scan.click(); await new Promise((r) => setTimeout(r, 0)); });
      expect(m.setProps, type).toHaveBeenCalledWith(comp.id, expect.objectContaining({ lastError: expect.stringContaining("not supported") }));
      expect(m.container.querySelector(type === "ocr" ? 'input[aria-label="OCR text fallback"]' : 'input[aria-label="QR result fallback"]'), type).not.toBeNull();
      m.unmount();
    }
  });

  it("calls the server-side translate proxy and stores the translated text, firing done", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ translatedText: "Halo dunia", detectedLanguageCode: "en" }) });
    vi.stubGlobal("fetch", fetchMock);
    const comp = { ...newComponent("yandex-translate")!, props: { text: "Hello world", sourceLang: "en", targetLang: "id", translatedText: "", lastError: "" } };
    const m = mount(comp);
    expect(m.container.querySelector('input[type="password"]')).toBeNull();
    const btn = Array.from(m.container.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Translate")!;
    await act(async () => { btn.click(); await new Promise((r) => setTimeout(r, 10)); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/translate");
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "POST", headers: { "Content-Type": "application/json" } });
    const sent = String(fetchMock.mock.calls[0]![1]!.body);
    expect(sent).toContain("Hello world");
    expect(sent).not.toContain("apiKey");
    expect(m.setProps).toHaveBeenCalledWith(comp.id, { translatedText: "Halo dunia", lastError: "" });
    expect(m.emit).toHaveBeenCalledWith(comp.id, "done");
    m.unmount();
  });

  it("shows the server translation error message without exposing credentials", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({ error: { code: "TRANSLATION_NOT_CONFIGURED", message: "Translation is not configured on this server." } }) });
    vi.stubGlobal("fetch", fetchMock);
    const comp = { ...newComponent("yandex-translate")!, props: { text: "Hello", sourceLang: "en", targetLang: "id", translatedText: "", lastError: "" } };
    const m = mount(comp);
    const btn = Array.from(m.container.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Translate")!;
    await act(async () => { btn.click(); await new Promise((r) => setTimeout(r, 10)); });
    expect(m.setProps).toHaveBeenCalledWith(comp.id, { lastError: "Translation is not configured on this server." });
    expect(m.emit).not.toHaveBeenCalledWith(comp.id, "done");
    m.unmount();
  });

  it("recognizes OCR text and QR scans when the browser capability exists", async () => {
    class FakeImage {
      naturalWidth = 10; naturalHeight = 10;
      onload: (() => void) | null = null; onerror: (() => void) | null = null;
      set src(_v: string) { queueMicrotask(() => this.onload?.()); }
    }
    vi.stubGlobal("Image", FakeImage);
    vi.stubGlobal("TextDetector", class { async detect() { return [{ rawText: "Hello OCR" }]; } });
    const ocr = { ...newComponent("ocr")!, props: { src: "https://example.com/text.png", text: "", lastError: "" } };
    const om = mount(ocr);
    om.container.querySelector<HTMLButtonElement>('button:nth-of-type(2)');
    const recognize = Array.from(om.container.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Recognize text")!;
    await act(async () => { recognize.click(); await new Promise((r) => setTimeout(r, 10)); });
    expect(om.setProps).toHaveBeenCalledWith(ocr.id, { text: "Hello OCR", lastError: "" });
    expect(om.emit).toHaveBeenCalledWith(ocr.id, "done");
    om.unmount();

    vi.stubGlobal("BarcodeDetector", class { async detect() { return [{ rawValue: "https://ideaven.app" }]; } });
    const qr = { ...newComponent("qr-code")!, props: { src: "https://example.com/qr.png", result: "", lastError: "" } };
    const qm = mount(qr);
    const scan = Array.from(qm.container.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Scan QR")!;
    await act(async () => { scan.click(); await new Promise((r) => setTimeout(r, 10)); });
    expect(qm.setProps).toHaveBeenCalledWith(qr.id, { result: "https://ideaven.app", lastError: "" });
    expect(qm.emit).toHaveBeenCalledWith(qr.id, "done");
    qm.unmount();
  });

  it("animates Ball controls and emits collide/click/change", () => {
    const ball = newComponent("ball")!;
    const m = mount({ ...ball, props: { ...ball.props, playing: false } });
    const play = Array.from(m.container.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Play")!;
    act(() => { play.click(); });
    expect(m.setProps).toHaveBeenCalledWith(ball.id, { playing: true });
    expect(m.emit).toHaveBeenCalledWith(ball.id, "change");
    const dot = m.container.querySelector<HTMLButtonElement>('button[aria-label="Ball"]')!;
    act(() => { dot.click(); });
    expect(m.emit).toHaveBeenCalledWith(ball.id, "click");
    const reset = Array.from(m.container.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Reset")!;
    act(() => { reset.click(); });
    expect(m.setProps).toHaveBeenCalledWith(ball.id, expect.objectContaining({ playing: false }));
    m.unmount();
  });

  it("rotates Image Editor and plays Animation Utilities with done after the duration", async () => {
    vi.useFakeTimers();
    const editor = { ...newComponent("image-editor")!, props: { ...newComponent("image-editor")!.props, src: "", rotation: 0, filter: "none", brightness: 100, result: "", lastError: "" } };
    const em = mount(editor);
    const rotate = Array.from(em.container.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Rotate 90°")!;
    act(() => { rotate.click(); });
    expect(em.setProps).toHaveBeenCalledWith(editor.id, { rotation: 90 });
    expect(em.emit).toHaveBeenCalledWith(editor.id, "change");
    em.unmount();

    const anim = { ...newComponent("animation-utilities")!, props: { preset: "fade-in", durationMs: 50, easing: "ease-out", playing: false } };
    const am = mount(anim);
    const play = Array.from(am.container.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Play animation")!;
    act(() => { play.click(); });
    expect(am.setProps).toHaveBeenCalledWith(anim.id, { playing: true });
    await act(async () => { vi.advanceTimersByTime(60); });
    expect(am.setProps).toHaveBeenCalledWith(anim.id, { playing: false });
    expect(am.emit).toHaveBeenCalledWith(anim.id, "done");
    am.unmount();
    vi.useRealTimers();
  });

  it("renders inline Lottie SVG shapes and emits load", () => {
    const lottie = {
      ...newComponent("lottie")!,
      props: {
        src: "", speed: 1, loop: true, playing: true, lastError: "",
        animation: JSON.stringify({
          fr: 30, ip: 0, op: 30, w: 100, h: 100,
          layers: [{ ty: 4, ks: { p: { k: [50, 50, 0] }, a: { k: [0, 0, 0] }, s: { k: [100, 100, 100] }, r: { k: 0 }, o: { k: 100 } }, shapes: [{ ty: "el", s: { k: [20, 20] }, p: { k: [0, 0, 0] } }, { ty: "fl", c: { k: [0, 0, 1, 1] } }] }],
        }),
      },
    };
    const m = mount(lottie);
    expect(m.container.querySelector("ellipse")).not.toBeNull();
    expect(m.emit).toHaveBeenCalledWith(lottie.id, "load");
    m.unmount();
  });

  it("registers the video-player element with the runtime media registry for Player blocks", () => {
    const video = { ...newComponent("video-player")!, props: { ...newComponent("video-player")!.props, src: "https://example.com/clip.mp4" } };
    const runtime = createRuntime(emptyModel([video]), "screen-home", { onMessage: () => undefined, onNavigate: () => undefined });
    const registerSpy = vi.spyOn(runtime, "registerMedia");
    const m = mount(video, { runtime });
    expect(m.container.querySelector("video")).not.toBeNull();
    expect(registerSpy).toHaveBeenCalledWith(video.id, expect.any(HTMLVideoElement));
    m.unmount();
    runtime.dispose();
  });
});
