import type { ComponentType, SVGProps } from "react";
import type { ComponentDef, FieldDef } from "./registry";

const f = {
  text: (key: string, label: string, placeholder?: string): FieldDef => ({ key, label, type: "text", placeholder }),
  textarea: (key: string, label: string, placeholder?: string): FieldDef => ({ key, label, type: "textarea", placeholder }),
  number: (key: string, label: string, min = -999999, max = 999999, decimals = true): FieldDef => ({ key, label, type: "number", min, max, decimals, placeholder: "" }),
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
  Glyph.displayName = "Batch3Glyph";
  return Glyph as ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;
}

const G = {
  map: glyph("M4 5h16v14H4zM9 10a3 3 0 1 0 6 0 3 3 0 0 0-6 0Z"),
  sensor: glyph("M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"),
  link: glyph("M10 13a5 5 0 0 0 7.5 0l3-3a5 5 0 0 0-7-7l-1.5 1.5M14 11a5 5 0 0 0-7.5 0l-3 3a5 5 0 0 0 7 7l1.5-1.5"),
  cloud: glyph("M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.6-1.5A4.5 4.5 0 1 1 17.5 18H7Z"),
};

const cardStyles: FieldDef[] = [
  f.color("background", "Background", "#ffffff"),
  f.color("color", "Text color", "#0b0e16"),
  f.color("borderColor", "Border color", "#e3e6ee"),
  f.number("radius", "Corner radius", 0, 32),
  f.number("padding", "Padding", 4, 32),
];

export const BATCH3_COMPONENT_DEFS: ComponentDef[] = [
  {
    type: "map", label: "Map", category: "maps", container: true,
    description: "Map view centered on latitude/longitude.",
    glyph: G.map, defaultProps: { latitude: 0, longitude: 0, zoom: 12 },
    defaultStyles: { width: 320, height: 220, radius: 12 },
    propFields: [f.number("latitude", "Latitude", -90, 90, true), f.number("longitude", "Longitude", -180, 180, true), f.number("zoom", "Zoom", 1, 19)],
    styleFields: [f.number("width", "Width", 120, 1200), f.number("height", "Height", 120, 1200), f.number("radius", "Corner radius", 0, 48)],
    events: ["load", "click"],
  },
  {
    type: "marker", label: "Marker", category: "maps", container: false,
    description: "Map marker at latitude/longitude.",
    glyph: G.map, defaultProps: { latitude: 0, longitude: 0, title: "Marker" },
    defaultStyles: { color: "#e53935" },
    propFields: [f.number("latitude", "Latitude", -90, 90, true), f.number("longitude", "Longitude", -180, 180, true), f.text("title", "Title")],
    styleFields: [f.color("color", "Marker color", "#e53935")],
    events: ["click"],
  },
  {
    type: "map-circle", label: "Circle", category: "maps", container: false,
    description: "Circle overlay on a map.",
    glyph: G.map, defaultProps: { latitude: 0, longitude: 0, radiusMeters: 100, fillColor: "#5743d9", strokeColor: "#5743d9" },
    defaultStyles: {},
    propFields: [f.number("latitude", "Latitude", -90, 90, true), f.number("longitude", "Longitude", -180, 180, true), f.number("radiusMeters", "Radius (m)", 1, 1000000), f.color("fillColor", "Fill color", "#5743d9"), f.color("strokeColor", "Stroke color", "#5743d9")],
    styleFields: [],
    events: ["click"],
  },
  {
    type: "rectangle", label: "Rectangle", category: "maps", container: false,
    description: "Rectangle overlay on a map.",
    glyph: G.map, defaultProps: { north: 0, south: 0, east: 0, west: 0, fillColor: "#5743d9", strokeColor: "#5743d9" },
    defaultStyles: {},
    propFields: [f.number("north", "North", -90, 90, true), f.number("south", "South", -90, 90, true), f.number("east", "East", -180, 180, true), f.number("west", "West", -180, 180, true), f.color("fillColor", "Fill color", "#5743d9"), f.color("strokeColor", "Stroke color", "#5743d9")],
    styleFields: [],
    events: ["click"],
  },
  {
    type: "polygon", label: "Polygon", category: "maps", container: false,
    description: "Polygon overlay on a map.",
    glyph: G.map, defaultProps: { coordinates: "[]", fillColor: "#5743d9", strokeColor: "#5743d9" },
    defaultStyles: {},
    propFields: [f.textarea("coordinates", "Coordinates JSON", "[[0,0],[0,1],[1,1],[1,0]]"), f.color("fillColor", "Fill color", "#5743d9"), f.color("strokeColor", "Stroke color", "#5743d9")],
    styleFields: [],
    events: ["click"],
  },
  {
    type: "line-string", label: "Line String", category: "maps", container: false,
    description: "Line overlay on a map.",
    glyph: G.map, defaultProps: { coordinates: "[]", strokeColor: "#5743d9", strokeWidth: 3 },
    defaultStyles: {},
    propFields: [f.textarea("coordinates", "Coordinates JSON", "[[0,0],[1,1]]"), f.color("strokeColor", "Stroke color", "#5743d9"), f.number("strokeWidth", "Stroke width", 1, 20)],
    styleFields: [],
    events: ["click"],
  },
  {
    type: "feature-collection", label: "Feature Collection", category: "maps", container: true,
    description: "Groups map overlays.",
    glyph: G.map, defaultProps: { geojson: "{}" },
    defaultStyles: {},
    propFields: [f.textarea("geojson", "GeoJSON", "{}")],
    styleFields: [],
    events: [],
  },
  {
    type: "map-navigation", label: "Navigation", category: "maps", container: false,
    description: "Open directions in the device map app.",
    glyph: G.map, defaultProps: { destination: "", mode: "driving" },
    defaultStyles: {},
    propFields: [f.text("destination", "Destination"), f.select("mode", "Mode", [["driving", "Driving"], ["walking", "Walking"], ["transit", "Transit"]])],
    styleFields: [],
    events: ["click"],
  },
  ...[
    ["barcode-scanner", "Barcode Scanner", "Scans barcodes/QR codes using the device camera.", ["done", "error"]],
    ["biometric-prompt", "Biometric Prompt", "Prompts for biometric authentication.", ["done", "error"]],
    ["gravity-sensor", "Gravity Sensor", "Reports gravity vector when available.", ["change", "error"]],
    ["gyroscope-sensor", "Gyroscope Sensor", "Reports rotation rate when available.", ["change", "error"]],
    ["hygrometer", "Hygrometer", "Reports relative humidity when available.", ["change", "error"]],
    ["light-sensor", "Light Sensor", "Reports ambient light when available.", ["change", "error"]],
    ["magnetic-field-sensor", "Magnetic Field Sensor", "Reports magnetic field when available.", ["change", "error"]],
    ["near-field", "Near Field", "Reads NFC tags when available.", ["done", "error"]],
    ["orientation-sensor", "Orientation Sensor", "Reports device orientation when available.", ["change", "error"]],
    ["pedometer", "Pedometer", "Counts steps when available.", ["change", "error"]],
    ["pressure-sensor", "Pressure Sensor", "Reports atmospheric pressure when available.", ["change", "error"]],
    ["proximity-sensor", "Proximity Sensor", "Reports proximity when available.", ["change", "error"]],
    ["sound-sensor", "Sound Sensor", "Reports microphone sound level when available.", ["change", "error"]],
    ["temperature-sensor", "Temperature Sensor", "Reports temperature when available.", ["change", "error"]],
  ].map(([type, label, description, events]) => ({
    type: type as string,
    label: label as string,
    category: "sensors" as const,
    container: false,
    description: description as string,
    glyph: G.sensor,
    defaultProps: { value: "", status: "idle", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("value", "Value (read-only)"), f.text("status", "Status (read-only)"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
    events: events as string[],
  })),
  {
    type: "activity-starter", label: "Activity Starter", category: "connectivity", container: false,
    description: "Opens a URL or action in the browser.",
    glyph: G.link, defaultProps: { action: "", data: "", mimeType: "", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("action", "Action / URL"), f.text("data", "Data"), f.text("mimeType", "MIME type"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
    events: ["done", "error"],
  },
  {
    type: "arduino", label: "Arduino", category: "connectivity", container: false,
    description: "Communicates with an Arduino over Web Serial when supported.",
    glyph: G.link, defaultProps: { port: "", baudRate: 9600, status: "disconnected", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("port", "Port (read-only)"), f.number("baudRate", "Baud rate", 1, 1000000), f.text("status", "Status (read-only)"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
    events: ["done", "error"],
  },
  {
    type: "bluetooth-admin", label: "Bluetooth Admin", category: "connectivity", container: false,
    description: "Requests a Bluetooth device through the Web Bluetooth API.",
    glyph: G.link, defaultProps: { deviceName: "", status: "idle", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("deviceName", "Device name (read-only)"), f.text("status", "Status (read-only)"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
    events: ["done", "error"],
  },
  {
    type: "download", label: "Download", category: "connectivity", container: false,
    description: "Downloads text or data as a file in the browser.",
    glyph: G.link, defaultProps: { fileName: "download.txt", content: "", mimeType: "text/plain", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("fileName", "File name"), f.textarea("content", "Content"), f.text("mimeType", "MIME type"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
    events: ["done", "error"],
  },
  {
    type: "network", label: "Network", category: "connectivity", container: false,
    description: "Reports online status and connection type when available.",
    glyph: G.link, defaultProps: { online: true, effectiveType: "", downlink: 0, lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.boolean("online", "Online"), f.text("effectiveType", "Effective type (read-only)"), f.number("downlink", "Downlink (Mbps, read-only)", 0, 10000, true), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
    events: ["change"],
  },
  {
    type: "supabase-auth", label: "Supabase Authentication", category: "connectivity", container: false,
    description: "Signs in with Supabase using a project URL and publishable key.",
    glyph: G.cloud, defaultProps: { projectUrl: "", publishableKey: "", email: "", status: "signed-out", lastError: "" },
    defaultStyles: { background: "#ffffff", color: "#0b0e16", borderColor: "#e3e6ee", radius: 12, padding: 12 },
    propFields: [f.text("projectUrl", "Project URL"), f.text("publishableKey", "Publishable key"), f.text("email", "Email"), f.text("status", "Status (read-only)"), f.text("lastError", "Last error (read-only)")],
    styleFields: cardStyles,
    events: ["done", "error"],
  },
];

export const BATCH3_TYPES = BATCH3_COMPONENT_DEFS.map((d) => d.type);
