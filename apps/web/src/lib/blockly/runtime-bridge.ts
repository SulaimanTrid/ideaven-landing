// IDEAVEN runtime bridge (Batch 7.4.3): the ONE validated path from the
// sandboxed Blockly execution iframe into the REAL project runtime
// (SceneStage / Viewport3D / app nodes). The iframe never touches the parent
// DOM or secrets — it posts versioned, allowlisted commands; the parent
// validates source + session nonce + schema + bounds, then mutates the live
// component props the existing renderers already read. No parallel engine.

import type { ScreenRuntime } from "@/lib/project-model/runtime";
import type { PropsMap } from "@/types/project";

export const BRIDGE_VERSION = 1;
export const MAX_MESSAGE_BYTES = 8192;

export type Op =
  | "setText"
  | "navigate"
  | "move"
  | "setPosition"
  | "setVisible"
  | "setScore"
  | "changeScore"
  | "setVar"
  | "setProperty"
  | "onClick"
  | "onKey"
  | "onEvent"
  | "setPosition3"
  | "setRotation3"
  | "setScale3"
  | "setRotation"
  | "setSize"
  | "setColor"
  | "setVisible3"
  | "setColor3"
  | "move3"
  | "setCameraPosition"
  | "setCameraFov"
  | "setLightIntensity"
  | "setLightColor"
  | "setLightEnabled"
  | "tinydbStore"
  | "tinydbDelete"
  | "tinydbClear"
  | "webGet"
  | "webPost"
  | "playerCommand"
  | "fileReadText"
  | "fileDownload"
  | "clouddbStore"
  | "clouddbGet"
  | "clouddbDelete"
  | "clouddbHas"
  | "clouddbSubscribe"
  | "clouddbUnsubscribe"
  | "webdbRead"
  | "webdbWrite"
  | "btRequest"
  | "btConnect"
  | "btDisconnect"
  | "btRead"
  | "btWrite"
  | "btSubscribe"
  | "btUnsubscribe"
  | "btServerStart"
  | "applyForce3"
  | "applyImpulse3"
  | "setVelocity3"
  | "setMass3"
  | "setFriction3"
  | "setRestitution3"
  | "setGravity3";

const OPS: ReadonlySet<string> = new Set<Op>([
  "setText", "navigate", "move", "setPosition", "setVisible",
  "setScore", "changeScore", "setVar", "setProperty", "onClick", "onKey", "onEvent",
  "setPosition3", "setRotation3", "setScale3",
  "setRotation", "setSize", "setColor", "setVisible3", "setColor3",
  "move3", "setCameraPosition", "setCameraFov",
  "setLightIntensity", "setLightColor", "setLightEnabled",
  "tinydbStore", "tinydbDelete", "tinydbClear",
  "webGet", "webPost", "playerCommand", "fileReadText", "fileDownload",
  "clouddbStore", "clouddbGet", "clouddbDelete", "clouddbHas",
  "clouddbSubscribe", "clouddbUnsubscribe", "webdbRead", "webdbWrite",
  "btRequest", "btConnect", "btDisconnect", "btRead", "btWrite",
  "btSubscribe", "btUnsubscribe", "btServerStart",
  "applyForce3", "applyImpulse3", "setVelocity3", "setMass3",
  "setFriction3", "setRestitution3", "setGravity3",
]);

export interface BridgeCommand {
  type: "ideaven:cmd";
  v: number;
  session: string;
  op: Op;
  args: Record<string, unknown>;
}

export interface BridgeState {
  score: number;
  vars: Record<string, unknown>;
}

export function createBridgeState(): BridgeState {
  return { score: 0, vars: {} };
}

export type ValidationResult =
  | { ok: true; cmd: BridgeCommand }
  | { ok: false; error: string };

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const KEY_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const URL_RE = /^https?:\/\/[^\s]{1,2048}$/i;
const PLAYER_CMDS: ReadonlySet<string> = new Set(["play", "pause", "stop", "seek", "volume", "mute"]);
/** App runtime events accepted by the generic onEvent block. */
export const APP_EVENTS: ReadonlySet<string> = new Set([
  "initialize", "click", "change", "enter", "itemClick", "timer", "location", "shake",
  "touch", "refresh", "close", "tabChange", "pageChange", "toggle", "load", "done",
  "play", "pause", "ended", "error", "collide",
]);

function clampNum(v: unknown, lo: number, hi: number): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  if (v < lo || v > hi) return null;
  return v;
}

/** Strict schema + bounds validation. Rejects anything not explicitly allowed. */
export function validateCommand(raw: unknown, session: string): ValidationResult {
  if (!raw || typeof raw !== "object") return { ok: false, error: "not an object" };
  let size = 0;
  try {
    size = JSON.stringify(raw).length;
  } catch {
    return { ok: false, error: "unserializable" };
  }
  if (size > MAX_MESSAGE_BYTES) return { ok: false, error: "message too large" };
  const m = raw as Record<string, unknown>;
  if (m.type !== "ideaven:cmd") return { ok: false, error: "wrong type" };
  if (m.v !== BRIDGE_VERSION) return { ok: false, error: "unsupported version" };
  if (typeof m.session !== "string" || m.session !== session)
    return { ok: false, error: "bad session" };
  if (typeof m.op !== "string" || !OPS.has(m.op)) return { ok: false, error: "unknown op" };
  if (!m.args || typeof m.args !== "object") return { ok: false, error: "missing args" };
  const a = m.args as Record<string, unknown>;
  const needId = () => {
    if (typeof a.id !== "string" || !ID_RE.test(a.id)) return null;
    return a.id;
  };
  switch (m.op as Op) {
    case "setText":
      if (typeof a.text !== "string" || a.text.length > 20000) return { ok: false, error: "bad text" };
      if (!needId()) return { ok: false, error: "bad id" };
      break;
    case "setProperty": { 
      if (!needId()) return { ok: false, error: "bad id" };
      if (typeof a.property !== "string" || a.property.length === 0 || a.property.length > 64 || !KEY_RE.test(a.property))
        return { ok: false, error: "bad property" };
      if (typeof a.value !== "string" && typeof a.value !== "number" && typeof a.value !== "boolean")
        return { ok: false, error: "bad value" };
      break;
    }
    case "navigate":
      if (typeof a.screen !== "string" || a.screen.length > 64) return { ok: false, error: "bad screen" };
      break;
    case "move":
    case "setPosition": {
      if (!needId()) return { ok: false, error: "bad id" };
      if (clampNum(a.x, -1e6, 1e6) === null || clampNum(a.y, -1e6, 1e6) === null)
        return { ok: false, error: "bad coords" };
      break;
    }
    case "setVisible":
      if (!needId() || typeof a.visible !== "boolean") return { ok: false, error: "bad visible" };
      break;
    case "setScore":
      if (clampNum(a.value, -1e9, 1e9) === null) return { ok: false, error: "bad score" };
      break;
    case "changeScore":
      if (clampNum(a.by, -1e9, 1e9) === null) return { ok: false, error: "bad score" };
      break;
    case "setVar":
      if (typeof a.name !== "string" || a.name.length > 64 || !ID_RE.test(a.name))
        return { ok: false, error: "bad var name" };
      if (typeof a.value !== "number" || !Number.isFinite(a.value))
        return { ok: false, error: "bad var value" };
      break;
    case "onClick":
    case "onKey":
      if (typeof a.handlerId !== "string" || !ID_RE.test(a.handlerId))
        return { ok: false, error: "bad handlerId" };
      if (m.op === "onClick" && !needId()) return { ok: false, error: "bad id" };
      if (m.op === "onKey" && (typeof a.key !== "string" || a.key.length > 16))
        return { ok: false, error: "bad key" };
      break;
    case "onEvent":
      if (typeof a.handlerId !== "string" || !ID_RE.test(a.handlerId))
        return { ok: false, error: "bad handlerId" };
      if (typeof a.id !== "string" || (a.id !== "" && !ID_RE.test(a.id)))
        return { ok: false, error: "bad id" };
      if (typeof a.event !== "string" || !APP_EVENTS.has(a.event))
        return { ok: false, error: "bad event" };
      break;
    case "setPosition3":
      if (!needId()) return { ok: false, error: "bad id" };
      if (clampNum(a.x, -1e6, 1e6) === null || clampNum(a.y, -1e6, 1e6) === null || clampNum(a.z, -1e6, 1e6) === null)
        return { ok: false, error: "bad coords" };
      break;
    case "setRotation3":
      if (!needId()) return { ok: false, error: "bad id" };
      if (clampNum(a.rx, -36000, 36000) === null || clampNum(a.ry, -36000, 36000) === null || clampNum(a.rz, -36000, 36000) === null)
        return { ok: false, error: "bad rotation" };
      break;
    case "setScale3":
      if (!needId()) return { ok: false, error: "bad id" };
      if (clampNum(a.sx, 0.1, 100) === null || clampNum(a.sy, 0.1, 100) === null || clampNum(a.sz, 0.1, 100) === null)
        return { ok: false, error: "bad scale" };
      break;
    case "setRotation":
      if (!needId()) return { ok: false, error: "bad id" };
      if (clampNum(a.deg, -36000, 36000) === null) return { ok: false, error: "bad rotation" };
      break;
    case "setSize":
      if (!needId()) return { ok: false, error: "bad id" };
      if (clampNum(a.w, 1, 100000) === null || clampNum(a.h, 1, 100000) === null)
        return { ok: false, error: "bad size" };
      break;
    case "setColor":
    case "setColor3":
    case "setLightColor":
      if (!needId()) return { ok: false, error: "bad id" };
      if (typeof a.color !== "string" || !HEX_RE.test(a.color)) return { ok: false, error: "bad color" };
      break;
    case "setVisible3":
      if (!needId() || typeof a.visible !== "boolean") return { ok: false, error: "bad visible" };
      break;
    case "move3":
      if (!needId()) return { ok: false, error: "bad id" };
      if (clampNum(a.x, -1e6, 1e6) === null || clampNum(a.y, -1e6, 1e6) === null || clampNum(a.z, -1e6, 1e6) === null)
        return { ok: false, error: "bad coords" };
      break;
    case "setCameraPosition":
      if (clampNum(a.x, -1e6, 1e6) === null || clampNum(a.y, -1e6, 1e6) === null || clampNum(a.z, -1e6, 1e6) === null)
        return { ok: false, error: "bad coords" };
      break;
    case "setCameraFov":
      if (clampNum(a.fov, 10, 170) === null) return { ok: false, error: "bad fov" };
      break;
    case "setLightIntensity":
      if (!needId()) return { ok: false, error: "bad id" };
      if (clampNum(a.value, 0, 5) === null) return { ok: false, error: "bad intensity" };
      break;
    case "setLightEnabled":
      if (!needId() || typeof a.enabled !== "boolean") return { ok: false, error: "bad enabled" };
      break;
    case "tinydbStore":
      if (typeof a.key !== "string" || !KEY_RE.test(a.key)) return { ok: false, error: "bad key" };
      if (!(typeof a.value === "string" || typeof a.value === "number" || typeof a.value === "boolean"))
        return { ok: false, error: "bad value" };
      if (typeof a.value === "string" && a.value.length > 20000) return { ok: false, error: "value too large" };
      break;
    case "tinydbDelete":
      if (typeof a.key !== "string" || !KEY_RE.test(a.key)) return { ok: false, error: "bad key" };
      break;
    case "tinydbClear":
      break;
    case "webGet":
      if (typeof a.url !== "string" || !URL_RE.test(a.url)) return { ok: false, error: "bad url" };
      break;
    case "webPost":
      if (typeof a.url !== "string" || !URL_RE.test(a.url)) return { ok: false, error: "bad url" };
      if (typeof a.body !== "string" || a.body.length > 20000) return { ok: false, error: "bad body" };
      break;
    case "playerCommand":
      if (!needId()) return { ok: false, error: "bad id" };
      if (typeof a.cmd !== "string" || !PLAYER_CMDS.has(a.cmd)) return { ok: false, error: "bad cmd" };
      if (a.value !== undefined && !(typeof a.value === "number" || typeof a.value === "boolean"))
        return { ok: false, error: "bad value" };
      break;
    case "fileReadText":
      break;
    case "clouddbStore":
    case "clouddbGet":
    case "clouddbDelete":
    case "clouddbHas":
      if (typeof a.key !== "string" || a.key.length > 64) return { ok: false, error: "bad key" };
      break;
    case "clouddbSubscribe":
    case "clouddbUnsubscribe":
    case "webdbRead":
    case "btRequest":
    case "btConnect":
    case "btDisconnect":
    case "btServerStart":
      break;
    case "webdbWrite":
      break;
    case "btRead":
    case "btWrite":
    case "btSubscribe":
    case "btUnsubscribe":
      if (typeof a.serviceId !== "string" || typeof a.charId !== "string") return { ok: false, error: "bad ids" };
      break;
    case "fileDownload":
      if (typeof a.name !== "string" || a.name.length > 128) return { ok: false, error: "bad name" };
      if (typeof a.content !== "string" || a.content.length > 20000) return { ok: false, error: "bad content" };
      break;
    case "applyForce3":
    case "applyImpulse3":
    case "setVelocity3":
      if (!needId()) return { ok: false, error: "bad id" };
      if (clampNum(a.x, -1e6, 1e6) === null || clampNum(a.y, -1e6, 1e6) === null || clampNum(a.z, -1e6, 1e6) === null)
        return { ok: false, error: "bad vector" };
      break;
    case "setMass3":
      if (!needId()) return { ok: false, error: "bad id" };
      if (clampNum(a.value, 0.01, 10000) === null) return { ok: false, error: "bad mass" };
      break;
    case "setFriction3":
    case "setRestitution3":
      if (!needId()) return { ok: false, error: "bad id" };
      if (clampNum(a.value, 0, 1) === null) return { ok: false, error: "bad material" };
      break;
    case "setGravity3":
      if (clampNum(a.x, -100, 100) === null || clampNum(a.y, -100, 100) === null || clampNum(a.z, -100, 100) === null)
        return { ok: false, error: "bad gravity" };
      break;
    default:
      return { ok: false, error: "unknown op" };
  }
  return { ok: true, cmd: { type: "ideaven:cmd", v: BRIDGE_VERSION, session, op: m.op as Op, args: a } };
}

/**
 * Apply a validated command to the REAL runtime by mutating the live props the
 * existing renderers read. Missing objects are ignored (never crash). Returns
 * true when a re-render tick is needed (app nodes), false for scene-only changes
 * the render loop already picks up.
 */
export function applyCommand(
  runtime: ScreenRuntime | null,
  cmd: BridgeCommand,
  state: BridgeState,
): boolean {
  const a = cmd.args;
  const props = (id: unknown) => runtime?.getComponentProps(id as string);
  // First component of a type on the live screen (camera/light blocks target
  // the scene's single camera / a specific light by id).
  const firstOfType = (type: string): PropsMap | undefined => {
    if (!runtime) return undefined;
    const screen = runtime.model.screens.find((s) => s.id === runtime.currentScreenId);
    const list = screen?.components ?? [];
    for (const c of list) if (c.type === type) return runtime.getComponentProps(c.id);
    return undefined;
  };
  switch (cmd.op) {
    case "setText": {
      const p = props(a.id);
      if (p) p.text = String(a.text).slice(0, 20000);
      return true;
    }
    case "setProperty": {
      const p = props(a.id);
      if (p) p[a.property as string] = a.value as string | number | boolean;
      return false;
    }
    case "navigate": {
      if (runtime && typeof a.screen === "string") {
        const target = a.screen;
        const exists = runtime.model.screens.some((s) => s.id === target);
        if (exists && target !== runtime.currentScreenId) {
          runtime.currentScreenId = target;
          return true;
        }
      }
      return false;
    }
    case "move":
    case "setPosition": {
      const p = props(a.id);
      if (!p) return false;
      const x = a.x as number;
      const y = a.y as number;
      if (typeof p.px === "number" || typeof p.py === "number" || typeof p.pz === "number") {
        // 3D entity: x/y map to world x/y, preserve z.
        if (cmd.op === "move") {
          p.px = (Number(p.px) || 0) + x;
          p.py = (Number(p.py) || 0) + y;
        } else {
          p.px = x;
          p.py = y;
        }
      } else if (cmd.op === "move") {
        p.x = (Number(p.x) || 0) + x;
        p.y = (Number(p.y) || 0) + y;
      } else {
        p.x = x;
        p.y = y;
      }
      return false;
    }
    case "setVisible": {
      const p = props(a.id);
      if (p) p.visible = a.visible as boolean;
      return false;
    }
    case "setScore":
      state.score = a.value as number;
      return false;
    case "changeScore":
      state.score += a.by as number;
      return false;
    case "setVar":
      state.vars[a.name as string] = a.value as number;
      return false;
    case "setPosition3": {
      const p = props(a.id);
      if (p) {
        p.px = a.x as number;
        p.py = a.y as number;
        p.pz = a.z as number;
      }
      return false;
    }
    case "setRotation3": {
      const p = props(a.id);
      if (p) {
        p.rx = a.rx as number;
        p.ry = a.ry as number;
        p.rz = a.rz as number;
      }
      return false;
    }
    case "setScale3": {
      const p = props(a.id);
      if (p) {
        p.sx = a.sx as number;
        p.sy = a.sy as number;
        p.sz = a.sz as number;
      }
      return false;
    }
    case "setRotation": {
      const p = props(a.id);
      if (p) p.rotation = a.deg as number;
      return false;
    }
    case "setSize": {
      const p = props(a.id);
      if (p) {
        p.width = a.w as number;
        p.height = a.h as number;
      }
      return false;
    }
    case "setColor":
    case "setColor3": {
      const p = props(a.id);
      if (p) p.color = a.color as string;
      return false;
    }
    case "setVisible3": {
      const p = props(a.id);
      if (p) p.visible = a.visible as boolean;
      return false;
    }
    case "move3": {
      const p = props(a.id);
      if (p) {
        p.px = (Number(p.px) || 0) + (a.x as number);
        p.py = (Number(p.py) || 0) + (a.y as number);
        p.pz = (Number(p.pz) || 0) + (a.z as number);
      }
      return false;
    }
    case "setCameraPosition": {
      const p = firstOfType("camera3d");
      if (p) {
        p.px = a.x as number;
        p.py = a.y as number;
        p.pz = a.z as number;
      }
      return false;
    }
    case "setCameraFov": {
      const p = firstOfType("camera3d");
      if (p) p.fov = a.fov as number;
      return false;
    }
    case "setLightIntensity": {
      const p = props(a.id);
      if (p) p.intensity = a.value as number;
      return false;
    }
    case "setLightColor": {
      const p = props(a.id);
      if (p) p.color = a.color as string;
      return false;
    }
    case "setLightEnabled": {
      const p = props(a.id);
      if (p) p.enabled = a.enabled as boolean;
      return false;
    }
    case "tinydbStore":
      runtime?.storeValue(a.key as string, a.value);
      return false;
    case "tinydbDelete":
      runtime?.deleteValue(a.key as string);
      return false;
    case "tinydbClear":
      runtime?.clearStore();
      return false;
    case "webGet":
      runtime?.webRequest("GET", a.url as string);
      return false;
    case "webPost":
      runtime?.webRequest("POST", a.url as string, undefined, a.body as string);
      return false;
    case "playerCommand":
      runtime?.playerCommand(a.id as string, a.cmd as "play" | "pause" | "stop" | "seek" | "volume" | "mute", a.value as number | boolean | undefined);
      return false;
    case "fileReadText":
      runtime?.fileReadText();
      return false;
    case "clouddbStore":
      runtime?.clouddbStore(a.key as string, a.value);
      return false;
    case "clouddbGet":
      runtime?.clouddbGet(a.key as string);
      return false;
    case "clouddbDelete":
      runtime?.clouddbDelete(a.key as string);
      return false;
    case "clouddbHas":
      runtime?.clouddbHas(a.key as string);
      return false;
    case "clouddbSubscribe":
      runtime?.clouddbSubscribe();
      return false;
    case "clouddbUnsubscribe":
      runtime?.clouddbUnsubscribe();
      return false;
    case "webdbRead":
      runtime?.webdbRead();
      return false;
    case "webdbWrite":
      runtime?.webdbWrite("", a.data, "POST");
      return false;
    case "btRequest":
      runtime?.btRequest();
      return false;
    case "btConnect":
      runtime?.btConnect();
      return false;
    case "btDisconnect":
      runtime?.btDisconnect();
      return false;
    case "btRead":
      runtime?.btRead(a.serviceId as string, a.charId as string);
      return false;
    case "btWrite":
      runtime?.btWrite(a.serviceId as string, a.charId as string, a.value as string);
      return false;
    case "btSubscribe":
      runtime?.btSubscribe(a.serviceId as string, a.charId as string);
      return false;
    case "btUnsubscribe":
      runtime?.btUnsubscribe(a.serviceId as string, a.charId as string);
      return false;
    case "btServerStart":
      runtime?.btServerStart();
      return false;
    case "fileDownload":
      runtime?.fileDownload(a.name as string, a.content as string);
      return false;
    case "applyForce3":
      if (runtime && typeof a.id === "string")
        runtime.physicsCommands.push({ op: "force", componentId: a.id, x: a.x as number, y: a.y as number, z: a.z as number });
      return false;
    case "applyImpulse3":
      if (runtime && typeof a.id === "string")
        runtime.physicsCommands.push({ op: "impulse", componentId: a.id, x: a.x as number, y: a.y as number, z: a.z as number });
      return false;
    case "setVelocity3":
      if (runtime && typeof a.id === "string")
        runtime.physicsCommands.push({ op: "velocity", componentId: a.id, x: a.x as number, y: a.y as number, z: a.z as number });
      return false;
    case "setMass3":
      if (runtime && typeof a.id === "string")
        runtime.physicsCommands.push({ op: "mass", componentId: a.id, value: a.value as number });
      return false;
    case "setFriction3":
      if (runtime && typeof a.id === "string")
        runtime.physicsCommands.push({ op: "friction", componentId: a.id, value: a.value as number });
      return false;
    case "setRestitution3":
      if (runtime && typeof a.id === "string")
        runtime.physicsCommands.push({ op: "restitution", componentId: a.id, value: a.value as number });
      return false;
    case "setGravity3":
      runtime?.physicsCommands.push({ op: "gravity", x: a.x as number, y: a.y as number, z: a.z as number });
      return false;
    case "onClick":
    case "onKey":
    case "onEvent":
      // Event registration is handled by the caller (parent drives the invoke).
      return false;
    default:
      return false;
  }
}