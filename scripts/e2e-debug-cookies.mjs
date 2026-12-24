const pw = await import("playwright");
const { chromium } = pw;

const WEB = "http://localhost:3000";

async function doDevLogin(page) {
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  const devLoginBtn = page.locator('button:has-text("Developer mode"), button:has-text("Developer")').first();
  if (await devLoginBtn.count() >= 1) {
    await devLoginBtn.click();
    await page.waitForTimeout(3000);
  }
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

await doDevLogin(page);

// Check cookies
const cookies = await context.cookies();
console.log('Cookies:', JSON.stringify(cookies, null, 2));

// Check localStorage
const devAuth = await page.evaluate(() => window.localStorage.getItem('ideaven:dev-developer-auth'));
console.log('Dev auth flag:', devAuth);

// Try API call from page context
const result = await page.evaluate(async () => {
  const res = await fetch('http://127.0.0.1:8090/api/auth/me', {
    credentials: 'include',
  });
  const body = await res.json();
  return { status: res.status, body };
});
console.log('Auth/me from page:', JSON.stringify(result));

await browser.close();
