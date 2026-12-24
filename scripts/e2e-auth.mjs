const pw = await import("playwright");
const { chromium } = pw;

const WEB = "http://localhost:3000";

async function setDevAuth(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("ideaven:dev-developer-auth", "1");
  });
}

async function runAuthTests() {
  const browser = await chromium.launch({ headless: true });
  let passed = 0, failed = 0;
  const check = (name, cond, detail = "") => {
    if (cond) { passed++; console.log(`  ok  ${name}`); }
    else { failed++; console.log(`FAIL  ${name} ${detail}`); }
  };

  const AUTH_PAGES = [
    { path: "/dashboard", name: "dashboard" },
    { path: "/builder/new", name: "app-builder" },
    { path: "/settings", name: "settings" },
  ];

  for (const { path, name } of AUTH_PAGES) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));

    await setDevAuth(page);
    await page.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);

    const title = await page.title();
    check(`${name}: page loads (title="${title}")`, title !== "" && !title.includes("500"), title);

    const bodyText = await page.locator("body").innerText();
    check(`${name}: not a 500 error page`, !bodyText.includes("Internal Server Error"), bodyText.substring(0, 200));
    check(`${name}: no console errors`, errors.length === 0, `${errors.length} errors: ${JSON.stringify(errors)}`);

    await page.screenshot({
      path: `artifacts/screenshots/batch-7-11-5/${name}-desktop-light.png`,
      fullPage: true,
    });

    await context.close();
  }

  // Mobile versions
  for (const { path, name } of AUTH_PAGES) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await setDevAuth(page);
    await page.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: `artifacts/screenshots/batch-7-11-5/${name}-mobile-light.png`,
      fullPage: true,
    });
    await context.close();
  }

  // Dark theme versions
  for (const { path, name } of AUTH_PAGES) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
    const page = await context.newPage();
    await setDevAuth(page);
    await page.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: `artifacts/screenshots/batch-7-11-5/${name}-desktop-dark.png`,
      fullPage: true,
    });
    await context.close();
  }

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

await runAuthTests();
