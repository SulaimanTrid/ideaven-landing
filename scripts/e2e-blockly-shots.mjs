// BATCH 7.4.4 — capture screenshots for the report (2D advanced, 3D advanced, ID locale).
import { chromium } from "playwright";
import fs from "node:fs";

const WEB = process.argv[2] || "http://localhost:3000";
const OUT = process.env.SHOTS || "C:/Users/JENDEL~1/AppData/Local/Temp/kilo/shots";
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const page = await ctx.newPage();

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
  return (await page.request.get(`${WEB}/api/projects/${id}`).then((r) => r.json())).project.model;
}
async function putWorkspace(id, ws) {
  return page.request.put(`${WEB}/api/projects/${id}/workspace`, { data: { blocklyWorkspace: ws } });
}
const ws = (blocks) => ({ blocks: { languageVersion: 0, blocks } });
const chain = (...b) => b.reduceRight((n, x) => (n ? { ...x, next: { block: n } } : x));

try {
  await login();

  // 2D advanced
  const g = await newProject("game", "Shot 2D");
  const gm = await getModel(g);
  const sc = gm.screens.find((s) => s.components.length === 0) || gm.screens[0];
  const id = "c-sprite-shot";
  sc.components.push({ id, type: "sprite", props: { x: 0, y: 0, width: 40, height: 40, color: "#46e3b4" } });
  await page.request.put(`${WEB}/api/projects/${g}/model`, { data: { model: gm } });
  await putWorkspace(g, ws([{ type: "ideaven_on_start", x: 10, y: 10, inputs: { DO: { block: chain(
    { type: "ideaven_navigate", fields: { SCREEN: sc.id } },
    { type: "ideaven_set_position", fields: { COMPONENT: id, X: 120, Y: 80 } },
    { type: "ideaven_set_rotation", fields: { COMPONENT: id, DEG: 45 } },
    { type: "ideaven_set_size", fields: { COMPONENT: id, W: 64, H: 32 } },
    { type: "ideaven_set_color", fields: { COMPONENT: id, COLOR: "#ff0000" } },
    { type: "ideaven_change_score", fields: { BY: 5 } },
  ) } } }]));
  await page.goto(`${WEB}/builder/${g}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1000);
  await page.locator('[data-mode-tab="blocks"]').click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/7.4.4-2d-blocks.png` });
  await page.locator('button', { hasText: /^Preview$/ }).last().click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/7.4.4-2d-preview.png` });

  // 3D advanced
  const t = await newProject("3d", "Shot 3D");
  const tm = await getModel(t);
  const ts = tm.screens.find((s) => s.components.length === 0) || tm.screens[0];
  ts.components.push({ id: "c-cube-shot", type: "cube3d", props: { px: 0, py: 0.5, pz: 0 } });
  ts.components.push({ id: "c-cam-shot", type: "camera3d", props: { active: true, px: 0, py: 2.2, pz: 6, rx: -20, fov: 60 } });
  ts.components.push({ id: "c-light-shot", type: "light3d", props: { type: "point", enabled: true, intensity: 1, px: 3, py: 4, pz: 5 } });
  await page.request.put(`${WEB}/api/projects/${t}/model`, { data: { model: tm } });
  await putWorkspace(t, ws([{ type: "ideaven_on_start", x: 10, y: 10, inputs: { DO: { block: chain(
    { type: "ideaven_navigate", fields: { SCREEN: ts.id } },
    { type: "ideaven_set_position3", fields: { COMPONENT: "c-cube-shot", X: 3, Y: 2, Z: 1 } },
    { type: "ideaven_set_color3", fields: { COMPONENT: "c-cube-shot", COLOR: "#ff8800" } },
    { type: "ideaven_set_camera_position", fields: { X: 0, Y: 5, Z: 10 } },
    { type: "ideaven_set_light_intensity", fields: { COMPONENT: "c-light-shot", VALUE: 2.5 } },
  ) } } }]));
  await page.goto(`${WEB}/builder/${t}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1000);
  await page.locator('[data-mode-tab="blocks"]').click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/7.4.4-3d-blocks.png` });
  await page.locator('button', { hasText: /^Preview$/ }).last().click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/7.4.4-3d-preview.png` });

  // ID locale toolbox
  await page.goto(`${WEB}/blockly`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.evaluate(() => window.localStorage.setItem("ideaven-locale", "id"));
  await page.reload({ waitUntil: "networkidle", timeout: 45000 });
  await page.waitForFunction(() => document.querySelectorAll(".blocklyToolboxCategory").length > 0, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/7.4.4-locale-id.png` });

  console.log("screenshots written to", OUT);
} finally {
  await browser.close();
}