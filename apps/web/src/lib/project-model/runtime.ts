import type {
  ProjectModel,
  ProjectModelBlock,
  ProjectModelComponent,
  ProjectModelScreen,
  PropsMap,
} from "@/types/project";
import { imageUrl } from "@/lib/api";

/**
 * The Ideaven block runtime: a direct interpreter over the canonical block
 * IR. This is the same model the Designer, Blocks mode, and Code mode read —
 * no generated code is evaluated and no state is duplicated. One runtime
 * instance holds one "run" of the preview: fresh variable + component state,
 * live event dispatch, and screen navigation.
 */

export interface RuntimeOptions {
  /** Called when a run should show a transient message (toast). */
  onMessage: (text: string) => void;
  /** Called when the runtime navigates to another screen. */
  onNavigate: (screenId: string) => void;
  /** Project id — scopes TinyDB persistence so apps never share keys. */
  projectId?: string;
  /** UI language for runtime-surfaced messages (File errors, permission). */
  locale?: "en" | "id";
  /**
   * Called whenever the runtime mutates state the renderer should re-read
   * (async Web responses, sensor updates, clock ticks).
   */
  onUpdate?: () => void;
  /**
   * Interactive <canvas> surfaces registered by the renderer, keyed by
   * component id — draw blocks paint on the real element.
   */
  canvases?: Map<string, HTMLCanvasElement>;
  /**
   * Runtime trace: every dispatched event and how many handlers ran. The
   * preview's Diagnostics strip shows these lines so gameplay is
   * traceable — collision detected → event fired → handlers executed.
   */
  onTrace?: (line: string) => void;
}

interface ComponentState {
  props: PropsMap;
}

/**
 * A runtime→stage camera command (TASK 14). The camera's configuration lives
 * in the model (camera entity props), but shake is transient runtime state —
 * block logic pushes a command, the game loop's camera drains it once per
 * frame. Nothing here ever writes to the model.
 */
export type CameraCommand = { kind: "shake"; duration: number; strength: number };

/**
 * A runtime→stage animation command (SLICE 2/3): block logic pushes play/
 * pause/restart/stop (and state-machine parameter set/trigger) for one
 * component; the game loop drains them against the component's animation
 * playback state — runtime-local, never the model.
 */
export type AnimationCommand = {
  componentId: string;
  op: "play" | "pause" | "restart" | "stop" | "param" | "trigger";
  clipId?: string;
  name?: string;
  value?: boolean | number;
};

/**
 * A runtime→3D-physics command (Batch 7.4.8): block logic pushes a force /
 * impulse / velocity / material change for one dynamic body (or a world
 * gravity change); the 3D loop drains them against the live PhysicsWorld —
 * runtime-local, never the model.
 */
export type PhysicsCommand =
  | { op: "force" | "impulse" | "velocity" | "gravity"; x: number; y: number; z: number; componentId?: string }
  | { op: "mass" | "friction" | "restitution"; componentId: string; value: number };

export interface ScreenRuntime {
  /** Re-reads the model (e.g. after an edit while previewing). */
  model: ProjectModel;
  currentScreenId: string;
  /** Component values as the run sees them (props updated by logic/input). */
  getComponentProps: (componentId: string) => PropsMap | undefined;
  /** Fire a UI event from the preview renderer. */
  emit: (componentId: string | null, event: string) => void;
  /** Input abstraction: dispatch `action-pressed-<id>` for one just-pressed
   * edge — screen-level handlers of the live screen first, then component
   * handlers in model order. Called once per edge by the scene loop; key
   * repeat can never reach here (edges only). Returns handlers run. */
  dispatchActionPressed: (actionId: string) => number;
  /** Same as pressed, but for the release edge of a key/button. */
  dispatchActionReleased: (actionId: string) => number;
  /** Stop timers/sensor listeners for this run (call before replacing it). */
  dispose: () => void;
  /** Per-component 2D velocity (px/s) set by `set-velocity` blocks; the 2D
   * scene loop integrates it each frame into the entity's runtime x/y props.
   * Runtime-local, never written to the model. */
  getComponentVelocity: (componentId: string) => { vx: number; vy: number } | null;
  /** Camera commands queued by block logic, drained by the scene game loop. */
  cameraCommands: CameraCommand[];
  /** Animation commands queued by block logic, drained by the scene loop. */
  animationCommands: AnimationCommand[];
  /** Particle burst requests queued by block logic (SYSTEM 18). */
  particleCommands: { componentId: string; count: number }[];
  /** 3D physics commands queued by block logic, drained by the 3D loop. */
  physicsCommands: PhysicsCommand[];
  // ---- Batch 7.4.6: persistent storage / connectivity / media operations ----
  // These are the real, callable operations the Blockly bridge and tests use.
  // They are the SAME functions the IR interpreter calls — one implementation.
  /** TinyDB: persist a JSON-compatible value under a validated key. */
  storeValue: (key: string, value: unknown) => boolean;
  /** TinyDB: read a value (parsed); "" when the key is missing. */
  getValue: (key: string) => unknown;
  /** TinyDB: whether a key exists. */
  hasValue: (key: string) => boolean;
  /** TinyDB: delete one key. */
  deleteValue: (key: string) => void;
  /** TinyDB: clear the whole project+namespace store. */
  clearStore: () => void;
  /** Web: perform a real HTTP request; result lands on the Web component. */
  webRequest: (
    method: string,
    url: string,
    headers?: Record<string, string>,
    body?: string,
    timeoutMs?: number,
  ) => void;
  /** File: open the native picker (or fallback input) and read a text file.
   * Must be called from a real user gesture (button click); it never opens the
   * picker automatically from init/onStart. */
  fileReadText: () => void;
  /** File: user-gesture file selection for a specific File component. Writes
   * the selected file's metadata + content onto that component's props and
   * dispatches a "file-selected" event. */
  filePick: (componentId?: string) => void;
  /** File: download text content as a file. */
  fileDownload: (name: string, content: string, mime?: string) => void;
  /** Player: control the media element bound to a Player component. */
  playerCommand: (
    componentId: string,
    command: "play" | "pause" | "stop" | "seek" | "volume" | "mute",
    value?: number | boolean,
  ) => void;
  /** Register a live <audio>/<video> element for a Player component. */
  registerMedia: (componentId: string, element: HTMLMediaElement) => void;
  /** Unregister a Player component's media element (on unmount). */
  unregisterMedia: (componentId: string) => void;
  // ---- Batch 7.4.7: CloudDB / WebDB / Bluetooth operations ----
  /** CloudDB: store a JSON value (owner-scoped, real backend). */
  clouddbStore: (key: string, value: unknown) => void;
  /** CloudDB: read a value; result lands on the CloudDB component. */
  clouddbGet: (key: string) => void;
  /** CloudDB: delete a key. */
  clouddbDelete: (key: string) => void;
  /** CloudDB: whether a key exists; result lands on the component. */
  clouddbHas: (key: string) => void;
  /** CloudDB: subscribe to a namespace's change feed (SSE). */
  clouddbSubscribe: (namespace?: string) => void;
  /** CloudDB: unsubscribe and close the change feed. */
  clouddbUnsubscribe: () => void;
  /** WebDB: read structured data from the configured REST endpoint. */
  webdbRead: (url?: string, method?: string) => void;
  /** WebDB: write structured data to the configured REST endpoint. */
  webdbWrite: (url: string, data: unknown, method?: string) => void;
  /** Bluetooth Client: capability + secure-context probe (no user gesture). */
  btCapability: () => { available: boolean; secure: boolean; reason: string };
  /** Bluetooth Client: user-gesture device request (picker). */
  btRequest: () => void;
  /** Bluetooth Client: connect GATT to the requested device. */
  btConnect: () => void;
  /** Bluetooth Client: disconnect. */
  btDisconnect: () => void;
  /** Bluetooth Client: read a characteristic. */
  btRead: (serviceId: string, charId: string) => void;
  /** Bluetooth Client: write a characteristic. */
  btWrite: (serviceId: string, charId: string, value: string) => void;
  /** Bluetooth Client: subscribe to characteristic notifications. */
  btSubscribe: (serviceId: string, charId: string) => void;
  /** Bluetooth Client: unsubscribe notifications. */
  btUnsubscribe: (serviceId: string, charId: string) => void;
  /** Bluetooth Server: start advertising (native adapter only; browser = unsupported). */
  btServerStart: () => void;
}

/** Handlers flattened with the screen they belong to (for navigation-safe dispatch). */
interface BoundHandler {
  screenId: string;
  componentId: string | null;
  event: string;
  body: ProjectModelBlock[];
}

export function createRuntime(
  model: ProjectModel,
  startScreenId: string,
  options: RuntimeOptions,
): ScreenRuntime {
  const variables = new Map<string, string | number | boolean>();
  for (const variable of model.variables) variables.set(variable.name, "");

  const componentState = new Map<string, ComponentState>();
  for (const screen of model.screens) {
    const seed = (nodes: ProjectModelComponent[]) => {
      for (const node of nodes) {
        componentState.set(node.id, { props: { ...(node.props ?? {}) } });
        if (node.children) seed(node.children);
      }
    };
    seed(screen.components);
  }

  // 2D sprite velocities set by Logic Graph / `set-velocity` blocks. Keyed by
  // component id; integrated by the scene loop each frame (runtime-only).
  const componentVelocities = new Map<string, { vx: number; vy: number }>();

  // Shake is transient: block logic queues a command, the scene game loop
  // drains it once per frame. Nothing here ever writes to the model.
  const cameraCommands: CameraCommand[] = [];
  // Animation playback commands: same pattern (SLICE 2) — queued by block
  // logic, drained by the scene loop against runtime-local playback state.
  const animationCommands: AnimationCommand[] = [];
  // Particle burst requests (SYSTEM 18): queued by block logic, drained by
  // the scene loop against runtime particle sims.
  const particleCommands: { componentId: string; count: number }[] = [];
  // 3D physics commands (Batch 7.4.8): queued by block logic, drained by the
  // 3D loop against the live PhysicsWorld. Runtime-only; never the model.
  const physicsCommands: PhysicsCommand[] = [];

  // TASK 64 §34: extension blocks skipped this run, per type — declared
  // before the initial "initialize" dispatch so first-run skips never hit a
  // temporal-dead-zone reference.
  const skippedExtensionBlocks = new Set<string>();

  const runtime: ScreenRuntime = {
    model,
    currentScreenId: startScreenId,
    getComponentProps: (componentId) => componentState.get(componentId)?.props,
    getComponentVelocity: (componentId) => componentVelocities.get(componentId) ?? null,
    emit: (componentId, event) => dispatch(componentId, event),
    dispatchActionPressed: (actionId) => dispatchActionPressed(actionId),
    dispatchActionReleased: (actionId) => dispatchActionReleased(actionId),
    cameraCommands,
    animationCommands,
    particleCommands,
    physicsCommands,
    // Delegating wrappers: the concrete helpers are defined below, so we must
    // not read them at object-literal evaluation time (temporal dead zone).
    storeValue: (key, value) => storeValue(key, value),
    getValue: (key) => getValue(key),
    hasValue: (key) => hasValue(key),
    deleteValue: (key) => deleteValue(key),
    clearStore: () => clearStore(),
    webRequest: (method, url, headers, body, timeoutMs) => webRequest(method, url, headers, body, timeoutMs),
    fileReadText: () => fileReadText(),
    filePick: (componentId) => filePick(componentId),
    fileDownload: (name, content, mime) => fileDownload(name, content, mime),
    playerCommand: (componentId, command, value) => playerCommand(componentId, command, value),
    registerMedia: (componentId, element) => registerMedia(componentId, element),
    unregisterMedia: (componentId) => unregisterMedia(componentId),
    clouddbStore: (key, value) => clouddbStore(key, value),
    clouddbGet: (key) => clouddbGet(key),
    clouddbDelete: (key) => clouddbDelete(key),
    clouddbHas: (key) => clouddbHas(key),
    clouddbSubscribe: (namespace) => clouddbSubscribe(namespace),
    clouddbUnsubscribe: () => clouddbUnsubscribe(),
    webdbRead: (url, method) => webdbRead(url, method),
    webdbWrite: (url, data, method) => webdbWrite(url, data, method),
    btCapability: () => btCapability(),
    btRequest: () => btRequest(),
    btConnect: () => btConnect(),
    btDisconnect: () => btDisconnect(),
    btRead: (s, c) => btRead(s, c),
    btWrite: (s, c, v) => btWrite(s, c, v),
    btSubscribe: (s, c) => btSubscribe(s, c),
    btUnsubscribe: (s, c) => btUnsubscribe(s, c),
    btServerStart: () => btServerStart(),
    dispose: () => {
      for (const handle of timers) window.clearInterval(handle);
      timers.length = 0;
      if (motionHandler) window.removeEventListener("devicemotion", motionHandler);
      for (const el of mediaElements.values()) el.pause();
      mediaElements.clear();
      clouddbUnsubscribe();
      btCleanup();
    },
  };

  const isTruthy = (value: unknown): boolean =>
    value === true || value === "true" || (typeof value === "number" && value !== 0) ||
    (typeof value === "string" && value !== "");

  // ---- camera (TASK 14) --------------------------------------------------------
  // Retargeting writes the camera entity's runtime props (follow target /
  // smoothing / bounds), which the scene loop reads live — the model is
  // never touched by a run.
  const cameraComponentIds = (): string[] => {
    const ids: string[] = [];
    for (const screen of model.screens) {
      const visit = (nodes: ProjectModelComponent[]) => {
        for (const node of nodes) {
          if (node.type === "camera") ids.push(node.id);
          if (node.children) visit(node.children);
        }
      };
      visit(screen.components);
    }
    return ids;
  };

  const shakeCamera = (duration: number, strength: number) => {
    cameraCommands.push({
      kind: "shake",
      duration: Number.isFinite(duration) && duration > 0 ? duration : 0.25,
      strength: Number.isFinite(strength) && strength >= 0 ? strength : 8,
    });
  };

  const setCameraTarget = (componentId: string) => {
    for (const id of cameraComponentIds()) setComponentProps(id, { followTarget: componentId });
  };

  // ---- audio -----------------------------------------------------------------
  // play-sound resolves real project media: an `asset:<id>` reference, a name
  // from the project's asset library, or an external URL. A sound that cannot
  // be resolved warns once per run — never a fake playback.

  const warnedSounds = new Set<string>();
  let currentAudio: HTMLAudioElement | null = null;

  const warnSoundOnce = (name: string, reason: string) => {
    const key = `${name}:${reason}`;
    if (warnedSounds.has(key)) return;
    warnedSounds.add(key);
    options.onMessage(`⚠ Sound “${name}” ${reason}`);
  };

  const playSound = (name: string) => {
    const asset = model.assets.find((a) => a.name === name && a.kind === "audio")
      ?? model.assets.find((a) => a.name === name);
    const src = name.startsWith("asset:")
      ? imageUrl(name)
      : asset
        ? imageUrl(`asset:${asset.id}`)
        : /^https?:\/\//.test(name)
          ? name
          : null;
    if (!src) {
      warnSoundOnce(name, "was not found — add it in Assets (audio) or use an uploaded sound's name");
      return;
    }
    try {
      const audio = new Audio(src);
      audio.addEventListener("error", () => warnSoundOnce(name, "could not be played"));
      void audio.play().catch(() => warnSoundOnce(name, "was blocked until you interact with the preview"));
      currentAudio = audio;
    } catch {
      warnSoundOnce(name, "could not be played");
    }
  };

  // ---- sensors / device capabilities -----------------------------------------
  // Everything here is the browser's real API, permission-gated where the
  // platform requires it. Absent capabilities surface as honest state, never
  // simulated readings.

  const setComponentProps = (componentId: string, patch: PropsMap) => {
    const state = componentState.get(componentId);
    if (state) Object.assign(state.props, patch);
    options.onUpdate?.();
  };

  const clockComponents = () => {
    const found: string[] = [];
    for (const screen of model.screens) {
      const visit = (nodes: ProjectModelComponent[]) => {
        for (const node of nodes) {
          if (node.type === "clock") found.push(node.id);
          if (node.children) visit(node.children);
        }
      };
      visit(screen.components);
    }
    return found;
  };

  /** Real timer intervals for every enabled Clock, cleaned up on dispose. */
  const timers: number[] = [];
  const startClocks = () => {
    for (const id of clockComponents()) {
      const state = componentState.get(id);
      if (!state) continue;
      const interval = Number(state.props.interval);
      const enabled = state.props.enabled === true;
      if (enabled && Number.isFinite(interval) && interval >= 100) {
        const handle = window.setInterval(() => {
          dispatch(id, "timer");
        }, interval);
        timers.push(handle);
      }
    }
  };
  startClocks();

  // Screen-level "initialize" handlers run ONCE when the run starts — the
  // Blocks palette offers this event, so the runtime must honor it (traced
  // like every dispatch; an initialize body containing an ext: block reports
  // the skip honestly). Dispatched at the END of createRuntime so every helper
  // const (TinyDB/Web/File/Player) is initialised first (no temporal dead zone).

  // Accelerometer: real DeviceMotion stream (fires on capable hardware only —
  // desktop browsers without sensors produce nothing, which is honest).
  let motionHandler: ((event: DeviceMotionEvent) => void) | null = null;
  if (typeof window !== "undefined" && "DeviceMotionEvent" in window) {
    const accelerometerIds: string[] = [];
    for (const screen of model.screens) {
      const visit = (nodes: ProjectModelComponent[]) => {
        for (const node of nodes) {
          if (node.type === "accelerometer-sensor") accelerometerIds.push(node.id);
          if (node.children) visit(node.children);
        }
      };
      visit(screen.components);
    }
    if (accelerometerIds.length > 0) {
      let lastShake = 0;
      motionHandler = (event) => {
        const acc = event.accelerationIncludingGravity;
        if (!acc) return;
        const x = Number((acc.x ?? 0).toFixed(2));
        const y = Number((acc.y ?? 0).toFixed(2));
        const z = Number((acc.z ?? 0).toFixed(2));
        for (const id of accelerometerIds) {
          setComponentProps(id, { x, y, z, available: true });
        }
        const magnitude = Math.hypot(x, y, z);
        if (magnitude > 18 && Date.now() - lastShake > 800) {
          lastShake = Date.now();
          for (const id of accelerometerIds) dispatch(id, "shake");
        }
      };
      window.addEventListener("devicemotion", motionHandler);
    }
  }

  /** TinyDB: real persistence, namespaced per project AND per TinyDB namespace.
   * Keys are validated, values are JSON-serialised, and both per-value and
   * per-project quotas are enforced. Storage is the browser's localStorage
   * (synchronous, so the `tinydb-get` expression can read it inline); the
   * namespace prefix keeps projects and users isolated — never a shared,
   * unrestricted namespace. */
  const TINYDB_KEY_RE = /^[A-Za-z0-9_.-]{1,64}$/;
  const TINYDB_MAX_VALUE = 64 * 1024; // 64 KB per value
  const TINYDB_MAX_TOTAL = 1024 * 1024; // 1 MB per project+namespace
  const tinydbKey = (namespace: unknown, key: string) =>
    `ideaven-tinydb:${options.projectId ?? "preview"}:${str(namespace) || "default"}:${key}`;
  const tinydbPrefix = (namespace: unknown) =>
    `ideaven-tinydb:${options.projectId ?? "preview"}:${str(namespace) || "default"}:`;

  const tinydbComponent = () => {
    for (const screen of model.screens) {
      const visit = (nodes: ProjectModelComponent[]): ProjectModelComponent | undefined => {
        for (const node of nodes) {
          if (node.type === "tinydb") return node;
          const nested = node.children ? visit(node.children) : undefined;
          if (nested) return nested;
        }
        return undefined;
      };
      const found = visit(screen.components);
      if (found) return found;
    }
    return undefined;
  };
  const tinydbNamespace = () => tinydbComponent()?.props?.namespace;

  const tinydbTotalBytes = (namespace: unknown): number => {
    const prefix = tinydbPrefix(namespace);
    let total = 0;
    try {
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(prefix)) total += (k.length + (window.localStorage.getItem(k)?.length ?? 0)) * 2;
      }
    } catch {
      return total;
    }
    return total;
  };

  const storeValue = (key: string, value: unknown): boolean => {
    if (!TINYDB_KEY_RE.test(key)) {
      options.onMessage("⚠ TinyDB key must be 1-64 chars: letters, numbers, dot, dash, underscore");
      return false;
    }
    let serialised: string;
    try {
      serialised = JSON.stringify(value ?? "");
    } catch {
      options.onMessage("⚠ TinyDB value is not JSON-serialisable");
      return false;
    }
    if (serialised.length * 2 > TINYDB_MAX_VALUE) {
      options.onMessage("⚠ TinyDB value too large (max 64 KB)");
      return false;
    }
    try {
      const namespace = tinydbNamespace();
      const fullKey = tinydbKey(namespace, key);
      const existing = window.localStorage.getItem(fullKey);
      const projected = tinydbTotalBytes(namespace) - (existing?.length ?? 0) * 2 + fullKey.length * 2 + serialised.length * 2;
      if (projected > TINYDB_MAX_TOTAL) {
        options.onMessage("⚠ TinyDB storage full (max 1 MB per project)");
        return false;
      }
      window.localStorage.setItem(fullKey, serialised);
      return true;
    } catch {
      options.onMessage("⚠ TinyDB could not write — storage may be full or blocked");
      return false;
    }
  };

  const getValue = (key: string): unknown => {
    if (!TINYDB_KEY_RE.test(key)) return "";
    try {
      const raw = window.localStorage.getItem(tinydbKey(tinydbNamespace(), key));
      if (raw === null) return "";
      try {
        return JSON.parse(raw) as unknown;
      } catch {
        return raw; // legacy/plain value
      }
    } catch {
      return "";
    }
  };

  const hasValue = (key: string): boolean => {
    if (!TINYDB_KEY_RE.test(key)) return false;
    try {
      return window.localStorage.getItem(tinydbKey(tinydbNamespace(), key)) !== null;
    } catch {
      return false;
    }
  };

  const deleteValue = (key: string) => {
    if (!TINYDB_KEY_RE.test(key)) return;
    try {
      window.localStorage.removeItem(tinydbKey(tinydbNamespace(), key));
    } catch {
      options.onMessage("⚠ TinyDB could not delete — storage blocked");
    }
  };

  const clearStore = () => {
    try {
      const prefix = tinydbPrefix(tinydbNamespace());
      const doomed: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(prefix)) doomed.push(k);
      }
      for (const k of doomed) window.localStorage.removeItem(k);
    } catch {
      options.onMessage("⚠ TinyDB could not clear — storage blocked");
    }
  };

  const speak = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      options.onMessage("⚠ TextToSpeech is not available in this browser");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    window.speechSynthesis.speak(utterance);
  };

  const requestLocation = () => {
    const sensors: string[] = [];
    for (const screen of model.screens) {
      const visit = (nodes: ProjectModelComponent[]) => {
        for (const node of nodes) {
          if (node.type === "location-sensor") sensors.push(node.id);
          if (node.children) visit(node.children);
        }
      };
      visit(screen.components);
    }
    const anySensor = sensors[0];
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      if (anySensor) setComponentProps(anySensor, { available: false });
      options.onMessage("⚠ Location is not available in this browser");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        for (const id of sensors) {
          setComponentProps(id, {
            latitude: Number(position.coords.latitude.toFixed(6)),
            longitude: Number(position.coords.longitude.toFixed(6)),
            available: true,
          });
        }
        for (const id of sensors) dispatch(id, "location");
      },
      (error) => {
        if (anySensor) setComponentProps(anySensor, { available: false });
        options.onMessage(`⚠ Location unavailable — ${error.message}`);
      },
      { timeout: 10000 },
    );
  };

  /** Web: a real HTTP request. The response (status + parsed text/JSON) lands
   * on the first Web component's live props. CORS and network errors surface
   * honestly — never a fabricated response. No credentials are ever attached. */
  const webComponents = (): string[] => {
    const webs: string[] = [];
    for (const screen of model.screens) {
      const visit = (nodes: ProjectModelComponent[]) => {
        for (const node of nodes) {
          if (node.type === "web") webs.push(node.id);
          if (node.children) visit(node.children);
        }
      };
      visit(screen.components);
    }
    return webs;
  };

  const webRequest = (
    method: string,
    url: string,
    headers?: Record<string, string>,
    body?: string,
    timeoutMs = 15000,
  ) => {
    const target = webComponents()[0];
    if (!target) {
      options.onMessage("⚠ Add a Web component to the screen first");
      return;
    }
    if (!/^https?:\/\//i.test(url)) {
      setComponentProps(target, { response: "", status: 0, ok: false });
      options.onMessage("⚠ Web needs an http(s) URL");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), Math.max(1000, Math.min(timeoutMs, 60000)));
    setComponentProps(target, { response: "", status: 0, ok: false });
    const init: RequestInit = { method: method.toUpperCase(), signal: controller.signal };
    if (headers && typeof headers === "object") init.headers = headers;
    if (body !== undefined && body !== "" && !["GET", "HEAD"].includes(method.toUpperCase())) init.body = body;
    fetch(url, init)
      .then(async (res) => {
        const text = await res.text();
        let parsed: unknown = text;
        try {
          parsed = JSON.parse(text);
        } catch {
          /* keep text */
        }
        setComponentProps(target, {
          response: (typeof parsed === "string" ? parsed : JSON.stringify(parsed)).slice(0, 20000),
          status: res.status,
          ok: res.ok,
        });
        options.onUpdate?.();
      })
      .catch((err: unknown) => {
        const aborted = err instanceof DOMException && err.name === "AbortError";
        setComponentProps(target, {
          response: aborted ? "Error: request timed out" : `Error: ${String(err).slice(0, 200)}`,
          status: 0,
          ok: false,
        });
        options.onUpdate?.();
      })
      .finally(() => window.clearTimeout(timer));
  };

  const webGet = (url: string) => webRequest("GET", url);

  // ---- File: browser-native file operations with an honest fallback --------
  // Runtime-surfaced File messages follow the run's UI language (account →
  // local → browser → en resolved by the i18n provider and passed in).
  const idLoc = options.locale === "id";
  const ft = (en: string, id: string): string => (idLoc ? id : en);
  // File System Access API where available (real picker + permission flow);
  // otherwise a file <input> for reading and a Blob download for writing. The
  // browser can never touch arbitrary paths — only what the user picks.
  const fileComponents = (): string[] => {
    const ids: string[] = [];
    for (const screen of model.screens) {
      const visit = (nodes: ProjectModelComponent[]) => {
        for (const node of nodes) {
          if (node.type === "file") ids.push(node.id);
          if (node.children) visit(node.children);
        }
      };
      visit(screen.components);
    }
    return ids;
  };
  const fileTarget = () => fileComponents()[0];
  const setFileResult = (componentId: string | undefined, patch: PropsMap) => {
    const id = componentId || fileTarget();
    if (id) setComponentProps(id, patch);
  };

  const TEXT_EXT = /\.(txt|json|csv|xml|md|js|ts|tsx|jsx|html|css|log|ya?ml|ini|conf)$/i;
  const BINARY_EXT = /\.(png|jpe?g|gif|webp|bmp|ico|pdf|zip|gz|mp3|wav|ogg|m4a|mp4|webm|mov|woff2?|ttf|otf)$/i;
  const FILE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB read cap
  const FILE_DATA_CAP = 2 * 1024 * 1024; // base64 payload cap for binary

  const isTextFile = (file: File): boolean =>
    file.type.startsWith("text/") || TEXT_EXT.test(file.name);
  const isBinarySupported = (file: File): boolean =>
    BINARY_EXT.test(file.name) || /^(image|audio|video)\//.test(file.type) || file.type === "application/pdf";

  const readSelectedFile = (componentId: string | undefined, file: File) => {
    if (file.size > FILE_MAX_BYTES) {
      setFileResult(componentId, { lastError: ft("File too large (max 5 MB)", "Berkas terlalu besar (maks 5 MB)") });
      options.onMessage(ft(`⚠ File “${file.name}” is too large (max 5 MB)`, `⚠ Berkas “${file.name}” terlalu besar (maks 5 MB)`));
      return;
    }
    const text = isTextFile(file);
    const binary = !text && isBinarySupported(file);
    if (!text && !binary) {
      setFileResult(componentId, { lastError: ft(`Unsupported file type: ${file.type || "unknown"}`, `Tipe berkas tidak didukung: ${file.type || "tidak diketahui"}`) });
      options.onMessage(ft(`⚠ Cannot read “${file.name}” (${file.type || "unknown type"})`, `⚠ Tidak dapat membaca “${file.name}” (${file.type || "tipe tidak diketahui"})`));
      return;
    }
    const done = (patch: PropsMap) => {
      setFileResult(componentId, { ...patch, lastError: "" });
      options.onUpdate?.();
      const id = componentId || fileTarget();
      if (id) dispatch(id, "file-selected");
    };
    if (text) {
      const reader = new FileReader();
      reader.onload = () =>
        done({ fileName: file.name, fileSize: file.size, fileType: file.type, fileText: String(reader.result ?? "").slice(0, 20000), fileData: "" });
      reader.onerror = () => {
        setFileResult(componentId, { lastError: ft("Could not read file", "Tidak dapat membaca berkas") });
        options.onMessage(ft("⚠ Could not read the selected file", "⚠ Tidak dapat membaca berkas yang dipilih"));
      };
      reader.readAsText(file);
      return;
    }
    // Binary: read as base64 (capped) so the runtime can use the bytes.
    if (file.size > FILE_DATA_CAP) {
      setFileResult(componentId, { fileName: file.name, fileSize: file.size, fileType: file.type, fileText: "", fileData: "", lastError: "" });
      options.onUpdate?.();
      const id = componentId || fileTarget();
      if (id) dispatch(id, "file-selected");
      options.onMessage(ft(`Loaded ${file.name} (${file.size} bytes) — too large to embed as data`, `Dimuat ${file.name} (${file.size} byte) — terlalu besar untuk disematkan sebagai data`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () =>
      done({ fileName: file.name, fileSize: file.size, fileType: file.type, fileText: "", fileData: String(reader.result ?? "") });
    reader.onerror = () => {
      setFileResult(componentId, { lastError: ft("Could not read file", "Tidak dapat membaca berkas") });
      options.onMessage(ft("⚠ Could not read the selected file", "⚠ Tidak dapat membaca berkas yang dipilih"));
    };
    reader.readAsDataURL(file);
  };

  const filePick = (componentId?: string) => {
    const id = componentId || fileTarget();
    if (!id) {
      options.onMessage(ft("⚠ Add a File component first", "⚠ Tambahkan komponen File terlebih dahulu"));
      return;
    }
    setFileResult(id, { lastError: "" });
    // Never open a picker without a real user gesture (blocks that run from
    // onStart/init must not trigger a filesystem dialog).
    const activation = (navigator as unknown as { userActivation?: { isActive: boolean } }).userActivation;
    if (activation && !activation.isActive) {
      setFileResult(id, { lastError: ft("Click the Select File button to choose a file", "Klik tombol Pilih Berkas untuk memilih berkas") });
      options.onMessage(ft("File selection needs a click — press “Select File” on the File component", "Pemilihan berkas perlu klik — tekan “Pilih Berkas” pada komponen File"));
      return;
    }
    const w = window as unknown as {
      showOpenFilePicker?: (o: unknown) => Promise<{ getFile: () => Promise<File> }[]>;
    };
    const fail = (err: unknown) => {
      if (err instanceof DOMException && err.name === "AbortError") {
        options.onMessage(ft("File selection cancelled", "Pemilihan berkas dibatalkan"));
        return;
      }
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setFileResult(id, { lastError: ft("Permission denied", "Izin ditolak") });
        options.onMessage(ft("⚠ File access was denied", "⚠ Akses berkas ditolak"));
        return;
      }
      setFileResult(id, { lastError: String(err).slice(0, 200) });
      options.onMessage(ft("⚠ File picker failed", "⚠ Pemilih berkas gagal"));
    };
    if (typeof w.showOpenFilePicker === "function") {
      w.showOpenFilePicker({ multiple: false, types: [{ description: "Files", accept: { "text/*": [".txt", ".json", ".csv", ".md"], "image/*": [".png", ".jpg", ".jpeg"], "application/pdf": [".pdf"] } }] })
        .then(async (handles) => {
          const handle = handles[0];
          if (!handle) {
            options.onMessage(ft("File selection cancelled", "Pemilihan berkas dibatalkan"));
            return;
          }
          readSelectedFile(id, await handle.getFile());
        })
        .catch(fail);
      return;
    }
    // Fallback: hidden <input type=file> (still inside the click gesture).
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "text/*,.json,.csv,.md,.txt,image/*,.pdf";
    input.style.display = "none";
    document.body.appendChild(input);
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) readSelectedFile(id, file);
      else options.onMessage(ft("File selection cancelled", "Pemilihan berkas dibatalkan"));
      input.remove();
    };
    input.click();
  };

  const fileReadText = () => filePick(undefined);

  const fileDownload = (name: string, content: string, mime = "text/plain") => {
    const safeName = name && TINYDB_KEY_RE.test(name) ? name : "download.txt";
    try {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFileResult(undefined, { fileName: safeName, fileSize: blob.size, fileType: mime, lastError: "" });
      options.onMessage(ft(`Downloaded ${safeName}`, `Diunduh ${safeName}`));
    } catch {
      setFileResult(undefined, { lastError: ft("Could not create download", "Tidak dapat membuat unduhan") });
      options.onMessage(ft("⚠ Could not create the download", "⚠ Tidak dapat membuat unduhan"));
    }
  };

  // ---- Player: real media playback via a bound <audio>/<video> element -----
  const mediaElements = new Map<string, HTMLMediaElement>();
  // Commands issued before the element mounts (e.g. an initialize handler that
  // sets volume) are queued per component and replayed on registration, so a
  // block that runs first is never silently dropped.
  const pendingMedia = new Map<string, Array<{ command: "play" | "pause" | "stop" | "seek" | "volume" | "mute"; value?: number | boolean }>>();
  const playerIds = (): string[] => {
    const ids: string[] = [];
    for (const screen of model.screens) {
      const visit = (nodes: ProjectModelComponent[]) => {
        for (const node of nodes) {
          if (node.type === "mediaplayer") ids.push(node.id);
          if (node.children) visit(node.children);
        }
      };
      visit(screen.components);
    }
    return ids;
  };
  const registerMedia = (componentId: string, element: HTMLMediaElement) => {
    mediaElements.set(componentId, element);
    element.addEventListener("ended", () => dispatch(componentId, "ended"));
    const queued = pendingMedia.get(componentId);
    if (queued) {
      pendingMedia.delete(componentId);
      for (const q of queued) applyMediaCommand(element, q.command, q.value);
    }
  };
  const unregisterMedia = (componentId: string) => {
    mediaElements.delete(componentId);
  };
  const applyMediaCommand = (
    el: HTMLMediaElement,
    command: "play" | "pause" | "stop" | "seek" | "volume" | "mute",
    value?: number | boolean,
  ) => {
    switch (command) {
      case "play":
        void el.play().catch(() => options.onMessage("⚠ Playback was blocked until you interact with the preview"));
        break;
      case "pause":
        el.pause();
        break;
      case "stop":
        el.pause();
        el.currentTime = 0;
        break;
      case "seek":
        if (typeof value === "number" && Number.isFinite(value)) el.currentTime = Math.max(0, value);
        break;
      case "volume":
        if (typeof value === "number" && Number.isFinite(value)) el.volume = Math.max(0, Math.min(1, value / 100));
        break;
      case "mute":
        el.muted = value === true;
        break;
    }
  };
  const playerCommand = (
    componentId: string,
    command: "play" | "pause" | "stop" | "seek" | "volume" | "mute",
    value?: number | boolean,
  ) => {
    const id = componentId || playerIds()[0];
    if (!id) {
      options.onMessage("⚠ Add a Player component with a source first");
      return;
    }
    const el = mediaElements.get(id);
    if (!el) {
      const list = pendingMedia.get(id) ?? [];
      list.push({ command, value });
      pendingMedia.set(id, list);
      return;
    }
    applyMediaCommand(el, command, value);
  };

  // ---- CloudDB (owner-scoped, real backend + SSE realtime) ------------------
  const componentsOfType = (type: string): ProjectModelComponent[] => {
    const out: ProjectModelComponent[] = [];
    for (const screen of model.screens) {
      const visit = (nodes: ProjectModelComponent[]) => {
        for (const node of nodes) {
          if (node.type === type) out.push(node);
          if (node.children) visit(node.children);
        }
      };
      visit(screen.components);
    }
    return out;
  };
  const clouddbTarget = () => componentsOfType("clouddb")[0];
  const webdbTarget = () => componentsOfType("webdb")[0];
  const btClientTarget = () => componentsOfType("bluetooth-client")[0];
  const btServerTarget = () => componentsOfType("bluetooth-server")[0];
  const compState = (id?: string) => (id ? componentState.get(id) : undefined);
  const setComp = (id: string | undefined, patch: PropsMap) => {
    if (id) setComponentProps(id, patch);
  };
  const clouddbNS = () => String(compState(clouddbTarget()?.id)?.props.namespace || "default");
  let btEventSource: EventSource | null = null;
  // In-flight writes per "namespace:key" so a read issued right after a write
  // in the same run (e.g. initialize blocks) observes the committed value
  // instead of racing the network round-trip.
  const cdbPending = new Map<string, Promise<void>>();

  const clouddbStore = (key: string, value: unknown) => {
    const target = clouddbTarget();
    if (!target) return void options.onMessage("⚠ Add a CloudDB component first");
    if (!options.projectId) return void options.onMessage("⚠ CloudDB needs a saved project (sign in)");
    const ns = clouddbNS();
    const p = fetch(`/api/projects/${options.projectId}/clouddb`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ namespace: ns, key, value }),
    })
      .then((r) => (r.ok ? r.json() : r.json().then((e) => Promise.reject(e))))
      .then(() => setComp(target.id, { lastError: "", lastValue: JSON.stringify(value) }))
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : "Store failed";
        setComp(target.id, { lastError: msg });
        options.onMessage(`⚠ CloudDB: ${msg}`);
      })
      .then(() => {
        if (cdbPending.get(`${ns}:${key}`) === p) cdbPending.delete(`${ns}:${key}`);
      });
    cdbPending.set(`${ns}:${key}`, p);
    void p;
  };
  const clouddbGet = (key: string) => {
    const target = clouddbTarget();
    if (!target) return void options.onMessage("⚠ Add a CloudDB component first");
    if (!options.projectId) return void options.onMessage("⚠ CloudDB needs a saved project (sign in)");
    const ns = clouddbNS();
    const prior = cdbPending.get(`${ns}:${key}`) ?? Promise.resolve();
    void prior
      .then(() => fetch(`/api/projects/${options.projectId}/clouddb/${encodeURIComponent(key)}?namespace=${encodeURIComponent(ns)}`, { credentials: "include" }))
      .then((r) => (r.ok ? r.json() : r.json().then((e) => Promise.reject(e))))
      .then((body: { entry?: { value?: unknown } }) => setComp(target.id, { lastError: "", lastValue: JSON.stringify(body.entry?.value ?? null) }))
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : "Read failed";
        setComp(target.id, { lastError: msg });
        options.onMessage(`⚠ CloudDB: ${msg}`);
      });
  };
  const clouddbDelete = (key: string) => {
    const target = clouddbTarget();
    if (!target) return void options.onMessage("⚠ Add a CloudDB component first");
    if (!options.projectId) return void options.onMessage("⚠ CloudDB needs a saved project (sign in)");
    void fetch(`/api/projects/${options.projectId}/clouddb/${encodeURIComponent(key)}?namespace=${encodeURIComponent(clouddbNS())}`, { method: "DELETE", credentials: "include" })
      .then((r) => (r.ok ? r.json() : r.json().then((e) => Promise.reject(e))))
      .then(() => setComp(target.id, { lastError: "", lastValue: "" }))
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : "Delete failed";
        setComp(target.id, { lastError: msg });
        options.onMessage(`⚠ CloudDB: ${msg}`);
      });
  };
  const clouddbHas = (key: string) => {
    const target = clouddbTarget();
    if (!target) return void options.onMessage("⚠ Add a CloudDB component first");
    if (!options.projectId) return void options.onMessage("⚠ CloudDB needs a saved project (sign in)");
    void fetch(`/api/projects/${options.projectId}/clouddb/${encodeURIComponent(key)}/exists?namespace=${encodeURIComponent(clouddbNS())}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : r.json().then((e) => Promise.reject(e))))
      .then((body: { exists?: boolean }) => setComp(target.id, { lastError: "", lastValue: body.exists ? "true" : "false" }))
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : "Check failed";
        setComp(target.id, { lastError: msg });
      });
  };
  const clouddbSubscribe = (namespace?: string) => {
    const target = clouddbTarget();
    if (!target) return void options.onMessage("⚠ Add a CloudDB component first");
    if (!options.projectId) return void options.onMessage("⚠ CloudDB needs a saved project (sign in)");
    clouddbUnsubscribe();
    const ns = namespace || clouddbNS();
    btEventSource = new EventSource(`/api/projects/${options.projectId}/clouddb-events?namespace=${encodeURIComponent(ns)}`);
    btEventSource.onmessage = (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { type?: string; key?: string; value?: unknown };
        setComp(target.id, { lastError: "", lastValue: `${data.type}:${data.key}` });
        dispatch(target.id, "clouddb-changed");
      } catch {
        /* ignore malformed frame */
      }
    };
    btEventSource.onerror = () => {
      setComp(target.id, { lastError: "Realtime connection interrupted" });
    };
  };
  const clouddbUnsubscribe = () => {
    if (btEventSource) {
      btEventSource.close();
      btEventSource = null;
    }
  };

  // ---- WebDB (user-configured authenticated REST endpoint) ------------------
  const webdbRead = (url?: string, method?: string) => {
    const target = webdbTarget();
    if (!target) return void options.onMessage("⚠ Add a WebDB component first");
    const state = compState(target.id);
    const endpoint = url || String(state?.props.url || "");
    if (!endpoint) return void options.onMessage("⚠ Set a WebDB endpoint URL first");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    void fetch(endpoint, { method: method || String(state?.props.method || "GET"), credentials: "include", signal: controller.signal })
      .then(async (r) => {
        const text = (await r.text()).slice(0, 20000);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        setComp(target.id, { lastError: "", lastResult: text });
      })
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : "Request failed";
        setComp(target.id, { lastError: msg });
        options.onMessage(`⚠ WebDB: ${msg}`);
      })
      .finally(() => window.clearTimeout(timer));
  };
  const webdbWrite = (url: string, data: unknown, method = "POST") => {
    const target = webdbTarget();
    if (!target) return void options.onMessage("⚠ Add a WebDB component first");
    const endpoint = url || String(compState(target.id)?.props.url || "");
    if (!endpoint) return void options.onMessage("⚠ Set a WebDB endpoint URL first");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    void fetch(endpoint, {
      method,
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      signal: controller.signal,
    })
      .then(async (r) => {
        const text = (await r.text()).slice(0, 20000);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        setComp(target.id, { lastError: "", lastResult: text });
      })
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : "Write failed";
        setComp(target.id, { lastError: msg });
        options.onMessage(`⚠ WebDB: ${msg}`);
      })
      .finally(() => window.clearTimeout(timer));
  };

  // ---- Bluetooth Client (Web Bluetooth, BLE only) ---------------------------
  type BTDevice = { name?: string; gatt?: { connect: () => Promise<BTServer>; disconnect: () => void; connected: boolean } };
  type BTServer = { getPrimaryService: (id: string) => Promise<BTService> };
  type BTService = { getCharacteristic: (id: string) => Promise<BTChar> };
  type BTChar = {
    readValue: () => Promise<DataView>;
    writeValueWithResponse: (v: BufferSource) => Promise<void>;
    startNotifications: () => Promise<BTChar>;
    stopNotifications: () => Promise<BTChar>;
    addEventListener: (t: string, cb: (e: Event) => void) => void;
    removeEventListener: (t: string, cb: (e: Event) => void) => void;
  };
  let btDevice: BTDevice | null = null;
  let btServer: BTServer | null = null;
  const btListeners = new Map<string, { char: BTChar; cb: (e: Event) => void }>();
  const btNavigator = () => (navigator as unknown as { bluetooth?: { requestDevice: (o: unknown) => Promise<BTDevice> } }).bluetooth;
  const btCapability = () => {
    const available = typeof btNavigator()?.requestDevice === "function";
    const secure = typeof window !== "undefined" && window.isSecureContext;
    const reason = !available
      ? "Web Bluetooth is not available in this browser"
      : !secure
        ? "Bluetooth needs a secure (HTTPS) context"
        : "";
    return { available, secure, reason };
  };
  const btSet = (patch: PropsMap) => setComp(btClientTarget()?.id, patch);
  const btDecode = (dv: DataView): string => {
    const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
    try {
      return new TextDecoder().decode(bytes);
    } catch {
      return "";
    }
  };
  const btRequest = () => {
    const cap = btCapability();
    if (!cap.available || !cap.secure) {
      btSet({ lastError: cap.reason });
      options.onMessage(`⚠ ${cap.reason}`);
      return;
    }
    const nav = btNavigator();
    if (!nav) return;
    void nav
      .requestDevice({ acceptAllDevices: true, optionalServices: [] })
      .then((device) => {
        btDevice = device;
        btSet({ deviceName: device.name || "BLE device", lastError: "" });
        dispatch(btClientTarget()?.id ?? null, "bt-device-selected");
      })
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : "Device request failed";
        btSet({ lastError: msg });
        options.onMessage(`⚠ Bluetooth: ${msg}`);
      });
  };
  const btConnect = () => {
    if (!btDevice?.gatt) {
      btSet({ lastError: "Request a device first" });
      return;
    }
    void btDevice.gatt
      .connect()
      .then((server) => {
        btServer = server;
        btSet({ connected: true, lastError: "" });
        dispatch(btClientTarget()?.id ?? null, "bt-connected");
      })
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : "Connection failed";
        btSet({ lastError: msg, connected: false });
        options.onMessage(`⚠ Bluetooth: ${msg}`);
      });
  };
  const btDisconnect = () => {
    try {
      btDevice?.gatt?.disconnect();
    } catch {
      /* ignore */
    }
    btSet({ connected: false });
    dispatch(btClientTarget()?.id ?? null, "bt-disconnected");
  };
  const btRead = (serviceId: string, charId: string) => {
    const server = btServer;
    if (!server) return void options.onMessage("⚠ Connect a device first");
    void (async () => {
      try {
        const char = await (await server.getPrimaryService(serviceId)).getCharacteristic(charId);
        const value = btDecode(await char.readValue());
        btSet({ lastError: "", deviceName: btDevice?.name || "BLE device" });
        setComp(btClientTarget()?.id, { lastError: "", lastValue: value } as PropsMap);
        dispatch(btClientTarget()?.id ?? null, "bt-data");
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Read failed";
        btSet({ lastError: msg });
      }
    })();
  };
  const btWrite = (serviceId: string, charId: string, value: string) => {
    const server = btServer;
    if (!server) return void options.onMessage("⚠ Connect a device first");
    void (async () => {
      try {
        const char = await (await server.getPrimaryService(serviceId)).getCharacteristic(charId);
        await char.writeValueWithResponse(new TextEncoder().encode(value));
        btSet({ lastError: "" });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Write failed";
        btSet({ lastError: msg });
      }
    })();
  };
  const btSubscribe = (serviceId: string, charId: string) => {
    const server = btServer;
    if (!server) return void options.onMessage("⚠ Connect a device first");
    void (async () => {
      try {
        const char = await (await server.getPrimaryService(serviceId)).getCharacteristic(charId);
        const key = `${serviceId}/${charId}`;
        if (btListeners.has(key)) return;
        const cb = (e: Event) => {
          const dv = (e as unknown as { target: { value?: DataView } }).target?.value;
          const value = dv ? btDecode(dv) : "";
          setComp(btClientTarget()?.id, { lastError: "", lastValue: value } as PropsMap);
          dispatch(btClientTarget()?.id ?? null, "bt-data");
        };
        char.addEventListener("characteristicvaluechanged", cb);
        btListeners.set(key, { char, cb });
        await char.startNotifications();
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Subscribe failed";
        btSet({ lastError: msg });
      }
    })();
  };
  const btUnsubscribe = (serviceId: string, charId: string) => {
    const key = `${serviceId}/${charId}`;
    const entry = btListeners.get(key);
    if (entry) {
      try {
        entry.char.removeEventListener("characteristicvaluechanged", entry.cb);
        void entry.char.stopNotifications();
      } catch {
        /* ignore */
      }
      btListeners.delete(key);
    }
  };
  const btCleanup = () => {
    for (const [, entry] of btListeners) {
      try {
        entry.char.removeEventListener("characteristicvaluechanged", entry.cb);
      } catch {
        /* ignore */
      }
    }
    btListeners.clear();
    try {
      btDevice?.gatt?.disconnect();
    } catch {
      /* ignore */
    }
    btDevice = null;
  };

  // ---- Bluetooth Server (native adapter only; browser = honest unsupported) -
  const btServerStart = () => {
    const target = btServerTarget();
    const msg = "Bluetooth Server (GATT peripheral) needs a native runtime; it is not available in the browser sandbox.";
    setComp(target?.id, { lastError: msg, advertising: false } as PropsMap);
    options.onMessage(`⚠ ${msg}`);
  };

  /** All handlers bound to this event, across every screen. Screen-level
   * handlers arrive from the wire with componentId OMITTED (Go omitempty),
   * so undefined normalizes to null before matching. */
  function handlersFor(componentId: string | null, event: string): BoundHandler[] {
    const bound: BoundHandler[] = [];
    for (const screen of model.screens) {
      for (const handler of screen.logic?.handlers ?? []) {
        if ((handler.componentId ?? null) === componentId && handler.event === event) {
          bound.push({ screenId: screen.id, componentId: handler.componentId ?? null, event, body: handler.body });
        }
      }
    }
    return bound;
  }

  function dispatch(componentId: string | null, event: string) {
    const handlers = handlersFor(componentId, event);
    options.onTrace?.(
      `event ${componentId ?? "screen"}:${event} → ${handlers.length} handler${handlers.length === 1 ? "" : "s"}`,
    );
    for (const handler of handlers) {
      executeBody(handler.body);
    }
    return handlers.length;
  }

  /**
   * Input abstraction: dispatch `action-pressed-<id>` for one just-pressed
   * edge. A global action fans out to per-component handlers: the live
   * screen's screen-level handlers first, then component handlers in model
   * order (nested components included) — deterministic, one dispatch per
   * edge, and only components that actually carry a matching handler are
   * visited so zero-handler components never spam the trace. Returns the
   * number of handlers that ran.
   */
  function dispatchActionReleased(actionId: string): number {
    const event = `action-released-${actionId}`;
    const screen = model.screens.find((s) => s.id === runtime.currentScreenId);
    if (!screen) return 0;
    let ran = 0;
    for (const handler of screen.logic?.handlers ?? []) {
      if ((handler.componentId ?? null) === null && handler.event === event) {
        options.onTrace?.(`event screen:${event} → action handler`);
        executeBody(handler.body);
        ran += 1;
      }
    }
    const withHandler = new Set<string>();
    for (const anyScreen of model.screens) {
      for (const handler of anyScreen.logic?.handlers ?? []) {
        if (handler.componentId !== null && handler.event === event) withHandler.add(handler.componentId);
      }
    }
    const visit = (nodes: ProjectModelComponent[]) => {
      for (const node of nodes) {
        if (withHandler.has(node.id)) ran += dispatch(node.id, event);
        if (node.children) visit(node.children);
      }
    };
    visit(screen.components);
    return ran;
  }

  function dispatchActionPressed(actionId: string): number {
    const event = `action-pressed-${actionId}`;
    const screen = model.screens.find((s) => s.id === runtime.currentScreenId);
    if (!screen) return 0;
    let ran = 0;
    for (const handler of screen.logic?.handlers ?? []) {
      if ((handler.componentId ?? null) === null && handler.event === event) {
        options.onTrace?.(`event screen:${event} → action handler`);
        executeBody(handler.body);
        ran += 1;
      }
    }
    const withHandler = new Set<string>();
    for (const anyScreen of model.screens) {
      for (const handler of anyScreen.logic?.handlers ?? []) {
        if (handler.componentId !== null && handler.event === event) withHandler.add(handler.componentId);
      }
    }
    const visit = (nodes: ProjectModelComponent[]) => {
      for (const node of nodes) {
        if (withHandler.has(node.id)) ran += dispatch(node.id, event);
        if (node.children) visit(node.children);
      }
    };
    visit(screen.components);
    return ran;
  }

  function executeBody(body: ProjectModelBlock[]) {
    for (const block of body) executeBlock(block);
  }

  /** TASK 64 §34: skipped extension blocks are reported ONCE per run per
   * type — honest, structured, never console spam. The toast surfaces it
   * immediately; the runtime trace keeps a persistent line (the trace panel
   * is the diagnostics home for "what ran / what didn't"). */
  function skippedExtension(blockType: string) {
    if (skippedExtensionBlocks.has(blockType)) return;
    skippedExtensionBlocks.add(blockType);
    options.onMessage(`Extension block "${blockType}" did not run — its extension is disabled or not installed. Re-enable it to restore this behavior.`);
    options.onTrace?.(`⚠ Extension block "${blockType}" skipped — extension disabled or not installed`);
  }

  function executeBlock(block: ProjectModelBlock) {
    // TASK 64: extension blocks without a live provider do nothing —
    // honestly reported once, never faked. Registered, enabled extensions
    // add their vocabulary at runtime via the block registry; an unregistered
    // ext: block means disabled/missing, so the skip IS the truthful state.
    if (block.type.startsWith("ext:")) {
      skippedExtension(block.type);
      return;
    }
    switch (block.type) {
      case "set-property": {
        const componentId = str(block.inputs?.componentId);
        const property = str(block.inputs?.property);
        const state = componentState.get(componentId);
        if (state) state.props[property] = evalExpression(block.slots?.value);
        return;
      }
      case "set-velocity": {
        const componentId = str(block.inputs?.componentId);
        const vx = Number(evalExpression(block.slots?.vx));
        const vy = Number(evalExpression(block.slots?.vy));
        if (componentId !== "") {
          componentVelocities.set(componentId, {
            vx: Number.isFinite(vx) ? vx : 0,
            vy: Number.isFinite(vy) ? vy : 0,
          });
        }
        return;
      }
      case "set-variable": {
        const name = str(block.inputs?.name);
        variables.set(name, evalExpression(block.slots?.value) as string | number | boolean);
        return;
      }
      case "change-variable": {
        const name = str(block.inputs?.name);
        const current = Number(variables.get(name));
        const delta = Number(evalExpression(block.slots?.amount));
        variables.set(name, (Number.isFinite(current) ? current : 0) + (Number.isFinite(delta) ? delta : 0));
        return;
      }
      case "play-animation": {
        // Transient playback command — the scene loop applies it to runtime
        // animation state; nothing here writes to the model.
        const componentId = str(block.inputs?.componentId);
        const clipId = str(block.inputs?.animationId);
        if (componentId) {
          animationCommands.push({ componentId, op: "play", clipId: clipId || undefined });
        }
        return;
      }
      case "stop-animation": {
        const componentId = str(block.inputs?.componentId);
        if (componentId) {
          animationCommands.push({ componentId, op: "stop" });
        }
        return;
      }
      case "set-animation-param": {
        // SLICE 3: feeds the component's state machine parameters (runtime
        // values only — the machine configuration lives in the model).
        const componentId = str(block.inputs?.componentId);
        const name = str(block.inputs?.name);
        if (componentId && name) {
          const value = evalExpression(block.slots?.value);
          animationCommands.push({
            componentId,
            op: "param",
            name,
            value: typeof value === "boolean" || typeof value === "number" ? value : Number(value),
          });
        }
        return;
      }
      case "trigger-animation-param": {
        const componentId = str(block.inputs?.componentId);
        const name = str(block.inputs?.name);
        if (componentId && name) {
          animationCommands.push({ componentId, op: "trigger", name });
        }
        return;
      }
      // TASK 58: 3D animation commands
      case "play-animation3d": {
        const componentId = str(block.inputs?.componentId);
        const clipId = str(block.inputs?.animationId);
        if (componentId) {
          animationCommands.push({ componentId, op: "play", clipId: clipId || undefined });
        }
        return;
      }
      case "stop-animation3d": {
        const componentId = str(block.inputs?.componentId);
        if (componentId) {
          animationCommands.push({ componentId, op: "stop" });
        }
        return;
      }
      case "set-animation3d-param": {
        const componentId = str(block.inputs?.componentId);
        const name = str(block.inputs?.name);
        if (componentId && name) {
          const value = evalExpression(block.slots?.value);
          animationCommands.push({
            componentId,
            op: "param",
            name,
            value: typeof value === "boolean" || typeof value === "number" ? value : Number(value),
          });
        }
        return;
      }
      case "trigger-animation3d-param": {
        const componentId = str(block.inputs?.componentId);
        const name = str(block.inputs?.name);
        if (componentId && name) {
          animationCommands.push({ componentId, op: "trigger", name });
        }
        return;
      }
      case "burst-particle": {
        // SYSTEM 18: burst request — the scene loop spawns real particles on
        // the emitter's bounded sim. Runtime-only; nothing hits the model.
        const componentId = str(block.inputs?.componentId);
        if (componentId) {
          particleCommands.push({
            componentId,
            count: typeof block.inputs?.count === "number" ? block.inputs.count : 10,
          });
        }
        return;
      }
      case "physics-force":
      case "physics-impulse":
      case "physics-velocity": {
        // Batch 7.4.8: 3D physics vector command — drained by the 3D loop.
        const componentId = str(block.inputs?.componentId);
        const x = Number(evalExpression(block.slots?.x)) || 0;
        const y = Number(evalExpression(block.slots?.y)) || 0;
        const z = Number(evalExpression(block.slots?.z)) || 0;
        if (componentId) {
          physicsCommands.push({
            op: block.type === "physics-force" ? "force" : block.type === "physics-impulse" ? "impulse" : "velocity",
            componentId,
            x,
            y,
            z,
          });
        }
        return;
      }
      case "physics-set-mass":
      case "physics-set-friction":
      case "physics-set-restitution": {
        const componentId = str(block.inputs?.componentId);
        const value = Number(evalExpression(block.slots?.value)) || 0;
        if (componentId) {
          physicsCommands.push({
            op: block.type === "physics-set-mass" ? "mass" : block.type === "physics-set-friction" ? "friction" : "restitution",
            componentId,
            value,
          });
        }
        return;
      }
      case "physics-set-gravity": {
        const x = Number(evalExpression(block.slots?.x)) || 0;
        const y = Number(evalExpression(block.slots?.y)) || 0;
        const z = Number(evalExpression(block.slots?.z)) || 0;
        physicsCommands.push({ op: "gravity", x, y, z });
        return;
      }
      case "play-sound":
        playSound(str(block.inputs?.sound));
        return;
      case "stop-sound":
        if (currentAudio) {
          currentAudio.pause();
          currentAudio.currentTime = 0;
          currentAudio = null;
        }
        return;
      case "tinydb-store":
        storeValue(str(block.inputs?.key), evalExpression(block.slots?.value));
        return;
      case "tinydb-delete":
        deleteValue(str(block.inputs?.key));
        return;
      case "tinydb-clear":
        clearStore();
        return;
      case "web-get":
        webGet(str(block.inputs?.url));
        return;
      case "web-post":
      case "web-put":
      case "web-delete":
        webRequest(
          block.type === "web-post" ? "POST" : block.type === "web-put" ? "PUT" : "DELETE",
          str(block.inputs?.url),
          undefined,
          evalExpression(block.slots?.body) === "" ? undefined : String(evalExpression(block.slots?.body)),
        );
        return;
      case "file-read-text":
        fileReadText();
        return;
      case "file-download":
        fileDownload(
          String(evalExpression(block.slots?.name) ?? "download.txt"),
          String(evalExpression(block.slots?.content) ?? ""),
        );
        return;
      case "player-play":
      case "player-pause":
      case "player-stop":
        playerCommand(str(block.inputs?.componentId), block.type === "player-play" ? "play" : block.type === "player-pause" ? "pause" : "stop");
        return;
      case "player-seek":
        playerCommand(str(block.inputs?.componentId), "seek", Number(evalExpression(block.slots?.seconds)) || 0);
        return;
      case "player-volume":
        playerCommand(str(block.inputs?.componentId), "volume", Number(evalExpression(block.slots?.volume)) || 0);
        return;
      case "player-mute":
        playerCommand(str(block.inputs?.componentId), "mute", isTruthy(evalExpression(block.slots?.muted)));
        return;
      case "clouddb-store":
        clouddbStore(str(block.inputs?.key), evalExpression(block.slots?.value));
        return;
      case "clouddb-get":
        clouddbGet(str(block.inputs?.key));
        return;
      case "clouddb-delete":
        clouddbDelete(str(block.inputs?.key));
        return;
      case "clouddb-has":
        clouddbHas(str(block.inputs?.key));
        return;
      case "clouddb-subscribe":
        clouddbSubscribe();
        return;
      case "clouddb-unsubscribe":
        clouddbUnsubscribe();
        return;
      case "webdb-read":
        webdbRead();
        return;
      case "webdb-write":
        webdbWrite("", evalExpression(block.slots?.data), str(block.inputs?.method) || "POST");
        return;
      case "bt-request":
        btRequest();
        return;
      case "bt-connect":
        btConnect();
        return;
      case "bt-disconnect":
        btDisconnect();
        return;
      case "bt-read":
        btRead(str(block.inputs?.serviceId), str(block.inputs?.charId));
        return;
      case "bt-write":
        btWrite(str(block.inputs?.serviceId), str(block.inputs?.charId), String(evalExpression(block.slots?.value) ?? ""));
        return;
      case "bt-subscribe":
        btSubscribe(str(block.inputs?.serviceId), str(block.inputs?.charId));
        return;
      case "bt-unsubscribe":
        btUnsubscribe(str(block.inputs?.serviceId), str(block.inputs?.charId));
        return;
      case "bt-server-start":
        btServerStart();
        return;
      case "notifier-alert":
        options.onMessage(String(evalExpression(block.slots?.message) ?? ""));
        return;
      case "location-request":
        requestLocation();
        return;
      case "tts-speak":
        speak(String(evalExpression(block.slots?.message) ?? ""));
        return;
      case "canvas-clear": {
        const canvas = options.canvases?.values().next().value as HTMLCanvasElement | undefined;
        const ctx = canvas?.getContext("2d");
        if (ctx && canvas) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        return;
      }
      case "canvas-draw-circle": {
        const canvas = options.canvases?.values().next().value as HTMLCanvasElement | undefined;
        const ctx = canvas?.getContext("2d");
        if (!ctx || !canvas) {
          options.onMessage("⚠ Add a Canvas component to draw on");
          return;
        }
        const x = typeof block.inputs?.x === "number" ? block.inputs.x : 0;
        const y = typeof block.inputs?.y === "number" ? block.inputs.y : 0;
        const radius = typeof block.inputs?.r === "number" ? block.inputs.r : 10;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.5, radius), 0, Math.PI * 2);
        ctx.fillStyle = str(block.inputs?.color) || "#5743d9";
        ctx.fill();
        options.onUpdate?.();
        return;
      }
      case "show-message":
        options.onMessage(String(evalExpression(block.slots?.message) ?? ""));
        return;
      case "camera-shake": {
        const duration = typeof block.inputs?.duration === "number" ? block.inputs.duration : Number(block.inputs?.duration) || 0.25;
        const strength = typeof block.inputs?.strength === "number" ? block.inputs.strength : Number(block.inputs?.strength) || 8;
        shakeCamera(duration, strength);
        return;
      }
      case "camera-set-target":
        setCameraTarget(str(block.inputs?.componentId));
        return;
      case "navigate": {
        const target = str(block.inputs?.screenId);
        if (model.screens.some((s) => s.id === target) && target !== runtime.currentScreenId) {
          runtime.currentScreenId = target;
          options.onNavigate(target);
        }
        return;
      }
      case "if": {
        if (isTruthy(evalExpression(block.slots?.condition))) {
          executeBody(block.children ?? []);
        } else {
          executeBody(block.elseChildren ?? []);
        }
        return;
      }
      default:
        return;
    }
  }

  function evalExpression(block: ProjectModelBlock | undefined): string | number | boolean {
    if (!block) return "";
    switch (block.type) {
      case "text":
        return str(block.inputs?.value);
      case "number": {
        const value = block.inputs?.value;
        return typeof value === "number" ? value : Number(value) || 0;
      }
      case "boolean":
        return block.inputs?.value === true;
      case "get-property": {
        const componentId = str(block.inputs?.componentId);
        const property = str(block.inputs?.property);
        const state = componentState.get(componentId);
        const value = state?.props[property];
        return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
          ? value
          : "";
      }
      case "get-variable":
        return variables.get(str(block.inputs?.name)) ?? "";
      case "join": {
        const a = evalExpression(block.slots?.a);
        const b = evalExpression(block.slots?.b);
        return `${format(a)}${format(b)}`;
      }
      case "equals": {
        const a = evalExpression(block.slots?.a);
        const b = evalExpression(block.slots?.b);
        return format(a) === format(b);
      }
      case "add": {
        const a = Number(evalExpression(block.slots?.a)) || 0;
        const b = Number(evalExpression(block.slots?.b)) || 0;
        return a + b;
      }
      case "multiply": {
        const a = Number(evalExpression(block.slots?.a)) || 0;
        const b = Number(evalExpression(block.slots?.b)) || 0;
        return a * b;
      }
      case "greater-than": {
        const a = Number(evalExpression(block.slots?.a)) || 0;
        const b = Number(evalExpression(block.slots?.b)) || 0;
        return a > b;
      }
      case "tinydb-get":
        return getValue(str(block.inputs?.key)) as string | number | boolean;
      case "tinydb-has":
        return hasValue(str(block.inputs?.key));
      case "file-get-text":
      case "file-get-name":
      case "file-get-type": {
        const id = str(block.inputs?.componentId) || fileTarget();
        const state = id ? componentState.get(id) : undefined;
        const key = block.type === "file-get-text" ? "fileText" : block.type === "file-get-name" ? "fileName" : "fileType";
        const value = state?.props[key];
        return typeof value === "string" ? value : "";
      }
      case "file-get-size": {
        const id = str(block.inputs?.componentId) || fileTarget();
        const state = id ? componentState.get(id) : undefined;
        const value = state?.props.fileSize;
        return typeof value === "number" ? value : 0;
      }
      case "clouddb-value":
      case "bt-data": {
        const id = str(block.inputs?.componentId) || (block.type === "bt-data" ? btClientTarget()?.id : clouddbTarget()?.id);
        const state = id ? componentState.get(id) : undefined;
        const value = state?.props.lastValue;
        return typeof value === "string" ? value : "";
      }
      case "clock-now": {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, "0");
        return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      }
      case "location-latitude":
      case "location-longitude": {
        // Reads the LocationSensor component's live props (set by the real
        // geolocation request) — 0 until a real fix lands.
        for (const screen of model.screens) {
          const visit = (nodes: ProjectModelComponent[]): string | number | boolean => {
            for (const node of nodes) {
              if (node.type === "location-sensor") {
                const state = componentState.get(node.id);
                const key = block.type === "location-latitude" ? "latitude" : "longitude";
                return (state?.props[key] ?? 0) as string | number | boolean;
              }
              if (node.children) {
                const nested = visit(node.children);
                if (nested !== 0) return nested;
              }
            }
            return 0;
          };
          const found = visit(screen.components);
          if (found !== 0) return found;
        }
        return 0;
      }
      default:
        return "";
    }
  }

  // Fire screen-level initialize handlers now that all helpers exist.
  dispatch(null, "initialize");

  return runtime;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function format(value: string | number | boolean): string {
  return String(value);
}

/** True when a component type has interactive behavior in the preview. */
export function isInteractiveType(type: string): boolean {
  return type === "button" || type === "text-input" || type === "password-input" || type === "checkbox" || type === "switch";
}

/** Screen lookup helper shared by the preview renderer. */
export function screenOf(model: ProjectModel, screenId: string): ProjectModelScreen | undefined {
  return model.screens.find((s) => s.id === screenId);
}
