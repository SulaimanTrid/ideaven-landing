"use client";

import { useRef } from "react";
import { motion } from "motion/react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useI18n } from "@/lib/i18n/i18n";
import { HeroIllustration } from "./hero-illustration";

gsap.registerPlugin(useGSAP, ScrollTrigger);

/**
 * Hero — editorial headline, CTA pair, trust notes, and the original IDEAVEN
 * illustration. GSAP owns the entrance timeline, the illustration layer
 * sequence, gentle float loops, and scroll parallax (all scoped to this
 * section and reverted on unmount). Motion owns CTA hover/tap feedback on
 * the buttons themselves — GSAP animates their wrapper, Motion the buttons,
 * so no element is transformed by both systems. With reduced motion or no
 * JS, every element simply renders in its final visible state.
 */
export function Hero() {
  const { t } = useI18n();
  const rootRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
      }

      const timeline = gsap.timeline({
        defaults: { ease: "power3.out" },
      });
      timeline
        .from("[data-hero-eyebrow]", { y: 16, opacity: 0, duration: 0.5 })
        .from(
          "[data-hero-title-line]",
          { y: 30, opacity: 0, duration: 0.7, stagger: 0.12 },
          "-=0.25",
        )
        .from("[data-hero-sub]", { y: 20, opacity: 0, duration: 0.6 }, "-=0.4")
        .from("[data-hero-cta-row]", { y: 18, opacity: 0, duration: 0.55 }, "-=0.35")
        .from("[data-hero-trust]", { opacity: 0, duration: 0.5 }, "-=0.25")
        .from(
          "[data-illustration-layer]",
          {
            y: 36,
            opacity: 0,
            scale: 0.97,
            transformOrigin: "50% 50%",
            duration: 0.85,
            stagger: 0.09,
          },
          "-=0.35",
        );

      // Ambient float on the inner groups (entrance animates the outer
      // layer groups, so the two never fight over the same transform).
      gsap.utils.toArray<SVGGElement>("[data-illustration-float]").forEach(
        (el, i) => {
          const name = el.getAttribute("data-illustration-float") ?? "";
          const range = name.startsWith("island") ? 10 : name === "orb" ? 7 : 6;
          gsap.to(el, {
            y: -range,
            duration: 2.2 + (i % 4) * 0.35,
            ease: "sine.inOut",
            yoyo: true,
            repeat: -1,
            delay: 0.5 + i * 0.12,
          });
        },
      );

      gsap.to("[data-illustration-float='orb']", {
        scale: 1.08,
        transformOrigin: "50% 50%",
        duration: 1.6,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
        delay: 1.4,
      });

      // Restrained scroll parallax on decorative layers only.
      gsap.to("[data-illustration-parallax='backdrop']", {
        yPercent: 9,
        ease: "none",
        scrollTrigger: {
          trigger: rootRef.current,
          start: "top top",
          end: "bottom top",
          scrub: true,
        },
      });
      gsap.utils.toArray<HTMLElement>("[data-hero-blob]").forEach((blob) => {
        const speed = Number(blob.dataset.heroBlob ?? 40);
        gsap.to(blob, {
          y: speed,
          ease: "none",
          scrollTrigger: {
            trigger: rootRef.current,
            start: "top top",
            end: "bottom top",
            scrub: true,
          },
        });
      });
    },
    { scope: rootRef },
  );

  return (
    <section
      ref={rootRef}
      aria-labelledby="hero-title"
      className="relative overflow-hidden pb-[72px] pt-[54px] font-geist text-center sm:pt-[68px]"
    >
      {/* Soft decorative shapes (parallax targets; purely atmospheric) */}
      <div
        aria-hidden="true"
        data-hero-blob="-56"
        className="pointer-events-none absolute -left-32 top-24 h-72 w-72 rounded-full bg-violet/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        data-hero-blob="72"
        className="pointer-events-none absolute -right-28 top-[420px] h-80 w-80 rounded-full bg-sky/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        data-hero-blob="-30"
        className="pointer-events-none absolute bottom-10 left-[16%] h-44 w-44 rounded-full bg-rose/10 blur-3xl"
      />

      <div className="relative mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <p
          data-hero-eyebrow
          className="mb-6 inline-flex items-center gap-2 rounded-full border border-violet/30 bg-violet/10 px-4 py-2 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-violet"
        >
          <span aria-hidden="true">&#10022;</span>
          {t("landing.heroEyebrow")}
        </p>

        <h1
          id="hero-title"
          className="mb-5 text-balance text-[42px] font-bold leading-[1.04] tracking-tight text-ink sm:text-[64px] lg:text-[76px]"
        >
          <span data-hero-title-line className="block">
            {t("landing.heroTitleLine1")}
          </span>
          <span data-hero-title-line className="block text-violet-deep">
            {t("landing.heroTitleLine2")}
          </span>
        </h1>

        <p
          data-hero-sub
          className="mx-auto mb-9 max-w-[640px] text-pretty text-[16px] leading-8 text-fog sm:text-[17px]"
        >
          {t("landing.heroDescription")}
        </p>

        <div
          data-hero-cta-row
          className="mb-5 flex flex-col items-center justify-center gap-3 sm:flex-row"
        >
          <motion.a
            href="#waitlist"
            whileHover={{ scale: 1.04, y: -2 }}
            whileTap={{ scale: 0.97 }}
            transition={{ type: "spring", stiffness: 380, damping: 22 }}
            className="flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-violet-deep px-8 text-[15px] font-semibold text-white shadow-[0_18px_38px_-12px] shadow-violet/50 transition-colors hover:bg-violet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet sm:w-auto sm:min-w-[208px]"
            aria-label={t("landing.navEarlyAccess")}
          >
            {t("landing.heroCtaPrimary")}
            <span aria-hidden="true">&rarr;</span>
          </motion.a>
          <motion.a
            href="#platform"
            whileHover={{ scale: 1.03, y: -2 }}
            whileTap={{ scale: 0.97 }}
            transition={{ type: "spring", stiffness: 380, damping: 22 }}
            className="flex h-[52px] w-full items-center justify-center rounded-full border border-line bg-panel/70 px-8 text-[15px] font-semibold text-ink backdrop-blur transition-colors hover:border-violet/40 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet sm:w-auto sm:min-w-[208px]"
            aria-label={t("landing.heroCtaSecondary")}
          >
            {t("landing.heroCtaSecondary")}
          </motion.a>
        </div>

        <p data-hero-trust className="text-[12px] leading-6 text-mist">
          <span className="text-mint" aria-hidden="true">
            &#10003;
          </span>{" "}
          {t("landing.heroTrust1")}
          <span className="mx-2 text-mist" aria-hidden="true">
            &middot;
          </span>
          {t("landing.heroTrust2")}
          <span className="mx-2 text-mist" aria-hidden="true">
            &middot;
          </span>
          {t("landing.heroTrust3")}
        </p>
      </div>

      <div className="relative mx-auto mt-12 w-full max-w-[1060px] px-2 sm:px-4">
        <HeroIllustration className="h-auto w-full" />
      </div>
    </section>
  );
}
