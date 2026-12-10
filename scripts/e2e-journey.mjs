// Full authenticated user journey via the real frontend + backend.
// Requires: web dev server on :3000 (with /api proxy) and API on :8090.
import { chromium } from "playwright";

const WEB = process.argv[2] || "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log("ok  " + m); };
const bad = (m) => { fail++; console.log("FAIL " + m); };
const assert = (c, m) => c ? ok(m) : bad(m);

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e)));

// The Blockly mode's internal view strip (Visual/Code/Preview/Build/AI).
const viewStrip = () => page.locator('button', { hasText: /^Visual$/ }).locator("..");

try {
  // 1. Login with the development test account.
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(800);
  await page.locator('input[name="identifier"]').fill("admin");
  await page.locator('input[name="password"]').fill("admin");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/dashboard/, { timeout: 30000 }).catch(() => {});
  assert(/\/dashboard/.test(page.url()) && !/\/login/.test(page.url()), `login redirects to dashboard`);

  // 2. Create a project (2D game, blank).
  await page.goto(`${WEB}/dashboard/projects/new`, { waitUntil: "networkidle", timeout: 45000 });
  await page.getByRole("button", { name: /Start 2D Game/i }).click();
  await page.getByRole("button", { name: /Blank project/i }).click();
  await page.locator("#project-name").fill("Journey Game");
  await page.getByRole("button", { name: /^Create project$/ }).click();
  await page.waitForURL(/\/builder\/[^/]+/, { timeout: 30000 }).catch(() => {});
  const m = page.url().match(/\/builder\/([^/?]+)/);
  const projectId = m ? m[1] : "";
  assert(!!projectId, `create routes into builder (id=${projectId})`);

  // 3. Open Blockly workspace and wait for the injected canvas.
  await page.locator('button[data-mode-tab="blocks"]').waitFor({ state: "visible", timeout: 30000 });
  await page.locator('button[data-mode-tab="blocks"]').click();
  await page.locator(".blocklyMainBackground").first().waitFor({ state: "visible", timeout: 30000 }).catch(() => {});
  assert(await page.locator(".blocklyMainBackground").first().isVisible().catch(() => false), "Blockly canvas mounted in builder");

  // 4. Generate source code (internal Code view). A blank workspace yields
  // empty code, which is valid; the editor must still be present.
  await viewStrip().getByRole("button", { name: "Code", exact: true }).click();
  const codeBox = page.locator('textarea[aria-label="Generated JavaScript source"]');
  await codeBox.waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  const code = await codeBox.inputValue().catch(() => "");
  assert(await codeBox.isVisible().catch(() => false), `code editor present (generated ${code.length} chars)`);

  // 5. Build (internal Build view) -> success.
  await viewStrip().getByRole("button", { name: "Build", exact: true }).click();
  await page.getByRole("button", { name: /^Run build$/ }).click();
  await page.getByText("success", { exact: true }).waitFor({ state: "visible", timeout: 30000 }).catch(() => {});
  assert(await page.getByText("success", { exact: true }).isVisible().catch(() => false), "build succeeded (state=success)");

  // 6. Intentional build error: manual edit adds a remote import, then build.
  await viewStrip().getByRole("button", { name: "Code", exact: true }).click();
  await page.locator('textarea[aria-label="Generated JavaScript source"]').fill('import x from "https://example.com/x.js";\n');
  await viewStrip().getByRole("button", { name: "Build", exact: true }).click();
  await page.getByRole("button", { name: /^Run build$/ }).click();
  await page.waitForTimeout(5000);
  const logText = await page.locator('[aria-label="Build log"]').innerText().catch(() => "");
  const failedVisible = await page.getByText("failed", { exact: true }).isVisible().catch(() => false);
  assert(/remote imports are not allowed/i.test(logText) || failedVisible, `intentional build error surfaced understandably (log has message=${/remote imports/i.test(logText)}, failed=${failedVisible})`);

  // 7. Workspace persistence + reload restore (backend-backed).
  await page.waitForTimeout(1200);
  let persisted = null;
  for (let i = 0; i < 20; i++) {
    const res = await page.request.get(`${WEB}/api/projects/${projectId}/workspace`);
    const j = await res.json().catch(() => null);
    if (j && j.blocklyWorkspace) { persisted = j.blocklyWorkspace; break; }
    await page.waitForTimeout(300);
  }
  assert(!!persisted, "workspace persisted to backend");

  await page.reload({ waitUntil: "domcontentloaded", timeout: 45000 });
  await page.locator('button[data-mode-tab="blocks"]').waitFor({ state: "visible", timeout: 30000 }).catch(() => {});
  await page.locator('button[data-mode-tab="blocks"]').click().catch(() => {});
  await page.locator(".blocklyMainBackground").first().waitFor({ state: "visible", timeout: 30000 }).catch(() => {});
  assert(await page.locator(".blocklyMainBackground").first().isVisible().catch(() => false), "workspace restored after reload");

  // 8. Session still valid.
  const me = await page.request.get(`${WEB}/api/auth/me`);
  assert(me.status() === 200, `session valid after reload (me=${me.status()})`);

  console.log(`\nJOURNEY: ${pass} passed, ${fail} failed.`);
  if (pageErrors.length) console.log("page errors:", pageErrors.slice(0, 5).join(" | "));
} catch (e) {
  bad("HARNESS ERROR: " + (e && e.message ? e.message : e));
} finally {
  await browser.close();
}
if (fail > 0) process.exit(1);