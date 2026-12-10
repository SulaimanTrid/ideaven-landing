// BATCH 7.4.2 — 2D game Blockly runtime integration (real, no mocks).
// Builds a real Blockly program, runs it in the sandboxed preview, and verifies
// generated code + live score + persistence. Requires web :3000 and API :8090.
import { chromium } from "playwright";

const WEB = process.argv[2] || "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log("ok  " + m); };
const bad = (m) => { fail++; console.log("FAIL " + m); };
const check = (m, c, extra = "") => (c ? ok(m + (extra ? ` (${extra})` : "")) : bad(m + (extra ? ` (${extra})` : "")));

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e)));

async function login() {
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle", timeout: 45000 });
  await page.locator('input[name="identifier"]').fill("admin");
  await page.locator('input[name="password"]').fill("admin");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/dashboard/, { timeout: 30000 }).catch(() => {});
}

// A real Blockly workspace: on start → set score 5 → change score by 3 (→8),
// and on ArrowRight → move player by (40, 0).
const workspace = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: "ideaven_on_start", x: 10, y: 10,
        inputs: { DO: { block: {
          type: "ideaven_set_score", fields: { VALUE: 5 },
          next: { block: { type: "ideaven_change_score", fields: { BY: 3 } } },
        } } },
      },
      {
        type: "ideaven_on_key", x: 10, y: 320, fields: { KEY: "ArrowRight" },
        inputs: { DO: { block: { type: "ideaven_move", fields: { COMPONENT: "player", X: 40, Y: 0 } } } },
      },
    ],
  },
};

try {
  await login();
  const res = await page.request.post(`${WEB}/api/projects`, { data: { type: "game", name: "Blockly 2D Test" } });
  const id = (await res.json()).project.id;

  // Seed the workspace through the real persistence API.
  const put = await page.request.put(`${WEB}/api/projects/${id}/workspace`, { data: { blocklyWorkspace: workspace } });
  check("workspace seeded via API", put.ok(), `status=${put.status()}`);

  await page.goto(`${WEB}/builder/${id}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1200);
  await page.locator('[data-mode-tab="blocks"]').click();
  await page.locator(".blocklyMainBackground").first().waitFor({ state: "visible", timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);

  // Blocks restored from the seeded workspace.
  // Generated code (Code view) proves the seeded blocks were restored and is
  // the real artifact the preview executes.
  await page.locator('button', { hasText: /^Code$/ }).last().click();
  const codeBox = page.locator('textarea[aria-label="Generated JavaScript source"]');
  await codeBox.waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
  const code = await codeBox.inputValue().catch(() => "");
  console.log("----GENERATED CODE----\n" + code + "\n----END----");
  check("seeded blocks restored (codegen)", /Ideaven\.setScore\(5\)/.test(code) && /Ideaven\.onKey\(/.test(code));
  check("codegen: setScore(5)", /Ideaven\.setScore\(5\)/.test(code));
  check("codegen: changeScore(3)", /Ideaven\.changeScore\(3\)/.test(code));
  check("codegen: onKey + move", /Ideaven\.onKey\(['"]ArrowRight['"]/.test(code) && /Ideaven\.move\(['"]player['"],\s*40,\s*0\)/.test(code));

  // Run in the real sandboxed preview → live score updates via postMessage.
  await page.locator('button', { hasText: /^Preview$/ }).last().click();
  await page.getByText(/score\s*8/i).first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  const scoreVisible = await page.getByText(/score\s*8/i).first().isVisible().catch(() => false);
  check("live preview: score updates to 8", scoreVisible);
  const errorBanner = await page.locator('[role="alert"]').filter({ hasText: /error|undefined|not a function/i }).count().catch(() => 0);
  check("live preview: no runtime error", errorBanner === 0);

  // Persistence: reload and confirm the workspace still restores.
  await page.reload({ waitUntil: "domcontentloaded", timeout: 45000 });
  await page.locator('[data-mode-tab="blocks"]').waitFor({ state: "visible", timeout: 30000 }).catch(() => {});
  await page.locator('[data-mode-tab="blocks"]').click();
  await page.locator(".blocklyMainBackground").first().waitFor({ state: "visible", timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await page.locator('button', { hasText: /^Code$/ }).last().click().catch(() => {});
  await page.waitForTimeout(400);
  const code2 = await page.locator('textarea[aria-label="Generated JavaScript source"]').inputValue().catch(() => "");
  check("workspace persists across reload (codegen)", /Ideaven\.setScore\(5\)/.test(code2), `len=${code2.length}`);

  check("no uncaught page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
  console.log(`\nBLOCKLY 2D: ${pass} passed, ${fail} failed.`);
} catch (e) {
  bad("HARNESS: " + (e && e.message ? e.message : e));
} finally {
  await browser.close();
}
if (fail > 0) process.exit(1);