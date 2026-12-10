"use client";

/**
 * Decorative isometric cube — three faces, subtle floating animation.
 * Front #8065F6, left #5145B2, top #B1A6FF.
 */
export function IsometricCube({
  className,
}: {
  className?: string;
}) {
  return (
    <div
      className={`lp-float-cube absolute w-[52px] h-[52px] ${className ?? ""}`}
      style={{
        perspective: "120px",
        transform: "rotateX(12deg) rotateY(16deg)",
      }}
      aria-hidden="true"
    >
      {/* Top face */}
      <div
        className="absolute top-0 left-0 w-[52px] h-[52px] bg-[#B1A6FF] rounded-[3px]"
        style={{
          transform: "rotateX(60deg) translateY(-26px) translateZ(26px)",
          transformOrigin: "center",
        }}
      />
      {/* Left face */}
      <div
        className="absolute top-0 left-0 w-[52px] h-[52px] bg-[#5145B2] rounded-[3px]"
        style={{
          transform: "rotateY(60deg) translateX(-26px) translateZ(26px)",
          transformOrigin: "center",
        }}
      />
      {/* Front face */}
      <div
        className="absolute top-0 left-0 w-[52px] h-[52px] bg-[#8065F6] rounded-[3px]"
        style={{ transform: "translateZ(26px)", transformOrigin: "center" }}
      />
    </div>
  );
}
