const pw = await import("playwright");
const { chromium } = pw;

const WEB = "http://localhost:3000";
const OUT = "artifacts/screenshots/batch-7-11-5";

const PAGES = [
  { path: "/", name: "landing" },
  { path: "/login", name: "login" },
  { path: "/dashboard", name: "dashboard" },
  { path: "/settings", name: "settings" },
  { path: "/blockly", name: "blockly" },
];

async function run() {
  const fs = await import("fs");
  await fs.promises.mkdir(OUT, { recursive: true });

  const browser = await chromium.launch({ headless: true });

  for (const { path, name } of PAGES) {
    for (const theme of ["light", "dark"]) {
      const context = await chromium.launch({ headless: true });
      const page = await context.newPage({
        colorScheme: theme === "dark" ? "dark" : "light",
      });

      await page.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(2000);

      await page.screenshot({
        path: `${OUT}/${name}-desktop-${theme}.png`,
        fullPage: true,
      });

      await context.close();
    }
  }

  // Mobile screenshots (light theme)
  for (const { path, name } of PAGES) {
    const context = await chromium.launch({ headless: true });
    const page = await context.newPage({
      viewport: { width: 390, height: 844 },
      colorScheme: "light",
    });

    await page.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: `${OUT}/${name}-mobile-light.png`,
      fullPage: true,
    });

    await context.close();
  }

  await browser.close();
  console.log(`Screenshots saved to ${OUT}/`);
}

await run();
