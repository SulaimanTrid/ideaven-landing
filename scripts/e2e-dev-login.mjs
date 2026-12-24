const pw = await import("playwright");
const { chromium } = pw;

const WEB = "http://localhost:3000";

async function runDevLoginTests() {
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

  // Step 1: Go to login page
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  check("login: page loads", await page.title().then(t => t.includes("Login")), await page.title());

  // Step 2: Click developer login button
  const devLoginBtn = page.locator('button:has-text("Developer mode"), button:has-text("Developer")').first();
  if (await devLoginBtn.count() >= 1) {
    await devLoginBtn.click();
    await page.waitForTimeout(2000);
    check("login: dev login button clicked", true);
  } else {
    check("login: dev login button found", false, "not found");
    // List all buttons
    const buttons = await page.locator('button').all();
    for (const btn of buttons) {
      const text = await btn.innerText().catch(() => "");
      console.log(`  button: "${text}"`);
    }
  }

  // Step 3: Check if we're redirected to dashboard
  await page.waitForTimeout(2000);
  const url = page.url();
  check("login: redirected after dev login", url.includes("/dashboard"), url);

  // Step 4: Try accessing builder
  await page.goto(`${WEB}/builder/new`, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);
  const builderUrl = page.url();
  console.log('Builder URL:', builderUrl);
  const builderTitle = await page.title();
  console.log('Builder title:', builderTitle);
  check("builder: page loads", builderTitle === "IDEAVEN Builder", builderTitle);

  await page.screenshot({ path: 'artifacts/screenshots/batch-7-11-5/app-builder-after-dev-login.png', fullPage: true });

  await context.close();
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

await runDevLoginTests();
