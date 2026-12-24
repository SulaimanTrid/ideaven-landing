const pw = await import("playwright");
const { chromium } = pw;

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

const PUBLIC_PAGES = [
  { path: "/", name: "landing" },
  { path: "/login", name: "login" },
];

const AUTH_PAGES = [
  { path: "/dashboard", name: "dashboard" },
  { path: "/builder/new", name: "app-builder" },
  { path: "/settings", name: "settings" },
];

const WEB = "http://localhost:3000";

async function setDevAuth(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("ideaven:dev-developer-auth", "1");
  });
}

async function captureScreenshots() {
  const browser = await chromium.launch({ headless: true });
  let passed = 0, failed = 0;

  for (const viewport of [DESKTOP, MOBILE]) {
    const label = viewport.width >= 768 ? "desktop" : "mobile";
    for (const scheme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport,
        colorScheme: scheme === "dark" ? "dark" : "light",
      });

      // Public pages (no auth needed)
      for (const { path, name } of PUBLIC_PAGES) {
        const page = await context.newPage();
        try {
          await page.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
          await page.waitForTimeout(1000);
          await page.screenshot({
            path: `artifacts/screenshots/${name}-${label}-${scheme}.png`,
            fullPage: true,
          });
          console.log(`  ok  ${name}-${label}-${scheme}`);
          passed++;
        } catch (e) {
          console.log(`FAIL  ${name}-${label}-${scheme}: ${e.message}`);
          failed++;
        } finally {
          await page.close();
        }
      }

      // Auth pages (dev auth bypass)
      for (const { path, name } of AUTH_PAGES) {
        const page = await context.newPage();
        try {
          await setDevAuth(page);
          await page.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
          await page.waitForTimeout(1500);
          await page.screenshot({
            path: `artifacts/screenshots/${name}-${label}-${scheme}.png`,
            fullPage: true,
          });
          console.log(`  ok  ${name}-${label}-${scheme}`);
          passed++;
        } catch (e) {
          console.log(`FAIL  ${name}-${label}-${scheme}: ${e.message}`);
          failed++;
        } finally {
          await page.close();
        }
      }

      await context.close();
    }
  }

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

await captureScreenshots();
