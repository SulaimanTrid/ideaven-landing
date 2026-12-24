// Hero title particle text for the IDEAVEN landing page.
// Samples the "IDEAVEN" wordmark into particles that assemble into the
// letters, drift gently, push away from the pointer and re-read in a wave.
// Ported from landing-page/src/hero-particles.js with cleanup for SPA navigation.

const WORD = "IDEAVEN";
const BUCKETS = 32;
const STOPS: [number, [number, number, number]][] = [
  [0, [23, 55, 168]],
  [0.35, [31, 71, 198]],
  [0.7, [78, 116, 222]],
  [1, [126, 166, 242]],
];

function colorAt(t: number): string {
  const x = Math.min(1, Math.max(0, t));
  for (let i = 1; i < STOPS.length; i++) {
    if (x <= STOPS[i]![0]) {
      const entry = STOPS[i]!;
      const prev = STOPS[i - 1]!;
      const t0 = prev[0];
      const c0 = prev[1];
      const t1 = entry[0];
      const c1 = entry[1];
      const k = (x - t0) / (t1 - t0);
      const c = c0.map((v: number, j: number) => Math.round(v + (c1[j]! - v) * k));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  const last = STOPS[STOPS.length - 1]![1];
  return `rgb(${last[0]},${last[1]},${last[2]})`;
}

interface Particle {
  tx: number;
  ty: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  speed: number;
  kicked: number;
}

interface Bucket {
  color: string;
  items: Particle[];
}

export function initHeroParticles(root: HTMLElement): () => void {
  const title = root.querySelector<HTMLElement>("#hero-title");
  const textEl = title?.querySelector<HTMLElement>(".hero-title-text");
  const canvas = title?.querySelector<HTMLCanvasElement>(".hero-title-canvas");
  if (!title || !textEl || !canvas) return () => {};
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let W = 0;
  let H = 0;
  let fontSize = 72;
  let particles: Particle[] = [];
  let buckets: Bucket[] = [];
  let rafId = 0;
  let running = false;
  let visible = true;
  let startTime = 0;
  let nextWave = 3.2;
  let waveStart = -1;
  let waveToken = 0;
  const pointer = { x: 0, y: 0, active: false };
  let radius = 28;
  let appear = 0;
  let resizeTimer = 0;
  let disposed = false;

  function build(): boolean {
    const style = getComputedStyle(textEl!);
    fontSize = parseFloat(style.fontSize) || 72;
    const weight = style.fontWeight || "700";
    const family = style.fontFamily || "Jost, sans-serif";
    const rect = title!.getBoundingClientRect();
    W = Math.max(1, Math.round(rect.width));
    H = Math.max(1, Math.round(rect.height));

    // Rasterise the wordmark at CSS pixel size and sample its pixels.
    const off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    const octx = off.getContext("2d", { willReadFrequently: true });
    if (!octx) return false;
    octx.font = `${weight} ${fontSize}px ${family}`;
    octx.textBaseline = "middle";
    octx.textAlign = "left";
    octx.fillStyle = "#000";
    octx.fillText(WORD, 0, H / 2);
    const data = octx.getImageData(0, 0, W, H).data;

    const gap = Math.max(1.6, fontSize / 40);
    let points: [number, number][] = [];
    for (let y = 0; y < H; y += gap) {
      for (let x = 0; x < W; x += gap) {
        const ix = Math.min(W - 1, Math.round(x));
        const iy = Math.min(H - 1, Math.round(y));
        if ((data[(iy * W + ix) * 4 + 3] ?? 0) > 130) points.push([x, y]);
      }
    }
    if (!points.length) return false;
    if (points.length > 2800) {
      const keep = 2800 / points.length;
      points = points.filter(() => Math.random() < keep);
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas!.width = Math.round(W * dpr);
    canvas!.height = Math.round(H * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);

    const base = gap * 0.68;
    const spread = Math.max(W, H) * 0.85 + 90;
    buckets = Array.from({ length: BUCKETS }, (_, i) => ({
      color: colorAt(i / (BUCKETS - 1)),
      items: [] as Particle[],
    }));
    particles = points.map(([x, y]) => {
      const bucket = Math.min(BUCKETS - 1, Math.round((x / W) * (BUCKETS - 1)));
      const angle = Math.random() * Math.PI * 2;
      const dist = reduceMotion ? 12 + Math.random() * spread * 0.4 : 26 + Math.random() * spread;
      const p: Particle = {
        tx: x,
        ty: y,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        vx: 0,
        vy: 0,
        r: base * (0.72 + Math.random() * 0.55),
        phase: Math.random() * Math.PI * 2,
        speed: 0.35 + Math.random() * 0.65,
        kicked: -1,
      };
      buckets[bucket]!.items.push(p);
      return p;
    });

    // Keep the magnetic field tight around the pointer: a small radius and a
    // soft falloff make the letters ripple gently instead of blowing apart.
    radius = Math.max(20, Math.min(40, fontSize * 0.36));
    return true;
  }

  function draw(): void {
    ctx!.clearRect(0, 0, W, H);
    ctx!.globalAlpha = Math.max(0, Math.min(1, appear)) * 0.95;
    for (const bucket of buckets) {
      if (!bucket.items.length) continue;
      ctx!.fillStyle = bucket.color;
      ctx!.beginPath();
      for (const p of bucket.items) {
        ctx!.moveTo(p.x + p.r, p.y);
        ctx!.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      }
      ctx!.fill();
    }
  }

  function step(now: number): void {
    if (!running) return;
    rafId = requestAnimationFrame(step);
    if (!startTime) startTime = now;
    const t = (now - startTime) / 1000;
    appear = Math.min(1, appear + 0.045);

    // Periodic left-to-right wave that loosens the letters and lets them settle.
    // Skipped for calm motion (prefers-reduced-motion), but pointer repulsion stays.
    if (!reduceMotion && t > nextWave) {
      nextWave = t + 5;
      waveStart = t;
      waveToken++;
    }

    const r2 = radius * radius;
    for (const p of particles) {
      if (waveStart >= 0 && p.kicked !== waveToken && t >= waveStart + (p.tx / W) * 0.9) {
        p.vx += (Math.random() - 0.5) * 4.4;
        p.vy += (Math.random() - 0.5) * 4.4 - 1.6;
        p.kicked = waveToken;
      }

      const amp = reduceMotion ? 0.8 : 1.3;
      const tx = p.tx + Math.sin(t * p.speed + p.phase) * amp;
      const ty = p.ty + Math.cos(t * p.speed * 0.9 + p.phase) * amp;
      p.vx += (tx - p.x) * 0.055;
      p.vy += (ty - p.y) * 0.055;

      if (pointer.active) {
        const dx = p.x - pointer.x;
        const dy = p.y - pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < r2) {
          const d = Math.sqrt(d2) || 0.001;
          const pull = 1 - d / radius;
          const f = pull * pull * 6;
          p.vx += (dx / d) * f;
          p.vy += (dy / d) * f;
        }
      }

      p.vx *= 0.86;
      p.vy *= 0.86;
      p.x += p.vx;
      p.y += p.vy;

      const pad = 40;
      if (p.x < -pad) {
        p.x = -pad;
        p.vx = Math.abs(p.vx) * 0.4;
      } else if (p.x > W + pad) {
        p.x = W + pad;
        p.vx = -Math.abs(p.vx) * 0.4;
      }
      if (p.y < -pad) {
        p.y = -pad;
        p.vy = Math.abs(p.vy) * 0.4;
      } else if (p.y > H + pad) {
        p.y = H + pad;
        p.vy = -Math.abs(p.vy) * 0.4;
      }
    }

    draw();
  }

  function start(): void {
    if (running || !visible || document.hidden || disposed) return;
    running = true;
    rafId = requestAnimationFrame(step);
  }

  function stop(): void {
    running = false;
    cancelAnimationFrame(rafId);
  }

  function setup(): void {
    stop();
    startTime = 0;
    appear = 0;
    nextWave = 3.2;
    waveStart = -1;
    if (!build()) {
      title!.classList.remove("is-particle");
      return;
    }
    title!.classList.add("is-particle");
    start();
  }

  function trackPointer(event: PointerEvent): void {
    const r = canvas!.getBoundingClientRect();
    pointer.x = event.clientX - r.left;
    pointer.y = event.clientY - r.top;
    pointer.active = true;
  }
  const onPointerLeave = () => {
    pointer.active = false;
  };
  title.addEventListener("pointermove", trackPointer);
  title.addEventListener("pointerdown", trackPointer);
  title.addEventListener("pointerleave", onPointerLeave);
  title.addEventListener("pointercancel", onPointerLeave);

  let resizeObserver: ResizeObserver | undefined;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (
          Math.round(title.getBoundingClientRect().width) !== W ||
          Math.round(title.getBoundingClientRect().height) !== H
        ) {
          setup();
        }
      }, 150);
    });
    resizeObserver.observe(title);
  }

  let intersectionObserver: IntersectionObserver | undefined;
  if (typeof IntersectionObserver !== "undefined") {
    intersectionObserver = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? false;
        if (visible) start();
        else stop();
      },
      { threshold: 0 },
    );
    intersectionObserver.observe(title);
  }

  const onVisibilityChange = () => {
    if (document.hidden) stop();
    else start();
  };
  document.addEventListener("visibilitychange", onVisibilityChange);

  // Wait for the display font so the sampled letters match the layout.
  const ready = document.fonts?.load
    ? document.fonts.load("700 72px Jost").catch(() => {})
    : Promise.resolve();
  Promise.resolve(ready)
    .then(() => document.fonts?.ready)
    .catch(() => {})
    .then(() => {
      if (!disposed) setup();
    });

  return () => {
    disposed = true;
    stop();
    clearTimeout(resizeTimer);
    resizeObserver?.disconnect();
    intersectionObserver?.disconnect();
    title.removeEventListener("pointermove", trackPointer);
    title.removeEventListener("pointerdown", trackPointer);
    title.removeEventListener("pointerleave", onPointerLeave);
    title.removeEventListener("pointercancel", onPointerLeave);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
