import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { serverApiBaseUrl, type CommunityPost, type CommunityReply } from "@/lib/api";
import { PostDetail } from "@/components/community/post-detail";

export const dynamic = "force-dynamic";

/**
 * Server-side fetch of a public post, mirroring publicApi's raw pattern:
 * no session is attached, so what renders here is exactly what an anonymous
 * visitor sees; signed-in interactions happen client-side.
 */
async function load(id: string): Promise<{ post: CommunityPost; replies: CommunityReply[] } | null> {
  const response = await fetch(
    `${serverApiBaseUrl()}/api/community/posts/${encodeURIComponent(id)}`,
    { cache: "no-store" },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`community post ${response.status}`);
  return (await response.json()) as { post: CommunityPost; replies: CommunityReply[] };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const data = await load(id).catch(() => null);
  if (!data) return { title: "Post not found — Ideaven" };
  return { title: `${data.post.title} — Ideaven Community` };
}

export default async function CommunityPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let data: { post: CommunityPost; replies: CommunityReply[] } | null = null;
  let unavailable = false;
  try {
    data = await load(id);
  } catch {
    unavailable = true;
  }
  if (unavailable) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-4 text-center">
        <p className="font-mono text-[11px] tracking-[0.16em] text-mist uppercase">Community post</p>
        <h1 className="mt-2 text-2xl font-semibold text-ink">This post could not be loaded.</h1>
        <p className="mt-2 text-sm leading-6 text-fog">
          The Ideaven service may be unavailable right now. Try again in a moment.
        </p>
        <Link href="/community" className="mt-6 rounded-full bg-violet px-4 py-2 text-sm text-white">
          Back to community
        </Link>
      </main>
    );
  }
  if (!data) notFound();
  return <PostDetail post={data.post} replies={data.replies} />;
}
