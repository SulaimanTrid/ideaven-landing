/**
 * 3D skeletal animation system (TASK 58): mirrors the 2D sprite animation
 * architecture but for GLTF/GLB models with skeletal animation.
 *
 * Animation clips reference GLTF animation indices by name. The GLTF asset
 * is loaded once and its animations are available by the names exported
 * from the file. No second model copy — the same asset:<id> ref is used.
 */

export interface Animation3DClip {
  id: string;
  name: string;
  /** GLTF animation track name (from the loaded model). */
  track: string;
  /** Frames per second (from GLTF or authored). */
  fps: number;
  /** Total frame count (derived from track duration * fps). */
  frames: number;
  /** Playback speed multiplier (1 = original speed). */
  speed: number;
  /** Whether the clip loops. */
  loop: boolean;
}

export interface Animation3DState {
  id: string;
  name: string;
  /** The referenced animation clip id. */
  clip: string;
  /** Playback speed multiplier for this state. */
  speed: number;
}

export interface Animation3DParam {
  name: string;
  type: "bool" | "number" | "trigger";
  initial: string;
}

export interface Animation3DCondition {
  name: string;
  op: "==" | "!=" | ">" | ">=" | "<" | "<=";
  value: string;
}

export interface Animation3DTransition {
  from: string;
  to: string;
  order: number;
  exitTime: number;
  conds: Animation3DCondition[];
}

export interface Animation3DMachine {
  states: Animation3DState[];
  params: Animation3DParam[];
  transitions: Animation3DTransition[];
  defaultId: string;
}

const CLIP_FIELD_MIN = 4;

export function parseAnimation3DClips(raw: unknown): Animation3DClip[] {
  const clips: Animation3DClip[] = [];
  for (const part of String(raw ?? "").split(";")) {
    const seg = part.trim();
    if (!seg) continue;
    const fields = seg.split("~");
    if (fields.length < CLIP_FIELD_MIN) continue;
    const id = (fields[0] ?? "").trim();
    const name = (fields[1] ?? "").trim();
    const track = (fields[2] ?? "").trim();
    const fpsRaw = fields[3] ?? "30";
    const framesRaw = fields[4] ?? "30";
    const speedRaw = fields[5] ?? "1";
    const loopRaw = fields[6] ?? "1";
    if (!id || !track) continue;
    const fps = Math.round(Number(fpsRaw));
    const frames = Math.round(Number(framesRaw));
    const speed = Number(speedRaw);
    clips.push({
      id,
      name: (name || id).slice(0, CLIP_FIELD_MIN * 12),
      track,
      fps: Number.isFinite(fps) && fps >= 1 ? Math.min(fps, 60) : 30,
      frames: Number.isFinite(frames) && frames >= 1 ? Math.min(frames, 1000) : 30,
      speed: Number.isFinite(speed) && speed > 0 ? Math.min(speed, 10) : 1,
      loop: loopRaw !== "0",
    });
  }
  return clips;
}

export function animation3DClipsToString(clips: Animation3DClip[]): string {
  return clips
    .map((clip) => {
      const name = clip.name.replaceAll("~", "-").replaceAll(";", "-").trim() || clip.id;
      return [clip.id, name, clip.track, String(Math.round(clip.fps)), String(Math.round(clip.frames)), String(Math.round(clip.speed * 100) / 100), clip.loop ? "1" : "0"].join("~");
    })
    .join(";");
}

export function activeAnimation3DClip(props: Record<string, unknown> | undefined): Animation3DClip | null {
  const clips = parseAnimation3DClips(props?.animations3d);
  if (clips.length === 0) return null;
  const active = String(props?.animation3d ?? "");
  return clips.find((c) => c.id === active) ?? clips[0] ?? null;
}

const ANIM3D_OPS = ["==", "!=", ">=", "<=", ">", "<"];

export function parseAnimation3DConditions(raw: string): Animation3DCondition[] {
  const conds: Animation3DCondition[] = [];
  for (const part of raw.split("&&")) {
    const seg = part.trim();
    if (!seg) continue;
    const op = ANIM3D_OPS.find((candidate) => seg.includes(candidate)) ?? "";
    if (!op) continue;
    const at = seg.indexOf(op);
    const name = seg.slice(0, at).trim();
    const value = seg.slice(at + op.length).trim();
    if (name) conds.push({ name, op: op as Animation3DCondition["op"], value });
  }
  return conds;
}

export function animation3DConditionsToString(conds: Animation3DCondition[]): string {
  return conds.map((c) => `${c.name}${c.op}${c.value}`).join("&&");
}

export function parseAnimation3DMachine(raw: unknown): Animation3DMachine | null {
  const entries = String(raw ?? "").split(";");
  const states: Animation3DState[] = [];
  const params: Animation3DParam[] = [];
  const transitions: Animation3DTransition[] = [];
  let defaultId = "";
  for (const entry of entries) {
    const seg = entry.trim();
    if (!seg) continue;
    if (seg.startsWith("D:")) {
      defaultId = seg.slice(2).trim();
      continue;
    }
    const body = seg.slice(2);
    if (seg.startsWith("S:")) {
      const fields = body.split("~");
      const id = (fields[0] ?? "").trim();
      const name = (fields[1] ?? "").trim();
      const clip = (fields[2] ?? "").trim();
      const speedRaw = fields[3] ?? "1";
      const speed = Number(speedRaw);
      if (id && clip) {
        states.push({
          id,
          name: (name || id).slice(0, 48),
          clip,
          speed: Number.isFinite(speed) && speed > 0 ? Math.min(speed, 10) : 1,
        });
      }
    } else if (seg.startsWith("P:")) {
      const fields = body.split("~");
      const name = (fields[0] ?? "").trim();
      const type = fields[1] ?? "";
      const initial = (fields[2] ?? "").trim();
      const paramType: "bool" | "number" | "trigger" = type === "bool" || type === "trigger" ? type : "number";
      if (name) params.push({ name, type: paramType, initial });
    } else if (seg.startsWith("T:")) {
      const fields = body.split("~");
      const from = (fields[0] ?? "").trim();
      const to = (fields[1] ?? "").trim();
      const order = Math.round(Number(fields[2] ?? "0"));
      const exitTime = Number(fields[3] ?? "0");
      const condsRaw = fields[4] ?? "";
      if (from && to) {
        transitions.push({
          from,
          to,
          order: Number.isFinite(order) ? order : 0,
          exitTime: Number.isFinite(exitTime) ? Math.min(Math.max(exitTime, 0), 1) : 0,
          conds: parseAnimation3DConditions(condsRaw),
        });
      }
    }
  }
  if (states.length === 0) return null;
  return {
    states,
    params,
    transitions,
    defaultId: states.some((s) => s.id === defaultId) ? defaultId : states[0]!.id,
  };
}

export function animation3DMachineToString(machine: Animation3DMachine): string {
  const entries: string[] = [];
  const clean = (v: string) => v.replaceAll("~", "-").replaceAll(";", "-").trim();
  if (machine.defaultId) entries.push(`D:${clean(machine.defaultId)}`);
  for (const state of machine.states) {
    entries.push(`S:${clean(state.id)}~${clean(state.name)}~${clean(state.clip)}~${Math.round(state.speed * 100) / 100}`);
  }
  for (const param of machine.params) {
    entries.push(`P:${clean(param.name)}~${param.type}~${param.type === "trigger" ? "0" : param.initial || "0"}`);
  }
  for (const transition of machine.transitions) {
    entries.push(
      `T:${transition.from === "*" ? "*" : clean(transition.from)}~${clean(transition.to)}~${transition.order}~${transition.exitTime}~${animation3DConditionsToString(transition.conds)}`,
    );
  }
  return entries.join(";");
}

export function animation3DConditionSatisfied(
  cond: Animation3DCondition,
  values: Map<string, boolean | number>,
): boolean {
  const actual = values.get(cond.name);
  if (actual === undefined) return false;
  if (typeof actual === "boolean") {
    const wanted = cond.value === "true" || cond.value === "1";
    const equals = actual === wanted;
    return cond.op === "==" ? equals : cond.op === "!=" ? !equals : false;
  }
  const wanted = Number(cond.value);
  if (!Number.isFinite(wanted)) return false;
  switch (cond.op) {
    case "==":
      return actual === wanted;
    case "!=":
      return actual !== wanted;
    case ">":
      return actual > wanted;
    case ">=":
      return actual >= wanted;
    case "<":
      return actual < wanted;
    case "<=":
      return actual <= wanted;
    default:
      return false;
  }
}

export function evaluateAnimation3DTransitions(
  machine: Animation3DMachine,
  values: Map<string, boolean | number>,
  currentStateId: string,
  progress: number,
): Animation3DTransition | null {
  const candidates = machine.transitions
    .map((transition, index) => ({ transition, index }))
    .filter(({ transition }) => transition.from === currentStateId || transition.from === "*")
    .sort((a, b) => a.transition.order - b.transition.order || a.index - b.index);
  for (const { transition } of candidates) {
    if (transition.exitTime > 0 && progress < transition.exitTime) continue;
    let all = true;
    for (const cond of transition.conds) {
      if (!animation3DConditionSatisfied(cond, values)) {
        all = false;
        break;
      }
    }
    if (all) return transition;
  }
  return null;
}