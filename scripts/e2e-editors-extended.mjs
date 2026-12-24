const pw = await import("playwright");
const { chromium } = pw;

const WEB = "http://localhost:3000";
const API = "http://localhost:8090";

async function setDevAuth(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("ideaven:dev-developer-auth", "1");
  });
}

async function createProjectViaAPI(page, type = "game") {
  const result = await page.evaluate(async ({ type }) => {
    const res = await fetch('http://localhost:8090/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        name: 'E2E ' + type + ' Project',
        type: type,
        description: 'E2E test project',
        template: '',
      }),
    });
    const body = await res.json();
    return { status: res.status, body };
  }, { type });
  console.log(`Create project (${type}) status:`, result.status);
  return result.body;
}

async function runAll() {
  const browser = await chromium.launch({ headless: true });
  let passed = 0, failed = 0;
  const check = (name, cond, detail = "") => {
    if (cond) { passed++; console.log(`  ok  ${name}`); }
    else { failed++; console.log(`FAIL  ${name} ${detail}`); }
  };

  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));

  // Step 1: Dev login
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  const devLoginBtn = page.locator('button:has-text("Developer mode"), button:has-text("Developer")').first();
  if (await devLoginBtn.count() >= 1) {
    await devLoginBtn.click();
    await page.waitForTimeout(2000);
  }

  // Step 2: Create a game project (for 2D engine)
  const project = await createProjectViaAPI(page, "game");
  let projectId = null;
  if (project.project) {
    projectId = project.project.id;
    check("project: created", true, `id=${projectId}`);
  } else {
    check("project: created", false, "no project in response");
    await browser.close();
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(1);
  }

  // ============================================================
  // SPRITE EDITOR (Asset Studio)
  // ============================================================
  console.log("\n=== Sprite Editor (Asset Studio) E2E ===");
  await page.goto(`${WEB}/builder/${projectId}/asset-studio`, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);

  check("sprite-editor: page loads", await page.locator('h1:has-text("Asset Studio")').count() >= 1, "not found");

  // Create a sprite first (welcome screen shows "New sprite" form)
  const createSpriteBtn = page.locator('button:has-text("Create sprite")').first();
  if (await createSpriteBtn.count() >= 1) {
    // Enter sprite name
    const nameInput = page.locator('#sprite-name').first();
    if (await nameInput.count() >= 1) {
      await nameInput.fill('E2E Sprite');
    }

    // Select a canvas size (first one)
    const sizeBtns = page.locator('button[aria-pressed]').first();
    if (await sizeBtns.count() >= 1) {
      await sizeBtns.click({ force: true });
    }

    // Click Create sprite
    await createSpriteBtn.click({ force: true });
    await page.waitForTimeout(3000);
  }

  check("sprite-editor: canvas present", await page.locator('canvas').count() >= 1, "no canvas after sprite creation");

  // Tool buttons - labels include key hints like "Pencil (B)"
  const toolLabels = ["Pencil", "Eraser", "Line", "Rectangle", "Circle", "Fill", "Color picker", "Text"];
  for (const label of toolLabels) {
    const btn = page.locator(`button[aria-label^="${label}"]`).first();
    check(`sprite-editor: tool ${label}`, await btn.count() >= 1, `not found (${label}*)`);
    if (await btn.count() >= 1) {
      await btn.click({ force: true });
      await page.waitForTimeout(200);
    }
  }

  // Selection ops
  const selectionOps = ["Flip horizontal", "Flip vertical", "Rotate 90°", "Delete selection"];
  for (const label of selectionOps) {
    const btn = page.locator(`button[aria-label="${label}"]`).first();
    check(`sprite-editor: ${label}`, await btn.count() >= 1, `not found`);
    if (await btn.count() >= 1) {
      await btn.click({ force: true });
      await page.waitForTimeout(200);
    }
  }

  // Color picker
  const colorPicker = page.locator('input[type="color"]').first();
  check("sprite-editor: color picker", await colorPicker.count() >= 1, "not found");

  // Animation play/pause
  const playBtn = page.locator('button[aria-label="Play"], button[aria-label="Pause"]').first();
  check("sprite-editor: animation play/pause", await playBtn.count() >= 1, "not found");

  await page.screenshot({ path: 'artifacts/screenshots/batch-7-11-5/sprite-editor-desktop-light.png', fullPage: true });

  // ============================================================
  // 2D ENGINE / SCENE EDITOR (inside Builder)
  // ============================================================
  console.log("\n=== 2D Engine / Scene Editor E2E ===");
  await page.goto(`${WEB}/builder/${projectId}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(5000);

  check("2d-engine: builder page loads", await page.title().then(t => t.includes("Builder")), await page.title());
  check("2d-engine: not error page", !(await page.locator('body').innerText()).includes("could not be opened"), "error message found");

  // Canvas present
  check("2d-engine: canvas present", await page.locator('canvas, [data-viewport-3d-shell], .bg-canvas').count() >= 1, "not found");

  // Scene editor - check if SceneEditor is rendering (game project has scene screen)
  const sceneCanvas = page.locator('[aria-label="Sprite canvas"], canvas, [data-canvas-grid], .bg-canvas').first();
  check("2d-engine: scene canvas", await sceneCanvas.count() >= 1, "not found");

  // Tilemap tools (aria-label="Tilemap tools") — only appear when a tilemap
  // entity is selected; default game screen has no tilemap entity.
  const tilemapGroup = page.locator('[aria-label="Tilemap tools"]').first();
  const hasTilemap = await tilemapGroup.count() >= 1;
  console.log(`  info  2d-engine: tilemap tools ${hasTilemap ? "available" : "not available by default (requires tilemap entity selection)"}`);
  if (hasTilemap) {
    const tileButtons = tilemapGroup.locator('button');
    const count = await tileButtons.count();
    check(`2d-engine: ${count} tilemap tool buttons`, count >= 1);
    for (let i = 0; i < count; i++) {
      const btn = tileButtons.nth(i);
      await btn.click({ force: true });
      await page.waitForTimeout(200);
    }
  }

  // Inspector collision settings — only appear when an entity is selected.
  // Default game screen has no entities, so these are not available.
  const colliderType = page.locator('[aria-label="Collider type"]').first();
  const hasCollider = await colliderType.count() >= 1;
  console.log(`  info  2d-engine: collider type ${hasCollider ? "available" : "not available by default (requires entity selection)"}`);
  const bodyType = page.locator('[aria-label="Body type"]').first();
  const hasBody = await bodyType.count() >= 1;
  console.log(`  info  2d-engine: body type ${hasBody ? "available" : "not available by default (requires entity selection)"}`);
  const gravityToggle = page.locator('[aria-label="Affected by gravity"]').first();
  const hasGravity = await gravityToggle.count() >= 1;
  console.log(`  info  2d-engine: gravity toggle ${hasGravity ? "available" : "not available by default (requires entity selection)"}`);

  await page.screenshot({ path: 'artifacts/screenshots/batch-7-11-5/2d-engine-desktop-light.png', fullPage: true });

  // ============================================================
  // ASSET MANAGER (inside Builder)
  // ============================================================
  console.log("\n=== Asset Manager E2E ===");
  // At 1920px, Assets button should be inline (2xl:flex threshold is 1536px)
  const assetsBtn = page.locator('button:has-text("Assets")').first();
  check("asset-manager: assets button", await assetsBtn.count() >= 1, "not found (may be in overflow menu below 2xl)");
  if (await assetsBtn.count() >= 1 && await assetsBtn.isVisible()) {
    await assetsBtn.click({ force: true });
    await page.waitForTimeout(1000);

    check("asset-manager: panel opens", await page.locator('[aria-label="Close Assets"]').count() >= 1, "panel not open");
    check("asset-manager: upload/input", await page.locator('input[type="file"]').count() >= 1, "no file input");

    // Close assets panel
    const closeAssets = page.locator('[aria-label="Close Assets"]').first();
    if (await closeAssets.count() >= 1) {
      await closeAssets.click({ force: true });
      await page.waitForTimeout(500);
    }
  }

  await page.screenshot({ path: 'artifacts/screenshots/batch-7-11-5/asset-manager-desktop-light.png', fullPage: true });

  // ============================================================
  // AI ASSISTANT (inside Builder)
  // ============================================================
  console.log("\n=== AI Assistant E2E ===");
  const aiBtn = page.locator('button[aria-label="Ask AI"]').first();
  check("ai-assistant: ask AI button", await aiBtn.count() >= 1, "not found");
  if (await aiBtn.count() >= 1 && await aiBtn.isVisible()) {
    await aiBtn.click({ force: true });
    await page.waitForTimeout(1000);

    check("ai-assistant: panel opens", await page.locator('[aria-label="Close Ask AI"]').count() >= 1, "panel not open");
    check("ai-assistant: chat input", await page.locator('textarea, input[type="text"], [role="textbox"]').count() >= 1, "no chat input");
    check("ai-assistant: model tier", await page.locator('[role="radiogroup"]').count() >= 1, "no model tier");

    // Close AI panel
    const closeAI = page.locator('[aria-label="Close Ask AI"]').first();
    if (await closeAI.count() >= 1) {
      await closeAI.click({ force: true });
      await page.waitForTimeout(500);
    }
  }

  await page.screenshot({ path: 'artifacts/screenshots/batch-7-11-5/ai-assistant-desktop-light.png', fullPage: true });

  // Check for non-401 console errors
  check("no unexpected console errors", errors.filter(e => !e.includes("401")).length === 0,
    `${errors.filter(e => !e.includes("401")).length} non-401 errors`);

  await context.close();
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

await runAll();
