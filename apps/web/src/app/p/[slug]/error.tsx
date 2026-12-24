"use client";

import Link from "next/link";

export default function PublishedProjectError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-[11px] tracking-[0.16em] text-mist uppercase">Published project</p>
      <h1 className="mt-2 text-2xl font-semibold text-ink">This project could not be loaded.</h1>
      <p className="mt-2 text-sm leading-6 text-fog">
        The Ideaven service may be unavailable right now. Try again in a moment.
      </p>
      <div className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-full border border-line bg-panel px-4 py-2 text-sm text-ink hover:border-violet/60"
        >
          Try again
        </button>
        <Link href="/explore" className="rounded-full bg-violet px-4 py-2 text-sm text-white">
          Explore projects
        </Link>
      </div>
    </main>
  );
}
