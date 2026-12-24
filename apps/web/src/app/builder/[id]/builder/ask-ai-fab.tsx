"use client";

/**
 * Floating "Ask to AI" button with sparkle icon. One shared component for all
 * engines (App, 2D Game, 3D Game). It never blocks the workspace: a compact
 * pill at the bottom-right (inside the Scratch top bar for the 2D shell), and
 * it shows the remaining free tokens (5/day) so the limit is always visible.
 */
export function AskAIFab({
  remaining,
  onClick,
  empty,
  label = "Ask to AI",
}: {
  remaining: number | null;
  onClick: () => void;
  empty?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      data-ask-ai-fab="true"
      data-empty={empty ? "true" : "false"}
      className="ask-ai-fab focus-ring-violet"
      onClick={onClick}
      title={
        empty
          ? "Token AI gratis habis — buka paket token"
          : `Ask to AI — ${remaining ?? "…"} token gratis tersisa hari ini`
      }
      aria-label={
        empty
          ? "Ask to AI — token habis, buka paket token"
          : `Ask to AI — ${remaining ?? 0} token gratis tersisa`
      }
    >
      <span className="ask-ai-spark" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
          <path d="M19 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1Z" />
        </svg>
      </span>
      <span className="ask-ai-label">{label}</span>
      <span className="ask-ai-badge" aria-hidden="true">
        {remaining === null ? "AI" : `${remaining}`}
      </span>
    </button>
  );
}
