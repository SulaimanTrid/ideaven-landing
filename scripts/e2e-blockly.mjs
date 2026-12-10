// BATCH 4 — Blockly vertical-slice regression harness.
// Exercises the standalone /blockly playground (no auth): real workspace init,
// toolbox categories, code generation from a loaded workspace, sandboxed preview,
// manual-code out-of-sync warning, and save/reload persistence (localStorage).
//
// Run with the web dev server up:
//   node scripts/e2e-blockly.mjs [baseUrl]
// PLAYWRIGHT_MODULE may point at an installed Playwright outside the repo.
const pw = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const chromium = pw.chromium ?? pw.default?.chromium;

const BASE = process.argv[2] ?? "http://localhost:3000";
const issues = [];
const ok = (m) => console.log(`ok  ${m}`);
const bad = (m) => {
  issues.push(m);
  console.log(`ERR ${m}`);
};

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("pageerror", (e) => {
  // Blockly is browser-only; a page error here is a real regression.
  issues.push(`[pageerror] ${String(e).slice(0, 200)}`);
});

// A workspace with an "on start" hat containing a "set text" statement.
const WORKSPACE = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: "ideaven_on_start",
        x: 40,
        y: 40,
        inputs: {
          DO: {
            block: {
              type: "ideaven_set_text",
              fields: { COMPONENT: "appTitle", TEXT: "Built with Blockly!" },
            },
          },
        },
      },
    ],
  },
};

await page.goto(`${BASE}/blockly`, { waitUntil: "networkidle", timeout: 45000 });
// Wait for Blockly to inject + the handle to be published.
await page.waitForFunction(() => !!window.__ideavenBlockly, null, { timeout: 30000 });
await page.waitForSelector(".blocklyWorkspace", { timeout: 20000 });
ok("Blockly workspace mounted");

const toolboxText = await page.evaluate(() =>
  [...document.querySelectorAll(".blocklyTreeRow")].map((r) => r.textContent ?? "").join(" | "),
);
for (const cat of ["Logic", "Loops", "Math", "Text", "Lists", "Variables", "Functions", "Events", "UI", "Navigation", "Data"]) {
  if (toolboxText.includes(cat)) ok(`toolbox category ${cat}`);
  else bad(`toolbox missing ${cat}`);
}
await page.getByRole("button", { name: "Visual", exact: true }).click().catch(() => {});

// Opening a category shows a real flyout with draggable blocks (drag source).
await page.locator(".blocklyTreeRow", { hasText: "Events" }).first().click();
await page.waitForSelector(".blocklyFlyout .blocklyBlockCanvas", { state: "attached", timeout: 8000 });
const flyoutBlocks = await page.locator(".blocklyFlyout .blocklyBlockCanvas").count();
if (flyoutBlocks > 0) ok(`flyout offers draggable blocks (${flyoutBlocks})`);
else bad("Events flyout has no draggable blocks");

// Load a workspace and verify real code generation.
const code = await page.evaluate((ws) => {
  const h = window.__ideavenBlockly;
  h.load(ws);
  return h.code();
}, WORKSPACE);
if (/Ideaven\.onStart/.test(code) && /Ideaven\.setText\(['"]appTitle['"], ['"]Built with Blockly!['"]\)/.test(code)) {
  ok("code generation from loaded workspace");
} else {
  bad(`unexpected generated code: ${code.slice(0, 120)}`);
}

// Serialization round-trip.
const serialized = await page.evaluate(() => window.__ideavenBlockly.serialize());
if (serialized && serialized.blocks && serialized.blocks.blocks && serialized.blocks.blocks.length === 1) {
  ok("workspace JSON serialization");
} else {
  bad("serialization did not contain the loaded block");
}

// Sandboxed preview renders the generated result.
await page.getByRole("button", { name: "Preview", exact: true }).click();
await page.waitForSelector('iframe[title="Blockly app preview"]', { timeout: 10000 });
await page.waitForTimeout(1200);
const frame = page.frameLocator('iframe[title="Blockly app preview"]');
const title = await frame.locator("#appTitle").innerText().catch(() => "");
if (/Built with Blockly!/.test(title)) ok("preview ran generated code (text updated)");
else bad(`preview did not update #appTitle (got "${title}")`);
const errBox = await frame.locator("#__error").isVisible().catch(() => false);
if (!errBox) ok("preview has no runtime error");
else bad("preview reported a runtime error");

// Sandbox hardening: the preview iframe must be allow-scripts WITHOUT
// allow-same-origin (no parent/cookie/storage access from generated code).
const sandbox = await page.locator('iframe[title="Blockly app preview"]').getAttribute("sandbox");
if (sandbox === "allow-scripts") ok("preview iframe is sandboxed (allow-scripts only)");
else bad(`preview sandbox = ${sandbox}, want allow-scripts`);

// Preview cleanup: leaving the Preview tab removes the iframe.
await page.getByRole("button", { name: "Visual", exact: true }).click();
await page.waitForTimeout(300);
const iframeGone = (await page.locator('iframe[title="Blockly app preview"]').count()) === 0;
if (iframeGone) ok("preview iframe cleaned up on leave");
else bad("preview iframe not cleaned up");

// Repeated mount: navigating away and back remounts Blockly cleanly.
await page.goto(`${BASE}/`, { waitUntil: "networkidle", timeout: 45000 });
await page.goto(`${BASE}/blockly`, { waitUntil: "networkidle", timeout: 45000 });
await page.waitForFunction(() => !!window.__ideavenBlockly, null, { timeout: 30000 });
const remounted = await page.evaluate(() => !!window.__ideavenBlockly.serialize());
if (remounted) ok("Blockly remounts cleanly after navigation");
else bad("Blockly did not remount after navigation");

// Manual code edit marks the workspace out of sync.
await page.getByRole("button", { name: "Code", exact: true }).click();
const editor = page.locator('textarea[aria-label="Generated JavaScript source"]');
await editor.fill("// hand-edited\nIdeaven.changeScore(5);\n");
const syncBadge = await page.getByText(/out of sync/i).count();
if (syncBadge > 0) ok("manual edit marks blocks out of sync");
else bad("manual edit did not show out-of-sync warning");

// Save/reload persistence (localStorage, debounced 800ms).
await page.waitForTimeout(1200);
await page.reload({ waitUntil: "networkidle", timeout: 45000 });
await page.waitForFunction(() => !!window.__ideavenBlockly, null, { timeout: 30000 });
const restored = await page.evaluate(() => window.__ideavenBlockly.serialize());
if (restored && restored.blocks && restored.blocks.blocks && restored.blocks.blocks.length === 1) {
  ok("workspace restored after reload");
} else {
  bad("workspace not restored after reload");
}

// Responsive: no horizontal overflow at phone width.
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(600);
const px = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
if (px <= 0) ok("no horizontal overflow @390");
else bad(`horizontal overflow ${px}px @390`);

await browser.close();

if (issues.length > 0) {
  console.error(`\n${issues.length} issue(s):`);
  for (const i of issues) console.error(` - ${i}`);
  process.exit(1);
}
console.log("\nBATCH 4 Blockly harness: all checks passed.");