import type { ComponentType, SVGProps } from "react";
import type { ComponentDef, FieldDef } from "./registry";

/** Batch 2 component definitions (Media, Drawing and Animation). */

const f = {
  text: (key: string, label: string, placeholder?: string): FieldDef => ({ key, label, type: "text", placeholder }),
  textarea: (key: string, label: string, placeholder?: string): FieldDef => ({ key, label, type: "textarea", placeholder }),
  number: (key: string, label: string, min = 0, max = 999, decimals = false): FieldDef => ({ key, label, type: "number", min, max, decimals, placeholder: "px" }),
  color: (key: string, label: string, hint: string): FieldDef => ({ key, label, type: "color", defaultHint: hint }),
  select: (key: string, label: string, options: [string, string][]): FieldDef => ({
    key, label, type: "select", options: options.map(([value, l]) => ({ value, label: l })),
  }),
  boolean: (key: string, label: string): FieldDef => ({ key, label, type: "boolean" }),
};

function glyph(path: string) {
  const Glyph = (props: SVGProps<SVGSVGElement> & { size?: number }) => (
    <svg width={props.size ?? 16} height={props.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={path} />
    </svg>
  );
  Glyph.displayName = "Batch2Glyph";
  return Glyph as ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;
}

const G = {
  media: glyph("M4 6h16v12H4zM9 9l5 3-5 3V9z"),
  picker: glyph("M4 7h5l1.5-2h3L15 7h5v12H4zM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"),
  animate: glyph("M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16ZM10 9l5 3-5 3V9Z"),
  draw: glyph("M4 18l3-1 10-10-2-2L5 15l-1 3ZM14 6l2 2"),
  record: glyph("M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"),
  code: glyph("M8 7l-4 5 4 5M16 7l4 5-4 5M13 5l-2 14"),
};

const cardStyles: FieldDef[] = [
  f.color("background", "Background", "#ffffff"),
  f.color("color", "Text color", "#0b0e16"),
  f.color("borderColor", "Border color", "#e3e6ee"),
  f.number("radius", "Corner radius", 0, 32),
  f.number("padding", "Padding", 4, 32),
];

export const BATCH2_COMPONENT_DEFS: ComponentDef[] = [
  // ---------------- Media ----------------
  {
    type: "audio-picker", label: "Audio Picker", category: "media", container: false,
    description: "Pick an audio file from the device; fires change and exposes the file as a data URL.",
    glyph: G.picker, defaultProps: { fileName: "", fileSize: 0, fileType: "", src: "", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("fileName", "File name (read-only)"), f.number("fileSize", "File size (bytes, read-only)", 0, 1000000000), f.text("fileType", "MIME type (read-only)"), f.text("src", "Audio data URL / URL"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
  },
  {
    type: "image-picker", label: "Image Picker", category: "media", container: false,
    description: "Pick an image file from the device; shows a preview and fires change.",
    glyph: G.picker, defaultProps: { fileName: "", fileSize: 0, fileType: "", src: "", alt: "Selected image", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("fileName", "File name (read-only)"), f.number("fileSize", "File size (bytes, read-only)", 0, 1000000000), f.text("fileType", "MIME type (read-only)"), f.text("src", "Image data URL / URL"), f.text("alt", "Alt text"), f.text("lastError", "Last error (read-only)")],
    styleFields: [{ ...cardStyles[0]!, key: "background", label: "Background", defaultHint: "#ffffff" }, cardStyles[1]!, cardStyles[3]!, cardStyles[4]!],
  },
  {
    type: "video-picker", label: "Video Picker", category: "media", container: false,
    description: "Pick a video file from the device; shows a preview and fires change.",
    glyph: G.picker, defaultProps: { fileName: "", fileSize: 0, fileType: "", src: "", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("fileName", "File name (read-only)"), f.number("fileSize", "File size (bytes, read-only)", 0, 1000000000), f.text("fileType", "MIME type (read-only)"), f.text("src", "Video data URL / URL"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
  },
  {
    type: "video-player", label: "Video Player", category: "media", container: false,
    description: "Plays a video URL or asset with real transport controls; fires play, pause and ended.",
    glyph: G.media, defaultProps: { src: "", poster: "", muted: false, loop: false, volume: 100, lastError: "" },
    defaultStyles: { background: "#0b0e16", color: "#ffffff", width: 320, height: 180, radius: 12 },
    propFields: [f.text("src", "Video URL or asset name", "https://…/video.mp4"), f.text("poster", "Poster image URL"), f.boolean("muted", "Muted"), f.boolean("loop", "Loop"), f.number("volume", "Volume (0–100)", 0, 100), f.text("lastError", "Last error (read-only)")],
    styleFields: [f.number("width", "Width", 80, 1200), f.number("height", "Height", 60, 1200), f.number("radius", "Corner radius", 0, 48), f.color("background", "Background", "#0b0e16")],
  },
  {
    type: "device-camera", label: "Camera", category: "media", container: false,
    description: "Take a photo with the device camera (getUserMedia) and store it as a data URL; fires change.",
    glyph: G.picker, defaultProps: { facing: "environment", photo: "", active: false, lastError: "" },
    defaultStyles: { background: "#0b0e16", color: "#ffffff", height: 220, radius: 12, borderColor: "#e3e6ee" },
    propFields: [f.select("facing", "Camera", [["environment", "Back camera"], ["user", "Front camera"]]), f.text("photo", "Photo data URL (read-only)"), f.boolean("active", "Camera active"), f.text("lastError", "Last error (read-only)")],
    styleFields: [f.number("height", "Preview height", 120, 800), f.number("radius", "Corner radius", 0, 32), f.color("background", "Background", "#0b0e16")],
  },
  {
    type: "camcorder", label: "Camcorder", category: "media", container: false,
    description: "Record a video clip with the device camera (MediaRecorder) and store it as a data URL; fires change.",
    glyph: G.record, defaultProps: { facing: "environment", video: "", durationMs: 0, recording: false, lastError: "" },
    defaultStyles: { background: "#0b0e16", color: "#ffffff", height: 220, radius: 12, borderColor: "#e3e6ee" },
    propFields: [f.select("facing", "Camera", [["environment", "Back camera"], ["user", "Front camera"]]), f.text("video", "Video data URL (read-only)"), f.number("durationMs", "Duration (ms, read-only)", 0, 3600000), f.boolean("recording", "Recording"), f.text("lastError", "Last error (read-only)")],
    styleFields: [f.number("height", "Preview height", 120, 800), f.number("radius", "Corner radius", 0, 32), f.color("background", "Background", "#0b0e16")],
  },
  {
    type: "sound-recorder", label: "Sound Recorder", category: "media", container: false,
    description: "Record audio with the microphone (MediaRecorder) and store it as a data URL; fires done.",
    glyph: G.record, defaultProps: { recording: false, audio: "", fileName: "", durationMs: 0, lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.boolean("recording", "Recording"), f.text("audio", "Audio data URL (read-only)"), f.text("fileName", "File name (read-only)"), f.number("durationMs", "Duration (ms, read-only)", 0, 3600000), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
  },
  {
    type: "speech-recognizer", label: "Speech Recognizer", category: "media", container: false,
    description: "Converts speech to text with the Web Speech API; fires change and done.",
    glyph: G.media, defaultProps: { language: "en-US", transcript: "", listening: false, lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("language", "Language", "en-US"), f.text("transcript", "Transcript (read-only)"), f.boolean("listening", "Listening"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
  },
  {
    type: "metadata", label: "Metadata", category: "media", container: false,
    description: "Reads width, height, duration and MIME type of an image, audio or video URL.",
    glyph: G.code, defaultProps: { src: "", mediaType: "auto", width: 0, height: 0, duration: 0, mime: "", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("src", "Media URL or asset", "https://…"), f.select("mediaType", "Media type", [["auto", "Auto"], ["image", "Image"], ["audio", "Audio"], ["video", "Video"]]), f.number("width", "Width (read-only)", 0, 100000), f.number("height", "Height (read-only)", 0, 100000), f.number("duration", "Duration seconds (read-only)", 0, 1000000, true), f.text("mime", "MIME type (read-only)"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
  },
  {
    type: "ocr", label: "OCR", category: "media", container: false,
    description: "Recognizes text in an image with the browser TextDetector API; fires done.",
    glyph: G.code, defaultProps: { src: "", text: "", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("src", "Image URL or asset", "https://…"), f.textarea("text", "Recognized text (read-only)"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
  },
  {
    type: "qr-code", label: "QR Code", category: "media", container: false,
    description: "Scans a QR code from an image with the browser BarcodeDetector API; fires done.",
    glyph: G.code, defaultProps: { src: "", result: "", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("src", "Image URL or asset", "https://…"), f.text("result", "Scan result (read-only)"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
  },
  {
    type: "yandex-translate", label: "Yandex Translate", category: "media", container: false,
    description: "Translates text through the server-side Yandex Cloud Translate API; no API key is stored in the project; fires done.",
    glyph: G.media, defaultProps: { text: "Hello", sourceLang: "en", targetLang: "id", translatedText: "", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.textarea("text", "Text to translate", "Hello"), f.text("sourceLang", "Source language", "en"), f.text("targetLang", "Target language", "id"), f.text("translatedText", "Translation (read-only)"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
  },

  // ---------------- Drawing and Animation ----------------
  {
    type: "ball", label: "Ball", category: "drawing", container: false,
    description: "Bouncing animated ball with velocity, gravity and bounce; fires collide and click.",
    glyph: G.animate, defaultProps: { x: 40, y: 40, vx: 120, vy: 80, radius: 24, color: "#5743d9", gravity: 0, bounce: 0.85, playing: false },
    defaultStyles: { width: 260, height: 160, background: "#f4f5f8", radius: 12, borderColor: "#e3e6ee" },
    propFields: [f.number("x", "Initial X", 0, 1000), f.number("y", "Initial Y", 0, 1000), f.number("vx", "Velocity X (px/s)", -2000, 2000), f.number("vy", "Velocity Y (px/s)", -2000, 2000), f.number("radius", "Radius", 4, 200), f.color("color", "Ball color", "#5743d9"), f.number("gravity", "Gravity (px/s²)", 0, 3000), f.number("bounce", "Bounce (0–1)", 0, 1, true), f.boolean("playing", "Playing")],
    styleFields: [f.number("width", "Stage width", 80, 800), f.number("height", "Stage height", 60, 800), f.color("background", "Background", "#f4f5f8"), f.number("radius", "Corner radius", 0, 48)],
  },
  {
    type: "image-sprite", label: "Image Sprite", category: "drawing", container: false,
    description: "Animated image sprite that moves and bounces inside its stage; fires collide and click.",
    glyph: G.animate, defaultProps: { picture: "", alt: "Sprite", x: 20, y: 20, width: 64, height: 64, vx: 80, vy: 60, playing: false },
    defaultStyles: { width: 260, height: 160, background: "#f4f5f8", radius: 12, borderColor: "#e3e6ee" },
    propFields: [f.text("picture", "Picture URL, asset or data URL", "https://…"), f.text("alt", "Alt text"), f.number("x", "Initial X", 0, 1000), f.number("y", "Initial Y", 0, 1000), f.number("width", "Width", 8, 512), f.number("height", "Height", 8, 512), f.number("vx", "Velocity X (px/s)", -2000, 2000), f.number("vy", "Velocity Y (px/s)", -2000, 2000), f.boolean("playing", "Playing")],
    styleFields: [f.number("width", "Stage width", 80, 800), f.number("height", "Stage height", 60, 800), f.color("background", "Background", "#f4f5f8"), f.number("radius", "Corner radius", 0, 48)],
  },
  {
    type: "image-editor", label: "Image Editor", category: "drawing", container: false,
    description: "Applies rotation and filters to an image on a canvas; Apply produces a result data URL and fires change.",
    glyph: G.draw, defaultProps: { src: "", filter: "none", rotation: 0, brightness: 100, result: "", lastError: "" },
    defaultStyles: { background: "#f4f5f8", color: "#0b0e16", width: 320, height: 200, radius: 12, borderColor: "#e3e6ee" },
    propFields: [f.text("src", "Image URL, asset or data URL", "https://…"), f.select("filter", "Filter", [["none", "None"], ["grayscale", "Grayscale"], ["sepia", "Sepia"], ["invert", "Invert"], ["contrast", "High contrast"], ["blur", "Blur"]]), f.number("rotation", "Rotation (degrees)", 0, 360), f.number("brightness", "Brightness (%)", 0, 200), f.text("result", "Result data URL (read-only)"), f.text("lastError", "Last error (read-only)")],
    styleFields: [f.number("width", "Width", 120, 1200), f.number("height", "Height", 100, 1200), f.number("radius", "Corner radius", 0, 48), f.color("background", "Background", "#f4f5f8")],
  },
  {
    type: "lottie", label: "Lottie", category: "drawing", container: false,
    description: "Plays a documented Lottie JSON subset (shape layers el/rc, fill, transform keyframes). Masks, mattes, paths, text and effects are not rendered; unsupported features show a warning. Fires load, done and click.",
    glyph: G.animate, defaultProps: { src: "", animation: "", speed: 1, loop: true, playing: true, lastError: "" },
    defaultStyles: { width: 240, height: 180, background: "#ffffff", radius: 12 },
    propFields: [f.text("src", "Animation JSON URL or asset name", "https://…/anim.json"), f.textarea("animation", "Inline Lottie JSON", "{\"v\":\"5.7.4\",\"fr\":30,...}"), f.number("speed", "Speed (0.1–5)", 0.1, 5, true), f.boolean("loop", "Loop"), f.boolean("playing", "Playing"), f.text("lastError", "Last error (read-only)")],
    styleFields: [f.number("width", "Width", 80, 1200), f.number("height", "Height", 80, 1200), f.number("radius", "Corner radius", 0, 48), f.color("background", "Background", "#ffffff")],
  },
  {
    type: "animation-utilities", label: "Animation Utilities", category: "utilities", container: false,
    description: "Runs preset enter/exit animations with the Web Animations API; Play fires done.",
    glyph: G.animate, defaultProps: { preset: "fade-in", durationMs: 600, easing: "ease-out", playing: false },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.select("preset", "Preset", [["fade-in", "Fade in"], ["slide-up", "Slide up"], ["scale-in", "Scale in"], ["spin", "Spin"], ["pulse", "Pulse"]]), f.number("durationMs", "Duration (ms)", 50, 10000), f.select("easing", "Easing", [["ease-out", "Ease out"], ["ease-in-out", "Ease in-out"], ["linear", "Linear"], ["ease-in", "Ease in"]]), f.boolean("playing", "Playing")],
    styleFields: cardStyles,
  },
];
