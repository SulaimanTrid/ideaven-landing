"use client";

import { useI18n } from "@/lib/i18n/i18n";
import { ProjectCard } from "@/components/dashboard/project-card";
import type { ProjectSummary } from "@/types/project";

/**
 * Landing workspace preview built from the REAL production presentation
 * components (ProjectCard + CreationPreview) — not a fabricated mockup.
 *
 * The project data is a strictly isolated demo adapter: clearly labelled as
 * demonstration, never fetched from or written to the real API. The cards
 * render through the same ProjectCard the signed-in dashboard uses, so the
 * preview is a genuine representation of IDEAVEN.
 */

const DEMO_PROJECTS: ProjectSummary[] = [
  {
    id: "demo-habit-streak",
    name: "Habit Streak",
    slug: "habit-streak",
    description: "Daily habit tracker with streak visualization.",
    type: "app",
    status: "draft",
    visibility: "private",
    thumbnail: "",
    modelVersion: 1,
    createdAt: "2026-11-13T10:00:00.000Z",
    updatedAt: "2026-11-26T09:00:00.000Z",
    lastOpenedAt: "2026-11-26T09:00:00.000Z",
  },
  {
    id: "demo-coin-run",
    name: "Coin Run",
    slug: "coin-run",
    description: "A fast platformer with collectibles and moving platforms.",
    type: "game",
    status: "published",
    visibility: "public",
    thumbnail: "",
    modelVersion: 1,
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-27T08:00:00.000Z",
    lastOpenedAt: "2026-11-27T08:00:00.000Z",
  },
  {
    id: "demo-orbit-puzzle",
    name: "Orbit Puzzle",
    slug: "orbit-puzzle",
    description: "Slide planets onto matching orbits across calm 3D puzzles.",
    type: "3d",
    status: "draft",
    visibility: "private",
    thumbnail: "",
    modelVersion: 1,
    createdAt: "2026-10-28T10:00:00.000Z",
    updatedAt: "2026-11-24T09:00:00.000Z",
    lastOpenedAt: "2026-11-24T09:00:00.000Z",
  },
];

export function WorkspaceDashboard({
  className,
  scale = "desktop",
}: {
  className?: string;
  name?: string;
  /** "desktop" or "mobile" — controls the shell chrome scale. */
  scale?: "desktop" | "mobile";
}) {
  const { t } = useI18n();
  const isMobile = scale === "mobile";

  const shellH = isMobile ? "h-[231px]" : "h-auto";
  const shellMaxW = isMobile ? "max-w-[350px]" : "max-w-[988px]";
  const shellRadius = isMobile ? "rounded-[14px]" : "rounded-[18px]";
  const shellP = isMobile ? "p-[10px]" : "p-[14px]";

  const chromeMB = isMobile ? "mb-[5px]" : "mb-[12px]";
  const urlText = isMobile ? "text-[5px]" : "text-[10px]";

  return (
    <div
      className={`relative w-full ${shellMaxW} ${shellH} ${shellRadius} border border-line bg-panel ${shellP} ${className ?? ""}`}
      aria-label={t("dashboard.workspacePreview")}
    >
      {/* Browser chrome */}
      <div className={`flex items-center gap-1.5 ${chromeMB}`}>
        <span className={`${isMobile ? "h-[5px] w-[5px]" : "h-[8px] w-[8px]"} rounded-full bg-rose`} aria-hidden="true" />
        <span className={`${isMobile ? "h-[5px] w-[5px]" : "h-[8px] w-[8px]"} rounded-full bg-amber`} aria-hidden="true" />
        <span className={`${isMobile ? "h-[5px] w-[5px]" : "h-[8px] w-[8px]"} rounded-full bg-mint`} aria-hidden="true" />
        <span className={`flex-1 ${isMobile ? "pl-0" : "pl-4"} ${urlText} font-medium text-mist`} aria-hidden="true">
          ideaven.studio / workspace
        </span>
        <span className="rounded-full border border-violet/30 bg-violet/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-violet">
          Demo
        </span>
      </div>

      {/* Dashboard heading — centered within the showcase frame */}
      <div className="mb-3 flex flex-col items-center text-center">
        <p className={`${isMobile ? "text-[10px]" : "text-lg"} font-semibold tracking-tight text-ink`}>
          {t("dash.welcome")}
        </p>
        <p className={`${isMobile ? "text-[6px]" : "text-[13px]"} text-fog`}>
          {t("dash.welcomeSub")}
        </p>
      </div>

      {/* Real production ProjectCard grid with demo data */}
      <div className={isMobile ? "grid grid-cols-1 gap-2" : "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"}>
        {DEMO_PROJECTS.map((project) => (
          <ProjectCard key={project.id} project={project} />
        ))}
      </div>
    </div>
  );
}