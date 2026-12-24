// Kodular-style motion polish for the IDEAVEN landing page:
// scroll reveals, gentle pointer tilt on the illustrations and slow drifting
// hero blobs. Everything is opt-in from JS, pauses off-screen, and is skipped
// when the visitor prefers reduced motion. All classes are scoped under
// `.ideaven-landing` in landing-motion.css.

const REVEAL_SELECTORS: { selector: string; step: number }[] = [
  { selector: "#getstarted .container > div > div", step: 90 },
  { selector: "#aboutcreator .text-center.mb-16", step: 0 },
  { selector: "#aboutcreator .space-y-20 > div", step: 60 },
  { selector: "#flow > .container > .text-center", step: 0 },
  { selector: "#ecosystem .text-center.mb-16, #audience .text-center.mb-12", step: 0 },
  { selector: "#ecosystem .grid > div", step: 55 },
  { selector: "#ecosystem .landing-chart-card", step: 0 },
  { selector: "#audience .grid > div", step: 45 },
  { selector: "#audience > .container > div:last-child", step: 0 },
];

export function initLandingMotion(root: HTMLElement): () => void {
  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const cleanups: (() => void)[] = [];
  let revealed = false;

  // ---- Scroll reveals -----------------------------------------------------
  const setupReveal = () => {
    if (revealed || reduceQuery.matches || typeof IntersectionObserver === "undefined") return;
    revealed = true;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).classList.add("is-in");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    cleanups.push(() => observer.disconnect());

    const seen = new Set<HTMLElement>();
    for (const group of REVEAL_SELECTORS) {
      let index = 0;
      root.querySelectorAll<HTMLElement>(group.selector).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        el.classList.add("landing-reveal");
        if (group.step) el.style.setProperty("--landing-delay", `${Math.min(index * group.step, 360)}ms`);
        index += 1;
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.92 && rect.bottom > 0) {
          // Already in the first viewport: let the initial style apply first so
          // the reveal still plays, but never wait for a scroll event.
          requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("is-in")));
        } else {
          observer.observe(el);
        }
      });
    }
  };

  // ---- Pointer tilt on the illustrations ---------------------------------
  const setupTilt = () => {
    if (reduceQuery.matches) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    const wrappers = new Set<HTMLElement>();
    root
      .querySelectorAll<HTMLElement>("#aboutcreator .space-y-20 img, #getstarted img")
      .forEach((img) => {
        const parent = img.parentElement;
        if (parent) wrappers.add(parent);
      });

    wrappers.forEach((wrapper) => {
      wrapper.setAttribute("data-landing-tilt", "");
      const onMove = (event: PointerEvent) => {
        const rect = wrapper.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;
        wrapper.style.setProperty("--tilt-x", `${(-y * 5).toFixed(2)}deg`);
        wrapper.style.setProperty("--tilt-y", `${(x * 6).toFixed(2)}deg`);
        wrapper.classList.add("is-tilting");
      };
      const onLeave = () => {
        wrapper.classList.remove("is-tilting");
        wrapper.style.removeProperty("--tilt-x");
        wrapper.style.removeProperty("--tilt-y");
      };
      wrapper.addEventListener("pointermove", onMove);
      wrapper.addEventListener("pointerleave", onLeave);
      wrapper.addEventListener("pointercancel", onLeave);
      cleanups.push(() => {
        wrapper.removeEventListener("pointermove", onMove);
        wrapper.removeEventListener("pointerleave", onLeave);
        wrapper.removeEventListener("pointercancel", onLeave);
        wrapper.classList.remove("is-tilting");
        wrapper.removeAttribute("data-landing-tilt");
        wrapper.style.removeProperty("--tilt-x");
        wrapper.style.removeProperty("--tilt-y");
      });
    });
  };

  // ---- Slow drifting hero blobs ------------------------------------------
  const setupBlobs = () => {
    if (reduceQuery.matches) return;
    root
      .querySelectorAll<HTMLElement>("section .absolute.-top-20.-right-20 > div")
      .forEach((blob, index) => {
        blob.classList.add("landing-blob");
        blob.style.setProperty("--blob-delay", `${index * -2.4}s`);
        cleanups.push(() => {
          blob.classList.remove("landing-blob");
          blob.style.removeProperty("--blob-delay");
        });
      });
  };

  // ---- Reduced motion: pause SMIL animations in the hero SVG wave --------
  const syncSvgMotion = () => {
    root.querySelectorAll<SVGSVGElement>("svg").forEach((svg) => {
      if (typeof svg.pauseAnimations !== "function") return;
      if (reduceQuery.matches) svg.pauseAnimations();
      else svg.unpauseAnimations();
    });
  };

  const setupAll = () => {
    setupReveal();
    setupTilt();
    setupBlobs();
    syncSvgMotion();
  };
  setupAll();

  const onReduceChange = () => {
    syncSvgMotion();
    if (!reduceQuery.matches) {
      setupReveal();
      setupTilt();
      setupBlobs();
    }
  };
  reduceQuery.addEventListener?.("change", onReduceChange);

  return () => {
    reduceQuery.removeEventListener?.("change", onReduceChange);
    cleanups.forEach((fn) => fn());
  };
}
