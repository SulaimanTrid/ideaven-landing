// BATCH 7.4.3 — Unified runtime bridge: Blockly commands drive the REAL
// project runtime (SceneStage / Viewport3D), not a second engine. Real E2E.
import { chromium } from "playwright";

const WEB = process.argv[2] || "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (m, x = "") => { pass++; console.log("ok  " + m + (x ? ` (${x})` : "")); };
const bad = (m, x = "") => { fail++; console.log("FAIL " + m + (x ? ` (${x})` : "")); };
const check = (m, c, x = "") => (c ? ok(m, x) : bad(m, x));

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
async function newProject(type, name) {
  const r = await page.request.post(`${WEB}/api/projects`, { data: { type, name } });
  return (await r.json()).project.id;
}
async function getModel(id) {
  const r = await page.request.get(`${WEB}/api/projects/${id}`);
  return (await r.json()).project.model;
}
async function putWorkspace(id, ws) {
  return page.request.put(`${WEB}/api/projects/${id}/workspace`, { data: { blocklyWorkspace: ws } });
}
const ws = (blocks) => ({ blocks: { languageVersion: 0, blocks } });
// Link statement blocks top-to-bottom via `next`.
const chain = (...blocks) =>
  blocks.reduceRight((next, b) => (next ? { ...b, next: { block: next } } : b));

try {
  await login();

  // ---------- 2D: real Sprite (box entity) mutated by Blockly ----------
  const g = await newProject("game", "Bridge 2D");
  // Add a plain box entity (renders from its props, not physics) to the scene.
  const gm = await getModel(g);
  const sceneScreen = gm.screens.find((s) => s.components.length === 0) || gm.screens[0];
  const boxId = "c-box-bridge";
  sceneScreen.components.push({ id: boxId, type: "sprite", props: { x: 0, y: 0, width: 40, height: 40, color: "#46e3b4" } });
  const putM = await page.request.put(`${WEB}/api/projects/${g}/model`, { data: { model: gm } });
  check("2D: box entity seeded via model API", putM.ok(), `status=${putM.status()}`);
  const playerId = boxId;
  const playerScreen = sceneScreen.id;

  // Program 1: navigate, place at (100,100), change the score. Entity stays
  // VISIBLE so we can read its rendered position.
  const prog = chain(
    { type: "ideaven_navigate", fields: { SCREEN: playerScreen } },
    { type: "ideaven_set_position", fields: { COMPONENT: playerId, X: 100, Y: 100 } },
    { type: "ideaven_change_score", fields: { BY: 7 } },
  );
  await putWorkspace(g, ws([{ type: "ideaven_on_start", x: 10, y: 10, inputs: { DO: { block: prog } } }]));

  await page.goto(`${WEB}/builder/${g}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1000);
  await page.locator('[data-mode-tab="blocks"]').click();
  await page.waitForTimeout(1200);
  await page.locator('button', { hasText: /^Preview$/ }).last().click();
  await page.locator('[data-entity]').first().waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const dbg = await page.evaluate((id) => {
    const el = document.querySelector(`[data-entity="${id}"]`);
    return { found: !!el, left: el?.style.left, top: el?.style.top };
  }, playerId);
  console.log("2D DEBUG", JSON.stringify(dbg));
  const ent = dbg.found ? { left: dbg.left, top: dbg.top } : null;
  check("2D: real entity exists in preview", !!ent);
  check("2D: Blockly set position on the SAME entity", ent && ent.left === "100px" && ent.top === "100px", JSON.stringify(ent));
  await page.getByText(/score\s*7/i).first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
  check("2D: score changed via bridge", await page.getByText(/score\s*7/i).first().isVisible().catch(() => false));

  // Program 1b: out-of-range coordinate is CLAMPED to the ±1e6 bound (never 1e12).
  await putWorkspace(g, ws([{ type: "ideaven_on_start", x: 10, y: 10, inputs: { DO: { block: chain(
    { type: "ideaven_navigate", fields: { SCREEN: playerScreen } },
    { type: "ideaven_set_position", fields: { COMPONENT: playerId, X: 1000000000000, Y: 0 } },
  ) } } }]));
  await page.goto(`${WEB}/builder/${g}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1000);
  await page.locator('[data-mode-tab="blocks"]').click();
  await page.waitForTimeout(1200);
  await page.locator('button', { hasText: /^Preview$/ }).last().click();
  await page.waitForTimeout(1000);
  const clamped = await page.evaluate((id) => document.querySelector(`[data-entity="${id}"]`)?.style.left, playerId);
  check("2D: out-of-range position CLAMPED to bound (not 1e12)", clamped === "1e+06px", String(clamped));

  // Program 2: hide the entity → SceneStage removes it from the DOM (bcomps stays 1).
  await putWorkspace(g, ws([{ type: "ideaven_on_start", x: 10, y: 10, inputs: { DO: { block: chain(
    { type: "ideaven_navigate", fields: { SCREEN: playerScreen } },
    { type: "ideaven_set_visible", fields: { COMPONENT: playerId, VALUE: "false" } },
  ) } } }]));
  await page.goto(`${WEB}/builder/${g}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1000);
  await page.locator('[data-mode-tab="blocks"]').click();
  await page.waitForTimeout(1200);
  await page.locator('button', { hasText: /^Preview$/ }).last().click();
  await page.waitForTimeout(1000);
  const hidden = await page.evaluate((id) => ({ visible: !!document.querySelector(`[data-entity="${id}"]`) }), playerId);
  check("2D: Blockly set visibility HID the SAME entity", hidden.visible === false, JSON.stringify(hidden));

  // Forged message from the top window (not the iframe) must be ignored.
  await page.evaluate(() => window.postMessage({ type: "ideaven:cmd", v: 1, session: "forged", op: "setScore", args: { value: 999 } }, "*"));
  await page.waitForTimeout(300);
  check("SEC: forged top-window message ignored", !(await page.getByText(/score\s*999/i).first().isVisible().catch(() => false)));

  // ---------- 3D: real object transform via Viewport3D ----------
  const t = await newProject("3d", "Bridge 3D");
  await page.goto(`${WEB}/builder/${t}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1200);
  await page.locator('[data-3d-empty-state] button', { hasText: "Cube" }).first().click();
  let cubeId = null;
  let cubeScreen = null;
  for (let i = 0; i < 20 && !cubeId; i++) {
    await page.waitForTimeout(400);
    const m = await getModel(t);
    for (const s of m.screens) {
      const comp = s.components.find((c) => c.type === "cube3d");
      if (comp) { cubeId = comp.id; cubeScreen = s.id; }
    }
  }
  check("3D: real Cube object created", !!cubeId, cubeId || "");

  // Phase A: navigate to the cube's screen (cube at default transform).
  await putWorkspace(t, ws([{ type: "ideaven_on_start", x: 10, y: 10, inputs: { DO: { block: {
    type: "ideaven_navigate", fields: { SCREEN: cubeScreen },
  } } } }]));
  await page.goto(`${WEB}/builder/${t}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1000);
  await page.locator('[data-mode-tab="blocks"]').click();
  await page.waitForTimeout(1200);
  await page.locator('button', { hasText: /^Preview$/ }).last().click();
  await page.locator('[data-viewport-3d]').first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(700);
  const hashA = await page.evaluate(() => {
    const c = document.querySelector("[data-viewport-3d]");
    if (!c) return null;
    const d = c.toDataURL();
    let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d.charCodeAt(i)) | 0;
    return `${d.length}:${h}`;
  });
  check("3D: real Viewport3D rendered", !!hashA);

  // Phase B: move the cube via Blockly → canvas must change.
  await putWorkspace(t, ws([{ type: "ideaven_on_start", x: 10, y: 10, inputs: { DO: { block: chain(
    { type: "ideaven_navigate", fields: { SCREEN: cubeScreen } },
    { type: "ideaven_set_position3", fields: { COMPONENT: cubeId, X: 4, Y: 3, Z: 2 } },
  ) } } }]));
  await page.goto(`${WEB}/builder/${t}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1000);
  await page.locator('[data-mode-tab="blocks"]').click();
  await page.waitForTimeout(1200);
  await page.locator('button', { hasText: /^Preview$/ }).last().click();
  await page.locator('[data-viewport-3d]').first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(700);
  const hashB = await page.evaluate(() => {
    const c = document.querySelector("[data-viewport-3d]");
    if (!c) return null;
    const d = c.toDataURL();
    let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d.charCodeAt(i)) | 0;
    return `${d.length}:${h}`;
  });
  const hashBstr = hashB;
  console.log("3D HASH", hashA, hashBstr);
  check("3D: Blockly transform changed the REAL viewport", !!hashA && !!hashBstr && hashA !== hashBstr);

  check("no uncaught page errors", pageErrors.length === 0, pageErrors.slice(0, 2).join(" | "));
  console.log(`\nBRIDGE: ${pass} passed, ${fail} failed.`);
} catch (e) {
  bad("HARNESS: " + (e && e.message ? e.message : e));
} finally {
  await browser.close();
}
if (fail > 0) process.exit(1);