// IDEAVEN — UX visual QA + Logic Graph functional QA via the real browser.
// Requires: web dev server on :3000 and Go API on :8090 (dev admin enabled).
// Run: node scripts/e2e-ux-visual-qa.mjs
import { chromium } from "playwright";
import fs from "node:fs";

const WEB = process.env.WEB_URL || "http://127.0.0.1:3000";
const OUT = "docs/release/qa-evidence";
fs.mkdirSync(OUT, { recursive: true });

const results = [];
let pass = 0;
let fail = 0;
function check(name, cond, detail = "") {
  if (cond) {
    pass++;
    results.push({ ok: true, name, detail: String(detail) });
    console.log(`ok   ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    fail++;
    results.push({ ok: false, name, detail: String(detail) });
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
function note(name, detail = "") {
  results.push({ ok: true, note: true, name, detail: String(detail) });
  console.log(`note ${name}${detail ? ` — ${detail}` : ""}`);
}
const shot = (page, name, opts = {}) =>
  page.screenshot({ path: `${OUT}/${name}.png`, fullPage: opts.fullPage ?? false });
const wait = (page, ms) => page.waitForTimeout(ms);

async function login(page) {
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle", timeout: 60000 });
  await page.locator('input[name="identifier"]').fill("admin");
  await page.locator('input[name="password"]').fill("admin");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/dashboard/, { timeout: 30000 });
}

async function overflowPx(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}
async function contrastReport(page, label, max = 120) {
  const report = await page.evaluate((max) => {
    const parse = (c) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(",").map((x) => parseFloat(x.trim()));
      return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 };
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a, b) => {
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const bgOf = (el) => {
      let node = el;
      while (node && node !== document.documentElement) {
        const cs = getComputedStyle(node);
        if (cs.backgroundImage && cs.backgroundImage !== "none") return null;
        const bg = parse(cs.backgroundColor);
        if (bg && bg.a >= 0.95) return bg;
        node = node.parentElement;
      }
      const root = parse(getComputedStyle(document.documentElement).backgroundColor);
      return root && root.a >= 0.95 ? root : { r: 255, g: 255, b: 255, a: 1 };
    };
    const els = [...document.querySelectorAll("body *")];
    const seen = new Set();
    const out = [];
    let sampled = 0;
    for (const el of els) {
      if (sampled >= max || out.length >= 12) break;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) < 0.5) continue;
      if (typeof el.checkVisibility === "function" && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4 || rect.bottom < 0 || rect.top > innerHeight) continue;
      const direct = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
      if (!direct) continue;
      const text = el.innerText?.trim().slice(0, 40);
      if (!text) continue;
      const fg = parse(style.color);
      const bg = bgOf(el);
      if (!fg || !bg) continue;
      const key = `${style.color}|${style.fontSize}|${bg.r},${bg.g},${bg.b}`;
      if (seen.has(key)) continue;
      seen.add(key);
      sampled++;
      const r = ratio(fg, bg);
      const size = parseFloat(style.fontSize);
      const bold = parseInt(style.fontWeight, 10) >= 700;
      const large = size >= 24 || (size >= 18.66 && bold);
      const need = large ? 3 : 4.5;
      if (r < need) {
        out.push({ text, ratio: Math.round(r * 100) / 100, need, fg: style.color, bg: `rgb(${bg.r},${bg.g},${bg.b})`, size, sel: el.tagName + (el.className && typeof el.className === "string" ? "." + el.className.split(" ").slice(0, 2).join(".") : "") });
      }
    }
    return { sampled, out };
  }, max);
  note(`contrast ${label}`, `sampled ${report.sampled} distinct text styles, ${report.out.length} below WCAG AA`);
  if (report.out.length) note(`contrast ${label} below AA examples`, JSON.stringify(report.out.slice(0, 6)));
  return report;
}

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e)));
const consoleErrors = [];
page.on("console", (m) => { if (m.type() === "error" && !/401|Failed to load resource/.test(m.text())) consoleErrors.push(m.text().slice(0, 200)); });

// ===========================================================================
// PHASE 2 — Theme switch (unauthenticated /login page)
// ===========================================================================
console.log("\n=== THEME SWITCH (dashboard, 1440x900) ===");
await login(page);
await page.goto(`${WEB}/dashboard`, { waitUntil: "networkidle", timeout: 60000 });
await wait(page, 900);
await page.waitForSelector('[data-theme-toggle="true"]:visible');
const sidebarToggleVisible = await page.locator('[data-theme-toggle="true"]:visible').count();
check("theme: one pill toggle visible in dashboard sidebar (desktop)", sidebarToggleVisible === 1, `${sidebarToggleVisible} visible`);
await shot(page, "02a-dashboard-light");
const thumbX = () =>
  page.evaluate(() => {
    const t = document.querySelector('[data-theme-thumb="true"]');
    const m = new DOMMatrixReadOnly(getComputedStyle(t).transform);
    return Math.round(m.m41 * 100) / 100;
  });
const themeState = () =>
  page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: localStorage.getItem("ideaven-theme"),
    lightPressed: document.querySelector('[data-theme-option="light"]')?.getAttribute("aria-pressed"),
    darkPressed: document.querySelector('[data-theme-option="dark"]')?.getAttribute("aria-pressed"),
    bg: getComputedStyle(document.body).backgroundColor,
  }));
const lightTheme = await themeState();
check("theme: default light on first visit", lightTheme.theme === "light" && lightTheme.lightPressed === "true", JSON.stringify(lightTheme));
const x0 = await thumbX();
await page.locator('[data-theme-toggle="true"]:visible [data-theme-option="dark"]').click();
await wait(page, 35);
const xMid = await thumbX();
await wait(page, 60);
const xMid2 = await thumbX();
await wait(page, 250);
const xEnd = await thumbX();
const darkTheme = await themeState();
check("theme: light → dark sets html[data-theme=dark] + stores preference", darkTheme.theme === "dark" && darkTheme.stored === "dark" && darkTheme.darkPressed === "true", JSON.stringify(darkTheme));
check("theme: thumb animates (intermediate positions), ends at 60px", x0 === 0 && xEnd === 60 && (xMid > 0 && xMid < 60 || xMid2 > 0 && xMid2 < 60), `x0=${x0} xMid=${xMid} xMid2=${xMid2} xEnd=${xEnd}`);
check("theme: background changes with theme", lightTheme.bg !== darkTheme.bg, `${lightTheme.bg} → ${darkTheme.bg}`);
await shot(page, "01-login-dark");

// dark → light with 240ms animation
const t0 = Date.now();
await page.locator('[data-theme-toggle="true"]:visible [data-theme-option="light"]').click();
await wait(page, 35);
const backMid = await thumbX();
await wait(page, 320);
const backEnd = await thumbX();
const backLight = await themeState();
check("theme: dark → light", backLight.theme === "light" && backLight.stored === "light" && backLight.lightPressed === "true", JSON.stringify(backLight));
check("theme: reverse thumb animation", backMid > 0 && backEnd === 0, `mid=${backMid} end=${backEnd}`);
// measure actual transition duration of the thumb transform via WAAPI/inline style
const duration = await page.evaluate(() => {
  const t = document.querySelector('[data-theme-thumb="true"]');
  const cs = getComputedStyle(t);
  return { transition: cs.transitionDuration, inline: t.getAttribute("style") };
});
note("theme: thumb style", JSON.stringify(duration));

// rapid toggling
for (let i = 0; i < 7; i++) {
  await page.locator(`[data-theme-toggle="true"]:visible [data-theme-option="${i % 2 ? "light" : "dark"}"]`).click();
}
await wait(page, 500);
const rapid = await themeState();
// 7 clicks: 0 dark,1 light,2 dark,3 light,4 dark,5 light,6 dark => ends dark
check("theme: rapid toggling ends in a consistent state", rapid.theme === "dark" && rapid.stored === "dark" && rapid.darkPressed === "true" && rapid.lightPressed === "false", JSON.stringify(rapid));

// reload + hydration: capture data-theme at DOMContentLoaded (before React hydration)
await page.addInitScript(() => {
  window.__themeTrace = [];
  window.__earlyTheme = null;
  const rec = (label) => {
    try {
      const t = document.documentElement?.dataset?.theme ?? null;
      if (t && window.__themeTrace[window.__themeTrace.length - 1] !== t) window.__themeTrace.push(t);
    } catch {}
  };
  const iv = setInterval(rec, 8);
  setTimeout(() => clearInterval(iv), 4000);
  document.addEventListener("DOMContentLoaded", () => {
    window.__earlyTheme = {
      theme: document.documentElement.dataset.theme ?? null,
      stored: localStorage.getItem("ideaven-theme"),
    };
    rec("dcl");
  });
});
await page.reload({ waitUntil: "networkidle", timeout: 60000 });
await wait(page, 1200);
const early = await page.evaluate(() => window.__earlyTheme);
const trace = await page.evaluate(() => window.__themeTrace);
const afterReload = await themeState();
check("theme: persists after reload", afterReload.theme === "dark" && afterReload.stored === "dark" && afterReload.darkPressed === "true", JSON.stringify(afterReload));
check("theme: html[data-theme=dark] already set at DOMContentLoaded (no light flash)", early?.theme === "dark", JSON.stringify(early));
check("theme: no light flash during reload (theme trace never shows light)", trace.length > 0 && trace[0] === "dark" && !trace.includes("light"), JSON.stringify(trace));

// keyboard accessibility
await page.locator('[data-theme-toggle="true"]:visible [data-theme-option="light"]').focus();
await page.keyboard.press("Tab");
const focusedLabel = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
await page.keyboard.press("Enter");
await wait(page, 350);
const kb = await themeState();
check("theme: keyboard Tab + Enter switches theme (focus moves to System)", focusedLabel === "System theme" && kb.stored === "system" && kb.theme === "light", `focus=${focusedLabel} state=${JSON.stringify(kb)}`);
await page.locator('[data-theme-toggle="true"]:visible [data-theme-option="dark"]').focus();
await page.keyboard.press("Space");
await wait(page, 350);
const kb2 = await themeState();
check("theme: Space activates Dark", kb2.stored === "dark" && kb2.theme === "dark", JSON.stringify(kb2));
check("theme: aria-pressed + aria-label present", (await page.locator('[data-theme-option]').evaluateAll((els) => els.every((e) => e.getAttribute("aria-label") && e.getAttribute("aria-pressed")))));

// reduced motion context
const rmState = await ctx.storageState();
const rmCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", storageState: rmState });
const rmPage = await rmCtx.newPage();
await rmPage.goto(`${WEB}/dashboard`, { waitUntil: "networkidle", timeout: 60000 });
await rmPage.waitForSelector('[data-theme-toggle="true"]:visible');
await wait(rmPage, 600);
await rmPage.locator('[data-theme-toggle="true"]:visible [data-theme-option="dark"]').click();
await wait(rmPage, 30);
const rmX = await rmPage.evaluate(() => {
  const t = document.querySelector('[data-theme-thumb="true"]');
  return Math.round(new DOMMatrixReadOnly(getComputedStyle(t).transform).m41);
});
check("theme: reduced motion jumps instantly (no slide animation)", rmX === 60, `thumb x after 30ms = ${rmX}`);
await rmCtx.close();
await page.locator('[data-theme-toggle="true"]:visible [data-theme-option="light"]').click();
await wait(page, 400);

// ===========================================================================
// PHASE 5 — OAuth branding on /login
// ===========================================================================
console.log("\n=== OAUTH BRANDING ===");
const octx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
const oauthPage = await octx.newPage();
await oauthPage.goto(`${WEB}/login`, { waitUntil: "networkidle", timeout: 60000 });
await wait(oauthPage, 1200);
const providersResp = await oauthPage.request.get(`${WEB}/api/auth/oauth/providers`);
const providersJson = await providersResp.json();
note("oauth providers API", JSON.stringify(providersJson));
check("oauth: API returns only boolean flags (no credentials)", Object.values(providersJson.providers ?? {}).every((v) => typeof v === "boolean") && !/secret|client_id/i.test(JSON.stringify(providersJson)));

const brandMetrics = async (p, selectorPrefix) => {
  return p.evaluate((prefix) => {
    const out = {};
    for (const prov of ["google", "github", "gitlab", "facebook", "discord"]) {
      const btn = document.querySelector(`[data-oauth-provider="${prov}"]`);
      if (!btn) { out[prov] = { missing: true }; continue; }
      const box = btn.querySelector(`[data-oauth-icon-box="${prov}"]`);
      const svg = box?.querySelector("svg");
      const br = btn.getBoundingClientRect();
      const xr = box?.getBoundingClientRect();
      const sr = svg?.getBoundingClientRect();
      const cs = svg ? getComputedStyle(svg) : null;
      const vb = svg?.getAttribute("viewBox")?.split(/\s+/).map(Number) ?? null;
      out[prov] = {
        disabled: btn.disabled,
        title: btn.getAttribute("title"),
        btn: { x: br.x, y: br.y, w: br.width, h: br.height },
        boxCx: xr ? xr.x + xr.width / 2 : null,
        boxCy: xr ? xr.y + xr.height / 2 : null,
        btnCx: br.x + br.width / 2,
        btnCy: br.y + br.height / 2,
        svg: sr ? { x: sr.x, y: sr.y, w: sr.width, h: sr.height } : null,
        box: xr ? { w: xr.width, h: xr.height } : null,
        viewBox: vb,
        preserveAspectRatio: svg?.getAttribute("preserveAspectRatio") ?? null,
        transform: cs ? `${cs.transform} rotate:${cs.rotate}` : null,
        svgInner: !!svg && svg.childElementCount > 0,
      };
    }
    return out;
  }, selectorPrefix);
};
const brand = await brandMetrics(oauthPage);
for (const [prov, m] of Object.entries(brand)) {
  if (m.missing) { check(`oauth logo: ${prov} button present`, false); continue; }
  const dx = Math.abs(m.boxCx - m.btnCx);
  const dy = Math.abs(m.boxCy - m.btnCy);
  const ratio = m.svg && m.viewBox ? m.viewBox[2] / m.viewBox[3] : 0;
  const rendered = m.svg && m.svg.h ? m.svg.w / m.svg.h : 0;
  const ratiosMatch = ratio > 0 && Math.abs(ratio - rendered) < 0.3;
  const straight = m.transform.startsWith("none") || m.transform.startsWith("matrix(1, 0, 0, 1");
  const noSkew = straight && !/skew/i.test(m.transform);
  check(
    `oauth logo: ${prov} centered, aspect preserved, straight, real svg`,
    dx <= 1.2 && dy <= 1.2 && !!m.svg && m.svg.w >= 12 && m.svg.h >= 10 && noSkew && m.svgInner && m.preserveAspectRatio === "xMidYMid meet",
    `centerΔ=(${dx.toFixed(2)},${dy.toFixed(2)}) svg=${m.svg?.w.toFixed(1)}×${m.svg?.h.toFixed(1)} viewBox=${m.viewBox} renderedRatio=${rendered.toFixed(2)} transform=${m.transform} par=${m.preserveAspectRatio}`,
  );
}
check("oauth: GitLab icon is tanuki near-square (256×247 viewBox)", brand.gitlab.viewBox?.[2] === 256 && brand.gitlab.viewBox?.[3] === 247, JSON.stringify(brand.gitlab.viewBox));
const expects = providersJson.providers;
check("oauth: providers with complete credentials enabled, others disabled",
  ["google", "github", "gitlab", "facebook", "discord"].every((p) => brand[p].disabled === (expects[p] === false)),
  Object.entries(brand).map(([p, m]) => `${p}:${m.disabled ? "disabled" : "enabled"}`).join(" "));
check("oauth: facebook never enabled for sign-in", brand.facebook.disabled === true && expects.facebook === false);
const beforeUrl = oauthPage.url();
await oauthPage.locator('[data-oauth-provider="gitlab"]').click({ force: true }).catch(() => {});
await wait(oauthPage, 400);
check("oauth: disabled provider click does nothing", oauthPage.url() === beforeUrl && brand.gitlab.disabled === true, oauthPage.url());
// network/page must not include secrets
const html = await oauthPage.content();
check("oauth: no client secret in DOM / page HTML", !/client_secret|GITLAB_CLIENT_SECRET|GOOGLE_CLIENT_SECRET/i.test(html));
// unconfigured title
check("oauth: disabled providers explain why", /not configured/i.test(brand.github.title ?? "") && /not configured/i.test(brand.gitlab.title ?? ""), brand.github.title);
await shot(oauthPage, "01-login-light");
await contrastReport(oauthPage, "login light");
await oauthPage.evaluate(() => localStorage.setItem("ideaven-theme", "dark"));
await oauthPage.reload({ waitUntil: "networkidle", timeout: 60000 });
await wait(oauthPage, 1000);
check("theme: dark preference applies on /login after reload", (await oauthPage.evaluate(() => document.documentElement.dataset.theme)) === "dark", "");
await shot(oauthPage, "01-login-dark");
await octx.close();

// ===========================================================================
// LOGIN + visual pages
// ===========================================================================
console.log("\n=== VISUAL PAGES (authenticated) ===");
await page.goto(`${WEB}/dashboard`, { waitUntil: "networkidle", timeout: 60000 });
await wait(page, 800);
await shot(page, "02-dashboard-desktop");
check("dashboard: no horizontal overflow @1440", (await overflowPx(page)) <= 0, `${await overflowPx(page)}px`);
await contrastReport(page, "dashboard light");

await page.goto(`${WEB}/settings/security`, { waitUntil: "networkidle", timeout: 60000 });
await wait(page, 1000);
const connectedBtns = await page.locator('[data-oauth-provider]').count();
check("connected accounts: OAuth brand buttons rendered", connectedBtns > 0, `${connectedBtns} buttons`);
if (connectedBtns > 0) {
  const acctBrand = await brandMetrics(page);
  for (const [prov, m] of Object.entries(acctBrand)) {
    if (m.missing) continue;
    const svgCx = m.svg ? m.svg.x + m.svg.w / 2 : NaN;
    const svgCy = m.svg ? m.svg.y + m.svg.h / 2 : NaN;
    const inBoxX = Math.abs(svgCx - m.boxCx);
    const inBoxY = Math.abs(svgCy - m.boxCy);
    const dy = Math.abs(m.boxCy - m.btnCy);
    const straight = m.transform.startsWith("none") || m.transform.startsWith("matrix(1, 0, 0, 1");
    check(`connected accounts: ${prov} icon centered in its box + straight`, inBoxX <= 1 && inBoxY <= 1 && dy <= 1.5 && straight && !!m.svg && m.preserveAspectRatio === "xMidYMid meet", `svg-in-box Δ=(${inBoxX.toFixed(2)},${inBoxY.toFixed(2)}) box-vs-button yΔ=${dy.toFixed(2)} transform=${m.transform}`);
  }
}
await shot(page, "03-connected-accounts");
check("connected accounts: no horizontal overflow @1440", (await overflowPx(page)) <= 0, `${await overflowPx(page)}px`);

// landing page
await page.goto(`${WEB}/`, { waitUntil: "networkidle", timeout: 60000 });
await wait(page, 800);
await shot(page, "04-landing-desktop-light");
check("landing: no horizontal overflow @1440", (await overflowPx(page)) <= 0, `${await overflowPx(page)}px`);

// 3D gate page
await page.goto(`${WEB}/dashboard/projects/new`, { waitUntil: "networkidle", timeout: 60000 });
await wait(page, 1200);
const gateText = await page.evaluate(() => document.body.innerText);
check("3D gate: new-project page shows Coming Soon badge and disabled 3D button", /Coming Soon/.test(gateText) && (await page.getByRole("button", { name: /^Coming Soon$/ }).first().isDisabled().catch(() => false)), "badge + disabled button");
await shot(page, "05-new-project-3d-gate");
await page.goto(`${WEB}/dashboard/projects/new?type=3d`, { waitUntil: "networkidle", timeout: 60000 });
await wait(page, 800);
check("3D gate: direct ?type=3d URL stays on environment chooser", /Choose your creation environment/.test(await page.evaluate(() => document.body.innerText)) && !/How do you want to start\?/.test(await page.evaluate(() => document.body.innerText)));

// ===========================================================================
// Create an APP project with a scene screen for the Logic Graph vertical slice
// ===========================================================================
console.log("\n=== LOGIC GRAPH ===");
const appRes = await page.request.post(`${WEB}/api/projects`, { data: { type: "app", name: `QA Logic Graph ${Date.now()}` } });
const appId = (await appRes.json()).project.id;
check("setup: app project created", appRes.ok() && !!appId, `status=${appRes.status()} id=${appId}`);
const appModelRes = await page.request.get(`${WEB}/api/projects/${appId}`);
const appModel = (await appModelRes.json()).project.model;
appModel.screens[0].name = "Play";
appModel.screens[0].components = [
  { id: "player-1", type: "player", props: { name: "Player", x: 100, y: 160, width: 36, height: 36, color: "#46e3b4" } },
];
appModel.variables = [{ id: "v-speed", name: "Player Speed", type: "number" }];
appModel.navigation.startScreenId = appModel.screens[0].id;
const putModel = await page.request.put(`${WEB}/api/projects/${appId}/model`, { data: { model: appModel } });
check("setup: model seeded with Player sprite + Player Speed variable", putModel.ok(), `status=${putModel.status()}`);

await page.goto(`${WEB}/builder/${appId}`, { waitUntil: "networkidle", timeout: 60000 });
await page.waitForSelector(".ik-mode-switch", { timeout: 30000 });
await wait(page, 800);
await shot(page, "06-app-designer-desktop");
check("app editor: Designer renders palette + inspector", (await page.locator(".ik-palette-panel").count()) > 0 && (await page.locator(".ik-mode-switch").count()) > 0);
const typo = await page.evaluate(() => {
  const pick = (sel) => {
    const el = document.querySelector(sel);
    return el ? parseFloat(getComputedStyle(el).fontSize) : null;
  };
  return {
    builder: pick(".ideaven-builder"),
    panelHead: pick(".ik-panel-head h3"),
    modeSwitch: pick(".ik-mode-switch button"),
    paletteItem: pick(".ik-palette [data-palette-add] > span:last-child"),
    kpalItem: pick(".ik-kpal-item"),
  };
});
note("editor typography computed sizes", JSON.stringify(typo));
check("editor typography: builder body 14px, panel head 13px, mode tabs 13px", typo.builder === 14 && typo.panelHead === 13 && typo.modeSwitch === 13, JSON.stringify(typo));
check("app editor: no horizontal overflow @1440", (await overflowPx(page)) <= 0, `${await overflowPx(page)}px`);
await contrastReport(page, "app designer light");

// collapse the component palette rail to give the graph board more space
await page.locator('[data-toggle-left-panel="true"]').first().click();
await wait(page, 400);

// Logic Graph mode
await page.locator('[aria-label="Logic Graph"]').click();
await page.waitForSelector("[data-logic-graph]", { timeout: 20000 });
await wait(page, 600);
check("logic graph: mode opens with palette + board + preview panel", (await page.locator("[data-add-node]").count()) === 20 && (await page.locator("[data-logic-graph]").count()) === 1, `${await page.locator("[data-add-node]").count()} palette nodes`);
check("logic graph: empty state shows guidance", /Start with an event node/.test(await page.locator("[data-logic-graph]").innerText()));
await shot(page, "07-logic-graph-empty");

const boardBox = async () =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll("[data-logic-graph] div")].find((d) => d.className.includes("min-h-[320px]"));
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
const nodeCount = () => page.locator("[data-node-type]").count();
const edgeCount = () => page.locator("[data-edge-id]").count();
const dragMouse = async (from, to, steps = 12) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
  await wait(page, 150);
};

async function addAndPlace(type, gx, gy) {
  await page.locator(`[data-add-node="${type}"]`).click();
  await wait(page, 180);
  const node = page.locator(`[data-node-type="${type}"]`).last();
  const id = await node.getAttribute("data-node-id");
  const box = await node.boundingBox();
  const bb = await boardBox();
  await dragMouse({ x: box.x + 60, y: box.y + 10 }, { x: bb.x + gx + 60, y: bb.y + gy + 10 });
  return id;
}
async function portBox(nodeId, kind, port) {
  const loc = page.locator(`[data-node-id="${nodeId}"][data-port-${kind}="${port}"]`);
  const b = await loc.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
async function wire(fromId, fromPort, toId, toPort) {
  const a = await portBox(fromId, "out", fromPort);
  const b = await portBox(toId, "in", toPort);
  await dragMouse(a, b, 14);
}

// node setup: When → pressed → Set velocity (sprite Player, vx Player Speed, vy 0)
//             When Start → Set variable Player Speed = 200
const ids = {};
ids.keyRight = await addAndPlace("event-key-right", 15, 15);
ids.setVelocity = await addAndPlace("set-velocity", 310, 15);
ids.sprite = await addAndPlace("sprite", 15, 200);
ids.variable = await addAndPlace("variable", 15, 350);
ids.number0 = await addAndPlace("number", 15, 500);
ids.eventStart = await addAndPlace("event-start", 310, 350);
ids.setVariable = await addAndPlace("set-variable", 620, 350);
ids.number200 = await addAndPlace("number", 310, 540);
ids.varName = await addAndPlace("variable", 310, 190);
check("logic graph: 9 nodes added from palette and moved by dragging", (await nodeCount()) === 9, `nodes=${await nodeCount()}`);
note("logic graph node ids", JSON.stringify(ids));

// fields: number 200 → "200"
const n200 = page.locator(`[data-node-id="${ids.number200}"]`);
await n200.locator("input").fill("200");
await n200.locator("input").press("Tab");
await wait(page, 200);
const n0 = page.locator(`[data-node-id="${ids.number0}"]`);
await n0.locator("input").fill("0");
await n0.locator("input").press("Tab");
await wait(page, 200);
// sprite target = player-1
const spriteSel = page.locator(`[data-node-id="${ids.sprite}"] select`);
check("logic graph: sprite node exposes the Player sprite option", (await spriteSel.locator("option").allTextContents()).some((t) => /player-1/.test(t)), (await spriteSel.locator("option").allTextContents()).join("|"));
await spriteSel.selectOption({ value: "player-1" });
await wait(page, 200);
// variable node: Player Speed
const varSel = page.locator(`[data-node-id="${ids.variable}"] select`);
check("logic graph: variable node lists Player Speed", (await varSel.locator("option").allTextContents()).includes("Player Speed"), (await varSel.locator("option").allTextContents()).join("|"));
await varSel.selectOption("Player Speed");
await wait(page, 200);
// set-variable field: Player Speed
await page.locator(`[data-node-id="${ids.setVariable}"] select`).selectOption("Player Speed");
await wait(page, 200);
await page.locator(`[data-node-id="${ids.varName}"] select`).selectOption("Player Speed");
await wait(page, 200);
const fVals = { n200: await n200.locator("input").inputValue(), sprite: await spriteSel.inputValue(), variable: await varSel.inputValue(), setVar: await page.locator(`[data-node-id="${ids.setVariable}"] select`).inputValue() };
check("logic graph: field edits applied", fVals.n200 === "200" && fVals.sprite === "player-1" && fVals.variable === "Player Speed" && fVals.setVar === "Player Speed", JSON.stringify(fVals));

// type validation: flow output → number input must be rejected
await wire(ids.keyRight, "out", ids.setVelocity, "vx");
const mismatch = await page.locator('[data-logic-graph] [role="alert"]').innerText().catch(() => "");
check("logic graph: type validation rejects flow → number wire", /Type mismatch: flow cannot connect to number/.test(mismatch) && (await edgeCount()) === 0, mismatch);
// number output → sprite input rejected
await wire(ids.number200, "out", ids.setVelocity, "sprite");
const mismatch2 = await page.locator('[data-logic-graph] [role="alert"]').innerText().catch(() => "");
check("logic graph: type validation rejects number → sprite wire", /Type mismatch: number cannot connect to sprite/.test(mismatch2) && (await edgeCount()) === 0, mismatch2);

// valid execution + data wires
await wire(ids.keyRight, "out", ids.setVelocity, "flow");
await wire(ids.sprite, "out", ids.setVelocity, "sprite");
await wire(ids.variable, "out", ids.setVelocity, "vx");
await wire(ids.number0, "out", ids.setVelocity, "vy");
await wire(ids.eventStart, "out", ids.setVariable, "flow");
await wire(ids.number200, "out", ids.setVariable, "value");
await wire(ids.varName, "name", ids.setVariable, "variable");
await wait(page, 400);
check("logic graph: 7 valid wires connected", (await edgeCount()) === 7, `edges=${await edgeCount()}`);
check("logic graph: type error message cleared after valid wire", (await page.locator('[data-logic-graph] [role="alert"]').count()) === 0);
const header = await page.locator("[data-logic-graph]").innerText();
check("logic graph: header counts nodes/wires", /9 nodes · 7 wires/.test(header), header.split("\n").slice(0, 3).join(" "));
const previewText = await page.locator("[data-logic-graph] aside").last().innerText();
note("logic graph static preview", previewText.split("\n").slice(0, 14).join(" | "));
check("logic graph: static preview lists right-pressed velocity + start variable", /When → pressed/.test(previewText) && /player-1: vx/.test(previewText) && /When Start/.test(previewText) && /set Player Speed = 200/.test(previewText));
await shot(page, "08-logic-graph-wired");
await contrastReport(page, "logic graph light", 80);

// wire removal + reconnect: click midpoint of the sprite wire
const edgeMid = async (index) =>
  page.evaluate((i) => {
    const path = document.querySelectorAll("[data-edge-id]")[i];
    const p = path.getPointAtLength(path.getTotalLength() / 2);
    const m = path.getScreenCTM();
    return { x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f, id: path.getAttribute("data-edge-id") };
  }, index);
const targetEdgeId = `e-${ids.sprite}-out-${ids.setVelocity}-sprite`;
const edgeIndex = await page.evaluate((edgeId) => [...document.querySelectorAll("[data-edge-id]")].findIndex((p) => p.getAttribute("data-edge-id") === edgeId), targetEdgeId);
check("logic graph: sprite wire present in DOM", edgeIndex >= 0, targetEdgeId);
const mid = await edgeMid(edgeIndex);
await page.mouse.click(mid.x, mid.y);
await wait(page, 300);
const afterRemove = await page.locator('[data-logic-graph] [role="alert"]').innerText().catch(() => "");
check("logic graph: clicking a wire removes it", /Wire removed/.test(afterRemove) && (await edgeCount()) === 6, `${afterRemove} edges=${await edgeCount()}`);
await shot(page, "09-logic-graph-wire-removed");
await wire(ids.sprite, "out", ids.setVelocity, "sprite");
await wait(page, 500);
check("logic graph: wire reconnects after removal", (await edgeCount()) === 7, `edges=${await edgeCount()}`);

// zoom in/out + pan + fit
const zoomText = () => page.locator('[aria-label="Zoom in"]').locator("xpath=preceding-sibling::span[1]").innerText().catch(() => "");
const boardTransform = () =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll("[data-logic-graph] div")].find((d) => d.style.transform?.includes("scale"));
    return el?.style.transform ?? "";
  });
const z0 = parseInt(await zoomText(), 10);
await page.locator('[aria-label="Zoom in"]').click();
await page.locator('[aria-label="Zoom in"]').click();
await wait(page, 200);
const zAfterIn = parseInt(await zoomText(), 10);
await page.locator('[aria-label="Zoom out"]').click();
await wait(page, 200);
const zAfterOut = parseInt(await zoomText(), 10);
check("logic graph: zoom in/out changes zoom % and transform", z0 === 100 && zAfterIn === 120 && zAfterOut === 110 && /scale\(1\.1\)/.test(await boardTransform()), `${z0}→${zAfterIn}→${zAfterOut} ${await boardTransform()}`);

// pan by dragging empty board space
const bb1 = await boardBox();
const beforePan = await boardTransform();
const panStart = { x: bb1.x + bb1.w - 25, y: bb1.y + bb1.h - 25 };
await dragMouse(panStart, { x: panStart.x - 70, y: panStart.y - 45 }, 10);
const afterPan = await boardTransform();
const panParsed = afterPan.match(/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/);
check("logic graph: drag empty space pans the board", afterPan !== beforePan && panParsed && Math.abs(parseFloat(panParsed[1]) + 70) < 3 && Math.abs(parseFloat(panParsed[2]) + 45) < 3, `${beforePan} → ${afterPan}`);

// fit: every node ends inside the board rect
await page.locator('[aria-label="Fit graph"]').click();
await wait(page, 400);
const fitInfo = await page.evaluate(() => {
  const board = [...document.querySelectorAll("[data-logic-graph] div")].find((d) => d.className.includes("min-h-[320px]"));
  const br = board.getBoundingClientRect();
  const nodes = [...document.querySelectorAll("[data-node-type]")].map((n) => n.getBoundingClientRect());
  const inside = nodes.every((r) => r.left >= br.left - 2 && r.top >= br.top - 2 && r.right <= br.right + 2 && r.bottom <= br.bottom + 2);
  return { inside, zoom: document.querySelector('[aria-label="Zoom in"]')?.previousElementSibling?.textContent };
});
check("logic graph: Fit graph shows all nodes inside the board", fitInfo.inside, JSON.stringify(fitInfo));
await shot(page, "10-logic-graph-fit");

// undo / redo: add a node then undo/redo
const before = await nodeCount();
await page.locator('[data-add-node="multiply"]').click();
await wait(page, 300);
const afterAdd = await nodeCount();
const lgToolbar = page.locator('[role="toolbar"][aria-label="Logic Graph controls"]');
await lgToolbar.locator('[aria-label="Undo"]').click();
await wait(page, 300);
const afterUndo = await nodeCount();
await lgToolbar.locator('[aria-label="Redo"]').click();
await wait(page, 300);
const afterRedo = await nodeCount();
await lgToolbar.locator('[aria-label="Undo"]').click();
await wait(page, 300);
const afterUndo2 = await nodeCount();
check("logic graph: undo/redo restores graph state", before === 9 && afterAdd === 10 && afterUndo === 9 && afterRedo === 10 && afterUndo2 === 9, `${before}→${afterAdd}→${afterUndo}→${afterRedo}→${afterUndo2}`);

// save + reload
await page.locator('[aria-label="Save project"]').click();
await page.waitForFunction(() => {
  const b = document.querySelector('[aria-label="Save project"]');
  return b && (b.disabled || b.getAttribute("data-state") === "saved");
}, null, { timeout: 15000 });
await wait(page, 500);
const savedRes = await page.request.get(`${WEB}/api/projects/${appId}`);
const savedModel = (await savedRes.json()).project.model;
const savedHandlers = (savedModel.screens[0].logic?.handlers ?? []).filter((h) => h.id.startsWith("lg-h-"));
const savedPositions = Object.keys(savedModel.screens[0].logic?.positions ?? {}).filter((k) => k.startsWith("lg-h-"));
note("logic graph saved handlers", JSON.stringify(savedHandlers).slice(0, 600));
check("logic graph: save persists 2 lg-h handlers in Project IR", savedHandlers.length === 2 && savedHandlers.some((h) => h.event === "action-pressed-move-right") && savedHandlers.some((h) => h.event === "initialize"), `handlers=${savedHandlers.map((h) => h.event).join(",")}`);
const velBlock = savedHandlers.find((h) => h.event === "action-pressed-move-right")?.body?.[0];
check("logic graph: lowered set-velocity block targets player-1 with vx=get-variable(Player Speed), vy=0",
  velBlock?.type === "set-velocity" && velBlock.inputs?.componentId === "player-1" && velBlock.slots?.vx?.type === "get-variable" && velBlock.slots?.vx?.inputs?.name === "Player Speed" && Number(velBlock.slots?.vy?.inputs?.value) === 0,
  JSON.stringify(velBlock).slice(0, 400));
check("logic graph: 9 node positions stored in screen.logic.positions", savedPositions.length === 9, `${savedPositions.length} positions`);

await page.reload({ waitUntil: "networkidle", timeout: 60000 });
await page.waitForSelector(".ik-mode-switch", { timeout: 30000 });
await wait(page, 600);
await page.locator('[aria-label="Logic Graph"]').click();
await page.waitForSelector("[data-logic-graph]", { timeout: 20000 });
await wait(page, 700);
check("logic graph: reload restores 9 nodes and 7 wires", (await nodeCount()) === 9 && (await edgeCount()) === 7, `nodes=${await nodeCount()} edges=${await edgeCount()}`);
const restoredSel = await page.locator('[data-node-type="sprite"] select').inputValue().catch(() => "?");
const restored200 = await page.locator(`[data-node-id="${ids.number200}"] input`).inputValue().catch(() => "?");
check("logic graph: reload restores node fields (sprite, number)", restoredSel === "player-1" && restored200 === "200", `sprite=${restoredSel} number=${restored200}`);
const restoredPos = await page.locator(`[data-node-type="event-key-right"]`).evaluate((el) => ({ left: el.style.left, top: el.style.top }));
check("logic graph: reload restores saved node position", restoredPos.left === "15px" && restoredPos.top === "15px", JSON.stringify(restoredPos));
const restoredText = await page.locator("[data-logic-graph]").innerText();
check("logic graph: restored graph preview still evaluates speed=200", /set Player Speed = 200/.test(restoredText), restoredText.split("\n").slice(0, 2).join(" "));

// dark mode screenshots
await page.locator('[data-theme-toggle="true"] [data-theme-option="dark"]').click();
await wait(page, 500);
await shot(page, "11-logic-graph-dark");
await contrastReport(page, "logic graph dark");

// runtime: Preview the real 2D runtime with the graph
await page.locator('[aria-label="Preview"]').click();
await page.waitForSelector('[data-preview-state="running"]', { timeout: 15000 });
await page.waitForSelector('[data-entity="player-1"]', { state: "attached", timeout: 15000 });
await wait(page, 700);
const playerX = () => page.evaluate(() => parseFloat(document.querySelector('[data-entity="player-1"]')?.style.left ?? "NaN"));
const xStart = await playerX();
check("runtime: 2D preview mounts the scene with Player entity", Number.isFinite(xStart), `x=${xStart}`);
await page.keyboard.down("ArrowRight");
await wait(page, 250);
const xHeld1 = await playerX();
await wait(page, 250);
const xHeld2 = await playerX();
await shot(page, "12-preview-2d-running");
await page.keyboard.up("ArrowRight");
const xAfterUp0 = await playerX();
await wait(page, 250);
const xAfterUp1 = await playerX();
await wait(page, 250);
const xAfterUp2 = await playerX();
note("runtime: player x timeline", JSON.stringify({ xStart, xHeld1, xHeld2, xAfterUp0, xAfterUp1, xAfterUp2 }));
check("runtime: holding → moves the Player sprite on screen (script velocity + input)", xHeld1 > xStart + 20 && xHeld2 > xHeld1, `${xStart} → ${xHeld1} → ${xHeld2}`);
note("runtime: keyboard release behavior", xAfterUp2 > xAfterUp1 + 5 ? "sprite keeps moving after key release (script velocity is persistent; Logic Graph has no key-release event)" : "movement stops when key is released");
check("runtime: release behavior observed and recorded", Number.isFinite(xAfterUp2), `after keyup: ${xAfterUp0} → ${xAfterUp1} → ${xAfterUp2}`);
// pause runtime: stop preview
await page.locator('[data-preview-stop="true"]').click();
await wait(page, 400);
check("runtime: Stop returns to Designer", (await page.locator(".ik-mode-switch").count()) > 0 && (await page.locator('[data-preview-state]').count()) === 0);

// isolated proof of script velocity: set speed = -400, hold ArrowRight → net movement LEFT
await page.locator('[aria-label="Logic Graph"]').click();
await page.waitForSelector("[data-logic-graph]", { timeout: 15000 });
await wait(page, 500);
const n200b = page.locator(`[data-node-id="${ids.number200}"] input`);
await n200b.fill("-400");
await n200b.press("Tab");
await wait(page, 300);
const previewNeg = await page.locator("[data-logic-graph]").innerText();
check("logic graph: changing Player Speed value updates preview (variable edit)", /set Player Speed = -400/.test(previewNeg), previewNeg.split("\n").slice(0, 2).join(" "));
await page.locator('[aria-label="Preview"]').click();
await page.waitForSelector('[data-preview-state="running"]', { timeout: 15000 });
await page.waitForSelector('[data-entity="player-1"]', { state: "attached", timeout: 15000 });
await wait(page, 600);
const yStart = await playerX();
await page.keyboard.down("ArrowRight");
await wait(page, 450);
const yHeld = await playerX();
await page.keyboard.up("ArrowRight");
await wait(page, 150);
note("runtime: negative-speed control test", JSON.stringify({ yStart, yHeld }));
check("runtime: script velocity overrides built-in key movement (Speed=-400 + ArrowRight moves LEFT)", yHeld < yStart - 30, `${yStart} → ${yHeld}`);
await page.locator('[data-preview-stop="true"]').click();
await wait(page, 400);
// restore Speed = 200 and save
await page.locator('[aria-label="Logic Graph"]').click();
await page.waitForSelector("[data-logic-graph]", { timeout: 15000 });
await wait(page, 500);
const n200c = page.locator(`[data-node-id="${ids.number200}"] input`);
await n200c.fill("200");
await n200c.press("Tab");
await wait(page, 300);
await page.locator('[aria-label="Save project"]').click().catch(() => {});
await wait(page, 1200);
await page.locator('[data-theme-toggle="true"] [data-theme-option="light"]').click();
await wait(page, 400);

// ask to AI panel
console.log("\n=== ASK TO AI ===");
await page.locator("[data-ask-ai-fab]").click().catch(() => {});
await wait(page, 1200);
const aiText = await page.evaluate(() => document.body.innerText);
check("ask to AI: panel opens from the FAB", /Ask to AI|Tanya AI|AI/i.test(aiText) && (await page.locator('[data-ask-ai-fab]').count()) === 0, "fab hidden while panel open");
await shot(page, "13-ask-ai-panel");
const aiOverflow = await overflowPx(page);
check("ask to AI: panel opens without horizontal overflow", aiOverflow <= 0, `${aiOverflow}px`);
await page.locator('[aria-label="Close Ask AI"]').click();
await wait(page, 600);
const aiClosed = (await page.locator('[data-ask-ai-fab]').count()) > 0 && (await page.locator('aside[aria-label="Ask AI"]').count()) === 0;
check("ask to AI: Close button closes the panel and restores the FAB", aiClosed);
if (!aiClosed) {
  const closers = await page.locator('aside[aria-label="Ask AI"] button[aria-label]').evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  note("ask to AI: aria-labels available", closers.join(" | "));
}

// Blocks mode toolbar in the builder
console.log("\n=== BLOCKLY TOOLBAR (builder) ===");
await page.locator('[aria-label="Preview"]').click().catch(() => {});
await wait(page, 300);
if ((await page.locator(".ik-mode-switch").count()) === 0) {
  await page.locator('[aria-label="Preview"]').click().catch(() => {});
  await wait(page, 300);
}
const blocksTab = page.getByRole("button", { name: "Blocks", exact: true });
await blocksTab.click();
await page.waitForSelector('[data-blockly-toolbar="true"]', { timeout: 30000 });
await wait(page, 2000);
const builderToolbar = await page.evaluate(() => {
  const tb = document.querySelector('[data-blockly-toolbar="true"]');
  const ws = document.querySelector(".blocklyWorkspace")?.closest("div") ?? document.querySelector(".blocklyWorkspace");
  const bars = [...document.querySelectorAll('[data-blockly-toolbar-action]')].map((b) => b.getAttribute("aria-label"));
  return {
    bars,
    blocklyMounted: !!document.querySelector(".blocklySvg, .blocklyWorkspace"),
    toolboxCats: document.querySelectorAll(".blocklyTreeRow").length,
    tbRect: tb?.getBoundingClientRect().toJSON() ?? null,
  };
});
check("builder blocks: toolbar has 7 real actions and no dead search button", builderToolbar.bars.length === 7 && !builderToolbar.bars.some((b) => /search/i.test(b ?? "")), builderToolbar.bars.join(","));
check("builder blocks: Blockly workspace + toolbox mounted", builderToolbar.blocklyMounted && builderToolbar.toolboxCats > 0, `categories=${builderToolbar.toolboxCats}`);
const overlap = await page.evaluate(() => {
  const tb = document.querySelector('[data-blockly-toolbar="true"]').getBoundingClientRect();
  const block = document.querySelector(".blocklyDraggable")?.getBoundingClientRect();
  return block ? block.top >= tb.bottom - 1 : null;
});
note("builder blocks: toolbar is in normal flow (no overlay)", overlap === null ? "no block on screen" : `block top ≥ toolbar bottom: ${overlap}`);
await shot(page, "14-blocks-toolbar-builder");

// ===========================================================================
// 2D editor (Scratch studio) + mobile checks
// ===========================================================================
console.log("\n=== 2D EDITOR ===");
const gRes = await page.request.post(`${WEB}/api/projects`, { data: { type: "game", name: `QA 2D ${Date.now()}` } });
const gameId = (await gRes.json()).project.id;
await page.goto(`${WEB}/builder/${gameId}`, { waitUntil: "networkidle", timeout: 60000 });
await wait(page, 1500);
check("2D editor: Scratch studio renders with Kode/Kostum/Suara tabs", (await page.locator('[data-scratch-studio="true"]').count()) === 1 && (await page.getByRole("tab").count()) >= 3);
check("2D editor: no horizontal overflow @1440", (await overflowPx(page)) <= 0, `${await overflowPx(page)}px`);
await contrastReport(page, "2D editor light");
await wait(page, 1200);
const tb2d = await page.evaluate(() => ({
  toolbar: document.querySelectorAll('[data-blockly-toolbar-action]').length,
  blockly: !!document.querySelector(".blocklyWorkspace"),
  cats: document.querySelectorAll(".blocklyTreeRow").length,
}));
check("2D editor: Blockly toolbar (7 controls) present inside the 2D studio", tb2d.toolbar === 7 && tb2d.blockly && tb2d.cats > 0, JSON.stringify(tb2d));
await shot(page, "15-2d-editor");

// ===========================================================================
// MOBILE viewport checks (390×844) with shared session
// ===========================================================================
console.log("\n=== MOBILE 390x844 ===");
const storage = await ctx.storageState();
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: storage, isMobile: true, hasTouch: true, colorScheme: "light" });
const mpage = await mctx.newPage();
const mErrors = [];
mpage.on("pageerror", (e) => mErrors.push(String(e)));
await mpage.goto(`${WEB}/dashboard`, { waitUntil: "networkidle", timeout: 60000 });
await wait(mpage, 1000);
const mDashOverflow = await overflowPx(mpage);
check("mobile: dashboard no horizontal overflow", mDashOverflow <= 0, `${mDashOverflow}px`);
await shot(mpage, "16-mobile-dashboard");

await mpage.goto(`${WEB}/dashboard/projects/new`, { waitUntil: "networkidle", timeout: 60000 });
await wait(mpage, 1000);
const mGateOverflow = await overflowPx(mpage);
check("mobile: new project (3D gate) no horizontal overflow", mGateOverflow <= 0, `${mGateOverflow}px`);
check("mobile: 3D Coming Soon gate still visible", /Coming Soon/.test(await mpage.evaluate(() => document.body.innerText)));
await shot(mpage, "17-mobile-3d-gate");

await mpage.goto(`${WEB}/builder/${appId}`, { waitUntil: "networkidle", timeout: 60000 });
await mpage.waitForSelector(".ik-mode-switch", { timeout: 30000 });
await wait(mpage, 800);
await shot(mpage, "18-mobile-app-designer");
const mDesOverflow = await overflowPx(mpage);
check("mobile: app designer no horizontal page overflow", mDesOverflow <= 0, `${mDesOverflow}px`);
await mpage.locator('[aria-label="Logic Graph"]').click();
await mpage.waitForSelector("[data-logic-graph]", { timeout: 20000 });
await wait(mpage, 700);
const mGraphOverflow = await overflowPx(mpage);
const mGraph = await mpage.evaluate(() => {
  const root = document.querySelector("[data-logic-graph]");
  const r = root.getBoundingClientRect();
  const pal = [...root.querySelectorAll("aside")][0]?.getBoundingClientRect();
  const board = [...root.querySelectorAll("div")].find((d) => d.className.includes("min-h-[320px]"))?.getBoundingClientRect();
  const nodes = [...root.querySelectorAll("[data-node-type]")].map((n) => n.getBoundingClientRect());
  const head = root.querySelector("div > div")?.getBoundingClientRect();
  return {
    rootVisible: r.width > 0 && r.height > 0,
    boardVisible: board ? board.width > 200 && board.height >= 300 : false,
    nodeOutOfBoardX: nodes.filter((n) => n.left < board.left - 300 || n.right > board.right + 300).length,
    overflowStyle: getComputedStyle(root).overflowX,
    palVisible: pal ? pal.width > 0 : false,
  };
});
check("mobile: logic graph renders with palette + board, no page horizontal overflow", mGraphOverflow <= 0 && mGraph.rootVisible && mGraph.boardVisible && mGraph.palVisible, `${JSON.stringify(mGraph)} overflow=${mGraphOverflow}px`);
await shot(mpage, "19-mobile-logic-graph");
await mpage.locator('[aria-label="Preview"]').click();
await mpage.waitForSelector('[data-preview-state="running"]', { timeout: 15000 }).catch(() => {});
await wait(mpage, 700);
check("mobile: preview mode runs on phone viewport", (await mpage.locator('[data-preview-state="running"]').count()) === 1);

await mpage.goto(`${WEB}/builder/${gameId}`, { waitUntil: "networkidle", timeout: 60000 });
await wait(mpage, 1500);
const m2dOverflow = await overflowPx(mpage);
const m2d = await mpage.evaluate(() => ({
  studio: !!document.querySelector('[data-scratch-studio="true"]'),
  toolbarButtons: (() => {
    const tb = document.querySelector('[data-blockly-toolbar="true"]');
    const tr = tb ? tb.getBoundingClientRect() : null;
    return [...document.querySelectorAll("[data-blockly-toolbar-action]")].map((b) => {
      const r = b.getBoundingClientRect();
      return { label: b.getAttribute("aria-label"), visible: r.width > 0 && r.height > 0, inside: !!tr && r.top >= tr.top - 1 && r.bottom <= tr.bottom + 1 && r.height >= 20 };
    });
  })(),
  toolbar: document.querySelector('[data-blockly-toolbar="true"]')?.getBoundingClientRect().toJSON() ?? null,
}));
const tbRect = m2d.toolbar;
const tbButtonsInside = tbRect ? m2d.toolbarButtons.every((b) => b.inside && b.visible) : false;
check("mobile: 2D editor toolbar buttons all visible and contained (not overlapping workspace)", m2d.studio && m2d.toolbarButtons.length === 7 && tbButtonsInside, `toolbar=${JSON.stringify(tbRect)}`);
check("mobile: 2D editor no horizontal page overflow", m2dOverflow <= 0, `${m2dOverflow}px`);
await shot(mpage, "20-mobile-2d-editor");

// mobile login + oauth (logged-out context)
const mctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const mpage2 = await mctx2.newPage();
await mpage2.goto(`${WEB}/login`, { waitUntil: "networkidle", timeout: 60000 });
await wait(mpage2, 1200);
const mLoginOverflow = await overflowPx(mpage2);
check("mobile: login no horizontal overflow", mLoginOverflow <= 0, `${mLoginOverflow}px`);
await shot(mpage2, "21-mobile-login");
await mctx2.close();

await mpage.goto(`${WEB}/`, { waitUntil: "networkidle", timeout: 60000 });
await wait(mpage, 800);
const mLandingOverflow = await overflowPx(mpage);
check("mobile: landing no horizontal overflow", mLandingOverflow <= 0, `${mLandingOverflow}px`);
await shot(mpage, "22-mobile-landing");
check("mobile: no uncaught page errors", mErrors.length === 0, mErrors.slice(0, 2).join(" | "));
await mctx.close();

// ===========================================================================
// PHASE 4 — Blockly toolbar on /blockly (measured against the live workspace)
// ===========================================================================
console.log("\n=== BLOCKLY TOOLBAR (standalone /blockly, real API effects) ===");
const bctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const bpage = await bctx.newPage();
const bErrors = [];
bpage.on("pageerror", (e) => bErrors.push(String(e)));
let dialogMode = "accept";
let lastDialog = "";
bpage.on("dialog", async (d) => {
  lastDialog = d.message();
  if (dialogMode === "accept") await d.accept();
  else await d.dismiss();
});
await bpage.goto(`${WEB}/blockly`, { waitUntil: "networkidle", timeout: 60000 });
await bpage.waitForFunction(() => !!window.__ideavenBlockly, null, { timeout: 30000 });
await bpage.waitForSelector(".blocklyWorkspace", { timeout: 20000 });
await wait(bpage, 1200);
const ws = (blocks) => ({ blocks: { languageVersion: 0, blocks } });
await bpage.evaluate((w) => window.__ideavenBlockly.load(w), ws([
  { type: "ideaven_on_start", x: 80, y: 80, inputs: { DO: { block: { type: "ideaven_set_text", fields: { COMPONENT: "appTitle", TEXT: "Hello" } } } } },
  { type: "ideaven_change_score", x: 520, y: 80, fields: { BY: 3 } },
]));
await wait(bpage, 700);
const blocksTotal = await bpage.locator(".blocklyDraggable").count();
check("blockly: fixture workspace loaded (on_start + set_text + change_score)", blocksTotal === 3, `${blocksTotal} blocks`);
const transforms = () =>
  bpage.evaluate(() => {
    const g = document.querySelector(".blocklyWorkspace .blocklyBlockCanvas");
    if (!g) return { raw: "", tx: NaN, ty: NaN, scale: NaN };
    const raw = g.getAttribute("transform") ?? "";
    const tm = raw.match(/translate\(([^)]+)\)/);
    const sm = raw.match(/scale\(([^)]+)\)/);
    const parts = tm ? tm[1].split(/[ ,]+/).map(Number) : [NaN, NaN];
    return { raw, tx: parts[0], ty: parts[1], scale: sm ? parseFloat(sm[1]) : NaN };
  });
await bpage.waitForFunction(() => {
  const g = document.querySelector(".blocklyWorkspace .blocklyBlockCanvas");
  return !!g && !!g.getAttribute("transform");
}, null, { timeout: 10000 });
await wait(bpage, 300);
const bt0 = await transforms();
await bpage.locator('[data-blockly-toolbar-action="zoom-in"]').click();
await wait(bpage, 500);
const tIn = await transforms();
await bpage.locator('[data-blockly-toolbar-action="zoom-out"]').click();
await wait(bpage, 500);
const tOut = await transforms();
// pan away with a real drag so Center Workspace has somewhere to return to
await bpage.mouse.move(900, 600);
await bpage.mouse.down();
await bpage.mouse.move(760, 500, { steps: 8 });
await bpage.mouse.up();
await wait(bpage, 500);
const tPanned = await transforms();
await bpage.locator('[data-blockly-toolbar-action="center"]').click();
await wait(bpage, 600);
const tCenter = await transforms();
await bpage.locator('[data-blockly-toolbar-action="zoom-fit"]').click();
await wait(bpage, 600);
const tFit = await transforms();
check("blockly: Zoom In calls zoomCenter(1) (scale increases ~0.9→0.99)", tIn.scale > bt0.scale, `${bt0.scale} → ${tIn.scale}`);
check("blockly: Zoom Out calls zoomCenter(-1) (scale decreases)", tOut.scale < tIn.scale, `${tIn.scale} → ${tOut.scale}`);
check("blockly: Zoom to Fit calls zoomToFit() (scale/translate change)", tFit.raw !== tCenter.raw && tFit.scale > 0 && Number.isFinite(tFit.scale), `${tCenter.raw} → ${tFit.raw}`);
check("blockly: Center Workspace calls scrollCenter() (translate changes)", tPanned.raw !== tOut.raw && tCenter.raw !== tPanned.raw, `panned ${tPanned.raw} → centered ${tCenter.raw}`);

// select a block + delete with confirm accept
const clickBlock = async () => {
  const box = await bpage.evaluate(() => {
    const blocks = [...document.querySelectorAll(".blocklyDraggable")].map((el) => ({ el, r: el.getBoundingClientRect() }));
    blocks.sort((a, b) => b.r.right - a.r.right);
    const r = blocks[0].r;
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  await bpage.mouse.click(box.x + box.width / 2, box.y + 10);
  await wait(bpage, 300);
};
await clickBlock();
const selected = await bpage.locator(".blocklySelected").count();
const blocksBefore = await bpage.locator(".blocklyDraggable").count();
dialogMode = "dismiss";
await bpage.locator('[data-blockly-toolbar-action="delete"]').click();
await wait(bpage, 400);
const afterDismiss = await bpage.locator(".blocklyDraggable").count();
check("blockly: Delete selected asks for confirmation; Cancel keeps the block", selected > 0 && /Delete the selected block/.test(lastDialog) && afterDismiss === blocksBefore, `dialog="${lastDialog}" count=${afterDismiss}`);
dialogMode = "accept";
await bpage.locator('[data-blockly-toolbar-action="delete"]').click();
await wait(bpage, 500);
const afterDelete = await bpage.locator(".blocklyDraggable").count();
check("blockly: Delete selected with confirm removes the block", afterDelete === blocksBefore - 1, `${blocksBefore} → ${afterDelete}`);
await bpage.locator('[data-blockly-toolbar-action="undo"]').click();
await wait(bpage, 500);
const bAfterUndo = await bpage.locator(".blocklyDraggable").count();
await bpage.locator('[data-blockly-toolbar-action="redo"]').click();
await wait(bpage, 500);
const bAfterRedo = await bpage.locator(".blocklyDraggable").count();
check("blockly: Undo restores block, Redo deletes it again (workspace.undo)", bAfterUndo === blocksBefore && bAfterRedo === blocksBefore - 1, `${afterDelete}→undo ${bAfterUndo}→redo ${bAfterRedo}`);
// no selection → clear all asks first
await bpage.mouse.click(1000, 820);
await wait(bpage, 300);
const noSel = await bpage.locator(".blocklySelected").count();
const beforeClear = await bpage.locator(".blocklyDraggable").count();
dialogMode = "accept";
lastDialog = "";
await bpage.locator('[data-blockly-toolbar-action="delete"]').click();
await wait(bpage, 600);
const afterClear = await bpage.locator(".blocklyDraggable").count();
check("blockly: Delete with no selection confirms and clears the workspace", noSel === 0 && /Clear ALL blocks/.test(lastDialog) && afterClear === 0, `dialog="${lastDialog}" count=${afterClear}`);
await bpage.locator('[data-blockly-toolbar-action="undo"]').click();
await wait(bpage, 500);
check("blockly: Undo after clear restores the cleared blocks", (await bpage.locator(".blocklyDraggable").count()) === beforeClear, `${await bpage.locator(".blocklyDraggable").count()} vs ${beforeClear}`);
await shot(bpage, "23-blockly-toolbar-desktop");
await contrastReport(bpage, "blockly light", 80);
await bpage.setViewportSize({ width: 390, height: 844 });
await wait(bpage, 800);
const bMobile = await bpage.evaluate(() => {
  const tb = document.querySelector('[data-blockly-toolbar="true"]');
  const r = tb.getBoundingClientRect();
  const svg = document.querySelector(".blocklyWorkspace").getBoundingClientRect();
  return {
    toolbarRect: r.toJSON(),
    svgTop: svg.top,
    toolbarScrollable: tb.scrollWidth >= tb.clientWidth,
    pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    buttons: [...document.querySelectorAll("[data-blockly-toolbar-action]")].map((b) => {
      const br = b.getBoundingClientRect();
      return { label: b.getAttribute("aria-label"), inside: br.top >= r.top - 1 && br.bottom <= r.bottom + 1 };
    }),
  };
});
check("blockly mobile 390: toolbar does not cover workspace (svg starts below toolbar)", bMobile.svgTop >= bMobile.toolbarRect.bottom - 1 && bMobile.pageOverflow <= 0, `toolbarBottom=${bMobile.toolbarRect.bottom} svgTop=${bMobile.svgTop} overflow=${bMobile.pageOverflow}`);
check("blockly mobile 390: all 7 toolbar buttons fit within the strip height", bMobile.buttons.length === 7 && bMobile.buttons.every((b) => b.inside), JSON.stringify(bMobile.buttons.map((b) => b.label)));
await shot(bpage, "24-blockly-toolbar-mobile");
check("blockly: no uncaught page errors", bErrors.length === 0, bErrors.slice(0, 2).join(" | "));
await bctx.close();

// ===========================================================================
// Wrap up
// ===========================================================================
check("no uncaught page errors on main desktop context", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
check("no unexpected console errors on main context", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));

const summary = { pass, fail, date: new Date().toISOString(), web: WEB, results };
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(summary, null, 2));
console.log(`\nSUMMARY: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
