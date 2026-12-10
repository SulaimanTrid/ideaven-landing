/**
 * 3D skeletal animation runtime (TASK 58): GLTF loading, CPU skinning,
 * and animation playback for the 3D software renderer.
 *
 * This is a minimal GLTF parser focused on skeletal animation — it extracts
 * mesh geometry, skin data (joints/weights), and animation tracks. No
 * external dependencies; runs in browser and in the export runtime.
 */

export interface GLTFAnimationTrack {
  name: string;
  /** Keyframe times (seconds). */
  times: number[];
  /** Keyframe values (translation/rotation/scale interleaved per joint). */
  values: number[];
  /** Target joint index. */
  joint: number;
  /** "translation" | "rotation" | "scale". */
  path: string;
}

export interface GLTFAnimation {
  name: string;
  tracks: GLTFAnimationTrack[];
  duration: number;
}

export interface GLTFSkin {
  /** Inverse bind matrices (one per joint, column-major 4x4). */
  inverseBindMatrices: number[][];
  /** Joint node indices. */
  joints: number[];
  /** Skeleton root node index. */
  skeleton: number;
}

export interface GLTFMeshPrimitive {
  /** Vertex positions (flattened x,y,z). */
  positions: number[];
  /** Vertex normals (flattened x,y,z). */
  normals?: number[];
  /** Joint indices per vertex (flattened, 4 per vertex). */
  joints?: number[];
  /** Joint weights per vertex (flattened, 4 per vertex). */
  weights?: number[];
  /** Face indices (triangles). */
  indices: number[];
  /** Material index. */
  material?: number;
}

export interface GLTFMesh {
  name: string;
  primitives: GLTFMeshPrimitive[];
  skin?: GLTFSkin;
}

export interface GLTFNode {
  name: string;
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
  matrix?: number[];
  children: number[];
  mesh?: number;
  skin?: number;
}

export interface GLTFScene {
  name: string;
  nodes: number[];
}

export interface GLTFModel {
  scenes: GLTFScene[];
  nodes: GLTFNode[];
  meshes: GLTFMesh[];
  animations: GLTFAnimation[];
  defaultScene: number;
  /** Accessor data buffers (raw ArrayBuffer views). */
  buffers: Map<number, ArrayBuffer>;
  /** Buffer views. */
  bufferViews: Array<{ buffer: number; byteOffset: number; byteLength: number }>;
  /** Accessors. */
  accessors: Array<{
    bufferView: number;
    byteOffset: number;
    componentType: number;
    count: number;
    type: string;
    min?: number[];
    max?: number[];
  }>;
}

/** Parses a GLTF JSON + binary buffer into a structured model. */
export function parseGLTF(json: string, bin?: ArrayBuffer): GLTFModel {
  const gltf = JSON.parse(json);
  const model: GLTFModel = {
    scenes: [],
    nodes: [],
    meshes: [],
    animations: [],
    defaultScene: gltf.scene ?? 0,
    buffers: new Map(),
    bufferViews: [],
    accessors: [],
  };

  // Store binary buffer if provided
  if (bin) {
    model.buffers.set(0, bin);
  }

  // Parse buffer views
  if (gltf.bufferViews) {
    model.bufferViews = gltf.bufferViews.map((bv: any) => ({
      buffer: bv.buffer ?? 0,
      byteOffset: bv.byteOffset ?? 0,
      byteLength: bv.byteLength ?? 0,
    }));
  }

  // Parse accessors
  if (gltf.accessors) {
    model.accessors = gltf.accessors.map((acc: any) => ({
      bufferView: acc.bufferView ?? 0,
      byteOffset: acc.byteOffset ?? 0,
      componentType: acc.componentType ?? 5126,
      count: acc.count ?? 0,
      type: acc.type ?? "SCALAR",
      min: acc.min,
      max: acc.max,
    }));
  }

  // Helper to read accessor data
  const readAccessor = (accessorIndex: number): Float32Array | Uint16Array | Uint32Array => {
    const acc = model.accessors[accessorIndex];
    if (!acc) return new Float32Array(0);
    const bv = model.bufferViews[acc.bufferView];
    if (!bv) return new Float32Array(0);
    const buffer = model.buffers.get(bv.buffer);
    if (!buffer) return new Float32Array(0);
    const offset = bv.byteOffset + acc.byteOffset;
    const byteLength = acc.count * elementSize(acc.type) * componentSize(acc.componentType);
    const data = new Uint8Array(buffer, offset, byteLength);
    return createTypedArray(data, acc.componentType, acc.count, acc.type);
  };

  // Parse scenes
  if (gltf.scenes) {
    model.scenes = gltf.scenes.map((scene: any) => ({
      name: scene.name ?? "",
      nodes: scene.nodes ?? [],
    }));
  }

  // Parse nodes
  if (gltf.nodes) {
    model.nodes = gltf.nodes.map((node: any) => ({
      name: node.name ?? "",
      translation: node.translation,
      rotation: node.rotation,
      scale: node.scale,
      matrix: node.matrix,
      children: node.children ?? [],
      mesh: node.mesh,
      skin: node.skin,
    }));
  }

  // Parse meshes
  if (gltf.meshes) {
    model.meshes = gltf.meshes.map((mesh: any) => ({
      name: mesh.name ?? "",
      primitives: mesh.primitives.map((prim: any) => {
        const attributes = prim.attributes ?? {};
        return {
          positions: attributes.POSITION !== undefined ? Array.from(readAccessor(attributes.POSITION)) : [],
          normals: attributes.NORMAL !== undefined ? Array.from(readAccessor(attributes.NORMAL)) : undefined,
          joints: attributes.JOINTS_0 !== undefined ? Array.from(readAccessor(attributes.JOINTS_0)) : undefined,
          weights: attributes.WEIGHTS_0 !== undefined ? Array.from(readAccessor(attributes.WEIGHTS_0)) : undefined,
          indices: prim.indices !== undefined ? Array.from(readAccessor(prim.indices)) : [],
          material: prim.material,
        };
      }),
      skin: mesh.skin !== undefined ? parseSkin(mesh.skin, gltf, model) : undefined,
    }));
  }

  // Parse skins
  function parseSkin(skinIndex: number, gltf: any, model: GLTFModel): GLTFSkin {
    const skin = gltf.skins[skinIndex];
    const inverseBindMatrices: number[][] = [];
    if (skin.inverseBindMatrices !== undefined) {
      const acc = model.accessors[skin.inverseBindMatrices];
      if (acc) {
        const bv = model.bufferViews[acc.bufferView];
        if (bv) {
          const buffer = model.buffers.get(bv.buffer);
          if (buffer) {
            const offset = bv.byteOffset + acc.byteOffset;
            const data = new Float32Array(buffer, offset, acc.count * 16);
            for (let i = 0; i < acc.count; i++) {
              inverseBindMatrices.push(Array.from(data.slice(i * 16, (i + 1) * 16)));
            }
          }
        }
      }
    }
    return {
      inverseBindMatrices,
      joints: skin.joints ?? [],
      skeleton: skin.skeleton ?? 0,
    };
  }

  // Parse animations
  if (gltf.animations) {
    model.animations = gltf.animations.map((anim: any) => {
      const tracks: GLTFAnimationTrack[] = [];
      let maxDuration = 0;
      for (const channel of anim.channels ?? []) {
        const sampler = anim.samplers[channel.sampler];
        const inputAccessor = model.accessors[sampler.input];
        const outputAccessor = model.accessors[sampler.output];
        const target = channel.target;
        const jointIndex = target.node;
        const path = target.path;
        const times = Array.from(readAccessor(sampler.input)) as number[];
        const values = Array.from(readAccessor(sampler.output)) as number[];
        if (times.length > 0) {
          const lastTime = times[times.length - 1];
          if (lastTime !== undefined) {
            maxDuration = Math.max(maxDuration, lastTime);
          }
        }
        tracks.push({
          name: anim.name ?? "",
          times,
          values,
          joint: jointIndex,
          path,
        });
      }
      return {
        name: anim.name ?? "",
        tracks,
        duration: maxDuration,
      };
    });
  }

  return model;
}

function elementSize(type: string): number {
  switch (type) {
    case "SCALAR": return 1;
    case "VEC2": return 2;
    case "VEC3": return 3;
    case "VEC4": return 4;
    case "MAT2": return 4;
    case "MAT3": return 9;
    case "MAT4": return 16;
    default: return 1;
  }
}

function componentSize(componentType: number): number {
  switch (componentType) {
    case 5120: return 1; // BYTE
    case 5121: return 1; // UNSIGNED_BYTE
    case 5122: return 2; // SHORT
    case 5123: return 2; // UNSIGNED_SHORT
    case 5125: return 4; // UNSIGNED_INT
    case 5126: return 4; // FLOAT
    default: return 4;
  }
}

function createTypedArray(data: Uint8Array, componentType: number, count: number, type: string): Float32Array | Uint16Array | Uint32Array {
  const elementCount = count * elementSize(type);
  switch (componentType) {
    case 5126: // FLOAT
      return new Float32Array(data.buffer, data.byteOffset, elementCount);
    case 5123: // UNSIGNED_SHORT
      return new Uint16Array(data.buffer, data.byteOffset, elementCount);
    case 5125: // UNSIGNED_INT
      return new Uint32Array(data.buffer, data.byteOffset, elementCount);
    default:
      return new Float32Array(data.buffer, data.byteOffset, elementCount);
  }
}

/** Computes the world matrix for a node given its local TRS. */
export function computeNodeMatrix(node: GLTFNode): number[] {
  if (node.matrix && node.matrix.length === 16) {
    return [...node.matrix];
  }
  const translation = node.translation ?? [0, 0, 0];
  const rotation = node.rotation ?? [0, 0, 0, 1];
  const scale = node.scale ?? [1, 1, 1];
  return composeTRS(translation, rotation, scale);
}

function composeTRS(
  translation: [number, number, number],
  rotation: [number, number, number, number],
  scale: [number, number, number],
): number[] {
  const [x, y, z] = translation;
  const [qx, qy, qz, qw] = rotation;
  const [sx, sy, sz] = scale;

  // Quaternion to rotation matrix
  const xx = qx * qx, yy = qy * qy, zz = qz * qz;
  const xy = qx * qy, xz = qx * qz, yz = qy * qz;
  const wx = qw * qx, wy = qw * qy, wz = qw * qz;

  return [
    (1 - 2 * (yy + zz)) * sx, (2 * (xy - wz)) * sy, (2 * (xz + wy)) * sz, 0,
    (2 * (xy + wz)) * sx, (1 - 2 * (xx + zz)) * sy, (2 * (yz - wx)) * sz, 0,
    (2 * (xz - wy)) * sx, (2 * (yz + wx)) * sy, (1 - 2 * (xx + yy)) * sz, 0,
    x, y, z, 1,
  ];
}

/** Multiplies two 4x4 matrices (column-major). */
export function mat4Multiply(a: number[], b: number[]): number[] {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += (a[k * 4 + row] ?? 0) * (b[col * 4 + k] ?? 0);
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

/** Inverts a 4x4 matrix. Returns null for singular matrices. */
export function mat4Invert(m: number[]): number[] | null {
  const inv = new Array<number>(16).fill(0);
  const a = m.map((v) => (Number.isFinite(v) ? v : 0));
  inv[0] = a[5]! * a[10]! * a[15]! - a[5]! * a[11]! * a[14]! - a[9]! * a[6]! * a[15]! + a[9]! * a[7]! * a[14]! + a[13]! * a[6]! * a[11]! - a[13]! * a[7]! * a[10]!;
  inv[4] = -a[4]! * a[10]! * a[15]! + a[4]! * a[11]! * a[14]! + a[8]! * a[6]! * a[15]! - a[8]! * a[7]! * a[14]! - a[12]! * a[6]! * a[11]! + a[12]! * a[7]! * a[10]!;
  inv[8] = a[4]! * a[9]! * a[15]! - a[4]! * a[11]! * a[13]! - a[8]! * a[5]! * a[15]! + a[8]! * a[7]! * a[13]! + a[12]! * a[5]! * a[11]! - a[12]! * a[7]! * a[9]!;
  inv[12] = -a[4]! * a[9]! * a[14]! + a[4]! * a[10]! * a[13]! + a[8]! * a[5]! * a[14]! - a[8]! * a[6]! * a[13]! - a[12]! * a[5]! * a[10]! + a[12]! * a[6]! * a[9]!;
  inv[1] = -a[1]! * a[10]! * a[15]! + a[1]! * a[11]! * a[14]! + a[9]! * a[2]! * a[15]! - a[9]! * a[3]! * a[14]! - a[13]! * a[2]! * a[11]! + a[13]! * a[3]! * a[10]!;
  inv[5] = a[0]! * a[10]! * a[15]! - a[0]! * a[11]! * a[14]! - a[8]! * a[2]! * a[15]! + a[8]! * a[3]! * a[14]! + a[12]! * a[2]! * a[11]! - a[12]! * a[3]! * a[10]!;
  inv[9] = -a[0]! * a[9]! * a[15]! + a[0]! * a[11]! * a[13]! + a[8]! * a[1]! * a[15]! - a[8]! * a[3]! * a[13]! - a[12]! * a[1]! * a[11]! + a[12]! * a[3]! * a[9]!;
  inv[13] = a[0]! * a[9]! * a[14]! - a[0]! * a[10]! * a[13]! + a[8]! * a[1]! * a[14]! - a[8]! * a[2]! * a[13]! + a[12]! * a[1]! * a[10]! - a[12]! * a[2]! * a[9]!;
  inv[2] = a[1]! * a[6]! * a[15]! - a[1]! * a[7]! * a[14]! - a[5]! * a[2]! * a[15]! + a[5]! * a[3]! * a[14]! + a[13]! * a[2]! * a[7]! - a[13]! * a[3]! * a[6]!;
  inv[6] = -a[0]! * a[6]! * a[15]! + a[0]! * a[7]! * a[14]! + a[4]! * a[2]! * a[15]! - a[4]! * a[3]! * a[14]! - a[12]! * a[2]! * a[7]! + a[12]! * a[3]! * a[6]!;
  inv[10] = a[0]! * a[5]! * a[15]! - a[0]! * a[7]! * a[13]! - a[4]! * a[2]! * a[15]! + a[4]! * a[3]! * a[13]! + a[12]! * a[2]! * a[7]! - a[12]! * a[3]! * a[5]!;
  inv[14] = -a[0]! * a[5]! * a[14]! + a[0]! * a[6]! * a[13]! + a[4]! * a[1]! * a[14]! - a[4]! * a[2]! * a[13]! - a[12]! * a[1]! * a[7]! + a[12]! * a[2]! * a[6]!;
  inv[3] = -a[1]! * a[6]! * a[11]! + a[1]! * a[7]! * a[10]! + a[5]! * a[2]! * a[11]! - a[5]! * a[3]! * a[10]! - a[9]! * a[2]! * a[7]! + a[9]! * a[3]! * a[6]!;
  inv[7] = a[0]! * a[6]! * a[11]! - a[0]! * a[7]! * a[10]! - a[4]! * a[2]! * a[11]! + a[4]! * a[3]! * a[10]! + a[8]! * a[2]! * a[7]! - a[8]! * a[3]! * a[6]!;
  inv[11] = -a[0]! * a[5]! * a[11]! + a[0]! * a[7]! * a[9]! + a[4]! * a[1]! * a[11]! - a[4]! * a[2]! * a[9]! - a[8]! * a[1]! * a[7]! + a[8]! * a[2]! * a[5]!;
  inv[15] = a[0]! * a[5]! * a[10]! - a[0]! * a[6]! * a[9]! - a[4]! * a[1]! * a[10]! + a[4]! * a[2]! * a[9]! + a[8]! * a[1]! * a[6]! - a[8]! * a[2]! * a[5]!;
  const det = a[0]! * inv[0]! + a[1]! * inv[4]! + a[2]! * inv[8]! + a[3]! * inv[12]!;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const out = inv.map((v) => v / det);
  return out.every((v) => Number.isFinite(v)) ? out : null;
}

/** Transforms a point by a 4x4 matrix. */
export function mat4TransformPoint(m: number[], p: [number, number, number]): [number, number, number] {
  return [
    (m[0] ?? 0) * p[0] + (m[4] ?? 0) * p[1] + (m[8] ?? 0) * p[2] + (m[12] ?? 0),
    (m[1] ?? 0) * p[0] + (m[5] ?? 0) * p[1] + (m[9] ?? 0) * p[2] + (m[13] ?? 0),
    (m[2] ?? 0) * p[0] + (m[6] ?? 0) * p[1] + (m[10] ?? 0) * p[2] + (m[14] ?? 0),
  ];
}

/** Linear interpolation for scalars. */
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Spherical linear interpolation for quaternions. */
function slerp(qa: [number, number, number, number], qb: [number, number, number, number], t: number): [number, number, number, number] {
  let dot = qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3];
  const qbAdj: [number, number, number, number] = dot < 0
    ? [-qb[0], -qb[1], -qb[2], -qb[3]]
    : [qb[0], qb[1], qb[2], qb[3]];
  if (dot < 0) dot = -dot;
  if (dot > 0.9995) {
    return [
      lerp(qa[0], qbAdj[0], t),
      lerp(qa[1], qbAdj[1], t),
      lerp(qa[2], qbAdj[2], t),
      lerp(qa[3], qbAdj[3], t),
    ];
  }
  const theta0 = Math.acos(Math.min(1, Math.max(-1, dot)));
  const theta = theta0 * t;
  const sinTheta = Math.sin(theta);
  const sinTheta0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - dot * sinTheta / sinTheta0;
  const s1 = sinTheta / sinTheta0;
  return [
    s0 * qa[0] + s1 * qbAdj[0],
    s0 * qa[1] + s1 * qbAdj[1],
    s0 * qa[2] + s1 * qbAdj[2],
    s0 * qa[3] + s1 * qbAdj[3],
  ];
}

/** Interpolates a track at a given time. Returns [translation, rotation, scale] or null if no keyframes. */
export function sampleTrack(
  track: GLTFAnimationTrack,
  time: number,
): { translation?: [number, number, number]; rotation?: [number, number, number, number]; scale?: [number, number, number] } | null {
  if (track.times.length === 0) return null;
  if (time <= (track.times[0] ?? 0)) {
    return sampleTrackAtIndex(track, 0);
  }
  const lastTime = track.times[track.times.length - 1] ?? 0;
  if (time >= lastTime) {
    if (track.path === "rotation") {
      return sampleTrackAtIndex(track, track.times.length - 1);
    }
    return sampleTrackAtIndex(track, track.times.length - 1);
  }
  let i = 0;
  while (i < track.times.length - 1 && (track.times[i + 1] ?? 0) < time) i++;
  const t0 = track.times[i] ?? 0;
  const t1 = track.times[i + 1] ?? 0;
  const localT = t1 > t0 ? (time - t0) / (t1 - t0) : 0;
  return interpolateTrackAt(track, i, localT);
}

function sampleTrackAtIndex(
  track: GLTFAnimationTrack,
  index: number,
): { translation?: [number, number, number]; rotation?: [number, number, number, number]; scale?: [number, number, number] } {
  const stride = track.path === "translation" ? 3 : track.path === "rotation" ? 4 : 3;
  const offset = index * stride;
  if (track.path === "translation") {
    return {
      translation: [
        track.values[offset] ?? 0,
        track.values[offset + 1] ?? 0,
        track.values[offset + 2] ?? 0,
      ],
    };
  }
  if (track.path === "rotation") {
    return {
      rotation: [
        track.values[offset] ?? 0,
        track.values[offset + 1] ?? 0,
        track.values[offset + 2] ?? 0,
        track.values[offset + 3] ?? 1,
      ],
    };
  }
  return {
    scale: [
      track.values[offset] ?? 1,
      track.values[offset + 1] ?? 1,
      track.values[offset + 2] ?? 1,
    ],
  };
}

function interpolateTrackAt(
  track: GLTFAnimationTrack,
  index: number,
  t: number,
): { translation?: [number, number, number]; rotation?: [number, number, number, number]; scale?: [number, number, number] } {
  const stride = track.path === "translation" ? 3 : track.path === "rotation" ? 4 : 3;
  const offset0 = index * stride;
  const offset1 = (index + 1) * stride;
  if (track.path === "translation") {
    return {
      translation: [
        lerp(track.values[offset0] ?? 0, track.values[offset1] ?? 0, t),
        lerp(track.values[offset0 + 1] ?? 0, track.values[offset1 + 1] ?? 0, t),
        lerp(track.values[offset0 + 2] ?? 0, track.values[offset1 + 2] ?? 0, t),
      ],
    };
  }
  if (track.path === "rotation") {
    return {
      rotation: slerp(
        [
          track.values[offset0] ?? 0,
          track.values[offset0 + 1] ?? 0,
          track.values[offset0 + 2] ?? 0,
          track.values[offset0 + 3] ?? 1,
        ],
        [
          track.values[offset1] ?? 0,
          track.values[offset1 + 1] ?? 0,
          track.values[offset1 + 2] ?? 0,
          track.values[offset1 + 3] ?? 1,
        ],
        t,
      ),
    };
  }
  return {
    scale: [
      lerp(track.values[offset0] ?? 1, track.values[offset1] ?? 1, t),
      lerp(track.values[offset0 + 1] ?? 1, track.values[offset1 + 1] ?? 1, t),
      lerp(track.values[offset0 + 2] ?? 1, track.values[offset1 + 2] ?? 1, t),
    ],
  };
}

/** Returns a 4x4 identity matrix (column-major). */
function mat4Identity(): number[] {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

/** Computes the joint matrices for a given animation time. */
export function computeJointMatrices(
  model: GLTFModel,
  animationName: string,
  time: number,
): number[][] | null {
  const animation = model.animations.find((a) => a.name === animationName);
  if (!animation) return null;

  const jointCount = model.meshes.find((m) => m.skin)?.skin?.joints.length ?? 0;
  if (jointCount === 0) return null;

  // Sample all tracks at this time
  const jointLocalMatrices: number[][] = [];
  for (let i = 0; i < jointCount; i++) {
    const node = model.nodes[i];
    if (node) {
      jointLocalMatrices.push(computeNodeMatrix(node));
    } else {
      jointLocalMatrices.push(mat4Identity());
    }
  }

  for (const track of animation.tracks) {
    if (track.joint >= jointCount) continue;
    const sampled = sampleTrack(track, time);
    if (!sampled) continue;
    const node = model.nodes[track.joint];
    if (!node) continue;
    let matrix = computeNodeMatrix(node);
    if (sampled.translation) {
      matrix[12] = sampled.translation[0];
      matrix[13] = sampled.translation[1];
      matrix[14] = sampled.translation[2];
    }
    if (sampled.rotation) {
      const x = matrix[12] ?? 0;
      const y = matrix[13] ?? 0;
      const z = matrix[14] ?? 0;
      const rotMatrix = quaternionToMatrix(sampled.rotation);
      matrix = mat4Multiply(rotMatrix, matrix);
      matrix[12] = x;
      matrix[13] = y;
      matrix[14] = z;
    }
    if (sampled.scale) {
      const scale = sampled.scale;
      for (let col = 0; col < 3; col++) {
        for (let row = 0; row < 3; row++) {
          const idx = col * 4 + row;
          matrix[idx] = (matrix[idx] ?? 1) * (scale[row] ?? 1);
        }
      }
    }
    jointLocalMatrices[track.joint] = matrix;
  }

  // Compute world matrices for joints
  const jointWorldMatrices: number[][] = [];
  for (let i = 0; i < jointCount; i++) {
    const node = model.nodes[i];
    if (!node) {
      jointWorldMatrices.push(jointLocalMatrices[i] ?? mat4Identity());
      continue;
    }
    let parentMatrix: number[] | null = null;
    // Find parent
    for (let p = 0; p < model.nodes.length; p++) {
      if (model.nodes[p]?.children.includes(i)) {
        parentMatrix = jointWorldMatrices[p] ?? null;
        break;
      }
    }
    if (parentMatrix) {
      jointWorldMatrices.push(mat4Multiply(parentMatrix, jointLocalMatrices[i] ?? mat4Identity()));
    } else {
      jointWorldMatrices.push(jointLocalMatrices[i] ?? mat4Identity());
    }
  }

  return jointWorldMatrices;
}

function quaternionToMatrix(q: [number, number, number, number]): number[] {
  const [qx, qy, qz, qw] = q;
  const xx = qx * qx, yy = qy * qy, zz = qz * qz;
  const xy = qx * qy, xz = qx * qz, yz = qy * qz;
  const wx = qw * qx, wy = qw * qy, wz = qw * qz;
  return [
    1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy), 0,
    2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx), 0,
    2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy), 0,
    0, 0, 0, 1,
  ];
}

/** Applies skinning to mesh vertices using joint matrices. */
export function applySkinning(
  positions: number[],
  joints: number[],
  weights: number[],
  jointMatrices: number[][],
  inverseBindMatrices: number[][],
): number[] {
  const vertexCount = positions.length / 3;
  const out = new Array<number>(positions.length);
  for (let v = 0; v < vertexCount; v++) {
    let skinnedPos: [number, number, number] = [0, 0, 0];
    const baseIdx = v * 4;
    for (let i = 0; i < 4; i++) {
      const jointIndex = joints[baseIdx + i] ?? 0;
      const weight = weights[baseIdx + i] ?? 0;
      if (weight === 0) continue;
      if (jointIndex >= jointMatrices.length) continue;
      const jointMatrix = jointMatrices[jointIndex] ?? mat4Identity();
      const ibm = inverseBindMatrices[jointIndex];
      if (!ibm) continue;
      // Compute joint matrix * inverse bind matrix
      const skinMatrix = mat4Multiply(jointMatrix, ibm);
      const pos: [number, number, number] = [
        positions[v * 3] ?? 0,
        positions[v * 3 + 1] ?? 0,
        positions[v * 3 + 2] ?? 0,
      ];
      const transformed = mat4TransformPoint(skinMatrix, pos);
      skinnedPos[0] += transformed[0] * weight;
      skinnedPos[1] += transformed[1] * weight;
      skinnedPos[2] += transformed[2] * weight;
    }
    out[v * 3] = skinnedPos[0];
    out[v * 3 + 1] = skinnedPos[1];
    out[v * 3 + 2] = skinnedPos[2];
  }
  return out;
}

/** Builds a skinned mesh for rendering from a GLTF model at a specific animation time. */
export interface SkinnedMesh3D {
  id: string;
  color: string;
  visible: boolean;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  /** Skinned vertex positions (flattened x,y,z). */
  vertices: number[];
  /** Face indices (triangles, 3 per face). */
  indices: number[];
  /** Face colors (optional, one per face). */
  faceColors?: string[];
  matrix?: number[];
}

export function buildSkinnedMesh(
  model: GLTFModel,
  meshIndex: number,
  animationName: string,
  time: number,
  baseColor: string,
): SkinnedMesh3D | null {
  const mesh = model.meshes[meshIndex];
  if (!mesh || !mesh.skin) return null;

  const jointMatrices = computeJointMatrices(model, animationName, time);
  if (!jointMatrices) return null;

  // Use the first primitive for now
  const prim = mesh.primitives[0];
  if (!prim || !prim.positions.length || !prim.joints || !prim.weights) return null;

  const skinnedPositions = applySkinning(
    prim.positions,
    prim.joints,
    prim.weights,
    jointMatrices,
    mesh.skin.inverseBindMatrices ?? [],
  );

  // Convert triangle indices to face format for the renderer
  const faces: number[][] = [];
  const indices = prim.indices ?? [];
  for (let i = 0; i < indices.length; i += 3) {
    faces.push([indices[i] ?? 0, indices[i + 1] ?? 0, indices[i + 2] ?? 0]);
  }

  return {
    id: `skinned-${meshIndex}`,
    color: baseColor,
    visible: true,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    vertices: skinnedPositions,
    indices: prim.indices ?? [],
  };
}

/** Loads a GLTF model from an asset reference (asset:<id> or URL). */
export async function loadGLTFModel(
  src: string,
  fetchAsset: (id: string) => Promise<{ json: string; bin?: ArrayBuffer } | null>,
): Promise<GLTFModel | null> {
  if (src.startsWith("asset:")) {
    const assetId = src.slice(6);
    const asset = await fetchAsset(assetId);
    if (!asset) return null;
    return parseGLTF(asset.json, asset.bin);
  }
  try {
    const response = await fetch(src);
    if (!response.ok) return null;
    const arrayBuffer = await response.arrayBuffer();
    // Check if it's a GLB (binary GLTF)
    const view = new DataView(arrayBuffer);
    const magic = view.getUint32(0, true);
    if (magic === 0x46546C67) { // 'gltf' in little-endian
      // Parse GLB
      const version = view.getUint32(4, true);
      const length = view.getUint32(8, true);
      let offset = 12;
      let jsonStr = "";
      let bin: ArrayBuffer | undefined;
      while (offset < length) {
        const chunkLength = view.getUint32(offset, true);
        const chunkType = view.getUint32(offset + 4, true);
        offset += 8;
        if (chunkType === 0x4A534F4E) { // 'JSON'
          jsonStr = new TextDecoder().decode(new Uint8Array(arrayBuffer, offset, chunkLength));
        } else if (chunkType === 0x004E4942) { // 'BIN'
          bin = arrayBuffer.slice(offset, offset + chunkLength);
        }
        offset += chunkLength;
      }
      return parseGLTF(jsonStr, bin);
    } else {
      // Assume JSON
      const jsonStr = new TextDecoder().decode(arrayBuffer);
      return parseGLTF(jsonStr);
    }
  } catch {
    return null;
  }
}