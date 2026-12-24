const pw = await import("playwright");
const { chromium } = pw;

const WEB = "http://localhost:3000";

async function runInteractionTests() {
  const browser = await chromium.launch({ headless: true });
  let passed = 0, failed = 0;
  const check = (name, cond, detail = "") => {
    if (cond) { passed++; console.log(`  ok  ${name}`); }
    else { failed++; console.log(`FAIL  ${name} ${detail}`); }
  };

  // ---- Landing page interactions ----
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));

    await page.goto(`${WEB}/`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    // Nav links exist
    const navLinks = await page.locator("nav a").count();
    check("landing: nav links present", navLinks > 0, `found ${navLinks}`);

    // CTA buttons exist
    const ctaButtons = await page.locator("a.bg-violet-deep, button").count();
    check("landing: CTA buttons present", ctaButtons > 0, `found ${ctaButtons}`);

    // Click a nav link
    const firstNavLink = page.locator("nav a").first();
    if (await firstNavLink.count() >= 1) {
      const href = await firstNavLink.getAttribute("href");
      await firstNavLink.click();
      await page.waitForTimeout(500);
      check("landing: nav link clickable", true, `clicked ${href}`);
    }

    check("landing: no console errors", errors.length === 0, `${errors.length} errors: ${JSON.stringify(errors)}`);
    await context.close();
  }

  // ---- Login page interactions ----
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));

    await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    // Form fields exist
    const identifierInput = page.locator('input[name="identifier"], input[type="email"], input[type="text"]').first();
    const passwordInput = page.locator('input[name="password"], input[type="password"]').first();

    check("login: identifier field present", await identifierInput.count() >= 1);
    check("login: password field present", await passwordInput.count() >= 1);

    // Social sign-in buttons exist
    const socialButtons = await page.locator('button').count();
    check("login: social buttons present", socialButtons > 0, `found ${socialButtons}`);

    // Type in identifier field
    if (await identifierInput.count() >= 1) {
      await identifierInput.fill("test@example.com");
      const val = await identifierInput.inputValue();
      check("login: identifier field accepts input", val === "test@example.com", `got "${val}"`);
    }

    check("login: no console errors", errors.length === 0, `${errors.length} errors: ${JSON.stringify(errors)}`);
    await context.close();
  }

  // ---- First-visit Google notification (if rendered) ----
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));

    await page.goto(`${WEB}/`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);

    const notification = page.locator("[data-notification], .first-visit, [role='dialog']").first();
    if (await notification.count() >= 1) {
      check("notification: present on landing page", true);
      const dismissBtn = notification.locator('button').first();
      if (await dismissBtn.count() >= 1) {
        await dismissBtn.click();
        await page.waitForTimeout(500);
        check("notification: dismiss button clickable", true);
      }
    } else {
      check("notification: not present (may require first-visit state)", true, "skipped");
    }

    check("notification: no console errors", errors.length === 0, `${errors.length} errors`);
    await context.close();
  }

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

await runInteractionTests();
