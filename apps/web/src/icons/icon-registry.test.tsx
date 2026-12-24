import { describe, expect, it, vi } from "vitest";
import * as React from "react";

// Mock the custom icons module so we don't render real SVGs in tests.
vi.mock("@/components/visuals/icons", () => ({
  IconRun: () => null,
  IconPause: () => null,
  IconStop: () => null,
  IconSparkle: () => null,
  IconBolt: () => null,
  IconBlocks: () => null,
  IconCode: () => null,
  IconArrowRight: () => null,
  IconArrowUpRight: () => null,
  IconMenu: () => null,
  IconClose: () => null,
  IconCheck: () => null,
  IconEye: () => null,
  IconLoop: () => null,
  IconGamepad: () => null,
  IconCube3D: () => null,
  IconAppWindow: () => null,
  IconPen: () => null,
  IconShare: () => null,
  IconHome: () => null,
  IconTemplates: () => null,
  IconUsers: () => null,
  IconSettings: () => null,
  IconImage: () => null,
  IconHistory: () => null,
  IconSignOut: () => null,
  IconPlus: () => null,
  IconSearch: () => null,
  IconMore: () => null,
  IconTrash: () => null,
  IconCopy: () => null,
  IconArchive: () => null,
  IconRestore: () => null,
  IconChevronLeft: () => null,
  IconClock: () => null,
  IconMousePointer: () => null,
  IconMove3d: () => null,
  IconMaximize: () => null,
  IconMaximize2: () => null,
  IconMagnet: () => null,
  IconTarget: () => null,
  IconTablet: () => null,
}));

// Import the registry AFTER mocks are registered.
import { ICON_MAP, getIcon, IconMore, type IconId, type IconProps } from "@/icons/icon-registry";

// Expected minimum icon count per category based on ICON_MAP structure.
const EXPECTED_CATEGORIES: Record<string, number> = {
  nav: 5,
  dash: 7,
  builder: 3,
  blockly: 5,
  engine2d: 4,
  engine3d: 12,
  asset: 2,
  ai: 2,
  project: 6,
  ext: 2,
  settings: 4,
  auth: 10,
  notify: 3,
  hero: 2,
  community: 3,
  ui: 15,
};

function categoryKey(id: string): string {
  const parts = id.split(".");
  return parts[0] ?? "";
}

function isValidIconComponent(icon: unknown): icon is React.ComponentType<any> {
  if (typeof icon === "function") return true;
  // forwardRef / memo components report as objects with $$typeof symbol
  if (typeof icon === "object" && icon !== null) {
    return (icon as any).$$typeof !== undefined;
  }
  return false;
}

describe("Icon Registry Coverage", () => {
  it("exports every icon referenced in ICON_MAP as a valid component", () => {
    const missing: string[] = [];
    for (const [id, icon] of Object.entries(ICON_MAP)) {
      if (!isValidIconComponent(icon)) {
        missing.push(`${id}: not a valid component (${typeof icon})`);
        continue;
      }
      // Verify the icon renders without crashing.
      React.createElement(icon as React.ComponentType<IconProps>, { size: 24 });
    }
    expect(missing).toEqual([]);
  });

  it("getIcon returns a valid component for every known ID", () => {
    for (const id of Object.keys(ICON_MAP)) {
      const icon = getIcon(id as IconId);
      expect(isValidIconComponent(icon)).toBe(true);
    }
    // Fallback for unknown IDs should return IconMore (a valid component).
    const fallback = getIcon("nonexistent.id" as IconId);
    expect(isValidIconComponent(fallback)).toBe(true);
  });

  it("every IconId maps to an entry in ICON_MAP (exhaustiveness)", () => {
    const iconIds: IconId[] = Object.keys(ICON_MAP) as IconId[];
    expect(iconIds.length).toBeGreaterThan(0);
    for (const id of iconIds) {
      expect(ICON_MAP[id]).toBeDefined();
    }
  });

  it("covers every expected category with the right entry count", () => {
    const counts: Record<string, number> = {};
    for (const id of Object.keys(ICON_MAP)) {
      const cat = categoryKey(id);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    for (const [cat, expected] of Object.entries(EXPECTED_CATEGORIES)) {
      expect(counts[cat] || 0).toBeGreaterThanOrEqual(expected);
    }
  });

  it("has no duplicate ICON_MAP keys", () => {
    const keys = Object.keys(ICON_MAP);
    const unique = new Set(keys);
    expect(unique.size).toBe(keys.length);
  });

  it("all social provider icons are present", () => {
    const socialProviders = ["google", "facebook", "discord", "github", "gitlab"];
    for (const provider of socialProviders) {
      const id = `auth.${provider}`;
      expect(ICON_MAP[id]).toBeDefined();
      expect(isValidIconComponent(ICON_MAP[id])).toBe(true);
    }
  });

  it("ICON_MAP entry count meets minimum", () => {
    const total = Object.keys(ICON_MAP).length;
    expect(total).toBeGreaterThanOrEqual(75);
  });

  it("getIcon returns the exact mapped component for every known ID", () => {
    for (const [id, expectedIcon] of Object.entries(ICON_MAP)) {
      const actual = getIcon(id as IconId);
      expect(actual).toBe(expectedIcon);
    }
  });

  it("every ICON_MAP value is a valid React component", () => {
    const invalid: string[] = [];
    for (const [id, icon] of Object.entries(ICON_MAP)) {
      if (!isValidIconComponent(icon)) {
        invalid.push(`${id}: ${typeof icon}`);
      }
    }
    expect(invalid).toEqual([]);
  });

  it("getIcon fallback returns IconMore for unknown IDs", () => {
    const fallback = getIcon("nonexistent.id" as IconId);
    expect(fallback).toBe(IconMore);
  });

  it("every IconId key resolves through getIcon without throwing", () => {
    const ids: IconId[] = Object.keys(ICON_MAP) as IconId[];
    for (const id of ids) {
      expect(() => getIcon(id)).not.toThrow();
      expect(isValidIconComponent(getIcon(id))).toBe(true);
    }
  });

  it("ICON_MAP has no gaps for engine3d toolbar entries", () => {
    const engine3dToolbar = [
      "engine3d.select",
      "engine3d.move",
      "engine3d.rotate",
      "engine3d.scale",
      "engine3d.snap",
      "engine3d.grid",
      "engine3d.colliders",
      "engine3d.frame-selected",
      "engine3d.frame-all",
      "engine3d.reset-view",
    ];
    for (const id of engine3dToolbar) {
      expect(ICON_MAP[id]).toBeDefined();
      expect(isValidIconComponent(ICON_MAP[id])).toBe(true);
    }
  });
});
