const pw = await import("playwright");
const { chromium } = pw;

const WEB = "http://localhost:3000";

async function setDevAuth(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("ideaven:dev-developer-auth", "1");
  });
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

await setDevAuth(page);
await page.goto(`${WEB}/builder/new`, { waitUntil: "networkidle" });
await page.waitForTimeout(3000);

console.log('URL:', page.url());
console.log('Title:', await page.title());
console.log('Body text:', (await page.locator('body').innerText()).substring(0, 500));
console.log('Buttons:', await page.locator('button').count());
console.log('Links:', await page.locator('a').count());
console.log('Canvas elements:', await page.locator('canvas').count());
console.log('Main content:', (await page.locator('main').innerText()).substring(0, 500));

await page.screenshot({ path: 'artifacts/screenshots/batch-7-11-5/app-builder-debug.png', fullPage: true });
await browser.close();
