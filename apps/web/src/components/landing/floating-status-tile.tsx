"use client";

/**
 * Floating release-status tile — decorative, restrained 8s ambient loop.
 * Overlaps the hero dashboard composition slightly.
 */
export function FloatingStatusTile({
  className,
}: {
  className?: string;
}) {
  return (
    <div
      className={`lp-float absolute w-[142px] h-[92px] rounded-[14px] border border-violet/30 bg-panel shadow-[0_20px_40px_rgba(0,0,0,0.4)] flex flex-col items-center gap-[4px] p-[10px] ${className ?? ""}`}
      style={{
        transform: "rotateX(10deg) rotateY(-16deg) rotateZ(-3deg)",
      }}
      aria-hidden="true"
    >
      <div className="flex items-center gap-1.5">
        <span className="text-[8px] font-bold text-violet tracking-wider uppercase">
          BUILD STATUS
        </span>
        <span className="h-[1.5px] w-[1.5px] rounded-full bg-mint" aria-hidden="true" />
      </div>
      <p className="text-ink font-semibold text-[15px] leading-none">Release ready</p>
      <p className="text-mist text-[9px] leading-none">
        v1.0.4 &nbsp; &middot; &nbsp; <span className="text-mint">verified</span>
      </p>
    </div>
  );
}
