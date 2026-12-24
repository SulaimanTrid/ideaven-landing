const pw = await import("playwright");
const { chromium } = pw;

const WEB = "http://localhost:3000";

async function runMotionAccessibilityTests() {
  const browser = await chromium.launch({ headless: true });
  let passed = 0, failed = 0;
  const check = (name, cond, detail = "") => {
    if (cond) { passed++; console.log(`  ok  ${name}`); }
    else { failed++; console.log(`FAIL  ${name} ${detail}`); }
  };

  // ---- Keyboard navigation: Tab order + focus rings ----
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));

    await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    // Tab through focusable elements
    await page.keyboard.press("Tab");
    await page.waitForTimeout(100);
    const focused1 = await page.evaluate(() => document.activeElement?.tagName);
    check("a11y: first tab focuses an element", focused1 !== "BODY" && focused1 !== "HTML", `got ${focused1}`);

    await page.keyboard.press("Tab");
    await page.waitForTimeout(100);
    const focused2 = await page.evaluate(() => document.activeElement?.tagName);
    check("a11y: second tab moves focus", focused2 !== focused1, `first=${focused1} second=${focused2}`);

    // Check for focus-ring class on focused element
    const hasFocusRing = await page.evaluate(() => {
      const el = document.activeElement;
      return el ? el.classList.contains("focus-ring-violet") || el.classList.contains("focus-ring") : false;
    });
    check("a11y: focus ring visible on focused element", hasFocusRing, "no focus ring class");

    check("a11y: no console errors", errors.length === 0, `${errors.length} errors`);
    await context.close();
  }

  // ---- Reduced motion: all transitions collapse ----
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));

    await page.goto(`${WEB}/no-such-page`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);

    const button = page.locator("a.bg-violet-deep").first();
    if (await button.count() >= 1) {
      const durations = await button.evaluate((el) => getComputedStyle(el).transitionDuration);
      const allZero = durations.split(",").every((d) => parseFloat(d.trim()) <= 0.001);
      check("a11y: reduced motion collapses button transitions", allZero, `durations=${durations}`);
    } else {
      check("a11y: reduced motion button found", false, "not found");
    }

    await page.goto(`${WEB}/`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);
    const revealOpacity = await page.locator("[data-reveal]").first().evaluate((el) => {
      return el ? getComputedStyle(el).opacity : "no-element";
    });
    check("a11y: reveals show immediately under reduced motion", revealOpacity === "1", `opacity=${revealOpacity}`);

    check("a11y: no console errors", errors.length === 0, `${errors.length} errors`);
    await context.close();
  }

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

await runMotionAccessibilityTests();
