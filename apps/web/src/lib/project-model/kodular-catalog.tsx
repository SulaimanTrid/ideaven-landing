import type { ComponentType, SVGProps } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Activity, AppWindow, BadgeDollarSign, BarChart3, Battery, Bell, BellRing, Bird, Bluetooth,
  Bot, Box, Calendar, Camera, ChartNoAxesColumn, Circle, CircleDot, CirclePlus, Clock, Cloud,
  Columns3, Component, Compass, Contact, Cpu, Database, Download, Droplet, File,
  FileSpreadsheet, Film, Fingerprint, FolderOpen, Footprints, GalleryHorizontal, GalleryVerticalEnd,
  Gauge, Globe, HardDrive, Image, Images, KeyRound, Layers, LayoutGrid, List, Loader, LoaderCircle,
  Lock, Magnet, Map, MapPin, MapPinned, Megaphone, MessageCircle, MessageSquare, Monitor, MousePointerClick,
  Music, Navigation, Nfc, Package, Palette, PanelBottom, PanelLeft, Pentagon, Phone, Pipette, Play,
  Puzzle, Radio, Receipt, RefreshCw, Route, Rows3, ScanBarcode, Search, Server, Share2, SlidersHorizontal,
  Sparkles, Square, SquareCheck, Star, Sun, Table, Terminal, Thermometer, ToggleRight, Type, Upload,
  Usb, Users, Video, Wallet, Waves, Wifi, Wrench,
} from "lucide-react";

/**
 * Kodular-compatible App palette catalog.
 *
 * One source of truth for the App engine palette: category list, subcategories
 * and component rows in Kodular's order and naming. Every row maps to a
 * registry type: rows that point at an implemented type are live (drag / click
 * adds them to the screen); the rest are catalog-only ("designed") entries and
 * render disabled with an honest reason until their runtime ships.
 *
 * This module imports only lucide icons and registry TYPES (no runtime import
 * from registry.tsx) so registry.tsx can consume it without a cycle.
 */

export type KodularIconKey = LucideIcon;

type GlyphProps = SVGProps<SVGSVGElement> & { size?: number };

function kodularGlyph(Icon: LucideIcon): ComponentType<GlyphProps> {
  const Glyph = (props: GlyphProps) => (
    <Icon size={props.size ?? 16} strokeWidth={1.8} aria-hidden="true" focusable="false" />
  );
  Glyph.displayName = `KodularGlyph(${Icon.displayName ?? "icon"})`;
  return Glyph;
}

export interface KodularItem {
  /** Kodular display name. */
  name: string;
  /** Registry component type (implemented or catalog-only). */
  type: string;
  icon: KodularIconKey;
  /** Extra note shown in the info popup (credentials, deprecation, …). */
  note?: string;
}

export interface KodularGroup {
  /** Subcategory label (Kodular shows Layout / Monetization / LEGO groups). */
  label?: string;
  items: KodularItem[];
}

export interface KodularCategory {
  id: string;
  label: string;
  icon: KodularIconKey;
  groups: KodularGroup[];
}

type Row = [name: string, type: string, icon: KodularIconKey, note?: string];

const group = (label: string | undefined, rows: Row[]): KodularGroup => ({
  label,
  items: rows.map(([name, type, icon, note]) => ({ name, type, icon, note })),
});

const ads = (prefix: string, rows: [string, string][]): Row[] =>
  rows.map(([name, type]) => [`${prefix} ${name}`, type, Megaphone] as Row);

export const KODULAR_CATEGORIES: KodularCategory[] = [
  {
    id: "ui",
    label: "User Interface",
    icon: LayoutGrid,
    groups: [
      group(undefined, [
        ["Button", "button", MousePointerClick],
        ["Checkbox", "checkbox", SquareCheck],
        ["Circular Progress", "circular-progress", LoaderCircle],
        ["Custom Progress", "custom-progress", SlidersHorizontal],
        ["Date Picker", "date-picker", Calendar],
        ["Floating Action Button", "floating-action-button", CirclePlus],
        ["Image", "image", Image],
        ["Label", "text", Type],
        ["Linear Progressbar", "linear-progressbar", ChartNoAxesColumn],
        ["List Picker", "list-picker", List],
        ["Notifier", "notifier", Bell],
        ["Radio Button", "radio-button", CircleDot],
        ["Rating Bar", "rating-bar", Star],
        ["Slider", "slider", SlidersHorizontal],
        ["Snackbar", "snackbar", MessageSquare],
        ["Spinner", "spinner", Loader],
        ["Spotlight", "spotlight", Sparkles],
        ["State Progress Bar", "state-progress-bar", Gauge],
        ["Switch", "switch", ToggleRight],
        ["Text Box", "text-input", Type],
        ["Time Picker", "time-picker", Clock],
      ]),
    ],
  },
  {
    id: "layout",
    label: "Layout",
    icon: Rows3,
    groups: [
      group("General", [
        ["Card View", "card", Square],
        ["Grid View", "grid-view", LayoutGrid],
        ["Horizontal Arrangement", "row", Columns3],
        ["Horizontal Scroll Arrangement", "h-scroll", GalleryHorizontal],
        ["Space", "spacer", Box],
        ["Swipe Refresh Layout", "swipe-refresh-layout", RefreshCw],
        ["Table Arrangement", "table", Table],
        ["Vertical Arrangement", "column", Rows3],
        ["Vertical Scroll Arrangement", "v-scroll", GalleryVerticalEnd],
      ]),
      group("List", [
        ["List View", "listview", List],
        ["List View Image and Text", "list-view-image-text", Images],
      ]),
      group("Navigation", [
        ["Bottom Navigation", "bottom-navigation", PanelBottom],
        ["Slide Menu Layout", "slide-menu-layout", PanelLeft],
        ["Tab Layout", "tab-layout", Columns3],
        ["View Pager", "view-pager", GalleryHorizontal],
      ]),
      group("Views", [
        ["Bottom Sheet", "bottom-sheet", PanelBottom],
        ["Chat View", "chat-view", MessageSquare],
        ["Gallery Viewer", "gallery-viewer", Images],
        ["Surface View", "surface-view", Monitor],
        ["View Flipper", "view-flipper", Layers],
        ["Web Viewer", "web-viewer", Globe],
      ]),
    ],
  },
  {
    id: "media",
    label: "Media",
    icon: Play,
    groups: [
      group(undefined, [
        ["Audio Picker", "audio-picker", Music],
        ["Camcorder", "camcorder", Video],
        ["Camera", "device-camera", Camera],
        ["Image Picker", "image-picker", Image],
        ["Metadata", "metadata", File],
        ["OCR", "ocr", ScanBarcode, "On-device text recognition (ML Kit OCR in the Android export)."],
        ["Player", "mediaplayer", Play],
        ["QR Code", "qr-code", ScanBarcode],
        ["Sound", "sound", Music],
        ["Sound Recorder", "sound-recorder", Radio],
        ["Speech Recognizer", "speech-recognizer", Waves],
        ["Text To Speech", "text-to-speech", MessageSquare],
        ["Video Picker", "video-picker", Film],
        ["Video Player", "video-player", Play],
        ["Yandex Translate", "yandex-translate", Globe, "Server-side Yandex Cloud Translate API; requires server configuration, no key in the project."],
      ]),
    ],
  },
  {
    id: "drawing",
    label: "Drawing and Animation",
    icon: Palette,
    groups: [
      group(undefined, [
        ["Ball", "ball", Circle],
        ["Canvas", "canvas", Image],
        ["Image Editor", "image-editor", Image],
        ["Image Sprite", "image-sprite", Sparkles],
        ["Lottie", "lottie", Sparkles],
      ]),
    ],
  },
  {
    id: "maps",
    label: "Maps",
    icon: Map,
    groups: [
      group(undefined, [
        ["Circle", "map-circle", Circle],
        ["Feature Collection", "feature-collection", Layers],
        ["Line String", "line-string", Route],
        ["Map", "map", Map],
        ["Marker", "marker", MapPin],
        ["Navigation", "map-navigation", Navigation],
        ["Polygon", "polygon", Pentagon],
        ["Rectangle", "rectangle", Square],
      ]),
    ],
  },
  {
    id: "sensors",
    label: "Sensors",
    icon: Compass,
    groups: [
      group(undefined, [
        ["Accelerometer Sensor", "accelerometer-sensor", Activity],
        ["Barcode Scanner", "barcode-scanner", ScanBarcode],
        ["Biometric Prompt", "biometric-prompt", Fingerprint],
        ["Clock", "clock", Clock],
        ["Gravity Sensor", "gravity-sensor", Box],
        ["Gyroscope Sensor", "gyroscope-sensor", Compass],
        ["Hygrometer", "hygrometer", Droplet],
        ["Light Sensor", "light-sensor", Sun],
        ["Location Sensor", "location-sensor", MapPin],
        ["Magnetic Field Sensor", "magnetic-field-sensor", Magnet],
        ["Near Field", "near-field", Nfc],
        ["Orientation Sensor", "orientation-sensor", Compass],
        ["Pedometer", "pedometer", Footprints],
        ["Pressure Sensor", "pressure-sensor", Gauge],
        ["Proximity Sensor", "proximity-sensor", Radio],
        ["Sound Sensor", "sound-sensor", Waves],
        ["Temperature Sensor", "temperature-sensor", Thermometer],
      ]),
    ],
  },
  {
    id: "social",
    label: "Social",
    icon: Users,
    groups: [
      group(undefined, [
        ["Contact Picker", "contact-picker", Contact],
        ["Email Picker", "email-picker", MessageSquare],
        ["OneSignal InApp Messages", "onesignal-inapp-messages", BellRing, "Requires a OneSignal App ID and FCM configuration."],
        ["OneSignal Management", "onesignal-management", BellRing, "Requires a OneSignal App ID and FCM configuration."],
        ["OneSignal Notifications", "onesignal-notifications", BellRing, "Requires a OneSignal App ID and FCM configuration."],
        ["Phone Call", "phone-call", Phone],
        ["Phone Number Picker", "phone-number-picker", Contact],
        ["Sharing", "sharing", Share2],
        ["Texting", "texting", MessageCircle],
        ["Twitter", "twitter", Bird, "Requires X/Twitter API credentials."],
      ]),
    ],
  },
  {
    id: "storage",
    label: "Storage",
    icon: Database,
    groups: [
      group(undefined, [
        ["Cloudinary", "cloudinary", Cloud, "Requires a Cloudinary cloud name and an unsigned upload preset."],
        ["File", "file", File],
        ["SQLite", "sqlite", HardDrive],
        ["Spreadsheet", "spreadsheet", FileSpreadsheet],
        ["Supabase Database", "supabase-database", Database, "Requires a Supabase project URL and publishable key."],
        ["Supabase Storage", "supabase-storage", Cloud, "Requires a Supabase project URL and publishable key."],
        ["Tiny DB", "tinydb", Database],
        ["Tiny Web DB", "tiny-web-db", Server],
      ]),
    ],
  },
  {
    id: "utilities",
    label: "Utilities",
    icon: Wrench,
    groups: [
      group(undefined, [
        ["Animation Utilities", "animation-utilities", Sparkles],
        ["Audio", "audio", Music],
        ["Audio Utilities", "audio-utilities", Music],
        ["Battery Utilities", "battery-utilities", Battery],
        ["Color Utilities", "color-utilities", Palette],
        ["Cryptography", "cryptography", Lock],
        ["Decoration", "decoration", Pipette],
        ["Device Utilities", "device-utilities", Usb],
        ["Image Utilities", "image-utilities", Image],
        ["Keyguard Manager", "keyguard-manager", Lock],
        ["Package Utilities", "package-utilities", Package],
        ["Resource Utilities", "resource-utilities", File],
        ["Screenshot", "screenshot", Image],
        ["Shell", "shell", Terminal],
        ["Wallpaper", "wallpaper", Image],
      ]),
    ],
  },
  {
    id: "dynamic",
    label: "Dynamic Components",
    icon: Component,
    groups: [
      group(undefined, [
        ["Dynamic Button", "dynamic-button", MousePointerClick],
        ["Dynamic Card View", "dynamic-card-view", Square],
        ["Dynamic Image", "dynamic-image", Image],
        ["Dynamic Label", "dynamic-label", Type],
        ["Dynamic Space", "dynamic-space", Box],
        ["Dynamic Text Box", "dynamic-text-box", Type],
      ]),
    ],
  },
  {
    id: "connectivity",
    label: "Connectivity",
    icon: Wifi,
    groups: [
      group(undefined, [
        ["Activity Starter", "activity-starter", AppWindow],
        ["Arduino", "arduino", Cpu],
        ["Bluetooth Admin", "bluetooth-admin", Bluetooth],
        ["Bluetooth Client", "bluetooth-client", Bluetooth],
        ["Bluetooth Server", "bluetooth-server", Bluetooth],
        ["Download", "download", Download],
        ["FTP", "ftp", FolderOpen],
        ["Network", "network", Radio],
        ["Supabase Authentication", "supabase-auth", KeyRound, "Requires a Supabase project URL and publishable key."],
        ["Web", "web", Globe],
        ["Wifi", "wifi", Wifi],
      ]),
    ],
  },
  {
    id: "google",
    label: "Google",
    icon: Search,
    groups: [
      group(undefined, [
        ["Cloud Firestore", "cloud-firestore", Cloud, "Requires a Firebase project and google-services.json."],
        ["Firebase Authentication", "firebase-authentication", KeyRound, "Requires a Firebase project and google-services.json."],
        ["Firebase Cloud Messaging", "firebase-cloud-messaging", BellRing, "Requires a Firebase project and google-services.json."],
        ["Firebase Realtime Database", "firebase-realtime-database", Database, "Requires a Firebase project and google-services.json."],
        ["Firebase Remote Config", "firebase-remote-config", SlidersHorizontal, "Requires a Firebase project and google-services.json."],
        ["Firebase Storage", "firebase-storage", Cloud, "Requires a Firebase project and google-services.json."],
        ["Google Account Picker", "google-account-picker", PanelLeft, "Requires a Google OAuth client ID."],
        ["Google Maps", "google-maps", Map, "Requires a Google Maps API key."],
        ["Google Play Games", "google-play-games", Play, "Requires a Google Play Games project ID."],
        ["Google reCaptcha", "google-recaptcha", Lock, "Requires a reCAPTCHA Enterprise site key."],
        ["InApp Review", "inapp-review", Star, "Requires Google Play Console setup."],
        ["InApp Update", "inapp-update", RefreshCw, "Requires Google Play Console setup."],
        ["Play Integrity", "play-integrity", BadgeDollarSign, "Requires Google Play Console setup."],
        ["Youtube Player", "youtube-player", Play, "Requires a YouTube IFrame API key."],
      ]),
    ],
  },
  {
    id: "monetization",
    label: "Monetization",
    icon: Wallet,
    groups: [
      group("General", [
        ["In App Billing", "in-app-billing", Receipt, "Requires Google Play Console products."],
        ["Pollfish", "pollfish", BarChart3, "Requires a Pollfish API key."],
      ]),
      group(
        "Advertising",
        [
          ["AdColony Interstitial", "adcolony-interstitial", Megaphone, "AdColony SDK is retired — no new integration."],
          ["Amazon Banner", "amazon-banner", Megaphone, "Amazon Mobile Ads is retired — no new integration."],
          ["Amazon Interstitial", "amazon-interstitial", Megaphone, "Amazon Mobile Ads is retired — no new integration."],
          ...ads("AppLovin Max", [
            ["App Open", "applovin-app-open"],
            ["Banner", "applovin-banner"],
            ["Interstitial", "applovin-interstitial"],
            ["MREC", "applovin-mrec"],
            ["Native", "applovin-native"],
            ["Rewarded", "applovin-rewarded"],
          ]),
          ...ads("Facebook", [
            ["Banner", "facebook-banner"],
            ["Interstitial", "facebook-interstitial"],
            ["Rewarded Video", "facebook-rewarded-video"],
          ]),
          ...ads("Google Ad Manager", [
            ["App Open", "gam-app-open"],
            ["Banner", "gam-banner"],
            ["Interstitial", "gam-interstitial"],
            ["Native Ad Layout", "gam-native"],
            ["Rewarded", "gam-rewarded"],
            ["Rewarded Interstitial", "gam-rewarded-interstitial"],
          ]),
          ...ads("Google AdMob", [
            ["App Open", "admob-app-open"],
            ["Banner", "admob-banner"],
            ["Interstitial", "admob-interstitial"],
            ["Native Ad Layout", "admob-native"],
            ["Rewarded", "admob-rewarded"],
            ["Rewarded Interstitial", "admob-rewarded-interstitial"],
          ]),
          ["LeadBolt", "leadbolt", Megaphone, "LeadBolt SDK availability is unverified — not integrated."],
          ...ads("Start.io", [
            ["Banner", "startio-banner"],
            ["Cover Ad", "startio-cover"],
            ["Interstitial", "startio-interstitial"],
            ["MREC Ad", "startio-mrec"],
            ["Native Ad Layout", "startio-native"],
            ["Rewarded Ad", "startio-rewarded"],
          ]),
          ["Tapjoy Offerwall", "tapjoy-offerwall", Megaphone, "Requires a Tapjoy app key."],
          ...ads("Unity", [
            ["Banner Ad", "unity-banner"],
            ["Interstitial Ad", "unity-interstitial"],
            ["Rewarded Ad", "unity-rewarded"],
          ]),
        ].map(([name, type, icon, note]) => [name, type, icon, note] as Row),
      ),
    ],
  },
  {
    id: "lego",
    label: "LEGO MINDSTORMS",
    icon: Bot,
    groups: [
      group("LEGO EV3", [
        ["EV3 Color Sensor", "ev3-color-sensor", Palette],
        ["EV3 Commands", "ev3-commands", Terminal],
        ["EV3 Gyro Sensor", "ev3-gyro-sensor", Compass],
        ["EV3 Motors", "ev3-motors", Bot],
        ["EV3 Sound", "ev3-sound", Music],
        ["EV3 Touch Sensor", "ev3-touch-sensor", CircleDot],
        ["EV3 UI", "ev3-ui", AppWindow],
        ["EV3 Ultrasonic Sensor", "ev3-ultrasonic-sensor", Waves],
      ]),
      group("LEGO NXT", [
        ["NXT Color Sensor", "nxt-color-sensor", Palette],
        ["NXT Direct Commands", "nxt-direct-commands", Terminal],
        ["NXT Drive", "nxt-drive", Bot],
        ["NXT Light Sensor", "nxt-light-sensor", Sun],
        ["NXT Sound Sensor", "nxt-sound-sensor", Waves],
        ["NXT Touch Sensor", "nxt-touch-sensor", CircleDot],
        ["NXT Ultrasonic Sensor", "nxt-ultrasonic-sensor", Radio],
      ]),
    ],
  },
  {
    id: "extension",
    label: "Extension",
    icon: Puzzle,
    groups: [
      group(undefined, [["Import extension", "__import-extension", Upload]]),
    ],
  },
];

/**
 * Registry types that are implemented today and mapped into the catalog.
 * Every other catalog type is a catalog-only ("designed") entry.
 */
const KODULAR_LIVE_TYPES: ReadonlySet<string> = new Set([
  "button", "checkbox", "image", "text", "notifier", "switch", "text-input",
  "row", "column", "card", "spacer", "table", "h-scroll", "v-scroll", "listview",
  "mediaplayer", "sound", "canvas", "text-to-speech", "image-sprite",
  "accelerometer-sensor", "clock", "location-sensor",
  "file", "tinydb", "web", "activity-starter", "bluetooth-client", "bluetooth-server",
  // Batch 1 — UI
  "circular-progress", "custom-progress", "date-picker", "floating-action-button",
  "linear-progressbar", "list-picker", "radio-button", "rating-bar", "slider",
  "snackbar", "spotlight", "spinner", "state-progress-bar", "time-picker",
  // Batch 1 — Layout
  "grid-view", "swipe-refresh-layout", "list-view-image-text", "bottom-navigation",
  "slide-menu-layout", "tab-layout", "view-pager", "view-flipper", "bottom-sheet",
  "chat-view", "gallery-viewer", "surface-view", "web-viewer",
  // Batch 1 — Dynamic Components
  "dynamic-button", "dynamic-label", "dynamic-image", "dynamic-text-box",
  "dynamic-card-view", "dynamic-space",
  // Batch 1 — Utilities (web-capable)
  "battery-utilities", "device-utilities", "keyguard-manager", "color-utilities",
  "resource-utilities", "cryptography", "audio-utilities", "image-utilities", "decoration",
  // Batch 2 — Media
  "audio-picker", "camcorder", "device-camera", "image-picker", "metadata", "ocr", "qr-code",
  "sound-recorder", "speech-recognizer", "video-picker", "video-player", "yandex-translate",
  // Batch 2 — Drawing and Animation (+ Animation Utilities)
  "ball", "image-editor", "image-sprite", "lottie", "animation-utilities",
  // Batch 3 — Maps
  "map", "marker", "map-circle", "rectangle", "polygon", "line-string", "feature-collection", "map-navigation",
  // Batch 3 — Sensors
  "barcode-scanner", "biometric-prompt", "gravity-sensor", "gyroscope-sensor", "hygrometer", "light-sensor",
  "magnetic-field-sensor", "near-field", "orientation-sensor", "pedometer", "pressure-sensor",
  "proximity-sensor", "sound-sensor", "temperature-sensor",
  // Batch 3 — Connectivity
  "activity-starter", "arduino", "bluetooth-admin", "download", "network", "supabase-auth",
]);

const KODULAR_DESIGNED_REASON =
  "Catalog entry only — the editor entry is ready, but this component's runtime is not wired yet. It stays disabled in the palette until its integration ships.";

interface KodularDesignedDef {
  type: string;
  label: string;
  category: string;
  description: string;
  glyph: ComponentType<GlyphProps>;
  designed: string;
}

/** Catalog-only definitions in registry shape (no runtime behaviour claimed). */
export function kodularDesignedDefs(): KodularDesignedDef[] {
  const defs: KodularDesignedDef[] = [];
  for (const category of KODULAR_CATEGORIES) {
    for (const g of category.groups) {
      for (const item of g.items) {
        if (KODULAR_LIVE_TYPES.has(item.type)) continue;
        if (item.type === "__import-extension") continue;
        defs.push({
          type: item.type,
          label: item.name,
          category: category.id,
          description: `${item.name} — ${category.label} component (Kodular-compatible catalog).`,
          glyph: kodularGlyph(item.icon),
          designed: item.note
            ? `${item.note} ${KODULAR_DESIGNED_REASON}`
            : KODULAR_DESIGNED_REASON,
        });
      }
    }
  }
  return defs;
}
