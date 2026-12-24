// Small interactive Three.js stage for the "Game 2D & 3D" capability block.
// A floating voxel island with spinning gold coins: a nod to classic
// platformer and block-building games, rendered in the IDEAVEN palette.
// Three.js is imported lazily when the block approaches the viewport, the
// loop pauses off-screen, and reduced-motion visitors get one still frame.

type ThreeModule = typeof import("three");

export function initGameStage(root: HTMLElement): () => void {
  const host = root.querySelector<HTMLElement>("[data-landing-stage]");
  const canvas = host?.querySelector<HTMLCanvasElement>(".landing-stage-canvas");
  if (!host || !canvas) return () => {};

  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let disposed = false;
  let teardown: (() => void) | null = null;
  let started = false;

  const boot = async (THREE: ThreeModule) => {
    if (disposed) return;
    let renderer: import("three").WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      host.classList.add("landing-stage-failed");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 1.6, 6.6);
    camera.lookAt(0, 0.36, 0);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x9db6ff, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(3.2, 5.4, 4.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fb0ff, 1.3);
    rim.position.set(-4, -1.5, -3);
    scene.add(rim);

    const world = new THREE.Group();
    scene.add(world);

    const disposables: { dispose(): void }[] = [];
    const material = (color: number, options: Partial<import("three").MeshStandardMaterialParameters> = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.08, ...options });
      disposables.push(m);
      return m;
    };
    const geometry = <T extends import("three").BufferGeometry>(g: T): T => {
      disposables.push(g);
      return g;
    };

    // Floating voxel island.
    const palette = [0x1f47c6, 0x3f66da, 0x6f92ef, 0xdfe8ff, 0xffffff];
    const layout: [number, number, number, number][] = [
      [-1.35, 0.55, 0.2, 0.78],
      [-0.55, 0.9, 0, 0.92],
      [0.3, 0.62, 0.35, 0.8],
      [1.1, 0.42, 0.05, 0.68],
      [-0.85, 0.12, 0.65, 0.62],
      [0.05, 0.08, 0.75, 0.66],
      [0.85, 0.06, 0.55, 0.58],
      [-0.25, -0.32, -0.35, 0.72],
      [0.55, -0.3, -0.3, 0.62],
    ];
    const blocks: { mesh: import("three").Mesh; baseY: number; phase: number; amp: number }[] = [];
    layout.forEach(([x, y, z, size], i) => {
      const mesh = new THREE.Mesh(
        geometry(new THREE.BoxGeometry(size, size, size)),
        material(palette[i % palette.length]!, { roughness: 0.5, metalness: 0.04 }),
      );
      mesh.position.set(x, y, z);
      mesh.rotation.set(0.16 * Math.sin(i * 1.7), 0.5 * Math.cos(i * 2.1) + 0.35, 0.08 * Math.sin(i));
      world.add(mesh);
      blocks.push({ mesh, baseY: y, phase: i * 0.55, amp: 0.04 + (i % 3) * 0.02 });
    });

    // Spinning gold coins.
    const gold = material(0xffc53d, {
      metalness: 0.55,
      roughness: 0.28,
      emissive: 0x6b4300,
      emissiveIntensity: 0.35,
    });
    const coinGeo = geometry(new THREE.CylinderGeometry(0.3, 0.3, 0.09, 28));
    const coinPositions: [number, number, number][] = [
      [-1.65, 1.38, 0.3],
      [0.35, 1.72, -0.15],
      [1.6, 1.08, 0.4],
    ];
    const coins: { mesh: import("three").Mesh; baseY: number; phase: number }[] = [];
    for (const [x, y, z] of coinPositions) {
      const mesh = new THREE.Mesh(coinGeo, gold);
      mesh.rotation.order = "YXZ";
      mesh.rotation.x = Math.PI / 2;
      mesh.position.set(x, y, z);
      world.add(mesh);
      coins.push({ mesh, baseY: y, phase: x * 1.3 });
    }

    // Soft contact shadow under the island.
    const discMat = new THREE.MeshBasicMaterial({ color: 0x1f47c6, transparent: true, opacity: 0.07 });
    disposables.push(discMat);
    const disc = new THREE.Mesh(geometry(new THREE.CircleGeometry(2.15, 48)), discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = -1.02;
    scene.add(disc);

    // ---- Interaction -------------------------------------------------------
    let rotY = 0.55;
    let rotX = 0.08;
    let targetRotY = rotY;
    let targetRotX = rotX;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let hoverX = 0;
    let hoverY = 0;

    const onPointerDown = (event: PointerEvent) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // ignore unsupported capture
      }
      host.classList.add("is-dragging");
    };
    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      hoverX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      hoverY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
      if (!dragging) return;
      targetRotY += (event.clientX - lastX) * 0.012;
      targetRotX = Math.max(-0.5, Math.min(0.5, targetRotX + (event.clientY - lastY) * 0.008));
      lastX = event.clientX;
      lastY = event.clientY;
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      host.classList.remove("is-dragging");
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {
        // ignore
      }
    };
    const onPointerLeave = () => {
      if (dragging) return;
      hoverX = 0;
      hoverY = 0;
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeave);

    // ---- Render loop -------------------------------------------------------
    let raf = 0;
    let running = false;
    let visible = true;
    let clock = 0;
    let last = 0;

    function pose(t: number) {
      world.rotation.y = rotY + hoverX * 0.14;
      world.rotation.x = rotX + hoverY * 0.08;
      world.position.y = Math.sin(t * 0.9) * 0.08;
      for (const coin of coins) {
        coin.mesh.position.y = coin.baseY + Math.sin(t * 1.5 + coin.phase) * 0.14;
        coin.mesh.rotation.y = t * 1.7 + coin.phase;
      }
      for (const block of blocks) {
        block.mesh.position.y = block.baseY + Math.sin(t * 1.1 + block.phase) * block.amp;
      }
    }

    function resize() {
      const w = host!.clientWidth;
      const h = host!.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (!running) renderer.render(scene, camera);
    }

    function frame(now: number) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      clock += dt;
      if (!dragging) targetRotY += dt * 0.14;
      rotY += (targetRotY - rotY) * 0.08;
      rotX += (targetRotX - rotX) * 0.08;
      pose(clock);
      renderer.render(scene, camera);
    }

    function start() {
      if (running || disposed || !visible || document.hidden || reduceQuery.matches) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    function renderStill() {
      rotY = 0.55;
      rotX = 0.08;
      targetRotY = rotY;
      targetRotX = rotX;
      clock = 0.8;
      hoverX = 0;
      hoverY = 0;
      pose(clock);
      renderer.render(scene, camera);
    }

    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => resize());
      resizeObserver.observe(host);
    }
    window.addEventListener("resize", resize);

    let intersectionObserver: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          visible = entries[0]?.isIntersecting ?? false;
          if (visible) start();
          else stop();
        },
        { rootMargin: "120px 0px", threshold: 0.01 },
      );
      intersectionObserver.observe(host);
    }

    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const onReduceChange = () => {
      if (reduceQuery.matches) {
        stop();
        renderStill();
      } else {
        start();
      }
    };
    reduceQuery.addEventListener?.("change", onReduceChange);

    resize();
    if (reduceQuery.matches) renderStill();
    else {
      pose(0);
      renderer.render(scene, camera);
      start();
    }
    host.classList.add("is-ready");

    teardown = () => {
      stop();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      reduceQuery.removeEventListener?.("change", onReduceChange);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      host.classList.remove("is-ready", "is-dragging");
    };
  };

  // Only load Three.js when the stage approaches the viewport.
  let loadObserver: IntersectionObserver | undefined;
  const load = () => {
    if (started || disposed) return;
    started = true;
    loadObserver?.disconnect();
    import("three")
      .then((THREE) => boot(THREE))
      .catch(() => host.classList.add("landing-stage-failed"));
  };
  if (typeof IntersectionObserver !== "undefined") {
    loadObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) load();
      },
      { rootMargin: "240px 0px", threshold: 0 },
    );
    loadObserver.observe(host);
  } else {
    load();
  }

  return () => {
    disposed = true;
    loadObserver?.disconnect();
    if (teardown) teardown();
    else host.classList.add("landing-stage-failed");
  };
}
