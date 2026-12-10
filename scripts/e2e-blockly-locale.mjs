// BATCH 7.4.4 — Localization: the Blockly toolbox + block labels follow the
// active IDEAVEN language (id/en), not hardcoded English. Uses the no-auth
// /blockly playground (locale = local preference → browser).
import { chromium } from "playwright";

const WEB = process.argv[2] || "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (m, x = "") => { pass++; console.log("ok  " + m + (x ? ` (${x})` : "")); };
const bad = (m, x = "") => { fail++; console.log("FAIL " + m + (x ? ` (${x})` : "")); };
const check = (m, c, x = "") => (c ? ok(m, x) : bad(m, x));

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text()); });

async function toolboxNames(locale) {
  await page.goto(`${WEB}/blockly`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.evaluate((l) => window.localStorage.setItem("ideaven-locale", l), locale);
  await page.reload({ waitUntil: "networkidle", timeout: 45000 });
  await page.waitForFunction(
    () => document.querySelectorAll('[aria-label="Blockly block workspace"] .blocklyToolboxCategory').length > 0,
    { timeout: 15000 },
  ).catch(() => {});
  await page.waitForTimeout(400);
  return page.evaluate(() => {
    const host = document.querySelector('[aria-label="Blockly block workspace"]');
    if (!host) return null;
    return [...host.querySelectorAll(".blocklyToolboxCategory")].map((n) => n.textContent.trim());
  });
}

try {
  const en = await toolboxNames("en");
  console.log("EN categories:", JSON.stringify(en));
  check("EN: toolbox renders English categories", !!en && en.includes("Logic") && en.includes("Events") && en.includes("Navigation"), JSON.stringify(en));

  const id = await toolboxNames("id");
  console.log("ID categories:", JSON.stringify(id));
  if (errs.length) console.log("ERRORS:", JSON.stringify(errs.slice(0, 5)));
  check("ID: toolbox renders Indonesian categories", !!id && id.includes("Logika") && id.includes("Peristiwa") && id.includes("Navigasi"), JSON.stringify(id));
  check("ID: no English category leaks", !!id && !id.includes("Logic") && !id.includes("Events"), JSON.stringify(id));

  console.log(`\nLOCALE: ${pass} passed, ${fail} failed.`);
} catch (e) {
  bad("HARNESS: " + (e && e.message ? e.message : e));
} finally {
  await browser.close();
}
if (fail > 0) process.exit(1);