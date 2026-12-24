// Builds the sandboxed preview document for Blockly-generated JavaScript.
//
// The generated code is untrusted: it runs inside a <iframe sandbox="allow-scripts">
// with NO allow-same-origin, so it cannot touch the parent app, cookies, or storage.
// A small `Ideaven` shim provides the runtime API the custom blocks target and
// renders into a real DOM. Runtime errors are forwarded to the parent via
// postMessage so the builder can display them honestly.

export interface PreviewDocOptions {
  /** Generated JavaScript from the Blockly workspace. */
  code: string;
  /** Optional document title shown in the preview chrome. */
  title?: string;
  /**
   * Per-preview session nonce. When set, the shim posts validated runtime
   * commands to the parent bridge (Batch 7.4.3) in addition to updating its
   * own DOM, so the REAL project runtime renders the changes.
   */
  session?: string;
}

/** Neutralise a string so it cannot break out of the <script> element. */
function safeForScript(code: string): string {
  return code.replace(/<\/script/gi, "<\\/script");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Returns a complete HTML document string for the iframe `srcdoc`.
 * The shim is defined before the generated code so `Ideaven.onStart(...)` can
 * run immediately; the demo DOM (#appTitle, #goBtn, #score, #player) exists
 * before both scripts so blocks that target those ids work on first run.
 */
export function buildPreviewDoc({ code, title = "IDEAVEN Preview", session }: PreviewDocOptions): string {
  const safeCode = safeForScript(code);
  const sessionLiteral = session ? JSON.stringify(session) : "null";
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; }
  body {
    background: #0c1120;
    color: #f4f6fc;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    padding: 16px;
    overflow: auto;
  }
  [data-screen] { display: none; }
  [data-screen].active { display: block; }
  h1 { font-size: 18px; margin: 0 0 12px; }
  button {
    background: #6c58f5; color: #fff; border: 0; border-radius: 8px;
    padding: 9px 14px; font-weight: 600; cursor: pointer; font-size: 13px;
  }
  #score { margin-top: 12px; font-size: 13px; color: #46e3b4; }
  #stage { position: relative; height: 180px; margin-top: 12px; border: 1px solid #29334a; border-radius: 10px; background: #101624; overflow: hidden; }
  #player { position: absolute; left: 12px; top: 12px; width: 28px; height: 28px; border-radius: 6px; background: #ffb454; transition: transform 120ms ease; }
  #__error { position: fixed; left: 8px; right: 8px; bottom: 8px; background: #2a0f16; color: #ff7d9c; border: 1px solid #ff7d9c; border-radius: 8px; padding: 8px 10px; font-size: 12px; font-family: ui-monospace, monospace; white-space: pre-wrap; display: none; z-index: 9; }
</style>
</head>
<body>
  <div data-screen="main" class="active">
    <h1 id="appTitle">Hello, IDEAVEN!</h1>
    <button id="goBtn">Click me</button>
    <div id="score">Score: 0</div>
    <div id="stage"><div id="player"></div></div>
  </div>
  <div id="__error" role="alert"></div>
  <script>
    (function () {
      var score = 0;
      var vars = {};
      function el(id) { return document.getElementById(id); }
      function reportError(message) {
        var box = el('__error');
        if (box) { box.style.display = 'block'; box.textContent = message; }
        parent.postMessage({ type: 'ideaven-error', message: message }, '*');
      }
      window.onerror = function (m, s, l, c) { reportError(m + ' (line ' + l + ':' + c + ')'); };
      window.addEventListener('unhandledrejection', function (e) {
        reportError('Unhandled promise rejection: ' + (e && e.reason ? e.reason : 'unknown'));
      });
      var SESSION = ${sessionLiteral};
      var handlers = {};
      var handlerSeq = 0;
      function send(op, args) {
        if (!SESSION) return;
        parent.postMessage({ type: 'ideaven:cmd', v: 1, session: SESSION, op: op, args: args }, '*');
      }
      // The parent drives keyboard/click events by asking the iframe to run the
      // stored closure (the closure only exists in this sandbox).
      window.addEventListener('message', function (e) {
        var d = e.data;
        if (d && d.type === 'ideaven:invoke' && d.session === SESSION && handlers[d.handlerId]) {
          try { handlers[d.handlerId](); } catch (err) { reportError(String(err)); }
        }
      });
      window.Ideaven = {
        onStart: function (fn) { try { fn(); } catch (e) { reportError(String(e)); } },
        onClick: function (id, fn) { var n = el(id); if (n) n.addEventListener('click', function (ev) { try { fn(ev); } catch (e) { reportError(String(e)); } }); var hid = 'h' + (++handlerSeq); handlers[hid] = fn; send('onClick', { id: id, handlerId: hid }); },
        setText: function (id, t) { var n = el(id); if (n) n.textContent = String(t); send('setText', { id: id, text: String(t) }); },
        setProperty: function (id, prop, value) {
          var n = el(id);
          if (n) {
            if (prop === 'text' || prop === 'label') n.textContent = String(value);
            else if (prop === 'visible') n.style.display = value ? '' : 'none';
            else if (prop === 'color') n.style.color = String(value);
            else if (prop === 'background') n.style.background = String(value);
          }
          send('setProperty', { id: String(id), property: String(prop), value: value });
        },
        navigate: function (id) { var screens = document.querySelectorAll('[data-screen]'); for (var i = 0; i < screens.length; i++) { screens[i].classList.toggle('active', screens[i].getAttribute('data-screen') === id); } send('navigate', { screen: id }); },
        move: function (id, x, y) { var n = el(id); if (n) n.style.transform = 'translate(' + (Number(x) || 0) + 'px, ' + (Number(y) || 0) + 'px)'; send('move', { id: id, x: Number(x) || 0, y: Number(y) || 0 }); },
        setPosition: function (id, x, y) { var n = el(id); if (n) { n.style.left = (Number(x) || 0) + 'px'; n.style.top = (Number(y) || 0) + 'px'; n.style.transform = 'none'; } send('setPosition', { id: id, x: Number(x) || 0, y: Number(y) || 0 }); },
        setVisible: function (id, visible) { var n = el(id); if (n) n.style.display = visible ? '' : 'none'; send('setVisible', { id: id, visible: !!visible }); },
        changeScore: function (n) { score += Number(n) || 0; var s = el('score'); if (s) s.textContent = 'Score: ' + score; parent.postMessage({ type: 'ideaven-score', score: score }, '*'); send('changeScore', { by: Number(n) || 0 }); },
        setScore: function (n) { score = Number(n) || 0; var s = el('score'); if (s) s.textContent = 'Score: ' + score; parent.postMessage({ type: 'ideaven-score', score: score }, '*'); send('setScore', { value: Number(n) || 0 }); },
        getScore: function () { return score; },
        setVar: function (name, value) { vars[String(name)] = value; send('setVar', { name: String(name), value: Number(value) || 0 }); },
        getVar: function (name) { return vars[String(name)]; },
        onKey: function (key, fn) { var hid = 'h' + (++handlerSeq); handlers[hid] = fn; document.addEventListener('keydown', function (ev) { if (ev.key === key) { try { fn(ev); } catch (e) { reportError(String(e)); } } }); send('onKey', { key: key, handlerId: hid }); },
        onEvent: function (id, event, fn) {
          var hid = 'h' + (++handlerSeq); handlers[hid] = fn;
          var n = id ? el(id) : null;
          if (n && (event === 'click' || event === 'change' || event === 'touch')) {
            var domEvent = event === 'click' ? 'click' : event === 'change' ? 'change' : 'pointerdown';
            n.addEventListener(domEvent, function (ev) { try { fn(ev); } catch (e) { reportError(String(e)); } });
          }
          send('onEvent', { id: id ? String(id) : '', event: String(event), handlerId: hid });
        },
        setPosition3: function (id, x, y, z) { send('setPosition3', { id: id, x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 }); },
        setRotation3: function (id, rx, ry, rz) { send('setRotation3', { id: id, rx: Number(rx) || 0, ry: Number(ry) || 0, rz: Number(rz) || 0 }); },
        setScale3: function (id, sx, sy, sz) { send('setScale3', { id: id, sx: Number(sx) || 1, sy: Number(sy) || 1, sz: Number(sz) || 1 }); },
        setRotation: function (id, deg) { var n = el(id); if (n) n.style.transform = 'rotate(' + (Number(deg) || 0) + 'deg)'; send('setRotation', { id: id, deg: Number(deg) || 0 }); },
        setSize: function (id, w, h) { var n = el(id); if (n) { n.style.width = (Number(w) || 0) + 'px'; n.style.height = (Number(h) || 0) + 'px'; } send('setSize', { id: id, w: Number(w) || 0, h: Number(h) || 0 }); },
        setColor: function (id, c) { var n = el(id); if (n) n.style.background = String(c); send('setColor', { id: id, color: String(c) }); },
        setVisible3: function (id, v) { send('setVisible3', { id: id, visible: !!v }); },
        setColor3: function (id, c) { send('setColor3', { id: id, color: String(c) }); },
        move3: function (id, x, y, z) { send('move3', { id: id, x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 }); },
        setCameraPosition: function (x, y, z) { send('setCameraPosition', { x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 }); },
        setCameraFov: function (fov) { send('setCameraFov', { fov: Number(fov) || 60 }); },
        setLightIntensity: function (id, v) { send('setLightIntensity', { id: id, value: Number(v) || 0 }); },
        setLightColor: function (id, c) { send('setLightColor', { id: id, color: String(c) }); },
        setLightEnabled: function (id, v) { send('setLightEnabled', { id: id, enabled: !!v }); },
        tinydbStore: function (key, value) { send('tinydbStore', { key: String(key), value: value }); },
        tinydbDelete: function (key) { send('tinydbDelete', { key: String(key) }); },
        tinydbClear: function () { send('tinydbClear', {}); },
        webGet: function (url) { send('webGet', { url: String(url) }); },
        webPost: function (url, body) { send('webPost', { url: String(url), body: body === undefined ? '' : String(body) }); },
        playerCommand: function (id, cmd, value) { send('playerCommand', { id: String(id), cmd: String(cmd), value: value }); },
        fileReadText: function () { send('fileReadText', {}); },
        fileDownload: function (name, content) { send('fileDownload', { name: String(name), content: content === undefined ? '' : String(content) }); },
        clouddbStore: function (key, value) { send('clouddbStore', { key: String(key), value: value }); },
        clouddbGet: function (key) { send('clouddbGet', { key: String(key) }); },
        clouddbDelete: function (key) { send('clouddbDelete', { key: String(key) }); },
        clouddbHas: function (key) { send('clouddbHas', { key: String(key) }); },
        clouddbSubscribe: function () { send('clouddbSubscribe', {}); },
        clouddbUnsubscribe: function () { send('clouddbUnsubscribe', {}); },
        webdbRead: function () { send('webdbRead', {}); },
        webdbWrite: function (data) { send('webdbWrite', { data: data }); },
        btRequest: function () { send('btRequest', {}); },
        btConnect: function () { send('btConnect', {}); },
        btDisconnect: function () { send('btDisconnect', {}); },
        btRead: function (s, c) { send('btRead', { serviceId: String(s), charId: String(c) }); },
        btWrite: function (s, c, v) { send('btWrite', { serviceId: String(s), charId: String(c), value: v === undefined ? '' : String(v) }); },
        btSubscribe: function (s, c) { send('btSubscribe', { serviceId: String(s), charId: String(c) }); },
        btUnsubscribe: function (s, c) { send('btUnsubscribe', { serviceId: String(s), charId: String(c) }); },
        btServerStart: function () { send('btServerStart', {}); },
        applyForce3: function (id, x, y, z) { send('applyForce3', { id: String(id), x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 }); },
        applyImpulse3: function (id, x, y, z) { send('applyImpulse3', { id: String(id), x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 }); },
        setVelocity3: function (id, x, y, z) { send('setVelocity3', { id: String(id), x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 }); },
        setMass3: function (id, v) { send('setMass3', { id: String(id), value: Number(v) || 1 }); },
        setFriction3: function (id, v) { send('setFriction3', { id: String(id), value: Number(v) || 0 }); },
        setRestitution3: function (id, v) { send('setRestitution3', { id: String(id), value: Number(v) || 0 }); },
        setGravity3: function (x, y, z) { send('setGravity3', { x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 }); }
      };
    })();
  </script>
  <script>
    try {
${safeCode}
    } catch (e) {
      window.onerror(String(e));
    }
  </script>
</body>
</html>`;
}