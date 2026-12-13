"use client";

import { motion } from "motion/react";
import { useI18n } from "@/lib/i18n/i18n";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";
import { Reveal } from "@/components/reveal";
import { WorkspaceDashboard } from "./workspace-dashboard";
import { FloatingStatusTile } from "./floating-status-tile";
import { IsometricCube } from "./isometric-cube";

/**
 * Product demonstration section — the real WorkspaceDashboard preview (built
 * from production ProjectCard components) with its floating accents. The
 * header enters with Motion; the dashboard keeps the existing slice Reveal.
 */
export function WorkspacePreviewSection() {
  const { t } = useI18n();
  const reduceMotion = usePrefersReducedMotion();

  return (
    <section
      aria-labelledby="workspace-preview-heading"
      className="relative py-[84px]"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto mb-11 max-w-[560px] text-center"
        >
          <p className="mb-4 inline-block rounded-full border border-violet/30 bg-violet/10 px-[12px] py-[7px] font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-violet">
            {t("dashboard.workspacePreview")}
          </p>
          <h2
            id="workspace-preview-heading"
            className="text-balance text-[32px] font-bold leading-tight text-ink sm:text-[38px]"
          >
            {t("landing.heroTitle")}
          </h2>
        </motion.div>

        <Reveal
          variant="slice"
          className="relative mx-auto w-full max-w-[988px] px-2 sm:px-4"
        >
          <WorkspaceDashboard className="w-full" scale="desktop" />
          <FloatingStatusTile className="top-[-30px] right-[10px] hidden sm:block" />
          <IsometricCube className="bottom-[-6px] left-[6px] hidden sm:block" />
        </Reveal>
      </div>
    </section>
  );
}
