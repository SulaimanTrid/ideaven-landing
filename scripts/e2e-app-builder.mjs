const pw = await import("playwright");
const { chromium } = pw;

const WEB = "http://localhost:3000";

async function setDevAuth(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("ideaven:dev-developer-auth", "1");
  });
}

async function runAppBuilderTests() {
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

  await setDevAuth(page);
  await page.goto(`${WEB}/builder/new`, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);

  const title = await page.title();
  check("app-builder: page loads", title === "IDEAVEN Builder", title);

  // List all buttons to understand the UI
  const buttons = await page.locator('button').all();
  console.log(`  Found ${buttons.length} buttons total`);
  for (const btn of buttons) {
    const text = await btn.innerText().catch(() => "");
    const aria = await btn.getAttribute("aria-label").catch(() => "");
    const title = await btn.getAttribute("title").catch(() => "");
    if (text || aria || title) {
      console.log(`    button: text="${text}" aria="${aria}" title="${title}"`);
    }
  }

  // Try device preset buttons by role
  const deviceGroup = page.locator('[aria-label="Device preset"]').first();
  if (await deviceGroup.count() >= 1) {
    check("app-builder: device preset group found", true);
    const deviceButtons = deviceGroup.locator('button');
    const count = await deviceButtons.count();
    check(`app-builder: device preset buttons count`, count >= 1, `found ${count}`);
    
    // Click each device button
    for (let i = 0; i < count; i++) {
      const btn = deviceButtons.nth(i);
      const label = await btn.getAttribute("aria-label");
      await btn.click();
      await page.waitForTimeout(300);
      check(`app-builder: device ${label} clickable`, true);
    }
  } else {
    check("app-builder: device preset group found", false, "group not found - may be game project");
  }

  // Check canvas
  const canvas = page.locator('canvas, [data-canvas], .canvas').first();
  check("app-builder: canvas present", await canvas.count() >= 1, "not found");

  check("app-builder: no unexpected console errors", errors.filter(e => !e.includes("401")).length === 0, 
    `${errors.filter(e => !e.includes("401")).length} non-401 errors`);

  await page.screenshot({
    path: `artifacts/screenshots/batch-7-11-5/app-builder-desktop-light.png`,
    fullPage: true,
  });

  await context.close();
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

await runAppBuilderTests();
