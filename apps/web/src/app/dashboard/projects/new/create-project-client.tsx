"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, ButtonLink, Chip } from "@ideaven/ui";
import { projectApi, templateApi, type TemplateBrief } from "@/lib/api";
import { ApiError } from "@/types/auth";
import type { ProjectType } from "@/types/project";
import { PROJECT_TYPES, isFlagshipType, projectTypeLabel } from "@/lib/project-meta";
import { is3DEnabled } from "@/lib/feature-flags";
import { CreationPreview } from "@/components/visuals/creation-preview";
import {
  IconAppWindow,
  IconArrowRight,
  IconBlocks,
  IconChevronLeft,
  IconCube3D,
  IconGamepad,
  IconSparkle,
} from "@/components/visuals/icons";

/**
 * TASK 59 — the Creation Hub: ONE canonical entry flow for the three real
 * creation environments (Application / 2D Game / 3D Game). Choosing an
 * environment sets the CANONICAL project type; creation posts that exact
 * type to the API and routes into the existing builder for it. The 3D
 * status is honest (foundation available) without being apologetic.
 */

type CreationMethod = "blank" | "template";

interface EnvironmentCard {
  type: ProjectType;
  label: string;
  envLabel: string;
  title: string;
  description: string;
  chips: string[];
  action: string;
  icon: React.ReactNode;
  preview: React.ReactNode;
  accentColor: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  chipBg: string;
  disabled?: boolean;
  badge?: string;
  chipBorder: string;
  chipText: string;
}

const ENVIRONMENTS: EnvironmentCard[] = [
  {
    type: "app",
    label: "CREATION ENVIRONMENT",
    envLabel: "App Builder",
    title: "Application",
    description:
      "Build interactive apps and tools with visual components, logic, blocks, and code.",
    chips: ["UI Components", "Blocks", "Code", "Navigation", "Device Preview"],
    action: "Start App",
    icon: <IconAppWindow size={24} />,
    preview: <CreationPreview type="app" className="h-28 w-full" />,
    accentColor: "violet",
    accentBg: "bg-violet-deep/20",
    accentBorder: "border-violet/40",
    accentText: "text-violet",
    chipBg: "bg-violet/10",
    chipBorder: "border-violet/30",
    chipText: "text-violet",
  },
  {
    type: "game",
    label: "2D GAME ENGINE · AVAILABLE",
    envLabel: "2D Game Engine",
    title: "2D Game",
    description:
      "Build playable 2D games with sprites, scenes, physics, animation, effects, and visual logic.",
    chips: ["Scenes", "Sprites", "Physics", "Animation", "Blocks"],
    action: "Start 2D Game",
    icon: <IconGamepad size={24} />,
    preview: <CreationPreview type="game" className="h-28 w-full" />,
    accentColor: "amber",
    accentBg: "bg-amber/20",
    accentBorder: "border-amber/40",
    accentText: "text-amber",
    chipBg: "bg-amber/10",
    chipBorder: "border-amber/30",
    chipText: "text-amber",
  },
  {
    type: "3d",
    label: "3D ENGINE · FOUNDATION AVAILABLE",
    envLabel: "3D Game Engine",
    title: "3D Game",
    description:
      "Build 3D scenes and playable experiences with real 3D objects, cameras, lighting, physics, transforms, and character control.",
    chips: ["3D Scene", "Cube / Sphere / Plane", "Camera", "Lighting", "Physics", "Controller"],
    action: "Start 3D Game",
    icon: <IconCube3D size={24} />,
    preview: <CreationPreview type="3d" className="h-28 w-full" />,
    accentColor: "sky",
    accentBg: "bg-sky/20",
    accentBorder: "border-sky/40",
    accentText: "text-sky",
    chipBg: "bg-sky/10",
    chipBorder: "border-sky/30",
    chipText: "text-sky",
  },
];

const COMING_SOON_3D_DESCRIPTION =
  "3D creation is in development and will be available in a future release. App and 2D are the launch environments.";

/** Applies the 3D availability gate to the static environment cards. */
function gateEnvironments(enabled3D: boolean): EnvironmentCard[] {
  if (enabled3D) return ENVIRONMENTS;
  return ENVIRONMENTS.map((env) =>
    env.type === "3d"
      ? {
          ...env,
          action: "Coming Soon",
          description: COMING_SOON_3D_DESCRIPTION,
          disabled: true,
          badge: "Coming Soon",
        }
      : env,
  );
}

export function CreateProjectClient() {
  const router = useRouter();
  const params = useSearchParams();
  /** `creatingRef` guards double activation (click + Enter) at the source. */
  const creatingRef = useRef(false);
  const enabled3D = is3DEnabled();
  const environments = gateEnvironments(enabled3D);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [projectType, setProjectType] = useState<ProjectType | null>(null);
  const [method, setMethod] = useState<"blank" | "template" | null>(null);
  const [templates, setTemplates] = useState<TemplateBrief[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateBrief | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // TASK 65 §8/§32: "Start 2D Game" etc. from the landing page deep-link
  // here with ?type=… — the SAME hub, with the environment preselected so
  // the canonical flow starts at the method step. Unknown types are ignored.
  const preselected = params.get("type");
  useEffect(() => {
    if (!preselected) return;
    if (!PROJECT_TYPES.includes(preselected as ProjectType)) return;
    if (preselected === "3d" && !enabled3D) return;
    setProjectType(preselected as ProjectType);
    setStep(2);
    // Consume the param so a manual "Change environment" stays respected.
    router.replace("/dashboard/projects/new", { scroll: false });
  }, [preselected, router, enabled3D]);

  const environment = environments.find((e) => e.type === projectType);

  const create = async () => {
    if (!projectType || creatingRef.current) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFieldError("Enter a project name.");
      return;
    }
    creatingRef.current = true;
    setError(null);
    setFieldError(null);
    setCreating(true);
    try {
      const { project } = await projectApi.create({
        type: projectType,
        name: trimmedName,
        description: description.trim() || undefined,
        template: selectedTemplate?.id,
      });
      router.push(`/builder/${project.id}`);
    } catch (err) {
      creatingRef.current = false;
      setCreating(false);
      console.error("Create project failed", err);
      if (err instanceof ApiError) {
        const fieldMessage = err.fieldError("name") ?? err.fieldError("type");
        if (fieldMessage) {
          setFieldError(fieldMessage);
        } else {
          // Keep the API's message and machine code visible so a failure can
          // be diagnosed (for example FORBIDDEN or FEATURE_UNAVAILABLE).
          const code = err.code && err.code !== "VALIDATION_ERROR" ? ` (${err.code})` : "";
          setError(`${err.message}${code}`);
        }
      } else {
        const detail = err instanceof Error && err.message ? ` Details: ${err.message}` : "";
        setError(`Could not create the project. Check your connection and try again.${detail}`);
      }
    }
  };

  const chooseEnvironment = (type: ProjectType) => {
    if (type === "3d" && !enabled3D) return;
    setProjectType(type);
    setMethod(null);
    setSelectedTemplate(null);
    setStep(2);
  };

  return (
    <div className="relative mx-auto w-full max-w-5xl px-4 pt-10 pb-24 sm:px-6 lg:pt-14">
      <div className="relative">
        <Link
          href="/dashboard/projects"
          className="inline-flex items-center gap-1.5 text-[13px] text-mist transition-colors hover:text-ink focus-ring-violet"
        >
          <IconChevronLeft size={14} />
          All projects
        </Link>

        {step === 1 ? (
          <section aria-labelledby="create-hub" className="mt-8">
            <Chip tone="violet">Create Project</Chip>
            <h1 id="create-hub" className="mt-5 text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
              Choose your creation environment
            </h1>
            <p className="mt-3 max-w-2xl text-pretty text-lg leading-8 text-fog">
              Three real engines, one workflow. Each opens its own builder — the
              project you create keeps that environment.
            </p>

            <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-3">
              {environments.map((env) => (
                <EnvironmentCardView
                  key={env.type}
                  env={env}
                  onStart={() => chooseEnvironment(env.type)}
                  disabled={env.disabled}
                />
              ))}
            </div>

            <div className="mt-8">
              <p className="font-mono text-[10px] tracking-[0.14em] text-mist uppercase">More kinds</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {PROJECT_TYPES.filter((t) => !isFlagshipType(t) && t !== "3d").map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => chooseEnvironment(t)}
                    className="rounded-full border border-line bg-card px-3 py-1.5 text-[12.5px] text-fog transition-colors hover:border-violet/50 hover:text-ink focus-ring-violet"
                  >
                    {projectTypeLabel(t)}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-10 text-[13px] text-mist">
              Not sure yet? Browse <ButtonLink variant="ghost" size="sm" href="/dashboard/templates" className="px-1">templates</ButtonLink> for inspiration.
            </p>
          </section>
        ) : null}

        {step === 2 ? (
          <section aria-labelledby="create-how" className="mt-8">
            <Chip tone="violet">New {projectType ? projectTypeLabel(projectType) : "Project"}</Chip>
            <h1 id="create-how" className="mt-5 text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
              How do you want to start?
            </h1>
            <p className="mt-3 max-w-xl text-pretty text-lg leading-8 text-fog">
              Choose a starting point for your {projectType ? projectTypeLabel(projectType).toLowerCase() : "project"}.
            </p>

            <div className="mt-10 flex flex-col gap-3">
              <MethodCard
                title="Blank project"
                description="One empty screen and full freedom. The fastest way to start building."
                icon={<IconBlocks size={22} />}
                enabled
                selected={method === "blank"}
                onSelect={() => {
                  setMethod("blank");
                  setStep(3);
                }}
              />
              <MethodCard
                title="Start from a template"
                description="Ready-made projects built on the real model — layout, navigation, and logic you can remix."
                icon={<IconSparkle size={22} />}
                enabled
                selected={method === "template"}
                onSelect={() => {
                  setMethod("template");
                  templateApi.list().then(setTemplates);
                }}
              />
              {method === "template" ? (
                <div className="mt-2 rounded-2xl border border-line bg-card p-4">
                  <p className="font-mono text-[10px] tracking-[0.14em] text-mist uppercase">
                    Built-in templates
                  </p>
                  {templates.length === 0 ? (
                    <p className="mt-3 text-[13px] text-fog">Loading templates…</p>
                  ) : templates.filter((t) => t.type === projectType).length === 0 ? (
                    <p className="mt-3 text-[13px] text-fog">
                      No {projectType ? projectTypeLabel(projectType).toLowerCase() : ""} templates yet —
                      start blank and it works the same.
                    </p>
                  ) : (
                    <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {templates
                        .filter((t) => t.type === projectType)
                        .map((t) => (
                          <li key={t.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTemplate(t);
                                setName(t.name);
                                setStep(3);
                              }}
                              className={`h-full w-full rounded-xl border p-3 text-left transition-colors focus-ring-violet ${
                                selectedTemplate?.id === t.id
                                  ? "border-violet bg-violet/10"
                                  : "border-line bg-panel hover:border-violet/50"
                              }`}
                            >
                              <span className="text-[13px] font-semibold text-ink">{t.name}</span>
                              <span className="mt-1 block text-[12px] leading-5 text-fog">
                                {t.description}
                              </span>
                              <span className="mt-2 block text-[11px] text-mist">
                                {t.screens} {t.screens === 1 ? "screen" : "screens"}
                              </span>
                            </button>
                          </li>
                        ))}
</ul>
                  )}
                </div>
              ) : null}
            </div>
              <button
              type="button"
              onClick={() => setStep(1)}
              className="mt-8 inline-flex items-center gap-1.5 text-[13px] text-mist transition-colors hover:text-ink focus-ring-violet"
            >
              <IconChevronLeft size={14} />
              Change environment
            </button>
          </section>
        ) : null}

        {step === 3 ? (
          <section aria-labelledby="create-details" className="mt-8">
            <Chip tone="violet">New {projectType ? projectTypeLabel(projectType) : "Project"}</Chip>
            <h1 id="create-details" className="mt-5 text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
              Name it.
            </h1>
            <p className="mt-3 max-w-xl text-pretty text-lg leading-8 text-fog">
              You can rename it at any time — nothing here is permanent.
            </p>

            <form
              className="mt-10 flex max-w-xl flex-col gap-5"
              onSubmit={(event) => {
                event.preventDefault();
                void create();
              }}
            >
              <div className="flex flex-col gap-1.5">
                <label htmlFor="project-name" className="text-sm font-medium text-ink">
                  Project name
                </label>
                <input
                  id="project-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={80}
                  autoFocus
                  placeholder={projectType === "3d" ? "e.g. Cube Runner" : projectType === "game" ? "e.g. Sky Jumper" : "e.g. Habit Tracker"}
                  aria-invalid={Boolean(fieldError) || undefined}
                  aria-describedby={fieldError ? "project-name-error" : undefined}
                  className="h-11 w-full rounded-lg border border-line bg-panel px-3.5 text-[15px] text-ink transition-colors placeholder:text-mist focus-ring-violet"
                />
                {fieldError ? (
                  <p id="project-name-error" role="alert" className="text-[13px] text-rose">
                    {fieldError}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="project-description" className="text-sm font-medium text-ink">
                  Description <span className="font-normal text-mist">(optional)</span>
                </label>
                <textarea
                  id="project-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={280}
                  rows={3}
                  placeholder="A sentence about what this project will do."
                  className="w-full rounded-lg border border-line bg-panel px-3.5 py-2.5 text-[15px] text-ink transition-colors placeholder:text-mist focus-ring-violet"
                />
              </div>

              {error ? (
                <p role="alert" className="text-[13px] text-rose">
                  {error}
                </p>
              ) : null}

<div className="flex items-center gap-3">
                <Button type="submit" size="lg" disabled={creating || name.trim() === ""}>
                  {creating
                    ? `Creating ${environment ? environment.title.toLowerCase() : "project"}…`
                    : "Create project"}
                </Button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 text-[13px] text-mist transition-colors hover:text-ink focus-ring-violet disabled:opacity-60"
                >
                  <IconChevronLeft size={14} />
                  Back
                </button>
              </div>
            </form>
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** One creation-environment card: icon, honest env label, capability chips,
 * a preview derived from the real system, and the Start action. */
function EnvironmentCardView({ env, onStart, disabled }: { env: EnvironmentCard; onStart: () => void; disabled?: boolean }) {
  const hoverBg = env.accentBg.replace("/20", "/30");

  return (
    <article
      aria-label={`${env.title} creation environment`}
      className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5 transition-colors hover:border-violet/40"
    >
      <div className="flex items-center justify-between">
        <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${env.accentBg} ${env.accentText}`}>
          {env.icon}
        </span>
        <span className="flex items-center gap-2">
          {env.badge ? (
            <span className="rounded-md border border-sky/40 bg-sky/10 px-2 py-0.5 font-mono text-[9px] tracking-[0.16em] text-sky uppercase">
              {env.badge}
            </span>
          ) : null}
          <span className="font-mono text-[9px] tracking-[0.16em] text-mist uppercase">{env.label}</span>
        </span>
      </div>

      {env.preview}

      <div>
        <h2 className="text-xl font-semibold tracking-tight">{env.title}</h2>
        <p className="mt-1.5 text-[13.5px] leading-6 text-fog">{env.description}</p>
      </div>

      <ul className="flex flex-wrap gap-1.5" aria-label={`${env.title} capabilities`}>
        {env.chips.map((chip) => (
          <li
            key={chip}
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${env.chipBorder} ${env.chipBg} ${env.chipText}`}
          >
            {chip}
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={onStart}
        disabled={disabled}
        className={`mt-auto inline-flex items-center justify-center gap-1.5 rounded-lg border px-4 py-2.5 text-[13.5px] font-medium transition-colors focus-ring-violet ${
          disabled
            ? "cursor-not-allowed border-line bg-card text-mist opacity-60"
            : `${env.accentBorder} ${env.accentBg} ${env.accentText} hover:text-ink hover:${hoverBg}`
        }`}
      >
        {env.action}
        {!disabled ? <IconArrowRight size={15} /> : null}
      </button>
    </article>
  );
}

/** Selectable creation-method row for step 2. */
function MethodCard({
  title,
  description,
  icon,
  badge,
  enabled,
  selected,
  onSelect,
}: {
  title: string;
  description: string;
  icon: React.ReactNode;
  badge?: string;
  enabled: boolean;
  selected?: boolean;
  onSelect: () => void;
}) {
  const interactive = enabled ? "hover:border-violet/50 hover:bg-surface" : "opacity-60";

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={!enabled}
      aria-pressed={selected}
      className={`flex items-center gap-4 rounded-2xl border border-line bg-card p-5 text-left transition-colors focus-ring-violet ${interactive}`}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-fog">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] font-semibold tracking-tight">{title}</span>
          {badge ? (
            <span className="rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-mist">
              {badge}
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block text-[13px] leading-5 text-fog">{description}</span>
      </span>
    </button>
  );
}
