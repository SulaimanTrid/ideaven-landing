import type { Metadata } from "next";
import { engineIdentityLabel } from "@/lib/project-meta";
import Link from "next/link";
import { notFound } from "next/navigation";
import { publicApi, serverApiBaseUrl, type CommunityPost, type Publication } from "@/lib/api";
import { LiveApp } from "@/components/runtime/live-app";
import { RemixButton } from "@/components/community/remix-button";
import { ProjectDiscussions } from "@/components/community/project-discussions";

/**
 * The public page of a published project (roadmap 19). Server-rendered from
 * the stored snapshot: editing the project never changes this page until the
 * owner republishes. Unpublishing kills it immediately. TASK 07 connects it
 * to the community: real discussions attached to this project.
 */

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
}

async function load(slug: string): Promise<{ publication: Publication | null; unavailable: boolean }> {
  try {
    return { publication: await publicApi.project(slug), unavailable: false };
  } catch (error) {
    if ((error as { status?: number }).status === 404) return { publication: null, unavailable: false };
    return { publication: null, unavailable: true };
  }
}

async function loadDiscussions(slug: string): Promise<CommunityPost[]> {
  try {
    const response = await fetch(
      `${serverApiBaseUrl()}/api/community/feed?projectSlug=${encodeURIComponent(slug)}&limit=10`,
      { cache: "no-store" },
    );
    if (!response.ok) return [];
    const data = (await response.json()) as { posts: CommunityPost[] };
    return data.posts ?? [];
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { publication } = await load(slug);
  if (!publication) return { title: "Not published" };
  // TASK 65 §31/§42: public-safe fields only (name, type, description).
  const description =
    publication.description || `An interactive ${engineIdentityLabel(publication.type)} built with Ideaven.`;
return {
title: `${publication.name} | IDEAVEN`,
description,
openGraph: {
title: `${publication.name} | IDEAVEN`,
description,
type: "website",
},
};
}

export default async function PublishedProjectPage({ params }: PageProps) {
  const { slug } = await params;
  const { publication, unavailable } = await load(slug);
  if (unavailable) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-4 text-center">
        <p className="font-mono text-[11px] tracking-[0.16em] text-mist uppercase">Published project</p>
        <h1 className="mt-2 text-2xl font-semibold text-ink">This project could not be loaded.</h1>
        <p className="mt-2 text-sm leading-6 text-fog">
          The Ideaven service may be unavailable right now. Try again in a moment.
        </p>
        <Link href="/explore" className="mt-6 rounded-full bg-violet px-4 py-2 text-sm text-white">
          Explore projects
        </Link>
      </main>
    );
  }
  if (!publication) notFound();
  const discussions = await loadDiscussions(slug);

  const published = new Date(publication.publishedAt).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-12 pb-10">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-semibold text-ink">{publication.name}</h1>
          {publication.description ? (
            <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-fog">{publication.description}</p>
          ) : null}
          <p className="mt-2 text-[12px] text-mist">
            <span className="rounded-full border border-violet/40 bg-violet/10 px-2.5 py-1 text-[11.5px] font-medium text-violet">
              Built with Ideaven
            </span>{" "}
            ·{" "}
            {/* TASK 65 §14: the same engine identity vocabulary as the
                builder (APP / 2D GAME / 3D GAME). */}
            <span
              data-engine-badge={publication.type}
              className="rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-fog"
            >
              {engineIdentityLabel(publication.type)}
            </span>{" "}
            · by{" "}
            <Link
              href={`/creators/${publication.author}`}
              className="text-violet transition-colors hover:text-ink"
            >
              {publication.authorName || publication.author}
            </Link>{" "}
            · Published {published}
          </p>
        </div>

        <div className="mb-8 flex justify-center">
          <RemixButton slug={publication.slug} />
        </div>

        <LiveApp model={publication.model} projectId={publication.projectId} />

        <ProjectDiscussions slug={publication.slug} discussions={discussions} />
      </main>

      <footer className="border-t border-line bg-panel py-6 text-center text-[12px] text-mist">
        This is a live snapshot of an Ideaven project.{" "}
        <Link href="/" className="text-violet transition-colors hover:text-ink">
          Build your own
        </Link>
      </footer>
    </div>
  );
}
