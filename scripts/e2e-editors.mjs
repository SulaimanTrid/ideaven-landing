const pw = await import("playwright");
const { chromium } = pw;

const WEB = "http://localhost:3000";
const API = "http://localhost:8090";

async function setDevAuth(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("ideaven:dev-developer-auth", "1");
  });
}

async function doDevLogin(page) {
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  const devLoginBtn = page.locator('button:has-text("Developer mode"), button:has-text("Developer")').first();
  if (await devLoginBtn.count() >= 1) {
    await devLoginBtn.click();
    await page.waitForTimeout(2000);
  }
}

async function createProjectViaAPI(page) {
  // Make the API call from within the browser page context so session cookies are sent
  const result = await page.evaluate(async () => {
    const res = await fetch('http://localhost:8090/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        name: 'E2E 3D Test Project',
        type: '3d',
        description: 'E2E test project',
        template: '',
      }),
    });
    const body = await res.json();
    return { status: res.status, body };
  });
  console.log('Create project status:', result.status);
  console.log('Create project body:', JSON.stringify(result.body).substring(0, 500));
  return result.body;
}

async function runAllEditorTests() {
  const browser = await chromium.launch({ headless: true });
  let passed = 0, failed = 0;
  const check = (name, cond, detail = "") => {
    if (cond) { passed++; console.log(`  ok  ${name}`); }
    else { failed++; console.log(`FAIL  ${name} ${detail}`); }
  };

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));

  // Step 1: Dev login
  await doDevLogin(page);

  // Step 2: Create a project
  const project = await createProjectViaAPI(page);
  let projectId = null;
  if (project.project) {
    projectId = project.project.id;
    check("project: created", true, `id=${projectId}`);
  } else {
    check("project: created", false, "no project in response");
  }

  if (!projectId) {
    await browser.close();
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(1);
  }

  // Step 3: Test App Builder with real project
  console.log("\n=== App Builder E2E ===");
  await page.goto(`${WEB}/builder/${projectId}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);

  check("app-builder: page loads", await page.title().then(t => t.includes("Builder")), await page.title());
  check("app-builder: not error page", !(await page.locator('body').innerText()).includes("could not be opened"), "error message found");

  // Device presets (app/game only; hidden for 3D projects)
  const deviceGroup = page.locator('[aria-label="Device preset"]').first();
  if (await deviceGroup.count() >= 1) {
    const deviceButtons = deviceGroup.locator('button');
    const count = await deviceButtons.count();
    check(`app-builder: ${count} device preset buttons`, count >= 1);

    for (let i = 0; i < count; i++) {
      const btn = deviceButtons.nth(i);
      const label = await btn.getAttribute("aria-label");
      await btn.click();
      await page.waitForTimeout(300);
      check(`app-builder: ${label} device selected`, await btn.getAttribute("aria-pressed") === "true");
    }
  } else {
    const modeIdentity = page.locator('[data-mode-identity="3d-scene"]').first();
    check("app-builder: 3D mode identity (device presets hidden for 3D)", await modeIdentity.count() >= 1, "neither device presets nor 3D identity found");
  }

  // Canvas
  check("app-builder: canvas present", await page.locator('[data-canvas-grid], [data-viewport-3d-shell], .bg-canvas').count() >= 1, "not found");

  // Preview button
  check("app-builder: preview button", await page.locator('[data-play-button], button:has-text("Preview")').count() >= 1, "not found");

  await page.screenshot({ path: 'artifacts/screenshots/batch-7-11-5/app-builder-desktop-light.png', fullPage: true });

  // Step 4: Test Blockly
  console.log("\n=== Blockly E2E ===");
  await page.goto(`${WEB}/blockly`, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);

  check("blockly: page loads", await page.locator('.blocklySvg, svg').count() >= 1, "Blockly workspace not found");
  check("blockly: workspace SVG", await page.locator('.blocklySvg, svg').count() >= 1, "not found");
  check("blockly: toolbox", await page.locator('.blocklyToolboxDiv, .blocklyToolbox').count() >= 1, "not found");
  check("blockly: categories", await page.locator('.blocklyTreeRoot, [role="treeitem"]').count() >= 1, "not found");

  await page.screenshot({ path: 'artifacts/screenshots/batch-7-11-5/blockly-desktop-light.png', fullPage: true });

  // Step 5: Test 3D Engine
  console.log("\n=== 3D Engine E2E ===");
  await page.goto(`${WEB}/builder/${projectId}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);

  const canvas3d = page.locator('canvas').first();
  check("3d-engine: WebGL canvas", await canvas3d.count() >= 1, "not found");

  const toolbar3d = page.locator('[data-3d-toolbar], [role="toolbar"]').first();
  check("3d-engine: toolbar", await toolbar3d.count() >= 1, "not found");

  const tools = ['select', 'move', 'rotate', 'scale'];
  for (const tool of tools) {
    const btn = page.locator(`[data-tool="${tool}"]`).first();
    check(`3d-engine: ${tool} tool`, await btn.count() >= 1, "not found");
    if (await btn.count() >= 1) {
      await btn.click({ force: true });
      await page.waitForTimeout(300);
    }
  }

  const toggles = ['snap', 'grid', 'colliders'];
  for (const toggle of toggles) {
    const btn = page.locator(`[data-toggle="${toggle}"]`).first();
    check(`3d-engine: ${toggle} toggle`, await btn.count() >= 1, "not found");
    if (await btn.count() >= 1) {
      await btn.click({ force: true });
      await page.waitForTimeout(300);
    }
  }

  const actions = ['frame-selected', 'frame-all', 'reset-view'];
  for (const action of actions) {
    const btn = page.locator(`[data-action="${action}"]`).first();
    check(`3d-engine: ${action} button`, await btn.count() >= 1, "not found");
    if (await btn.count() >= 1) {
      await btn.click({ force: true });
      await page.waitForTimeout(300);
    }
  }

  await page.screenshot({ path: 'artifacts/screenshots/batch-7-11-5/3d-engine-desktop-light.png', fullPage: true });

  // Step 6: Test Dashboard
  console.log("\n=== Dashboard E2E ===");
  await page.goto(`${WEB}/dashboard`, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);

  check("dashboard: page loads", await page.title().then(t => t.includes("Dashboard")), await page.title());
  await page.screenshot({ path: 'artifacts/screenshots/batch-7-11-5/dashboard-desktop-light.png', fullPage: true });

  // Step 7: Test Settings
  console.log("\n=== Settings E2E ===");
  await page.goto(`${WEB}/settings`, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);

  check("settings: page loads", await page.title().then(t => t.includes("Settings")), await page.title());
  await page.screenshot({ path: 'artifacts/screenshots/batch-7-11-5/settings-desktop-light.png', fullPage: true });

  // Check for non-401 console errors
  check("no unexpected console errors", errors.filter(e => !e.includes("401")).length === 0,
    `${errors.filter(e => !e.includes("401")).length} non-401 errors`);

  await context.close();
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

await runAllEditorTests();
