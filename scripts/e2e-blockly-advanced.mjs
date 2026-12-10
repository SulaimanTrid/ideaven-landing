// BATCH 7.4.4 — Advanced Blockly expansion: the new 2D/3D blocks drive the
// REAL project runtime (SceneStage / Viewport3D) via the validated bridge.
// Real E2E — code generation alone is never accepted as proof.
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
const chain = (...blocks) => blocks.reduceRight((next, b) => (next ? { ...b, next: { block: next } } : b));

async function openPreview(id) {
  await page.goto(`${WEB}/builder/${id}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1000);
  await page.locator('[data-mode-tab="blocks"]').click();
  await page.waitForTimeout(1200);
  await page.locator('button', { hasText: /^Preview$/ }).last().click();
}
async function canvasHash() {
  return page.evaluate(() => {
    const c = document.querySelector("[data-viewport-3d]");
    if (!c) return null;
    const d = c.toDataURL();
    let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d.charCodeAt(i)) | 0;
    return `${d.length}:${h}`;
  });
}

try {
  await login();

  // ================= 2D: objects / transform / color / score =================
  const g = await newProject("game", "Advanced 2D");
  const gm = await getModel(g);
  const scene = gm.screens.find((s) => s.components.length === 0) || gm.screens[0];
  const spriteId = "c-sprite-adv";
  scene.components.push({ id: spriteId, type: "sprite", props: { x: 0, y: 0, width: 40, height: 40, color: "#46e3b4" } });
  const putM = await page.request.put(`${WEB}/api/projects/${g}/model`, { data: { model: gm } });
  check("2D: sprite seeded via model API", putM.ok(), `status=${putM.status()}`);

  const prog2d = chain(
    { type: "ideaven_navigate", fields: { SCREEN: scene.id } },
    { type: "ideaven_set_position", fields: { COMPONENT: spriteId, X: 120, Y: 80 } },
    { type: "ideaven_set_rotation", fields: { COMPONENT: spriteId, DEG: 45 } },
    { type: "ideaven_set_size", fields: { COMPONENT: spriteId, W: 64, H: 32 } },
    { type: "ideaven_set_color", fields: { COMPONENT: spriteId, COLOR: "#ff0000" } },
    { type: "ideaven_change_score", fields: { BY: 5 } },
  );
  await putWorkspace(g, ws([{ type: "ideaven_on_start", x: 10, y: 10, inputs: { DO: { block: prog2d } } }]));
  await openPreview(g);
  await page.locator("[data-entity]").first().waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const s2 = await page.evaluate((id) => {
    const el = document.querySelector(`[data-entity="${id}"]`);
    if (!el) return { found: false };
    const cs = getComputedStyle(el);
    return { found: true, left: el.style.left, top: el.style.top, width: el.style.width, height: el.style.height, transform: el.style.transform, bg: cs.backgroundColor };
  }, spriteId);
  console.log("2D STATE", JSON.stringify(s2));
  check("2D: set position → real entity at (120,80)", s2.found && s2.left === "120px" && s2.top === "80px", JSON.stringify(s2));
  check("2D: set rotation → real rotate(45deg)", s2.found && /rotate\(45deg\)/.test(s2.transform || ""), s2.transform);
  check("2D: set size → real 64×32", s2.found && s2.width === "64px" && s2.height === "32px", `${s2.width} ${s2.height}`);
  check("2D: set color → real red background", s2.found && s2.bg === "rgb(255, 0, 0)", s2.bg);
  await page.getByText(/score\s*5/i).first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
  check("2D: change score → real score 5", await page.getByText(/score\s*5/i).first().isVisible().catch(() => false));

  // Persistence: the workspace is stored on the backend and restored after reload.
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const wr = await page.request.get(`${WEB}/api/projects/${g}/workspace`);
  const stored = JSON.stringify((await wr.json()).blocklyWorkspace ?? {});
  check("2D: workspace persists (stored blocks include setPosition/setRotation)", /ideaven_set_position/.test(stored) && /ideaven_set_rotation/.test(stored));

  // ================= 3D: transform / color / camera / light =================
  const t = await newProject("3d", "Advanced 3D");
  const tm = await getModel(t);
  const tscene = tm.screens.find((s) => s.components.length === 0) || tm.screens[0];
  const cubeId = "c-cube-adv";
  const camId = "c-cam-adv";
  const lightId = "c-light-adv";
  tscene.components.push({ id: cubeId, type: "cube3d", props: { px: 0, py: 0.5, pz: 0, color: "#58c7f0" } });
  tscene.components.push({ id: camId, type: "camera3d", props: { active: true, px: 0, py: 2.2, pz: 6, rx: -20, fov: 60 } });
  tscene.components.push({ id: lightId, type: "light3d", props: { type: "point", enabled: true, color: "#ffd9a0", intensity: 1, radius: 12, px: 3, py: 4, pz: 5 } });
  const putT = await page.request.put(`${WEB}/api/projects/${t}/model`, { data: { model: tm } });
  check("3D: cube+camera+light seeded via model API", putT.ok(), `status=${putT.status()}`);

  // Baseline: navigate only.
  await putWorkspace(t, ws([{ type: "ideaven_on_start", x: 10, y: 10, inputs: { DO: { block: { type: "ideaven_navigate", fields: { SCREEN: tscene.id } } } } }]));
  await openPreview(t);
  await page.locator("[data-viewport-3d]").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const baseHash = await canvasHash();
  check("3D: real Viewport3D rendered (baseline)", !!baseHash, baseHash || "");

  // Full: transform + color + camera + light.
  const prog3d = chain(
    { type: "ideaven_navigate", fields: { SCREEN: tscene.id } },
    { type: "ideaven_set_position3", fields: { COMPONENT: cubeId, X: 3, Y: 2, Z: 1 } },
    { type: "ideaven_set_color3", fields: { COMPONENT: cubeId, COLOR: "#ff8800" } },
    { type: "ideaven_set_camera_position", fields: { X: 0, Y: 5, Z: 10 } },
    { type: "ideaven_set_light_intensity", fields: { COMPONENT: lightId, VALUE: 2.5 } },
  );
  await putWorkspace(t, ws([{ type: "ideaven_on_start", x: 10, y: 10, inputs: { DO: { block: prog3d } } }]));
  await openPreview(t);
  await page.locator("[data-viewport-3d]").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const fullHash = await canvasHash();
  console.log("3D HASH", baseHash, fullHash);
  check("3D: transform/color/camera/light changed the REAL viewport", !!baseHash && !!fullHash && baseHash !== fullHash, `${baseHash} -> ${fullHash}`);

  check("no uncaught page errors", pageErrors.length === 0, pageErrors.slice(0, 2).join(" | "));
  console.log(`\nADVANCED: ${pass} passed, ${fail} failed.`);
} catch (e) {
  bad("HARNESS: " + (e && e.message ? e.message : e));
} finally {
  await browser.close();
}
if (fail > 0) process.exit(1);