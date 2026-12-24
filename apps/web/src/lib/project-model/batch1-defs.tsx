import type { ComponentType, SVGProps } from "react";
import type { ComponentDef, FieldDef } from "./registry";

/**
 * Batch 1 component definitions (UI, Layout, Dynamic Components, Utilities).
 * Kept in a separate module so registry.tsx stays the single assembly point.
 * Every component here is implemented in all three renderers: designer
 * (renderer.tsx), runtime preview/published (runtime-node.tsx) and the
 * Android/WebView standalone export (export.go).
 */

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

const box: FieldDef[] = [
  f.color("background", "Background", "#ffffff"),
  f.number("padding", "Padding", 0, 96),
  f.number("radius", "Corner radius", 0, 48),
  f.number("borderWidth", "Border width", 0, 12),
  f.color("borderColor", "Border color", "#d5d9e2"),
];
const flex: FieldDef[] = [
  f.number("gap", "Gap between children", 0, 96),
  f.select("align", "Align children", [["stretch", "Stretch"], ["start", "Start"], ["center", "Center"], ["end", "End"]]),
  f.select("justify", "Distribute", [["start", "Start"], ["center", "Center"], ["end", "End"], ["between", "Space between"]]),
];
const typography: FieldDef[] = [
  f.color("color", "Text color", "#0b0e16"),
  f.number("fontSize", "Font size", 8, 96),
];
const fieldStyle: FieldDef[] = [
  f.color("background", "Background", "#ffffff"),
  f.color("color", "Text color", "#0b0e16"),
  f.color("borderColor", "Border color", "#c9cede"),
  f.number("borderWidth", "Border width", 0, 12),
  f.number("radius", "Corner radius", 0, 24),
  f.number("padding", "Padding", 4, 32),
  f.number("fontSize", "Font size", 8, 48),
];

function glyph(path: string) {
  const Glyph = (props: SVGProps<SVGSVGElement> & { size?: number }) => (
    <svg width={props.size ?? 16} height={props.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={path} />
    </svg>
  );
  Glyph.displayName = "Batch1Glyph";
  return Glyph as ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;
}

const G = {
  ui: glyph("M5 5h14v14H5zM8 9h8M8 13h5"),
  layout: glyph("M4 5h16v14H4zM4 10h16M10 10v9"),
  dynamic: glyph("M5 5h6v6H5zM13 5h6v6h-6zM5 13h6v6H5zM13 13h6v6h-6z"),
  util: glyph("M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17v2h2l5.2-5.2a4 4 0 0 0 5.3-5.3l-2.3 2.3-2-2 2.3-2.3Z"),
};

const uiStyle = (accent = "#5743d9"): FieldDef[] => [
  f.color("color", "Accent color", accent),
  f.color("background", "Background", "#ffffff"),
  f.number("fontSize", "Font size", 8, 48),
  f.number("radius", "Corner radius", 0, 32),
];

export const BATCH1_COMPONENT_DEFS: ComponentDef[] = [
  // ---------------- User Interface ----------------
  {
    type: "circular-progress", label: "Circular Progress", category: "ui", container: false,
    description: "Circular progress indicator driven by a 0–100 value.",
    glyph: G.ui, defaultProps: { value: 65, label: "" },
    defaultStyles: { color: "#5743d9", background: "#e9ebf2", width: 88, height: 88 },
    propFields: [f.number("value", "Progress (0–100)", 0, 100), f.text("label", "Label", "Optional label")],
    styleFields: [f.color("color", "Accent color", "#5743d9"), f.color("background", "Track color", "#e9ebf2"), f.number("width", "Width", 40, 240), f.number("height", "Height", 40, 240)],
  },
  {
    type: "custom-progress", label: "Custom Progress", category: "ui", container: false,
    description: "Labelled progress bar with the value shown as a percentage.",
    glyph: G.ui, defaultProps: { value: 60, label: "Uploading" },
    defaultStyles: { color: "#5743d9", background: "#e9ebf2", height: 10, radius: 8 },
    propFields: [f.number("value", "Progress (0–100)", 0, 100), f.text("label", "Label", "What is progressing?")],
    styleFields: [f.color("color", "Bar color", "#5743d9"), f.color("background", "Track color", "#e9ebf2"), f.number("height", "Height", 4, 32), f.number("radius", "Corner radius", 0, 24)],
  },
  {
    type: "date-picker", label: "Date Picker", category: "ui", container: false,
    description: "Native date field; changing it updates value and fires change.",
    glyph: G.ui, defaultProps: { value: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#c9cede", borderWidth: 1, radius: 10, padding: 10, fontSize: 14 },
    propFields: [f.text("value", "Date (YYYY-MM-DD)", "2026-01-31")],
    styleFields: fieldStyle,
  },
  {
    type: "floating-action-button", label: "Floating Action Button", category: "ui", container: false,
    description: "Round primary action button; fires click.",
    glyph: G.ui, defaultProps: { label: "+" },
    defaultStyles: { background: "#5743d9", color: "#ffffff", fontSize: 22, radius: 28, width: 56, height: 56, padding: 0 },
    propFields: [f.text("label", "Icon or label", "+")],
    styleFields: [f.color("background", "Background", "#5743d9"), f.color("color", "Text color", "#ffffff"), f.number("fontSize", "Font size", 10, 48), f.number("width", "Width", 32, 120), f.number("height", "Height", 32, 120), f.number("radius", "Corner radius", 0, 60)],
  },
  {
    type: "linear-progressbar", label: "Linear Progressbar", category: "ui", container: false,
    description: "Horizontal progress bar driven by a 0–100 value.",
    glyph: G.ui, defaultProps: { value: 50 },
    defaultStyles: { color: "#5743d9", background: "#e9ebf2", height: 8, radius: 6 },
    propFields: [f.number("value", "Progress (0–100)", 0, 100)],
    styleFields: [f.color("color", "Bar color", "#5743d9"), f.color("background", "Track color", "#e9ebf2"), f.number("height", "Height", 4, 32), f.number("radius", "Corner radius", 0, 24)],
  },
  {
    type: "list-picker", label: "List Picker", category: "ui", container: false,
    description: "Pick one item from a list; fires change with the selected value.",
    glyph: G.ui, defaultProps: { items: "Option A\nOption B\nOption C", selection: "", placeholder: "Select an option" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#c9cede", borderWidth: 1, radius: 10, padding: 10, fontSize: 14 },
    propFields: [f.textarea("items", "Items (one per line)", "Option A\nOption B"), f.text("selection", "Selected item"), f.text("placeholder", "Placeholder", "Select an option")],
    styleFields: fieldStyle,
  },
  {
    type: "radio-button", label: "Radio Button", category: "ui", container: false,
    description: "Single radio option; fires change when selected.",
    glyph: G.ui, defaultProps: { label: "Option", checked: false, group: "default" },
    defaultStyles: { color: "#0b0e16", fontSize: 15 },
    propFields: [f.text("label", "Label", "Option label"), f.boolean("checked", "Selected"), f.text("group", "Group name", "default")],
    styleFields: typography,
  },
  {
    type: "rating-bar", label: "Rating Bar", category: "ui", container: false,
    description: "Star rating; tapping a star updates value and fires change.",
    glyph: G.ui, defaultProps: { value: 3, max: 5 },
    defaultStyles: { color: "#f2b01e", fontSize: 24 },
    propFields: [f.number("value", "Rating", 0, 10), f.number("max", "Number of stars", 1, 10)],
    styleFields: [f.color("color", "Star color", "#f2b01e"), f.number("fontSize", "Star size", 12, 64)],
  },
  {
    type: "slider", label: "Slider", category: "ui", container: false,
    description: "Range slider; moving it updates value and fires change.",
    glyph: G.ui, defaultProps: { value: 50, min: 0, max: 100, step: 1 },
    defaultStyles: { color: "#5743d9", background: "#e9ebf2" },
    propFields: [f.number("value", "Value", -1000, 1000, true), f.number("min", "Minimum", -1000, 1000, true), f.number("max", "Maximum", -1000, 1000, true), f.number("step", "Step", 0.01, 100, true)],
    styleFields: [f.color("color", "Accent color", "#5743d9"), f.color("background", "Track color", "#e9ebf2")],
  },
  {
    type: "snackbar", label: "Snackbar", category: "ui", container: false,
    description: "Message bar shown when visible is true; the action button fires click.",
    glyph: G.ui, defaultProps: { message: "Saved", actionLabel: "OK", visible: false },
    defaultStyles: { background: "#1f2430", color: "#ffffff", fontSize: 13, radius: 10 },
    propFields: [f.text("message", "Message", "Saved"), f.text("actionLabel", "Action label", "OK"), f.boolean("visible", "Visible")],
    styleFields: [f.color("background", "Background", "#1f2430"), f.color("color", "Text color", "#ffffff"), f.number("fontSize", "Font size", 8, 32), f.number("radius", "Corner radius", 0, 24)],
  },
  {
    type: "spotlight", label: "Spotlight", category: "ui", container: false,
    description: "One-time callout card with a close button; close fires close.",
    glyph: G.ui, defaultProps: { title: "Welcome", description: "Highlight a new feature here.", visible: true },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", radius: 12, borderWidth: 1, borderColor: "#d5d9e2", padding: 12 },
    propFields: [f.text("title", "Title", "Welcome"), f.textarea("description", "Description", "Say what is new"), f.boolean("visible", "Visible")],
    styleFields: [f.color("background", "Background", "#ffffff"), f.color("color", "Text color", "#0b0e16"), f.number("radius", "Corner radius", 0, 32), f.number("padding", "Padding", 4, 48)],
  },
  {
    type: "state-progress-bar", label: "State Progress Bar", category: "ui", container: false,
    description: "Step indicator; current is the 1-based active step.",
    glyph: G.ui, defaultProps: { steps: "Start\nDetails\nDone", current: 2, label: "" },
    defaultStyles: { color: "#5743d9", background: "#e9ebf2", fontSize: 13 },
    propFields: [f.textarea("steps", "Steps (one per line)", "Start\nDetails\nDone"), f.number("current", "Current step (1-based)", 1, 50), f.text("label", "Label", "Optional")],
    styleFields: [f.color("color", "Active color", "#5743d9"), f.color("background", "Inactive color", "#e9ebf2"), f.number("fontSize", "Font size", 8, 32)],
  },
  {
    type: "spinner", label: "Spinner", category: "ui", container: false,
    description: "Dropdown selector; picking an item updates selection and fires change.",
    glyph: G.ui, defaultProps: { items: "Option A\nOption B\nOption C", selection: "", placeholder: "Choose…" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#c9cede", borderWidth: 1, radius: 10, padding: 10, fontSize: 14 },
    propFields: [f.textarea("items", "Items (one per line)", "Option A\nOption B"), f.text("selection", "Selected item"), f.text("placeholder", "Placeholder", "Choose…")],
    styleFields: fieldStyle,
  },
  {
    type: "time-picker", label: "Time Picker", category: "ui", container: false,
    description: "Native time field; changing it updates value and fires change.",
    glyph: G.ui, defaultProps: { value: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#c9cede", borderWidth: 1, radius: 10, padding: 10, fontSize: 14 },
    propFields: [f.text("value", "Time (HH:MM)", "09:30")],
    styleFields: fieldStyle,
  },

  // ---------------- Layout ----------------
  {
    type: "grid-view", label: "Grid View", category: "layout", container: true,
    description: "Container that arranges children in a configurable grid.",
    glyph: G.layout, defaultProps: { columns: 2 },
    defaultStyles: { background: "#ffffff", padding: 12, gap: 8, radius: 12 },
    propFields: [f.number("columns", "Columns", 1, 8)],
    styleFields: [...box, ...flex],
  },
  {
    type: "swipe-refresh-layout", label: "Swipe Refresh Layout", category: "layout", container: true,
    description: "Scrollable container with a refresh header; the refresh button fires refresh.",
    glyph: G.layout, defaultProps: { label: "Pull to refresh" },
    defaultStyles: { background: "#ffffff", padding: 12, gap: 8, radius: 12 },
    propFields: [f.text("label", "Refresh label", "Pull to refresh")],
    styleFields: [...box, ...flex],
  },
  {
    type: "list-view-image-text", label: "List View Image and Text", category: "layout", container: false,
    description: "List rows with an avatar and two lines: 'Title | Subtitle'; fires itemClick.",
    glyph: G.layout, defaultProps: { items: "First item | Supporting text\nSecond item | Supporting text", selection: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 10, fontSize: 14 },
    propFields: [f.textarea("items", "Items (Title | Subtitle per line)", "Title | Subtitle"), f.text("selection", "Selected item")],
    styleFields: [f.color("background", "Background", "#ffffff"), f.color("color", "Text color", "#0b0e16"), f.color("borderColor", "Border color", "#e3e6ee"), f.number("radius", "Corner radius", 0, 24), f.number("fontSize", "Font size", 8, 32)],
  },
  {
    type: "bottom-navigation", label: "Bottom Navigation", category: "layout", container: false,
    description: "Bottom tab bar from a list of items; tapping a tab fires itemClick.",
    glyph: G.layout, defaultProps: { items: "Home\nSearch\nProfile", selection: "Home" },
    defaultStyles: { background: "#ffffff", color: "#5743d9", fontSize: 12 },
    propFields: [f.textarea("items", "Items (one per line)", "Home\nSearch\nProfile"), f.text("selection", "Selected item", "Home")],
    styleFields: [f.color("background", "Background", "#ffffff"), f.color("color", "Accent color", "#5743d9"), f.number("fontSize", "Font size", 8, 28)],
  },
  {
    type: "slide-menu-layout", label: "Slide Menu Layout", category: "layout", container: true,
    description: "Container with a menu row; tapping a menu item fires itemClick.",
    glyph: G.layout, defaultProps: { title: "Menu", items: "Home\nSettings\nAbout", selection: "" },
    defaultStyles: { background: "#ffffff", padding: 12, gap: 8, radius: 12 },
    propFields: [f.text("title", "Menu title", "Menu"), f.textarea("items", "Menu items (one per line)", "Home\nSettings"), f.text("selection", "Selected item")],
    styleFields: [...box, ...flex],
  },
  {
    type: "tab-layout", label: "Tab Layout", category: "layout", container: true,
    description: "Tabbed container; switching a tab updates active and fires tabChange.",
    glyph: G.layout, defaultProps: { tabs: "Tab 1\nTab 2", active: "Tab 1" },
    defaultStyles: { background: "#ffffff", color: "#5743d9", padding: 12, gap: 8, radius: 12 },
    propFields: [f.textarea("tabs", "Tabs (one per line)", "Tab 1\nTab 2"), f.text("active", "Active tab", "Tab 1")],
    styleFields: [...box, ...flex, f.color("color", "Accent color", "#5743d9")],
  },
  {
    type: "view-pager", label: "View Pager", category: "layout", container: true,
    description: "Shows one child page at a time with prev/next controls; fires pageChange.",
    glyph: G.layout, defaultProps: { index: 0 },
    defaultStyles: { background: "#ffffff", padding: 12, gap: 8, radius: 12 },
    propFields: [f.number("index", "Page index (0-based)", 0, 50)],
    styleFields: [...box, ...flex],
  },
  {
    type: "view-flipper", label: "View Flipper", category: "layout", container: true,
    description: "Flips between children with next/previous controls; fires pageChange.",
    glyph: G.layout, defaultProps: { index: 0 },
    defaultStyles: { background: "#ffffff", padding: 12, gap: 8, radius: 12 },
    propFields: [f.number("index", "Visible child index (0-based)", 0, 50)],
    styleFields: [...box, ...flex],
  },
  {
    type: "bottom-sheet", label: "Bottom Sheet", category: "layout", container: true,
    description: "Collapsible panel with a header; toggling it updates expanded and fires toggle.",
    glyph: G.layout, defaultProps: { title: "More options", expanded: true },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", padding: 12, gap: 8, radius: 16 },
    propFields: [f.text("title", "Sheet title", "More options"), f.boolean("expanded", "Expanded")],
    styleFields: [...box, ...flex],
  },
  {
    type: "chat-view", label: "Chat View", category: "layout", container: false,
    description: "Message bubbles from 'Name: message' lines; tapping one fires itemClick.",
    glyph: G.layout, defaultProps: { title: "Chat", messages: "Ayu: Hello!\nYou: Hi there" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", radius: 12, padding: 12, fontSize: 14 },
    propFields: [f.text("title", "Title", "Chat"), f.textarea("messages", "Messages (Name: text per line)", "Ayu: Hello!")],
    styleFields: [f.color("background", "Background", "#ffffff"), f.color("color", "Text color", "#0b0e16"), f.number("radius", "Corner radius", 0, 24), f.number("padding", "Padding", 4, 32), f.number("fontSize", "Font size", 8, 32)],
  },
  {
    type: "gallery-viewer", label: "Gallery Viewer", category: "layout", container: false,
    description: "Thumbnail gallery from image URLs; tapping one fires itemClick.",
    glyph: G.layout, defaultProps: { images: "", selection: "" },
    defaultStyles: { background: "#f4f5f8", radius: 12, padding: 8 },
    propFields: [f.textarea("images", "Image URLs (one per line)", "https://…"), f.text("selection", "Selected image URL")],
    styleFields: [f.color("background", "Background", "#f4f5f8"), f.number("radius", "Corner radius", 0, 24), f.number("padding", "Padding", 0, 32)],
  },
  {
    type: "surface-view", label: "Surface View", category: "layout", container: false,
    description: "Touch surface; pointer presses update touchX/touchY and fire touch.",
    glyph: G.layout, defaultProps: { background: "#f4f5f8", touchX: 0, touchY: 0 },
    defaultStyles: { background: "#f4f5f8", height: 160, radius: 12 },
    propFields: [f.text("background", "Background color", "#f4f5f8")],
    styleFields: [f.color("background", "Background", "#f4f5f8"), f.number("height", "Height", 60, 800), f.number("radius", "Corner radius", 0, 32)],
  },
  {
    type: "web-viewer", label: "Web Viewer", category: "layout", container: false,
    description: "Embedded sandboxed web page; loading it fires load.",
    glyph: G.layout, defaultProps: { url: "https://example.com", title: "" },
    defaultStyles: { width: "100%", height: 320, radius: 12 },
    propFields: [f.text("url", "Page URL", "https://…"), f.text("title", "Title", "Page title")],
    styleFields: [f.number("width", "Width", 40, 1200), f.number("height", "Height", 80, 1200), f.number("radius", "Corner radius", 0, 32)],
  },

  // ---------------- Dynamic Components ----------------
  {
    type: "dynamic-button", label: "Dynamic Button", category: "dynamic", container: false,
    description: "Button whose label and visibility can be changed at runtime with set/get-property.",
    glyph: G.dynamic, defaultProps: { label: "Dynamic Button", visible: true },
    defaultStyles: { background: "#5743d9", color: "#ffffff", fontSize: 15, fontWeight: "600", padding: 12, radius: 10 },
    propFields: [f.text("label", "Label", "Dynamic Button"), f.boolean("visible", "Visible")],
    styleFields: [f.color("background", "Background", "#5743d9"), f.color("color", "Text color", "#ffffff"), f.number("padding", "Padding", 0, 48), f.number("radius", "Corner radius", 0, 32), f.number("fontSize", "Font size", 8, 48)],
  },
  {
    type: "dynamic-label", label: "Dynamic Label", category: "dynamic", container: false,
    description: "Text label whose text and visibility can change at runtime.",
    glyph: G.dynamic, defaultProps: { text: "Dynamic label", visible: true },
    defaultStyles: { color: "#0b0e16", fontSize: 15 },
    propFields: [f.textarea("text", "Text", "Dynamic label"), f.boolean("visible", "Visible")],
    styleFields: typography,
  },
  {
    type: "dynamic-image", label: "Dynamic Image", category: "dynamic", container: false,
    description: "Image whose source and visibility can change at runtime.",
    glyph: G.dynamic, defaultProps: { src: "", alt: "", visible: true },
    defaultStyles: { width: 200, height: 140, radius: 12, fit: "cover" },
    propFields: [f.text("src", "Image URL", "https://…"), f.text("alt", "Alt text"), f.boolean("visible", "Visible")],
    styleFields: [f.number("width", "Width", 24, 800), f.number("height", "Height", 24, 800), f.number("radius", "Corner radius", 0, 48), f.select("fit", "Fit", [["cover", "Cover"], ["contain", "Contain"]])],
  },
  {
    type: "dynamic-text-box", label: "Dynamic Text Box", category: "dynamic", container: false,
    description: "Text input whose value/placeholder/visibility can change at runtime; fires change and enter.",
    glyph: G.dynamic, defaultProps: { placeholder: "Type here", value: "", visible: true },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#c9cede", borderWidth: 1, radius: 10, padding: 12 },
    propFields: [f.text("placeholder", "Placeholder", "Type here"), f.text("value", "Initial value"), f.boolean("visible", "Visible")],
    styleFields: [f.color("background", "Background", "#ffffff"), f.color("color", "Text color", "#0b0e16"), f.color("borderColor", "Border color", "#c9cede"), f.number("radius", "Corner radius", 0, 24), f.number("padding", "Padding", 4, 32)],
  },
  {
    type: "dynamic-card-view", label: "Dynamic Card View", category: "dynamic", container: true,
    description: "Card container that can be shown or hidden at runtime.",
    glyph: G.dynamic, defaultProps: { visible: true },
    defaultStyles: { background: "#ffffff", padding: 16, radius: 16, borderWidth: 1, borderColor: "#e3e6ee", gap: 8 },
    propFields: [f.boolean("visible", "Visible")],
    styleFields: [...box, ...flex],
  },
  {
    type: "dynamic-space", label: "Dynamic Space", category: "dynamic", container: false,
    description: "Spacer whose height and visibility can change at runtime.",
    glyph: G.dynamic, defaultProps: { visible: true },
    defaultStyles: { height: 16 },
    propFields: [f.boolean("visible", "Visible")],
    styleFields: [f.number("height", "Height", 1, 240)],
  },

  // ---------------- Utilities (web-capable) ----------------
  {
    type: "battery-utilities", label: "Battery Utilities", category: "utilities", container: false,
    description: "Reads the device battery level and charging state (Battery Status API).",
    glyph: G.util, defaultProps: { supported: false, level: 0, charging: false },
    defaultStyles: {}, propFields: [f.number("level", "Battery level (read-only)", 0, 100), f.boolean("charging", "Charging (read-only)")],
    styleFields: [],
  },
  {
    type: "device-utilities", label: "Device Utilities", category: "utilities", container: false,
    description: "Shows platform, language, online state and screen width from the browser.",
    glyph: G.util, defaultProps: { platform: "", language: "", online: true, screenWidth: 0 },
    defaultStyles: {}, propFields: [f.text("platform", "Platform (read-only)"), f.text("language", "Language (read-only)"), f.boolean("online", "Online (read-only)"), f.number("screenWidth", "Screen width (read-only)", 0, 10000)],
    styleFields: [],
  },
  {
    type: "keyguard-manager", label: "Keyguard Manager", category: "utilities", container: false,
    description: "Keeps the screen awake with the Screen Wake Lock API; toggle fires change.",
    glyph: G.util, defaultProps: { active: false, lastError: "" },
    defaultStyles: {}, propFields: [f.boolean("active", "Keep screen on"), f.text("lastError", "Last error (read-only)")],
    styleFields: [],
  },
  {
    type: "color-utilities", label: "Color Utilities", category: "utilities", container: false,
    description: "Computes hex, RGB and relative luminance for a color.",
    glyph: G.util, defaultProps: { color: "#5743d9" },
    defaultStyles: {}, propFields: [f.color("color", "Color", "#5743d9")],
    styleFields: [],
  },
  {
    type: "resource-utilities", label: "Resource Utilities", category: "utilities", container: false,
    description: "Lists the project's stored assets and their count.",
    glyph: G.util, defaultProps: { lastResult: "" },
    defaultStyles: {}, propFields: [f.text("lastResult", "Assets (read-only)")],
    styleFields: [],
  },
  {
    type: "cryptography", label: "Cryptography", category: "utilities", container: false,
    description: "Runs SHA-256, Base64 encode/decode or UUID on the input; Run fires done.",
    glyph: G.util, defaultProps: { input: "hello", algorithm: "SHA-256", lastResult: "", lastError: "" },
    defaultStyles: {}, propFields: [f.text("input", "Input text", "hello"), f.select("algorithm", "Algorithm", [["SHA-256", "SHA-256"], ["Base64 encode", "Base64 encode"], ["Base64 decode", "Base64 decode"], ["UUID", "UUID"]]), f.text("lastResult", "Result (read-only)"), f.text("lastError", "Last error (read-only)")],
    styleFields: [],
  },
  {
    type: "audio-utilities", label: "Audio Utilities", category: "utilities", container: false,
    description: "Plays a short Web Audio tone; Beep fires click.",
    glyph: G.util, defaultProps: { frequency: 440, durationMs: 220, volume: 20 },
    defaultStyles: {}, propFields: [f.number("frequency", "Frequency (Hz)", 40, 8000), f.number("durationMs", "Duration (ms)", 20, 4000), f.number("volume", "Volume (0–100)", 0, 100)],
    styleFields: [],
  },
  {
    type: "image-utilities", label: "Image Utilities", category: "utilities", container: false,
    description: "Loads an image URL and reports its natural width and height; load fires load.",
    glyph: G.util, defaultProps: { src: "", width: 0, height: 0, lastError: "" },
    defaultStyles: {}, propFields: [f.text("src", "Image URL", "https://…"), f.number("width", "Width (read-only)", 0, 100000), f.number("height", "Height (read-only)", 0, 100000), f.text("lastError", "Last error (read-only)")],
    styleFields: [],
  },
  {
    type: "decoration", label: "Decoration", category: "utilities", container: false,
    description: "Decorative box with a solid, dotted or striped pattern and optional label.",
    glyph: G.util, defaultProps: { label: "", pattern: "dots" },
    defaultStyles: { background: "#f4f5f8", color: "#5b6478", height: 72, radius: 12, borderWidth: 1, borderColor: "#e3e6ee" },
    propFields: [f.text("label", "Label", "Optional label"), f.select("pattern", "Pattern", [["solid", "Solid"], ["dots", "Dots"], ["stripes", "Stripes"]])],
    styleFields: [f.color("background", "Background", "#f4f5f8"), f.color("color", "Label color", "#5b6478"), f.number("height", "Height", 16, 400), f.number("radius", "Corner radius", 0, 48), f.number("borderWidth", "Border width", 0, 12), f.color("borderColor", "Border color", "#e3e6ee")],
  },
];
