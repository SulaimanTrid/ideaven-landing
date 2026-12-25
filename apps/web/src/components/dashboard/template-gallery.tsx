"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { projectApi, templateApi, type TemplateBrief } from "@/lib/api";
import { ApiError } from "@/types/auth";
import type { ProjectType } from "@/types/project";
import { projectTypeLabel } from "@/lib/project-meta";
import { useI18n } from "@/lib/i18n/i18n";

/**
 * The template gallery (roadmap 32): every card is a real, valid model the
 * API applies on creation — layout, navigation, and logic blocks included.
 * "Use template" creates the project and opens the builder immediately.
 */
export function TemplateGallery() {
  const router = useRouter();
  const { t } = useI18n();
  const [templates, setTemplates] = useState<TemplateBrief[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Guards double activation before the async request settles. */
  const busyRef = useRef(false);

  useEffect(() => {
    templateApi.list().then(setTemplates);
  }, []);

  const use = async (template: TemplateBrief) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(template.id);
    setError(null);
    try {
      const { project } = await projectApi.create({
        type: template.type as ProjectType,
        name: template.name,
        description: template.description,
        template: template.id,
      });
      router.push(`/builder/${project.id}`);
    } catch (err) {
      console.error("Create project from template failed", err);
      setError(err instanceof ApiError ? err.message : t("dash.errCreateTemplate"));
      busyRef.current = false;
      setBusyId(null);
    }
  };

  if (templates === null) {
    return <p className="text-sm text-fog">{t("template.loading")}</p>;
  }
  if (templates.length === 0) {
    return (
      <div className="rounded-2xl border border-line bg-card p-8 text-center">
        <p className="text-sm text-fog">{t("template.none")}</p>
      </div>
    );
  }

  return (
    <div>
      {error ? <p className="mb-4 text-sm text-rose">{error}</p> : null}
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {templates.map((template) => (
          <li
            key={template.id}
            className="flex h-full flex-col rounded-2xl border border-line bg-card p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-mist">
                {projectTypeLabel(template.type)}
              </span>
              <span className="text-[11px] text-mist">
                {template.screens} {template.screens === 1 ? t("template.screen") : t("template.screens")}
              </span>
            </div>
            <h2 className="mt-3 text-[15px] font-semibold text-ink">{template.name}</h2>
            <p className="mt-1 text-[13px] leading-5 text-fog">{template.description}</p>
            <button
              type="button"
              onClick={() => void use(template)}
              disabled={busyId !== null}
              className="mt-4 h-9 rounded-lg bg-violet-deep text-[12.5px] font-medium text-white transition-colors hover:bg-violet focus-ring-violet disabled:opacity-40"
            >
              {busyId === template.id ? t("template.creating") : t("template.use")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
