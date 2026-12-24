import type { ComponentType, SVGProps } from "react";
import { CATEGORY_LABELS } from "./blocks";
import type { PropsMap } from "@/types/project";
import { kodularDesignedDefs } from "./kodular-catalog";
import { BATCH1_COMPONENT_DEFS } from "./batch1-defs";
import { BATCH2_COMPONENT_DEFS } from "./batch2-defs";

/**
 * The Ideaven component registry. Every builder surface — palette, canvas
 * renderer, component tree, inspector — reads from these definitions, so a
 * component type exists exactly once and always renders for real. Types are
 * added here only when the canvas renderer and inspector schema for them are
 * complete; nothing in the palette is decorative.
 */

export type ComponentCategory =
  | "ui"
  | "layout"
  | "storage"
  | "connectivity"
  | "sensors"
  | "media"
  | "game"
  | "3d"
  // Kodular-compatible App palette categories (catalog-only entries until
  // their runtime is wired; see kodular-catalog.tsx).
  | "drawing"
  | "maps"
  | "social"
  | "utilities"
  | "dynamic"
  | "google"
  | "monetization"
  | "lego"
  | "extension";

/** Field descriptor for one editable property or style key. */
export interface FieldDef {
  key: string;
  label: string;
  type: "text" | "textarea" | "number" | "color" | "select" | "boolean" | "entity" | "sorting-layer";
  options?: { value: string; label: string }[];
  placeholder?: string;
  min?: number;
  max?: number;
  /** Number fields keep integer values unless this is set. */
  decimals?: boolean;
  /** Placeholder shown for empty color fields. */
  defaultHint?: string;
}

export interface ComponentDef {
  type: string;
  label: string;
  category: ComponentCategory;
  /** Short, actionable description shown in the palette tooltip. */
  description?: string;
  /** Containers accept children on the canvas. */
  container: boolean;
  /** True when the component can hold text content used by tree labels. */
  textKey?: "text" | "label";
  glyph: ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;
  defaultProps: PropsMap;
  defaultStyles: PropsMap;
  propFields: FieldDef[];
  styleFields: FieldDef[];
  /** Events the component exposes to the block engine and runtime. */
  events?: string[];
  /**
   * Set when the component's architecture is defined but its runtime is not
   * implemented yet (honest capability state): the palette shows it disabled
   * with this reason instead of pretending it works.
   */
  designed?: string;
}

/** Screen-level events (handlers with no component reference). */
export const SCREEN_EVENTS = ["initialize"] as const;

/** Events per component type — the single source for the block engine. */
const EVENT_MAP: Record<string, string[]> = {
  button: ["click"],
  image: ["click"],
  "text-input": ["change", "enter"],
  "password-input": ["change", "enter"],
  checkbox: ["change"],
  switch: ["change"],
  listview: ["itemClick"],
  clock: ["timer"],
  "location-sensor": ["location"],
  "accelerometer-sensor": ["shake"],
  canvas: ["touch"],
  // Batch 1 component events
  "date-picker": ["change"],
  "time-picker": ["change"],
  "floating-action-button": ["click"],
  "list-picker": ["change"],
  spinner: ["change"],
  "radio-button": ["change"],
  "rating-bar": ["change"],
  slider: ["change"],
  snackbar: ["click"],
  spotlight: ["close"],
  "swipe-refresh-layout": ["refresh"],
  "list-view-image-text": ["itemClick"],
  "bottom-navigation": ["itemClick"],
  "slide-menu-layout": ["itemClick"],
  "tab-layout": ["tabChange"],
  "view-pager": ["pageChange"],
  "view-flipper": ["pageChange"],
  "bottom-sheet": ["toggle"],
  "chat-view": ["itemClick"],
  "gallery-viewer": ["itemClick"],
  "surface-view": ["touch"],
  "web-viewer": ["load"],
  "dynamic-button": ["click"],
  "dynamic-text-box": ["change", "enter"],
  "keyguard-manager": ["change"],
  cryptography: ["done"],
  "audio-utilities": ["click"],
  "image-utilities": ["load"],
  // Batch 2 component events (media, drawing, animation)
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
  mediaplayer: ["play", "pause", "ended"],
};

/** Effective event list for a component type. */
export function eventsFor(type: string): string[] {
  return EVENT_MAP[type] ?? [];
}

/** Human labels for event names across the platform. */
export const EVENT_LABELS: Record<string, string> = {
  click: "Click",
  change: "Change",
  enter: "Enter pressed",
  initialize: "Initialize",
  itemClick: "Item clicked",
  timer: "Timer",
  location: "Location changed",
  shake: "Shake",
  touch: "Touch",
  refresh: "Refresh",
  close: "Closed",
  tabChange: "Tab changed",
  pageChange: "Page changed",
  toggle: "Toggled",
  load: "Loaded",
  done: "Done",
  play: "Play",
  pause: "Pause",
  ended: "Ended",
  error: "Error",
  collide: "Collide",
};

// ---- field shorthands -------------------------------------------------------

const f = {
  text: (key: string, label: string, placeholder?: string): FieldDef => ({
    key, label, type: "text", placeholder,
  }),
  textarea: (key: string, label: string, placeholder?: string): FieldDef => ({
    key, label, type: "textarea", placeholder,
  }),
  number: (key: string, label: string, min = 0, max = 999, decimals = false): FieldDef => ({
    key, label, type: "number", min, max, decimals, placeholder: "px",
  }),
  color: (key: string, label: string, hint: string): FieldDef => ({
    key, label, type: "color", defaultHint: hint,
  }),
  select: (key: string, label: string, options: [string, string][]): FieldDef => ({
    key, label, type: "select", options: options.map(([value, l]) => ({ value, label: l })),
  }),
  boolean: (key: string, label: string): FieldDef => ({
    key, label, type: "boolean",
  }),
};

// Shared style groups (compose per component; beginners see them in order).

/** TASK 51: the canonical 3D transform fields — one source of truth for
 * position/rotation/scale across all 3D primitives (degrees for rotation). */
const transform3dFields = (): FieldDef[] => [
  f.number("px", "Position X", -1000, 1000, true),
  f.number("py", "Position Y", -1000, 1000, true),
  f.number("pz", "Position Z", -1000, 1000, true),
  f.number("rx", "Rotation X (°)", -360, 360),
  f.number("ry", "Rotation Y (°)", -360, 360),
  f.number("rz", "Rotation Z (°)", -360, 360),
  f.number("sx", "Scale X", 0.1, 100, true),
  f.number("sy", "Scale Y", 0.1, 100, true),
  f.number("sz", "Scale Z", 0.1, 100, true),
];

const typography = [  f.color("color", "Text color", "#0b0e16"),
  f.number("fontSize", "Font size", 8, 96),
  f.select("fontWeight", "Weight", [["400", "Regular"], ["500", "Medium"], ["600", "Semibold"], ["700", "Bold"]]),
  f.select("textAlign", "Align", [["left", "Left"], ["center", "Center"], ["right", "Right"]]),
];
const box = [
  f.color("background", "Background", "#ffffff"),
  f.number("padding", "Padding", 0, 96),
  f.number("radius", "Corner radius", 0, 48),
  f.number("borderWidth", "Border width", 0, 12),
  f.color("borderColor", "Border color", "#d5d9e2"),
];
const flex = [
  f.number("gap", "Gap between children", 0, 96),
  f.select("align", "Align children", [["stretch", "Stretch"], ["start", "Start"], ["center", "Center"], ["end", "End"]]),
  f.select("justify", "Distribute", [["start", "Start"], ["center", "Center"], ["end", "End"], ["between", "Space between"]]),
];

// ---- palette glyphs (24px, stroke-based, drawn for Ideaven) ------------------

function glyph(path: string) {
  const Glyph = (props: SVGProps<SVGSVGElement> & { size?: number }) => (
    <svg
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={path} />
    </svg>
  );
  return Glyph;
}

// ---- registry ----------------------------------------------------------------

export const COMPONENT_DEFS: ComponentDef[] = [
  // Layout
  {
    type: "column", label: "Column", category: "layout", container: true,
    description: "Vertical flex container that stacks children top-to-bottom.",
    glyph: glyph("M12 3v18M7.5 7h9M7.5 12h9M7.5 17h9"),
    defaultProps: {},
    defaultStyles: { background: "#ffffff", padding: 16, radius: 12, gap: 12 },
    propFields: [],
    styleFields: [...box, ...flex],
  },
  {
    type: "row", label: "Row", category: "layout", container: true,
    description: "Horizontal flex container for side-by-side layout.",
    glyph: glyph("M3 12h18M7 7.5v9M12 7.5v9M17 7.5v9"),
    defaultProps: {},
    defaultStyles: { background: "#ffffff", padding: 16, radius: 12, gap: 12 },
    propFields: [],
    styleFields: [...box, ...flex],
  },
  {
    type: "container", label: "Container", category: "layout", container: true,
    description: "Vertical flex container with background for grouping content.",
    glyph: glyph("M4.5 4.5h15v15h-15z"),
    defaultProps: {},
    defaultStyles: { background: "#f4f5f8", padding: 16, radius: 12, gap: 12 },
    propFields: [],
    styleFields: [...box, ...flex],
  },
  {
    type: "card", label: "Card", category: "layout", container: true,
    description: "Elevated container with border for distinct content sections.",
    glyph: glyph("M5 8.5 8.5 5h10a.5.5 0 0 1 .5.5v13a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5V8.5ZM8.5 5v3.5H5"),
    defaultProps: {},
    defaultStyles: { background: "#ffffff", padding: 16, radius: 16, borderWidth: 1, borderColor: "#e3e6ee", gap: 8 },
    propFields: [],
    styleFields: [...box, ...flex],
  },
  {
    type: "spacer", label: "Spacer", category: "layout", container: false,
    description: "Flexible empty space that pushes adjacent items apart.",
    glyph: glyph("M12 5v14M6.5 8.5h11M6.5 15.5h11"),
    defaultProps: {},
    defaultStyles: { height: 24 },
    propFields: [],
    styleFields: [f.number("height", "Height", 4, 400), f.boolean("grow", "Fill remaining space")],
  },
  {
    type: "divider", label: "Divider", category: "layout", container: false,
    description: "Thin horizontal or vertical rule that separates content groups.",
    glyph: glyph("M4 12h16"),
    defaultProps: {},
    defaultStyles: { color: "#e3e6ee", thickness: 1, margin: 8 },
    propFields: [],
    styleFields: [f.color("color", "Color", "#e3e6ee"), f.number("thickness", "Thickness", 1, 8), f.number("margin", "Margin", 0, 64)],
  },

  // User interface
  {
    type: "text", label: "Text", category: "ui", container: false, textKey: "text",
    description: "Paragraph or heading text with typography controls.",
    glyph: glyph("M5 6.5V5h14v1.5M12 5v14M9.5 19h5"),
    defaultProps: { text: "New text" },
    defaultStyles: { color: "#0b0e16", fontSize: 15, fontWeight: "400", textAlign: "left" },
    propFields: [f.textarea("text", "Text", "What should it say?")],
    styleFields: typography,
  },
  {
    type: "button", label: "Button", category: "ui", container: false, textKey: "label",
    description: "Interactive button with click handler for actions.",
    glyph: glyph("M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 15.5v-7ZM8.5 12h7"),
    defaultProps: { label: "Button" },
    defaultStyles: { background: "#5743d9", color: "#ffffff", fontSize: 15, fontWeight: "600", padding: 12, radius: 10, borderWidth: 0 },
    propFields: [f.text("label", "Label", "What does it do?")],
    styleFields: [f.color("background", "Background", "#5743d9"), ...typography.slice(0, 3), f.number("padding", "Padding", 0, 48), f.number("radius", "Corner radius", 0, 32), f.number("borderWidth", "Border width", 0, 8), f.color("borderColor", "Border color", "#5743d9")],
  },
  {
    type: "icon", label: "Icon", category: "ui", container: false,
    description: "Scalable vector icon from the built-in library.",
    glyph: glyph("M12 4.5 14.2 9.4 19.5 10.1 15.7 13.8 16.7 19.1 12 16.5 7.3 19.1 8.3 13.8 4.5 10.1 9.8 9.4 12 4.5Z"),
    defaultProps: { name: "star" },
    defaultStyles: { color: "#0b0e16", fontSize: 24 },
    propFields: [f.select("name", "Icon", [
      ["home", "Home"], ["user", "User"], ["star", "Star"], ["heart", "Heart"],
      ["settings", "Settings"], ["search", "Search"], ["plus", "Plus"], ["close", "Close"],
      ["check", "Check"], ["arrow-right", "Arrow right"], ["play", "Play"], ["menu", "Menu"],
    ])],
    styleFields: [f.color("color", "Color", "#0b0e16"), f.number("fontSize", "Size", 12, 96)],
  },
  {
    type: "image", label: "Image", category: "ui", container: false,
    description: "Display an image from a URL with fit and sizing options.",
    glyph: glyph("M4.5 5.5h15v13h-15zM4.5 14.5 9 10l4 4 2.5-2.5 4 4"),
    defaultProps: { src: "", alt: "" },
    defaultStyles: { width: 200, height: 140, radius: 12, fit: "cover" },
    propFields: [f.text("src", "Image URL", "https://…"), f.text("alt", "Alt text", "Describe the image")],
    styleFields: [f.number("width", "Width", 24, 800), f.number("height", "Height", 24, 800), f.number("radius", "Corner radius", 0, 48), f.select("fit", "Fit", [["cover", "Cover"], ["contain", "Contain"]])],
  },

  // Input
  {
    type: "text-input", label: "Text Input", category: "ui", container: false,
    description: "Single-line text field for user input.",
    glyph: glyph("M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 15.5v-7ZM7.5 9.5h6"),
    defaultProps: { placeholder: "Enter text", value: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#c9cede", radius: 10, padding: 12 },
    propFields: [f.text("placeholder", "Placeholder", "Hint text"), f.text("value", "Initial value")],
    styleFields: [f.color("background", "Background", "#ffffff"), f.color("color", "Text color", "#0b0e16"), f.color("borderColor", "Border color", "#c9cede"), f.number("radius", "Corner radius", 0, 24), f.number("padding", "Padding", 4, 32)],
  },
  {
    type: "password-input", label: "Password Input", category: "ui", container: false,
    description: "Masked single-line text field for sensitive input.",
    glyph: glyph("M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 15.5v-7ZM9 12h.01M12 12h.01M15 12h.01"),
    defaultProps: { placeholder: "Enter password", value: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#c9cede", radius: 10, padding: 12 },
    propFields: [f.text("placeholder", "Placeholder", "Hint text")],
    styleFields: [f.color("background", "Background", "#ffffff"), f.color("color", "Text color", "#0b0e16"), f.color("borderColor", "Border color", "#c9cede"), f.number("radius", "Corner radius", 0, 24), f.number("padding", "Padding", 4, 32)],
  },
  {
    type: "checkbox", label: "Checkbox", category: "ui", container: false,
    description: "Toggle option with label for binary choices.",
    glyph: glyph("M5 7.5A2.5 2.5 0 0 1 7.5 5h9A2.5 2.5 0 0 1 19 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 16.5v-9ZM9 12l2.2 2.2L15.5 10"),
    defaultProps: { label: "Check me", checked: false },
    defaultStyles: { color: "#0b0e16", fontSize: 15 },
    propFields: [f.text("label", "Label", "Checkbox label"), f.boolean("checked", "Checked by default")],
    styleFields: [f.color("color", "Text color", "#0b0e16"), f.number("fontSize", "Font size", 8, 48)],
  },
  {
    type: "switch", label: "Switch", category: "ui", container: false,
    description: "Animated toggle for on/off settings.",
    glyph: glyph("M8.5 7.5h7a4.5 4.5 0 0 1 0 9h-7a4.5 4.5 0 0 1 0-9ZM8.5 12h.01"),
    defaultProps: { label: "Enable", on: false },
    defaultStyles: { color: "#5743d9", fontSize: 15 },
    propFields: [f.text("label", "Label", "Switch label"), f.boolean("on", "On by default")],
    styleFields: [f.color("color", "Active color", "#5743d9"), f.number("fontSize", "Font size", 8, 48)],
  },

  {
    type: "listview", label: "ListView", category: "ui", container: false,
    description: "Vertical list of selectable items from a text block.",
    glyph: glyph("M4.5 5.5h15M4.5 10h15M4.5 14.5h15M4.5 19h15"),
    defaultProps: {
      items: "First item\nSecond item\nThird item",
      selection: "",
    },
    defaultStyles: { background: "#ffffff", radius: 10, borderWidth: 1, borderColor: "#e3e6ee", fontSize: 14 },
    propFields: [f.textarea("items", "Items (one per line)", "One item per line"), f.text("selection", "Selected item", "")],
    styleFields: [f.color("background", "Background", "#ffffff"), f.number("radius", "Corner radius", 0, 24), f.color("borderColor", "Border color", "#e3e6ee"), f.number("fontSize", "Font size", 8, 32)],
  },
  {
    type: "notifier", label: "Notifier", category: "ui", container: false,
    description: "Show transient toast/snackbar messages to the user.",
    glyph: glyph("M12 4.5a5 5 0 0 1 5 5v3l1.5 3h-13l1.5-3v-3a5 5 0 0 1 5-5ZM10 18.5a2 2 0 0 0 4 0"),
    defaultProps: {},
    defaultStyles: {},
    propFields: [],
    styleFields: [],
  },

  // Layout: scrollable + tabular arrangements
  {
    type: "h-scroll", label: "Horizontal Scroll", category: "layout", container: true,
    description: "Horizontally scrollable container for carousels and galleries.",
    glyph: glyph("M4 9.5h13m0 0-3-3m3 3-3 3M20 15H7m0 0 3-3m-3 3 3 3"),
    defaultProps: {},
    defaultStyles: { background: "#f4f5f8", padding: 12, gap: 8, radius: 10 },
    propFields: [],
    styleFields: [...box, ...flex],
  },
  {
    type: "v-scroll", label: "Vertical Scroll", category: "layout", container: true,
    description: "Vertically scrollable container for long content.",
    glyph: glyph("M9.5 4v13m0 0-3-3m3 3 3-3M15 20V7m0 0-3 3m3-3 3 3"),
    defaultProps: {},
    defaultStyles: { background: "#f4f5f8", padding: 12, gap: 8, radius: 10 },
    propFields: [],
    styleFields: [...box, ...flex],
  },
  {
    type: "table", label: "Table Arrangement", category: "layout", container: true,
    description: "Grid container with configurable columns for tabular layouts.",
    glyph: glyph("M4.5 4.5h15v15h-15zM4.5 9.5h15M4.5 14.5h15M9.5 4.5v15M14.5 4.5v15"),
    defaultProps: { columns: 2 },
    defaultStyles: { background: "#f4f5f8", padding: 12, gap: 8, radius: 10 },
    propFields: [f.number("columns", "Columns", 1, 6)],
    styleFields: [...box, ...flex],
  },

  // Storage & database
  {
    type: "tinydb", label: "TinyDB", category: "storage", container: false,
    description: "Local key-value store for persisting data on device.",
    glyph: glyph("M4.5 6.5h15v4h-15zM4.5 13.5h15v4h-15zM7 8.5h.01M7 15.5h.01"),
    defaultProps: { namespace: "default" },
    defaultStyles: {},
    propFields: [f.text("namespace", "Namespace", "default")],
    styleFields: [],
  },
  {
    type: "clouddb", label: "CloudDB", category: "storage", container: false,
    description: "Cloud-backed key-value store with real-time sync (owner-scoped, PostgreSQL).",
    glyph: glyph("M7 17.5a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.7-1.2A3.8 3.8 0 0 1 17 16.9z"),
    defaultProps: { namespace: "default", lastError: "", lastValue: "" },
    defaultStyles: {},
    propFields: [f.text("namespace", "Namespace", "default"), f.text("lastError", "Last error (read-only)", ""), f.text("lastValue", "Last value (read-only)", "")],
    styleFields: [],
  },
  {
    type: "file", label: "File", category: "storage", container: false,
    description: "Select a file (button in Preview), read text or binary data, and download files through the browser's native file APIs.",
    glyph: glyph("M7 4.5h7l4 4v11h-11zM14 4.5v4h4"),
    defaultProps: { lastError: "", fileName: "", fileSize: 0, fileType: "", fileText: "", fileData: "" },
    defaultStyles: {},
    propFields: [f.text("fileName", "Last file (read-only)", ""), f.text("lastError", "Last error (read-only)", "")],
    styleFields: [],
  },
  {
    type: "webdb", label: "WebDB", category: "storage", container: false,
    description: "Remote structured data via your own authenticated REST endpoint (no SQL, no embedded secrets).",
    glyph: glyph("M12 4.5a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM4.5 12h15M12 4.5c-4 4.5-4 10.5 0 15M12 4.5c4 4.5 4 10.5 0 15"),
    defaultProps: { url: "", method: "GET", lastError: "", lastResult: "" },
    defaultStyles: {},
    propFields: [f.text("url", "Endpoint URL", "https://…"), f.text("method", "Method", "GET"), f.text("lastError", "Last error (read-only)", ""), f.text("lastResult", "Last result (read-only)", "")],
    styleFields: [],
  },

  // Connectivity
  {
    type: "web", label: "Web", category: "connectivity", container: false,
    description: "Make HTTP requests to REST APIs and handle responses.",
    glyph: glyph("M12 4.5a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM4.5 12h15M12 4.5c-4 4.5-4 10.5 0 15M12 4.5c4 4.5 4 10.5 0 15"),
    defaultProps: { url: "https://api.example.com/data", response: "" },
    defaultStyles: {},
    propFields: [f.text("url", "Default URL", "https://…"), f.text("response", "Last response (read-only)", "")],
    styleFields: [],
  },
  {
    type: "activity-starter", label: "Activity Starter", category: "connectivity", container: false,
    description: "Launch other Android apps by intent action or class.",
    glyph: glyph("M5 12h13m0 0-4-4m4 4-4 4M6 5.5H4.5v13H6"),
    defaultProps: {},
    defaultStyles: {},
    propFields: [],
    styleFields: [],
    designed:
      "Activity Starter launches other Android apps by action/class. Meaningless inside a browser preview. It activates in the Android export (real intent wiring), on the export roadmap.",
  },
  {
    type: "bluetooth-client", label: "Bluetooth Client", category: "connectivity", container: false,
    description: "Connect to BLE devices (Web Bluetooth) and read/write characteristics. Requires a secure context and a user click.",
    glyph: glyph("M8 7.5 16 16.5l-4 3.5V4.5l4 3.5-8 9"),
    defaultProps: { deviceName: "", connected: false, lastError: "" },
    defaultStyles: {},
    propFields: [f.text("deviceName", "Device (read-only)", ""), f.text("lastError", "Last error (read-only)", "")],
    styleFields: [],
  },
  {
    type: "bluetooth-server", label: "Bluetooth Server", category: "connectivity", container: false,
    description: "Accept BLE connections from other devices (peripheral role).",
    glyph: glyph("M8 7.5 16 16.5l-4 3.5V4.5l4 3.5-8 9M4.5 12h.01"),
    defaultProps: { advertising: false, lastError: "" },
    defaultStyles: {},
    propFields: [f.text("lastError", "Last error (read-only)", "")],
    styleFields: [],
    designed:
      "Bluetooth Server (GATT peripheral) is NOT available in the browser sandbox — Web Bluetooth is client-only. The component is integrated with a native-adapter contract (BluetoothServerAdapter) and reports this limitation honestly; it never fakes a peripheral. It activates only in a native runtime that implements the adapter.",
  },

  // Sensors
  {
    type: "clock", label: "Clock", category: "sensors", container: false,
    description: "Timer and date/time formatting with periodic events.",
    glyph: glyph("M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15ZM12 8v4.5l3 1.5"),
    defaultProps: { interval: 1000, enabled: false, pattern: "HH:mm:ss" },
    defaultStyles: {},
    propFields: [f.number("interval", "Timer interval (ms)", 100, 3600000), f.boolean("enabled", "Timer enabled"), f.text("pattern", "Format pattern", "HH:mm:ss")],
    styleFields: [],
  },
  {
    type: "location-sensor", label: "Location Sensor", category: "sensors", container: false,
    description: "Access device GPS for latitude, longitude, and location events.",
    glyph: glyph("M12 20s6-5.1 6-10a6 6 0 1 0-12 0c0 4.9 6 10 6 10ZM13.5 10a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z"),
    defaultProps: { latitude: 0, longitude: 0, available: false },
    defaultStyles: {},
    propFields: [],
    styleFields: [],
  },
  {
    type: "accelerometer-sensor", label: "Accelerometer", category: "sensors", container: false,
    description: "Read device acceleration on X, Y, Z axes and detect shake.",
    glyph: glyph("M12 3.5v6m0 0 3-3m-3 3-3-3M5 13.5a7 7 0 0 0 14 0M12 13v7"),
    defaultProps: { x: 0, y: 0, z: 0, available: false },
    defaultStyles: {},
    propFields: [],
    styleFields: [],
  },

  // Media & animation
  {
    type: "text-to-speech", label: "Text to Speech", category: "media", container: false,
    description: "Speak text aloud with configurable voice and rate.",
    glyph: glyph("M4 9.5v5h3l4.5 4v-13l-4.5 4H4zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"),
    defaultProps: { language: "en-US" },
    defaultStyles: {},
    propFields: [f.text("language", "Language", "en-US")],
    styleFields: [],
  },
  {
    type: "canvas", label: "Canvas", category: "drawing", container: false,
    description: "Drawing surface: draw freehand with the pointer and paint with Canvas blocks; fires touch.",
    glyph: glyph("M4.5 4.5h15v15h-15zM8 15.5l3-4 2.5 3 2-2.5 2.5 3.5"),
    defaultProps: { background: "#ffffff", strokeColor: "#0b0e16", strokeWidth: 2, lastX: 0, lastY: 0 },
    defaultStyles: { height: 220, radius: 12, borderColor: "#e3e6ee" },
    propFields: [f.color("background", "Background", "#ffffff"), f.color("strokeColor", "Pen color", "#0b0e16"), f.number("strokeWidth", "Pen width", 1, 48)],
    styleFields: [f.number("height", "Height", 80, 600), f.number("radius", "Corner radius", 0, 32)],
  },
  {
    type: "sound", label: "Sound", category: "media", container: false,
    description: "Play short sound effects with optional looping.",
    glyph: glyph("M9 18.5V6l9-2v12.5M9 18.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm9-2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z"),
    defaultProps: { source: "", looping: false },
    defaultStyles: {},
    propFields: [f.text("source", "Source (asset name or URL)", "coin.wav"), f.boolean("looping", "Loop")],
    styleFields: [],
  },
  {
    type: "mediaplayer", label: "Player", category: "media", container: false,
    description: "Long-form audio/video playback with real transport controls.",
    glyph: glyph("M8.2 5.6v12.8a.7.7 0 0 0 1.06.6l10.3-6.4a.7.7 0 0 0 0-1.2L9.26 5a.7.7 0 0 0-1.06.6ZM4.5 5.5v13"),
    defaultProps: { source: "", volume: 100, muted: false, loop: false },
    defaultStyles: {},
    propFields: [
      f.text("source", "Source (asset name or URL)", "https://…"),
      f.number("volume", "Volume (%)", 0, 100),
      f.boolean("muted", "Muted"),
      f.boolean("loop", "Loop"),
    ],
    styleFields: [],
  },
];


// ---- Game entities (TASK 08 — the 2D scene/sprite IR) ------------------------
// Entities are real components in the canonical model: transform (x/y/width/
// height), color and visibility live in props, colliders are first-class, and
// a screen that contains any entity is a SCENE — the runtime plays it with a
// real game loop (input → movement → AABB collision → touch events → blocks).

/** Shared transform + collider prop fields for every game entity. */
const entityFields = (extra: FieldDef[] = []): FieldDef[] => [
  f.text("name", "Name"),
  f.text("src", "Texture (asset:<id> or URL)"),
  f.number("x", "X", 0, 4096),
  f.number("y", "Y", 0, 4096),
  f.number("width", "Width", 4, 1024),
  f.number("height", "Height", 4, 1024),
  f.number("rotation", "Rotation °", -180, 180),
  f.boolean("visible", "Visible"),
  f.boolean("collider", "Collider"),
  f.text("layer", "Collision layer", "default"),
  // TASK 15: render order. The layer picker resolves the screen's named
  // layers; Order sorts within a layer (higher = drawn in front).
  { key: "sortingLayer", label: "Sorting layer", type: "sorting-layer" },
  f.number("sortingOrder", "Order in layer", -1000, 1000),
  ...extra,
];

COMPONENT_DEFS.push(
  {
    type: "player", label: "Player", category: "game", container: false,
    description: "Controllable character entity with movement and collision.",
    glyph: glyph("M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm-6 18a6 6 0 0 1 12 0"),
    defaultProps: { name: "Player", x: 24, y: 560, width: 36, height: 36, color: "#46e3b4", visible: true, collider: true, layer: "player" },
    defaultStyles: {},
    propFields: entityFields(),
    styleFields: [],
  },
  {
    type: "platform", label: "Platform", category: "game", container: false,
    description: "Static solid surface for player to stand on.",
    glyph: glyph("M3 9h18M5 9v9m14-9v9M3 5h18v4H3z"),
    defaultProps: { name: "Platform", x: 24, y: 640, width: 160, height: 20, color: "#2a3348", visible: true, collider: true, layer: "solid" },
    defaultStyles: {},
    propFields: entityFields(),
    styleFields: [],
  },
  {
    type: "coin", label: "Coin", category: "game", container: false,
    description: "Collectible item that triggers pickup events.",
    glyph: glyph("M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 3v10M9.5 9h5"),
    defaultProps: { name: "Coin", x: 120, y: 520, width: 28, height: 28, color: "#ffb454", visible: true, collider: true, trigger: true, layer: "pickup" },
    defaultStyles: {},
    propFields: entityFields([f.boolean("trigger", "Trigger only")]),
    styleFields: [],
  },
  {
    type: "enemy", label: "Enemy", category: "game", container: false,
    description: "Hazard entity that damages player on contact.",
    glyph: glyph("M5 5h14v12H5zM9 10h.01M15 10h.01M9 14h6"),
    defaultProps: { name: "Enemy", x: 220, y: 560, width: 32, height: 32, color: "#ff7d9c", visible: true, collider: true, trigger: true, layer: "hazard" },
    defaultStyles: {},
    propFields: entityFields([f.boolean("trigger", "Trigger only")]),
    styleFields: [],
  },
  {
    type: "trigger", label: "Trigger Zone", category: "game", container: false,
    description: "Invisible zone that fires events when entered.",
    glyph: glyph("M4 4h16v16H4zm5 5h6v6H9z"),
    defaultProps: { name: "Trigger Zone", x: 260, y: 480, width: 100, height: 80, color: "#8f7bff", visible: true, collider: true, trigger: true, layer: "zone" },
    defaultStyles: {},
    propFields: entityFields([f.boolean("trigger", "Trigger only")]),
    styleFields: [],
  },
  {
    type: "tilemap", label: "Tilemap", category: "game", container: false,
    description: "Grid-based level with auto-tiling for terrain.",
    glyph: glyph("M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18"),
    defaultProps: { name: "Tilemap", x: 0, y: 620, width: 390, height: 224, cellSize: 32, cols: 12, rows: 7, tiles: "0,6:1;1,6:1;2,6:1;3,6:1", palette: "1:#2a3348;2:#8f7bff;3:#46e3b4;4:#f0b429", color: "#2a3348", visible: true, collider: true, layer: "solid", autoTile: true },
    defaultStyles: {},
    propFields: entityFields([
      f.number("cellSize", "Cell size", 8, 128),
      f.number("cols", "Columns", 1, 64),
      f.number("rows", "Rows", 1, 64),
      f.text("tiles", "Tiles (col,row:tile;…)"),
      f.text("palette", "Tile palette (value:#hex;…)"),
      f.color("tileColor", "Tile color", "#2a3348"),
      f.boolean("autoTile", "Auto-tile edges"),
    ]),
    styleFields: [],
  },
  {
    type: "sprite", label: "Sprite", category: "game", container: false,
    description: "Generic game entity with texture, pivot, and flip controls.",
    glyph: glyph("M4 5h16v14H4zM8 15l3-4 2.5 3L16 11l4 6"),
    // TASK 62 §10/§11: pivot (0..1 anchor within the sprite) and flips are
    // canonical props — the inspector exposes presets + flips, and the ONE
    // spriteTransformStyle formula renders them on every surface.
    defaultProps: { name: "Sprite", x: 160, y: 300, width: 48, height: 48, color: "#58c7f0", visible: true, collider: false, layer: "default", pivotX: 0.5, pivotY: 0.5, flipX: false, flipY: false },
    defaultStyles: {},
    propFields: entityFields([
      f.number("pivotX", "Pivot X (0–1)", 0, 1),
      f.number("pivotY", "Pivot Y (0–1)", 0, 1),
      f.boolean("flipX", "Flip X"),
      f.boolean("flipY", "Flip Y"),
    ]),
    styleFields: [],
  },
  {
    // TASK 14: the runtime camera is a real entity in the canonical model.
    // Its rect (x/y/width/height) is the viewport it frames on the design
    // stage; follow/smoothing/bounds/shake drive the runtime cameras in the
    // preview, published pages, and the export — one configuration, every
    // surface. Runtime camera POSITION is never written back to the model.
    type: "camera", label: "Camera", category: "game", container: false,
    description: "Runtime viewport that follows targets with smoothing and shake.",
    glyph: glyph("M4 8.5h3.2l1.3-2h6.9l1.3 2H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Zm8 8.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"),
    defaultProps: {
      name: "Camera", x: 0, y: 0, width: 390, height: 844,
      followEnabled: true, followTarget: "", smoothing: 0.12,
      boundsEnabled: true, minX: 0, minY: 0, maxX: 2000, maxY: 1200,
      shakeDuration: 0.25, shakeStrength: 8,
      pixelSnap: false,
    },
    defaultStyles: {},
    propFields: [
      f.text("name", "Name"),
      f.number("x", "X", 0, 4096),
      f.number("y", "Y", 0, 4096),
      f.number("width", "Viewport width", 80, 4096),
      f.number("height", "Viewport height", 80, 4096),
      f.boolean("followEnabled", "Follow target"),
      { key: "followTarget", label: "Target entity", type: "entity" },
      f.number("smoothing", "Smoothing (0–0.95)", 0, 0.95, true),
      f.boolean("boundsEnabled", "Clamp to world bounds"),
      f.number("minX", "Bounds min X", -8192, 8192),
      f.number("minY", "Bounds min Y", -8192, 8192),
      f.number("maxX", "Bounds max X", -8192, 8192),
      f.number("maxY", "Bounds max Y", -8192, 8192),
      f.number("shakeDuration", "Shake duration (s)", 0.05, 5, true),
      f.number("shakeStrength", "Shake strength (px)", 0, 64),
      // TASK 62 §23: pixel-safe camera — deterministic whole-pixel rendering.
      f.boolean("pixelSnap", "Pixel snap"),
    ],
    styleFields: [],
  },
  {
    // SYSTEM 5: the point light is stage-selectable configuration — position
    // from the transform, no rotation/second transform. The runtime composites
    // its illumination over the world; the design canvas draws a gizmo.
    type: "light", label: "Light", category: "game", container: false,
    description: "Point light source with color, intensity, and radius for 2D scenes.",
    glyph: glyph("M12 2a7 7 0 0 1 4 12.7c-.8.6-1 1.6-1 2.3v1h-6v-1c0-.7-.2-1.7-1-2.3A7 7 0 0 1 12 2ZM10 20h4v1a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-1Z"),
    defaultProps: {
      name: "Light", x: 150, y: 300, width: 48, height: 48,
      enabled: true, color: "#ffd9a0", intensity: 1, radius: 140,
      visible: true,
    },
    defaultStyles: {},
    propFields: [
      f.text("name", "Name"),
      f.number("x", "X", 0, 4096),
      f.number("y", "Y", 0, 4096),
      f.boolean("enabled", "Enabled"),
      f.color("color", "Light color", "#ffd9a0"),
      f.number("intensity", "Intensity (0–5)", 0, 5, true),
      f.number("radius", "Radius", 8, 2000),
    ],
    styleFields: [],
  },
  {
    // SYSTEM 18: the particle emitter is configuration — position from the
    // transform, simulated by the bounded runtime particle system.
    type: "emitter", label: "Particle Emitter", category: "game", container: false,
    description: "Emit particles with configurable rate, lifetime, and physics.",
    glyph: glyph("M12 3v4M5.6 5.6l2.8 2.8M18.4 5.6l-2.8 2.8M4 13h4M16 13h4M12 10a2 2 0 0 1 2 2v6h-4v-6a2 2 0 0 1 2-2ZM9 21h6"),
    defaultProps: {
      name: "Particles", x: 150, y: 420, width: 48, height: 48,
      enabled: true, emissionRate: 20, lifetime: 1, speed: 80, direction: 0, spread: 30,
      startSize: 8, endSize: 2, startOpacity: 1, endOpacity: 0, gravity: 0,
      color: "#ffd9a0", maxParticles: 120, loop: true, burstCount: 0, texture: "",
      visible: true,
    },
    defaultStyles: {},
    propFields: [
      f.text("name", "Name"),
      f.number("x", "X", 0, 4096),
      f.number("y", "Y", 0, 4096),
      f.boolean("enabled", "Enabled"),
      f.number("emissionRate", "Emission rate (0–500/s)", 0, 500),
      f.number("lifetime", "Lifetime (0.05–30s)", 0.05, 30, true),
      f.number("speed", "Speed (0–2000)", 0, 2000),
      f.number("direction", "Direction ° (0 = up)", -360, 360),
      f.number("spread", "Spread °", 0, 360),
      f.number("startSize", "Start size", 0, 500),
      f.number("endSize", "End size", 0, 500),
      f.number("startOpacity", "Start opacity", 0, 1, true),
      f.number("endOpacity", "End opacity", 0, 1, true),
      f.number("gravity", "Gravity (−2000–2000)", -2000, 2000),
      f.color("color", "Particle color", "#ffd9a0"),
      f.number("maxParticles", "Max particles (1–1000)", 1, 1000),
      f.boolean("loop", "Continuous (loop)"),
      f.number("burstCount", "Burst count", 0, 1000),
      f.text("texture", "Texture (asset:<id> or URL)"),
    ],
    styleFields: [],
},
  {
    // TASK 51: 3D foundation — primitives with canonical scalar transforms
    // (px/py/pz, rx/ry/rz degrees, sx/sy/sz). Rendered by the 3D viewport in
    // 3D projects; invisible to the 2D pipeline. The `color` prop IS the
    // canonical material baseColor (TASK 55) — roughness/metalness are not
    // implemented by the flat-fill rasterizer and are never shown as UI.
    type: "cube3d", label: "Cube", category: "3d", container: false,
    description: "3D cube primitive with transform and material color.",
    glyph: glyph("M4 8l8-4 8 4v8l-8 4-8-4V8Zm8 12V12m8-4-8 4m-8-4 8 4"),
    defaultProps: {
      name: "Cube", px: 0, py: 0.5, pz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1,
      color: "#58c7f0", visible: true,
    },
    defaultStyles: {},
    propFields: [...transform3dFields(), f.boolean("visible", "Visible")],
    styleFields: [],
  },
  {
    type: "sphere3d", label: "Sphere", category: "3d", container: false,
    description: "3D sphere primitive with transform and material color.",
    glyph: glyph("M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 2.5a5.5 5.5 0 0 0 0 11 5.5 5.5 0 0 0 0-11Z"),
    defaultProps: {
      name: "Sphere", px: 2, py: 0.5, pz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1,
      color: "#46e3b4", visible: true,
    },
    defaultStyles: {},
    propFields: [...transform3dFields(), f.boolean("visible", "Visible")],
    styleFields: [],
  },
  {
    type: "plane3d", label: "Plane", category: "3d", container: false,
    description: "3D plane primitive for floors and walls.",
    glyph: glyph("M3 17l9-10 9 10H3Z"),
    defaultProps: {
      name: "Plane", px: 0, py: -0.5, pz: 0, rx: 0, ry: 0, rz: 0, sx: 8, sy: 1, sz: 8,
      color: "#2a3348", visible: true,
    },
    defaultStyles: {},
    propFields: [...transform3dFields(), f.boolean("visible", "Visible")],
    styleFields: [],
  },
  {
    type: "camera3d", label: "Camera", category: "3d", container: false,
    description: "3D camera with FOV, near/far planes, and active toggle.",
    glyph: glyph("M4 8.5h3.2l1.3-2h6.9l1.3 2H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Zm8 8.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"),
    defaultProps: {
      name: "Camera", px: 0, py: 2, pz: 5, rx: -20, ry: 0, rz: 0,
      fov: 60, near: 0.1, far: 2000, active: true, visible: true,
    },
    defaultStyles: {},
    propFields: [
      f.text("name", "Name"),
      f.number("px", "Position X", -1000, 1000, true),
      f.number("py", "Position Y", -1000, 1000, true),
      f.number("pz", "Position Z", -1000, 1000, true),
      f.number("rx", "Rotation X (pitch)", -89, 89, true),
      f.number("ry", "Rotation Y (yaw)", -180, 180),
      f.number("fov", "Field of view (20–120)", 20, 120),
      f.number("near", "Near clip", 0.01, 100, true),
      f.number("far", "Far clip", 10, 100000),
      f.boolean("active", "Active camera"),
    ],
    styleFields: [],
  },
  {
    // TASK 55: the 3D light — configuration, not an object. Uses the SAME
    // transform system (position; rotation = emission direction for
    // directional) and participates in the Task 53 hierarchy. Explicitly
    // non-physics: no collider, no body, never a physics participant.
    type: "light3d", label: "Light", category: "3d", container: false,
    description: "3D light source (point or directional) with color, intensity, and radius.",
    glyph: glyph("M12 3v2m0 14v2M4.2 5.6l1.4 1.4m12.8-1.4-1.4 1.4M3 12h2m14 0h2M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm0 11v2"),
    defaultProps: {
      name: "Light", px: 2, py: 3, pz: 2, rx: -45, ry: 0, rz: 0,
      type: "point", enabled: true, color: "#ffd9a0", intensity: 1, radius: 12, visible: true,
    },
    defaultStyles: {},
    propFields: [
      f.text("name", "Name"),
      f.number("px", "Position X", -1000, 1000, true),
      f.number("py", "Position Y", -1000, 1000, true),
      f.number("pz", "Position Z", -1000, 1000, true),
      f.number("rx", "Rotation X (°)", -360, 360),
      f.number("ry", "Rotation Y (°)", -360, 360),
      f.number("rz", "Rotation Z (°)", -360, 360),
      f.select("type", "Type", [["point", "Point"], ["directional", "Directional"]]),
      f.boolean("enabled", "Enabled"),
      f.color("color", "Light color", "#ffd9a0"),
      f.number("intensity", "Intensity (0–5)", 0, 5, true),
      f.number("radius", "Radius (0.1–1000)", 0.1, 1000, true),
    ],
    styleFields: [],
  },
  {
    type: "model3d", label: "Model", category: "3d", container: false,
    description: "Loadable 3D model (.glb) with transform, material color, and animation support.",
    glyph: glyph("M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 18a5 5 0 0 0-10 0M12 2a7 7 0 0 1 7 7c0 2.8-1.7 5.2-4 6-2.3-.8-4-3.2-4-6a7 7 0 0 1 7-7Z"),
    defaultProps: {
      name: "Model", px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1,
      color: "#58c7f0", visible: true,
      src: "",
      animations3d: "",
      animation3d: "",
      animator3d: "",
    },
    defaultStyles: {},
    propFields: [...transform3dFields(), f.boolean("visible", "Visible"), f.text("src", "Model (asset:<id> or .glb URL)"), f.text("animations3d", "Animations (id~name~track~speed~loop;…)"), f.text("animation3d", "Active animation id"), f.text("animator3d", "State machine (D:default;S:id~name~clip~speed;P:name~type~initial;T:from~to~order~exitTime~conds;…)")],
    styleFields: [],
  },

  // Batch 1 — UI, Layout, Dynamic Components, Utilities (batch1-defs.tsx).
  ...BATCH1_COMPONENT_DEFS,
  // Batch 2 — Media, Drawing and Animation (batch2-defs.tsx).
  ...BATCH2_COMPONENT_DEFS,
);

/** Kodular-compatible App palette: catalog-only components. They exist in the
 * ONE registry so palette, search and lookups agree, but they are all in the
 * honest "designed" state (no runtime behaviour is claimed). */
const existingCatalogTypes = new Set(COMPONENT_DEFS.map((def) => def.type));
for (const designed of kodularDesignedDefs()) {
  if (existingCatalogTypes.has(designed.type)) continue;
  COMPONENT_DEFS.push({
    type: designed.type,
    label: designed.label,
    category: designed.category as ComponentCategory,
    description: designed.description,
    container: false,
    glyph: designed.glyph,
    defaultProps: {},
    defaultStyles: {},
    propFields: [],
    styleFields: [],
    designed: designed.designed,
  });
}

/** Component types that behave as scene entities (TASK 08). The camera is a
 * scene entity (it lives on the stage and is selectable) but never collides
 * or fires touch events — the runtime skips it in every physics pass. The
 * light (SYSTEM 5) and the 3D light (TASK 55) follow the same pattern:
 * stage-selectable configuration, not physical objects. */
export const ENTITY_TYPES: ReadonlySet<string> = new Set([
  "player", "platform", "coin", "enemy", "trigger", "sprite", "tilemap", "camera", "light", "emitter",
  "cube3d", "sphere3d", "plane3d", "camera3d", "light3d", "model3d",
]);

/**
 * Translated block label (TASK 10): the ID dictionary carries templates with
 * the same {placeholder} tokens; untranslated types fall back to the English
 * def.label. `t` comes from useI18n; the key-miss detection relies on t()
 * returning the key itself for unknown entries.
 */
export function translatedBlockLabel(
  def: { type: string; label: string },
  t: (key: string) => string,
): string {
  const translated = t(`block.${def.type}`);
  return translated === `block.${def.type}` ? def.label : translated;
}

/** Translated event label; falls back to the English EVENT_LABELS entry. */
export function translatedEventLabel(event: string, t: (key: string) => string): string {
  const translated = t(`block.event.${event}`);
  return translated === `block.event.${event}` ? EVENT_LABELS[event] ?? event : translated;
}

/** Translated category label. */
export function translatedCategoryLabel(category: string, t: (key: string) => string): string {
  const translated = t(`block.category.${category}`);
  return translated === `block.category.${category}` ? (CATEGORY_LABELS as Record<string, string>)[category] ?? category : translated;
}

/** Translated component label; falls back to the English def.label. */
export function translatedComponentLabel(def: { type: string; label: string }, t: (key: string) => string): string {
  const translated = t(`component.${def.type}`);
  return translated === `component.${def.type}` ? def.label : translated;
}

/** Translated component description; falls back to the English def.description. */
export function translatedComponentDescription(
  def: { type: string; description?: string },
  t: (key: string) => string,
): string {
  const translated = t(`component.desc.${def.type}`);
  return translated === `component.desc.${def.type}` ? def.description ?? "" : translated;
}

/** Label for any event name, including dynamic scene touch events. */
export function eventLabel(event: string): string {
  if (event.startsWith("action-pressed-")) return "When action pressed"; // action name resolved by the UI
  if (event.startsWith("touches-exit-")) return "Stops touching";
  if (event.startsWith("touching-")) return "While touching";
  if (event.startsWith("touches-")) return "Touches"; // target resolved by the UI
  return EVENT_LABELS[event] ?? event;
}

/** Category display order and labels. */
export const CATEGORY_ORDER: { id: ComponentCategory; label: string }[] = [
  { id: "game", label: "Game Entities" },
  { id: "3d", label: "3D Objects" },
  { id: "ui", label: "User Interface" },
  { id: "layout", label: "Layout" },
  { id: "storage", label: "Storage & Database" },
  { id: "connectivity", label: "Connectivity" },
  { id: "sensors", label: "Sensors" },
  { id: "media", label: "Media & Animation" },
];

const defsByType = new Map(COMPONENT_DEFS.map((def) => [def.type, def]));

/** Look up a component definition; unknown types render a fallback box. */
export function getDef(type: string): ComponentDef | undefined {
  return defsByType.get(type);
}

/** Style/prop keys the renderer understands (anything else is preserved). */
export const KNOWN_STYLE_KEYS = new Set(
  COMPONENT_DEFS.flatMap((def) => def.styleFields.map((field) => field.key)),
);
