// Project creation + 3D Coming Soon gate via the real frontend + backend.
// Requires: web dev server on :3000 (with /api proxy) and API on :8090 with
// the default 3D flag (IDEAVEN_3D_ENABLED unset/false).
import { chromium } from "playwright";

const WEB = process.argv[2] || "http://127.0.0.1:3000";
const stamp = Date.now();
let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log("ok  " + m); };
const bad = (m) => { fail++; console.log("FAIL " + m); };
const assert = (c, m) => (c ? ok(m) : bad(m));

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e)));

async function createProject(kindLabel, name) {
  await page.goto(`${WEB}/dashboard/projects/new`, { waitUntil: "networkidle", timeout: 45000 });
  await page.getByRole("button", { name: new RegExp(kindLabel, "i") }).click();
  await page.getByRole("button", { name: /Blank project/i }).click();
  await page.locator("#project-name").fill(name);
  await page.getByRole("button", { name: /^Create project$/ }).click();
  await page.waitForURL(/\/builder\/[^/]+/, { timeout: 30000 }).catch(() => {});
  const match = page.url().match(/\/builder\/([^/?]+)/);
  return match ? match[1] : "";
}

try {
  // Login with the development test account.
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle", timeout: 45000 });
  await page.locator('input[name="identifier"]').fill("admin");
  await page.locator('input[name="password"]').fill("admin");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/dashboard/, { timeout: 30000 }).catch(() => {});
  assert(/\/dashboard/.test(page.url()), "login redirects to dashboard");

  // ---- 3D gate: badge, disabled button, pointer + keyboard rejected ----
  await page.goto(`${WEB}/dashboard/projects/new`, { waitUntil: "networkidle", timeout: 45000 });
  await page.getByText("Choose your creation environment").waitFor({ state: "visible", timeout: 20000 }).catch(() => {});
  const badge = page.locator("span", { hasText: /^Coming Soon$/ }).first();
  await badge.waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
  assert(await badge.isVisible().catch(() => false), "3D badge Coming Soon is visible");
  const comingSoonButton = page.getByRole("button", { name: /^Coming Soon$/ }).first();
  assert(await comingSoonButton.isDisabled().catch(() => false), "3D create button is disabled");
  await comingSoonButton.dispatchEvent("click").catch(() => {});
  await comingSoonButton.dispatchEvent("keydown", { key: "Enter" }).catch(() => {});
  await page.waitForTimeout(400);
  assert(
    (await page.getByText("Choose your creation environment").isVisible().catch(() => false)) &&
      !(await page.getByText("How do you want to start?").isVisible().catch(() => false)),
    "3D button ignores pointer and keyboard activation",
  );

  // ---- 3D gate: direct URL rejected ----
  await page.goto(`${WEB}/dashboard/projects/new?type=3d`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(500);
  assert(
    (await page.getByText("Choose your creation environment").isVisible().catch(() => false)) &&
      !(await page.getByText("How do you want to start?").isVisible().catch(() => false)),
    "direct URL ?type=3d is ignored while 3D is gated",
  );

  // ---- 3D gate: direct API request rejected (backend validation) ----
  const apiCreate = await page.evaluate(async (name) => {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "3d", name }),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  }, `E2E 3D bypass ${stamp}`);
  assert(
    apiCreate.status === 403 && apiCreate.body?.error?.code === "FEATURE_UNAVAILABLE",
    `direct API 3D create rejected (status=${apiCreate.status}, code=${apiCreate.body?.error?.code})`,
  );

  // ---- App creation ----
  const appName = `E2E App ${stamp}`;
  const appId = await createProject("Start App", appName);
  assert(!!appId, `App create redirects to builder (id=${appId})`);
  await page.reload({ waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(800);
  assert(page.url().includes(`/builder/${appId}`), "App builder survives reload");
  assert(await page.getByText(appName).first().isVisible().catch(() => false), "App project reopens with its name in the builder");
  const appApi = await page.evaluate(async (id) => {
    const res = await fetch(`/api/projects/${id}`);
    return res.ok ? await res.json() : null;
  }, appId);
  const app = appApi?.project;
  assert(
    app?.name === appName &&
      app?.type === "app" &&
      app?.model?.type === "app" &&
      app?.model?.screens?.[0]?.id === "screen-home" &&
      app?.model?.navigation?.startScreenId === "screen-home",
    "App project persists with valid Project IR",
  );

  // ---- 2D creation ----
  const gameName = `E2E 2D ${stamp}`;
  const gameId = await createProject("Start 2D Game", gameName);
  assert(!!gameId, `2D create redirects to builder (id=${gameId})`);
  await page.reload({ waitUntil: "networkidle", timeout: 45000 });
  await page.getByText("IDEAVEN 2D").first().waitFor({ state: "visible", timeout: 20000 }).catch(() => {});
  assert(page.url().includes(`/builder/${gameId}`), "2D builder survives reload");
  assert(await page.getByText("IDEAVEN 2D").first().isVisible().catch(() => false), "2D project reopens in the 2D builder");
  const gameApi = await page.evaluate(async (id) => {
    const res = await fetch(`/api/projects/${id}`);
    return res.ok ? await res.json() : null;
  }, gameId);
  const game = gameApi?.project;
  assert(
    game?.name === gameName &&
      game?.type === "game" &&
      game?.model?.type === "game" &&
      game?.model?.screens?.[0]?.id === "screen-scene-1" &&
      game?.model?.navigation?.startScreenId === "screen-scene-1",
    "2D project persists with valid Project IR",
  );

  // ---- Dashboard listing ----
  await page.goto(`${WEB}/dashboard/projects`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1000);
  assert(await page.getByText(appName).first().isVisible().catch(() => false), "App project appears in dashboard listing");
  assert(await page.getByText(gameName).first().isVisible().catch(() => false), "2D project appears in dashboard listing");

  // ---- Empty name rejected + double submission creates one project ----
  await page.goto(`${WEB}/dashboard/projects/new`, { waitUntil: "networkidle", timeout: 45000 });
  await page.getByRole("button", { name: /Start App/i }).click();
  await page.getByRole("button", { name: /Blank project/i }).click();
  assert(await page.getByRole("button", { name: /^Create project$/ }).isDisabled(), "Create button is disabled for an empty name");

  const dblName = `E2E Double ${stamp}`;
  await page.locator("#project-name").fill(dblName);
  await page.evaluate(() => {
    const form = document.querySelector("form");
    if (!form) return;
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await page.waitForURL(/\/builder\/[^/]+/, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(800);
  const listed = await page.evaluate(async (name) => {
    const res = await fetch(`/api/projects?q=${encodeURIComponent(name)}`);
    const body = await res.json().catch(() => null);
    return body?.projects?.filter((p) => p.name === name).length ?? -1;
  }, dblName);
  assert(listed === 1, `double submission created exactly one project (count=${listed})`);

  assert(pageErrors.length === 0, `no uncaught page errors (${pageErrors.length})`);
  if (pageErrors.length) console.log(pageErrors.join("\n"));
} catch (err) {
  bad(`unexpected error: ${err}`);
} finally {
  await browser.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
