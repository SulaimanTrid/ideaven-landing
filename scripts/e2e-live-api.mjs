// Live backend integration test against a real running API + PostgreSQL.
// Usage: node scripts/e2e-live-api.mjs [baseUrl]
const BASE = process.argv[2] || "http://127.0.0.1:8090";

let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log("ok  " + m); };
const bad = (m) => { fail++; console.log("FAIL " + m); };
const assert = (cond, m) => cond ? ok(m) : bad(m);

function cookieFrom(res) {
  const sc = res.headers.get("set-cookie");
  if (!sc) return "";
  return sc.split(";")[0];
}

async function req(method, path, { cookie = "", body, raw = false } = {}) {
  const headers = {};
  if (cookie) headers["Cookie"] = cookie;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON (SSE) */ }
  return { status: res.status, json, text, setCookie: cookieFrom(res) };
}

async function main() {
  // 1. Health
  const health = await req("GET", "/api/health");
  assert(health.status === 200, `health 200 (got ${health.status})`);

  // 2. Register a normal user
  const email = `live_${Date.now()}@example.com`;
  const reg = await req("POST", "/api/auth/register", {
    body: { email, username: `live_${Date.now()}`, password: "correct horse", displayName: "Live" },
  });
  assert(reg.status === 201 && reg.json?.user?.username, `register 201 (got ${reg.status})`);
  const cookieA = reg.setCookie;
  assert(!!cookieA, "register sets session cookie");

  // 3. Dev admin login
  const admin = await req("POST", "/api/auth/login", { body: { identifier: "admin", password: "admin" } });
  assert(admin.status === 200 && admin.json?.user?.username === "admin", `admin login 200 (got ${admin.status})`);
  const cookieAdmin = admin.setCookie;

  // 4. Incorrect login rejected
  const wrong = await req("POST", "/api/auth/login", { body: { identifier: "admin", password: "nope" } });
  assert(wrong.status === 401, `wrong password 401 (got ${wrong.status})`);

  // 5. Session handling
  const me = await req("GET", "/api/auth/me", { cookie: cookieA });
  assert(me.status === 200 && me.json?.user?.username, `session /me 200 (got ${me.status})`);
  const meNo = await req("GET", "/api/auth/me");
  assert(meNo.status === 401, `unauthenticated /me 401 (got ${meNo.status})`);

  // 6. Project creation
  const created = await req("POST", "/api/projects", { cookie: cookieA, body: { type: "game", name: "Live Game" } });
  assert(created.status === 201 && created.json?.project?.id, `project create 201 (got ${created.status})`);
  const pid = created.json?.project?.id;
  assert(!!pid, "project id present");

  // 7. Project authorization (owner-scoped)
  const otherEmail = `other_${Date.now()}@example.com`;
  const other = await req("POST", "/api/auth/register", {
    body: { email: otherEmail, username: `other_${Date.now()}`, password: "correct horse", displayName: "Other" },
  });
  const cookieB = other.setCookie;
  const foreignGet = await req("GET", `/api/projects/${pid}`, { cookie: cookieB });
  assert(foreignGet.status === 404, `non-owner GET project 404 (got ${foreignGet.status})`);
  const foreignWs = await req("GET", `/api/projects/${pid}/workspace`, { cookie: cookieB });
  assert(foreignWs.status === 404, `non-owner GET workspace 404 (got ${foreignWs.status})`);

  // 8. Workspace save
  const ws1 = { blocks: { blocks: [{ type: "ideaven_change_score", x: 0, y: 0 }] } };
  const put1 = await req("PUT", `/api/projects/${pid}/workspace`, { cookie: cookieA, body: { blocklyWorkspace: ws1 } });
  assert(put1.status === 200 && put1.json?.ok === true, `workspace save 200 (got ${put1.status})`);

  // 9. Workspace retrieval
  const get1 = await req("GET", `/api/projects/${pid}/workspace`, { cookie: cookieA });
  const gotWs = get1.json?.blocklyWorkspace;
  assert(get1.status === 200 && gotWs?.blocks?.blocks?.length === 1, `workspace retrieved (got ${get1.status})`);

  // 10. Workspace update
  const ws2 = { blocks: { blocks: [{ type: "ideaven_change_score" }, { type: "ideaven_set_text" }] } };
  const put2 = await req("PUT", `/api/projects/${pid}/workspace`, { cookie: cookieA, body: { blocklyWorkspace: ws2 } });
  const get2 = await req("GET", `/api/projects/${pid}/workspace`, { cookie: cookieA });
  assert(put2.status === 200 && get2.json?.blocklyWorkspace?.blocks?.blocks?.length === 2, "workspace updated (2 blocks)");

  // 10b. Invalid workspace JSON rejected
  const badWs = await req("PUT", `/api/projects/${pid}/workspace`, { cookie: cookieA, body: { blocklyWorkspace: "not-an-object" } });
  assert(badWs.status >= 400, `invalid workspace rejected (got ${badWs.status})`);

  // 11. Project restoration (model present)
  const restore = await req("GET", `/api/projects/${pid}`, { cookie: cookieA });
  assert(restore.status === 200 && restore.json?.project, `project restored (got ${restore.status})`);

  // 12/14. Build submission (valid) via SSE
  async function build(files, origin) {
    const res = await fetch(BASE + `/api/projects/${pid}/build/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ origin, files }),
    });
    const text = await res.text();
    const events = text.split("\n").filter((l) => l.startsWith("data: ")).map((l) => {
      try { return JSON.parse(l.slice(6)); } catch { return null; }
    }).filter(Boolean);
    return { status: res.status, events, result: events.find((e) => e.type === "result") };
  }
  const goodBuild = await build([{ path: "main.js", content: "Ideaven.changeScore(1);\n" }], "blockly");
  assert(goodBuild.status === 200 && goodBuild.result?.ok === true, `valid build ok (got ${goodBuild.status}, ok=${goodBuild.result?.ok})`);
  assert(goodBuild.events.some((e) => e.type === "log"), "build streamed log events");

  // 13. Build status retrieval
  const builds = await req("GET", `/api/projects/${pid}/builds`, { cookie: cookieA });
  assert(builds.status === 200 && Array.isArray(builds.json?.builds) && builds.json.builds.length >= 1, `build history (n=${builds.json?.builds?.length})`);

  // 15. Intentional build error -> understandable feedback (remote import is rejected)
  const badBuild = await build([{ path: "main.js", content: 'import x from "https://example.com/x.js";\n' }], "manual");
  assert(badBuild.result && badBuild.result.ok !== true && !!badBuild.result.error, `invalid build fails with error (err=${JSON.stringify(badBuild.result?.error)})`);
  assert(badBuild.events.some((e) => (e.type === "log" && e.entry && e.entry.level === "error") || (e.type === "result" && e.error)), "invalid build surfaced an error event");

  // 16. Session persists across requests (cookie re-use)
  const meAgain = await req("GET", "/api/auth/me", { cookie: cookieA });
  assert(meAgain.status === 200, "session persists across requests");

  // Admin cannot read another user's project either (no super-admin bypass)
  const adminForeign = await req("GET", `/api/projects/${pid}`, { cookie: cookieAdmin });
  assert(adminForeign.status === 404, `admin has no cross-user bypass (got ${adminForeign.status})`);

  console.log(`\nLIVE API: ${pass} passed, ${fail} failed.`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(2); });