import { describe, it, expect } from "vitest";
import { COMPONENT_DEFS, getDef } from "@/lib/project-model/registry";
import { KODULAR_CATEGORIES } from "@/lib/project-model/kodular-catalog";
import { newComponent } from "@/lib/project-model/ops";
import { BATCH3_COMPONENT_DEFS } from "@/lib/project-model/batch3-defs";
import { BATCH3_TYPES } from "@/lib/project-model/batch3-helpers";

const ALL = BATCH3_COMPONENT_DEFS.map((d) => d.type);
const CONTAINERS = new Set(["map", "feature-collection"]);

describe("Batch 3 registry and catalog", () => {
  it("registers 28 live Batch 3 components", () => {
    expect(ALL).toHaveLength(28);
    expect([...BATCH3_TYPES].sort()).toEqual([...ALL].sort());
    for (const type of ALL) {
      const def = getDef(type);
      expect(def, type).toBeDefined();
      expect(def!.designed, type).toBeUndefined();
      expect(COMPONENT_DEFS.filter((d) => d.type === type)).toHaveLength(1);
    }
  });

  it("ships designer defaults for every live component", () => {
    for (const type of ALL) {
      const comp = newComponent(type);
      expect(comp, type).toBeDefined();
      expect(Object.keys(comp!.props ?? {}).length, type).toBeGreaterThan(0);
      const def = getDef(type)!;
      expect(def.propFields.length, type).toBeGreaterThan(0);
    }
  });

  it("lists every Batch 3 type in its matching Kodular catalog category", () => {
    const byType = new Map<string, string>();
    for (const cat of KODULAR_CATEGORIES) {
      for (const grp of cat.groups) {
        for (const item of grp.items) byType.set(item.type, cat.id);
      }
    }
    for (const type of ALL) {
      expect(byType.get(type), type).toBe(getDef(type)!.category);
    }
  });

  it("keeps blocked Batch 3 components honestly designed", () => {
    const blocked = ["bluetooth-server", "ftp", "wifi"];
    for (const type of blocked) {
      const def = getDef(type);
      expect(def?.designed, type).toBeTruthy();
    }
  });
});
