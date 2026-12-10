// IDEAVEN landing 3D showcase (Batch 7.6.2A).
//
// A genuine interactive Three.js scene that communicates the three IDEAVEN
// creation environments (App / 2D Game / 3D Game) as one workspace. This is a
// MARKETING SHOWCASE only — it never replaces the production 2D/3D runtime.
//
// Loaded ONLY through a dynamic import from the React wrapper, so three.js is
// code-split out of the initial landing bundle. Rendering is on-demand: the
// loop runs while the user drags, zooms, or the camera eases, then stops. DPR
// is capped, reduced-motion is honoured, WebGL loss falls back, and every
// listener / frame / geometry / material / renderer is disposed on unmount.
//
// Batch 7.6.2A additions:
// - Natural ambient floating/rotation when idle
// - Subtle parallax response to mouse position
// - Spring physics for smooth camera transitions
// - Frame-rate independent animation with delta time
// - Adaptive rendering quality for low-end devices
// - Visibility-based rendering pause
// - Full prefers-reduced-motion support

import type * as THREE from "three";

export type ShowcaseKind = "app" | "game" | "3d";

export interface ShowcaseController {
  setActive: (kind: ShowcaseKind) => void;
  dispose: () => void;
}

interface MountOptions {
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  active: ShowcaseKind;
  reducedMotion: boolean;
  onSelect: (kind: ShowcaseKind) => void;
  onContextLoss: () => void;
}

const ACCENT: Record<ShowcaseKind, number> = {
  app: 0x8f7bff,
  game: 0x46e3b4,
  "3d": 0x58c7f0,
};

/** Adaptive quality settings based on device capability */
interface QualitySettings {
  pixelRatio: number;
  shadowMapSize: number;
  enableShadows: boolean;
  enablePostProcessing: boolean;
  animationIntensity: number;
}

function detectQualitySettings(): QualitySettings {
  // Check for reduced motion preference
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  
  // Heuristic for low-end devices
  const nav = navigator as Navigator & { deviceMemory?: number };
  const isLowEnd = navigator.hardwareConcurrency <= 4 || 
                   (nav.deviceMemory && nav.deviceMemory <= 4) ||
                   /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  
  const pixelRatio = Math.min(window.devicePixelRatio || 1, reducedMotion ? 1 : (isLowEnd ? 1.5 : 2));
  
  return {
    pixelRatio,
    shadowMapSize: reducedMotion || isLowEnd ? 512 : 1024,
    enableShadows: !reducedMotion && !isLowEnd,
    enablePostProcessing: false, // Kept false for performance
    animationIntensity: reducedMotion ? 0 : (isLowEnd ? 0.5 : 1),
  };
}

/** Mounts the scene. Returns a controller; call dispose() to tear everything down. */
export async function mountShowcase(options: MountOptions): Promise<ShowcaseController> {
  const THREE = await import("three");
  const { canvas, container, onSelect, onContextLoss } = options;

  // Detect quality settings once at mount
  const quality = detectQualitySettings();
  
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !quality.enablePostProcessing, alpha: true });
  renderer.setPixelRatio(quality.pixelRatio);
  
  if (quality.enableShadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  } else {
    renderer.shadowMap.enabled = false;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  const cameraState = { 
    distance: 9.5, 
    targetDistance: 9.5, 
    focus: new THREE.Vector3(0, 0.4, 0),
    // Spring physics for smooth transitions
    velocity: 0,
    yaw: -0.5,
    targetYaw: -0.5,
    yawVelocity: 0,
    pitch: 0.42,
    targetPitch: 0.42,
    pitchVelocity: 0,
  };

  // ---- lighting: one key (shadow), one fill, one warm accent ---------------
  const hemi = new THREE.HemisphereLight(0xdfe6ff, 0x0a0c12, 0.55);
  scene.add(hemi);
  
  const key = new THREE.DirectionalLight(0xffffff, 1.15);
  key.position.set(5, 8, 6);
  if (quality.enableShadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 30;
    key.shadow.bias = -0.0005;
  }
  scene.add(key);
  
  const rim = new THREE.DirectionalLight(0x8f7bff, 0.35);
  rim.position.set(-6, 3, -4);
  scene.add(rim);

  // ---- the creation table --------------------------------------------------
  const world = new THREE.Group();
  scene.add(world);

  const baseMat = new THREE.MeshStandardMaterial({ color: 0x12151f, roughness: 0.85, metalness: 0.05 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.5, 4.2), baseMat);
  base.position.y = -0.25;
  base.receiveShadow = quality.enableShadows;
  world.add(base);

  // A faint violet grid on the table surface (the editor metaphor).
  const grid = new THREE.GridHelper(7, 14, 0x8f7bff, 0x2a3348);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.18;
  grid.position.y = 0.01;
  world.add(grid);

  interface Plinth {
    kind: ShowcaseKind;
    group: THREE.Group;
    hotspot: THREE.Mesh;
    accent: THREE.PointLight;
    ring: THREE.Mesh;
    // Animation properties
    baseY: number;
    floatOffset: number;
    floatSpeed: number;
    rotationOffset: number;
    rotationSpeed: number;
  }
  const plinths: Plinth[] = [];
  const hotspotMeshes: THREE.Mesh[] = [];

  const makePlinth = (kind: ShowcaseKind, x: number, index: number): Plinth => {
    const group = new THREE.Group();
    group.position.set(x, 0, 0);
    world.add(group);

    // pedestal
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.15, 0.35, 32),
      new THREE.MeshStandardMaterial({ color: 0x1a1f2e, roughness: 0.7 }),
    );
    ped.position.y = 0.18;
    ped.castShadow = quality.enableShadows;
    ped.receiveShadow = quality.enableShadows;
    group.add(ped);

    // accent ring on the pedestal top
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.03, 12, 48),
      new THREE.MeshStandardMaterial({ 
        color: ACCENT[kind], 
        emissive: ACCENT[kind], 
        emissiveIntensity: 0.4, 
        roughness: 0.4 
      }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.37;
    group.add(ring);

    if (kind === "app") {
      // a phone slab with an emissive violet screen
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.86, 1.7, 0.12),
        new THREE.MeshStandardMaterial({ color: 0x0e1119, roughness: 0.5 }),
      );
      body.position.y = 1.25;
      body.castShadow = quality.enableShadows;
      group.add(body);
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 1.5, 0.02),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x8f7bff, emissiveIntensity: 0.25, roughness: 0.3 }),
      );
      screen.position.set(0, 1.25, 0.07);
      group.add(screen);
    } else if (kind === "game") {
      // a flat play tile: mint player cube + amber coin
      const tile = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.12, 1.1),
        new THREE.MeshStandardMaterial({ color: 0x0c0f17, roughness: 0.8 }),
      );
      tile.position.y = 0.45;
      tile.receiveShadow = quality.enableShadows;
      group.add(tile);
      const player = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.34, 0.34),
        new THREE.MeshStandardMaterial({ color: 0x46e3b4, roughness: 0.4 }),
      );
      player.position.set(-0.4, 0.68, 0.1);
      player.castShadow = quality.enableShadows;
      group.add(player);
      const coin = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 20, 20),
        new THREE.MeshStandardMaterial({ color: 0xffb454, emissive: 0xffb454, emissiveIntensity: 0.2, roughness: 0.35 }),
      );
      coin.position.set(0.45, 0.72, -0.1);
      coin.castShadow = quality.enableShadows;
      group.add(coin);
    } else {
      // 3D: sky cube + sphere on a mini grid
      const cube = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.7, 0.7),
        new THREE.MeshStandardMaterial({ color: 0x58c7f0, roughness: 0.35, metalness: 0.1 }),
      );
      cube.position.set(-0.35, 0.85, 0);
      cube.rotation.set(0.5, 0.6, 0);
      cube.castShadow = quality.enableShadows;
      group.add(cube);
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 24, 24),
        new THREE.MeshStandardMaterial({ color: 0x7fd8f5, roughness: 0.3 }),
      );
      sphere.position.set(0.5, 0.75, 0.15);
      sphere.castShadow = quality.enableShadows;
      group.add(sphere);
    }

    // invisible hotspot (raycast target) above the plinth
    const hotspot = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 2.6, 12),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hotspot.position.y = 1.2;
    hotspot.userData.kind = kind;
    group.add(hotspot);
    hotspotMeshes.push(hotspot);

    const accent = new THREE.PointLight(ACCENT[kind], 0, 4);
    accent.position.set(0, 1.6, 0.6);
    group.add(accent);

    // Staggered animation parameters for natural variety
    const floatOffset = index * 0.7 + Math.random() * 0.3;
    const rotationOffset = index * 0.5;
    
    return { 
      kind, 
      group, 
      hotspot, 
      accent, 
      ring,
      baseY: 0,
      floatOffset,
      floatSpeed: 0.6 + Math.random() * 0.2,
      rotationOffset,
      rotationSpeed: 0.15 + Math.random() * 0.05,
    };
  };

  plinths.push(makePlinth("app", -2.3, 0));
  plinths.push(makePlinth("game", 0, 1));
  plinths.push(makePlinth("3d", 2.3, 2));

  // ---- interaction state ---------------------------------------------------
  let active = options.active;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let moved = false;
  let hovered: ShowcaseKind | null = null;
  let frame = 0;
  let running = false;
  let disposed = false;
  let lastTime = 0;
  
  // Mouse parallax state
  let mouseX = 0;
  let mouseY = 0;
  let targetMouseX = 0;
  let targetMouseY = 0;
  let containerRect: DOMRect | null = null;

  const reduced = options.reducedMotion;
  const animationIntensity = quality.animationIntensity;

  const applyActive = () => {
    for (const p of plinths) {
      const on = p.kind === active;
      p.accent.intensity = on ? 1.4 : 0;
      const mat = p.ring.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = on ? 1.1 : 0.25;
      p.group.scale.setScalar(on ? 1.06 : 1);
    }
  };

  const resize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    containerRect = container.getBoundingClientRect();
    requestRender();
  };

  const updateCamera = () => {
    const d = cameraState.distance;
    camera.position.set(
      cameraState.focus.x + Math.sin(cameraState.yaw) * Math.cos(cameraState.pitch) * d,
      cameraState.focus.y + Math.sin(cameraState.pitch) * d,
      cameraState.focus.z + Math.cos(cameraState.yaw) * Math.cos(cameraState.pitch) * d,
    );
    camera.lookAt(cameraState.focus);
  };

  // Spring physics helper (critically damped)
  const springUpdate = (current: number, target: number, velocity: number, stiffness: number, damping: number, dt: number): { value: number; velocity: number } => {
    const displacement = current - target;
    const springForce = -stiffness * displacement;
    const dampingForce = -damping * velocity;
    const acceleration = springForce + dampingForce;
    const newVelocity = velocity + acceleration * dt;
    const newValue = current + newVelocity * dt;
    return { value: newValue, velocity: newVelocity };
  };

  const renderFrame = (time: number) => {
    frame = 0;
    if (disposed) return;
    
    const dt = Math.min((time - lastTime) / 1000, 0.05); // Cap at 50ms (20fps minimum)
    lastTime = time;
    
    let needsRender = false;
    let easing = false;

    // Spring-based camera distance easing
    if (Math.abs(cameraState.distance - cameraState.targetDistance) > 0.001) {
      const result = springUpdate(
        cameraState.distance, 
        cameraState.targetDistance, 
        cameraState.velocity, 
        25, // stiffness
        10, // damping (critically damped)
        dt
      );
      cameraState.distance = result.value;
      cameraState.velocity = result.velocity;
      easing = true;
      needsRender = true;
    }

    // Spring-based yaw/pitch for smooth pointer tracking (when not dragging)
    if (!dragging && !reduced && animationIntensity > 0) {
      const yawStiffness = 8;
      const yawDamping = 6;
      const pitchStiffness = 8;
      const pitchDamping = 6;

      // Update yaw with spring
      const yawResult = springUpdate(cameraState.yaw, cameraState.targetYaw, cameraState.yawVelocity, yawStiffness, yawDamping, dt);
      cameraState.yaw = yawResult.value;
      cameraState.yawVelocity = yawResult.velocity;

      // Update pitch with spring
      const pitchResult = springUpdate(cameraState.pitch, cameraState.targetPitch, cameraState.pitchVelocity, pitchStiffness, pitchDamping, dt);
      cameraState.pitch = pitchResult.value;
      cameraState.pitchVelocity = pitchResult.velocity;

      // Check if still easing
      if (Math.abs(cameraState.yaw - cameraState.targetYaw) > 0.001 || 
          Math.abs(cameraState.pitch - cameraState.targetPitch) > 0.001) {
        needsRender = true;
      }
    }

    // Ambient animation for plinths (floating + subtle rotation)
    if (!reduced && animationIntensity > 0 && !dragging) {
      for (const p of plinths) {
        // Gentle floating
        const floatTime = time * 0.001 * p.floatSpeed + p.floatOffset;
        const floatY = Math.sin(floatTime) * 0.03 * animationIntensity;
        p.group.position.y = p.baseY + floatY;

        // Subtle rotation on active plinth
        if (p.kind === active) {
          const rotTime = time * 0.001 * p.rotationSpeed + p.rotationOffset;
          p.ring.rotation.z = Math.sin(rotTime) * 0.02 * animationIntensity;
        } else {
          p.ring.rotation.z = 0;
        }

        // Pulse ring emissive slightly on active
        if (p.kind === active) {
          const mat = p.ring.material as THREE.MeshStandardMaterial;
          const pulse = 1.1 + Math.sin(time * 0.002) * 0.05 * animationIntensity;
          mat.emissiveIntensity = pulse;
        }
      }
      needsRender = true;
    }

    // Subtle parallax: shift camera focus based on mouse position
    if (!reduced && animationIntensity > 0 && !dragging && containerRect) {
      const parallaxStrength = 0.3 * animationIntensity;
      const focusXResult = springUpdate(cameraState.focus.x, targetMouseX * parallaxStrength, 0, 5, 4, dt);
      cameraState.focus.x = focusXResult.value;
      
      const focusZResult = springUpdate(cameraState.focus.z, targetMouseY * parallaxStrength, 0, 5, 4, dt);
      cameraState.focus.z = focusZResult.value;
      
      // Small vertical parallax
      const focusYResult = springUpdate(cameraState.focus.y - 0.4, targetMouseY * 0.1 * animationIntensity, 0, 3, 3, dt);
      cameraState.focus.y = 0.4 + focusYResult.value;
      needsRender = true;
    }

    updateCamera();
    renderer.render(scene, camera);
    
    if (easing || needsRender || dragging) {
      requestRender();
    }
  };

  function requestRender() {
    if (disposed || frame) return;
    running = true;
    frame = requestAnimationFrame(renderFrame);
  }

  // ---- pointer: drag rotate + click select + hover + parallax ---------------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  const pick = (clientX: number, clientY: number): ShowcaseKind | null => {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(hotspotMeshes, false);
    const first = hits[0];
    return first ? (first.object.userData.kind as ShowcaseKind) : null;
  };

  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    moved = false;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    // Stop parallax while dragging
    targetMouseX = 0;
    targetMouseY = 0;
    requestRender();
  };

  const onPointerMove = (e: PointerEvent) => {
    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      
      // Direct camera manipulation during drag (no spring)
      cameraState.targetYaw -= dx * 0.008;
      cameraState.targetPitch = Math.max(0.12, Math.min(1.1, cameraState.targetPitch + dy * 0.006));
      // Sync current to target immediately during drag for responsiveness
      cameraState.yaw = cameraState.targetYaw;
      cameraState.pitch = cameraState.targetPitch;
      
      lastX = e.clientX;
      lastY = e.clientY;
      requestRender();
    } else {
      const hit = pick(e.clientX, e.clientY);
      if (hit !== hovered) {
        hovered = hit;
        canvas.style.cursor = hit ? "pointer" : "grab";
      }
      
      // Update parallax target based on mouse position relative to container center
      if (containerRect && !reduced && animationIntensity > 0) {
        const rect = containerRect;
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        targetMouseX = Math.max(-1, Math.min(1, (e.clientX - centerX) / (rect.width / 2)));
        targetMouseY = Math.max(-1, Math.min(1, (e.clientY - centerY) / (rect.height / 2)));
      }
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!moved) {
      const hit = pick(e.clientX, e.clientY);
      if (hit) {
        active = hit;
        applyActive();
        onSelect(hit);
        requestRender();
      }
    }
    // Re-enable parallax after drag ends
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    cameraState.targetDistance = Math.max(6, Math.min(14, cameraState.targetDistance + e.deltaY * 0.002));
    requestRender();
  };

  const onPointerLeave = () => {
    // Reset parallax target when mouse leaves
    if (!reduced && animationIntensity > 0) {
      targetMouseX = 0;
      targetMouseY = 0;
    }
    canvas.style.cursor = "grab";
    hovered = null;
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    running = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    onContextLoss();
  };

  // Visibility change handler - pause rendering when tab is hidden
  const onVisibilityChange = () => {
    if (document.hidden) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      running = false;
    } else if (!disposed) {
      lastTime = performance.now();
      requestRender();
    }
  };

  canvas.style.cursor = "grab";
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("webglcontextlost", onContextLost);
  document.addEventListener("visibilitychange", onVisibilityChange);

  const ro = new ResizeObserver(resize);
  ro.observe(container);

  applyActive();
  resize();
  
  // Gentle intro ease (skipped under reduced motion)
  if (!reduced) {
    cameraState.distance = 12;
    cameraState.targetDistance = 9.5;
  }
  lastTime = performance.now();
  requestRender();

  return {
    setActive(kind) {
      if (disposed) return;
      active = kind;
      applyActive();
      requestRender();
    },
    dispose() {
      disposed = true;
      running = false;
      if (frame) cancelAnimationFrame(frame);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      renderer.dispose();
    },
  };
}