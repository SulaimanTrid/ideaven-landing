import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const css = readFileSync(path.resolve(__dirname, "../app/engine.css"), "utf8");
// The UX-polish typography pass is appended at the end of engine.css.
const pass = css.slice(css.indexOf("/* ---------- Editor typography pass"));

function rule(selector: string): string {
  const index = pass.indexOf(selector);
  expect(index, `selector ${selector} should exist in the typography pass`).toBeGreaterThan(-1);
  return pass.slice(index, pass.indexOf("}", index) + 1);
}

describe("editor typography scale", () => {
  it("raises the editor body text to 14px", () => {
    expect(rule(".ideaven-builder {")).toContain("font-size: 14px;");
  });

  it("sets property labels and controls to 13.5–14px", () => {
    const labels = rule(".ideaven-builder .ik-props label > span,");
    expect(labels).toMatch(/font-size: 1[34](\.5)?px/);
    const inputs = rule(
      '.ideaven-builder .ik-props input:not([type="checkbox"]):not([type="radio"]),',
    );
    expect(inputs).toMatch(/font-size: 1[3-5]px/);
  });

  it("keeps a compact hierarchy on small screens", () => {
    expect(pass).toContain("@media (max-width: 640px)");
    const small = rule(".ideaven-builder .ik-props label > span {");
    expect(small).toContain("13px");
  });
});
