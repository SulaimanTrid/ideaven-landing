import { cn } from "./utils";

/**
 * IDEAVEN mark — identical geometry to the landing page logo
 * (`/images/logo.svg`): three interlocking cobalt/soft-blue hex outlines
 * followed by the IDEAVEN wordmark. Default height is 32px, the exact size
 * used in the landing navbar, so every page and engine shows the same logo
 * at the same size.
 *
 * `onDark` switches the wordmark to white and adds the white icon plate used
 * on cobalt engine top bars.
 */
const HEX_TOP = "M290 40 540 180 540 470 290 610 40 470 40 180Z";
const HEX_BOTTOM = "M305 490 556 635 556 925 305 1070 53 925 53 635Z";
const HEX_RIGHT = "M580 195H940L1175 535 940 880H580L825 535Z";

export function Logo({
  size = 32,
  withWordmark = true,
  onDark = false,
  className,
}: {
  size?: number;
  withWordmark?: boolean;
  onDark?: boolean;
  className?: string;
}) {
  const width = withWordmark ? Math.round((size * 640) / 140) : size;
  return (
    <svg
      width={width}
      height={size}
      viewBox={withWordmark ? "0 0 640 140" : "0 0 140 140"}
      role="img"
      aria-label="IDEAVEN"
      className={cn("shrink-0", className)}
      style={{ fontFamily: "var(--font-jost), Jost, 'Plus Jakarta Sans', 'Segoe UI', sans-serif" }}
    >
      <defs>
        <linearGradient id="iv-logo-top" x1="40" y1="40" x2="560" y2="620" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#6A90EE" />
          <stop offset="1" stopColor="#2F5BE0" />
        </linearGradient>
        <linearGradient id="iv-logo-bottom" x1="60" y1="480" x2="600" y2="1080" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2F5BE0" />
          <stop offset="1" stopColor="#1F47C6" />
        </linearGradient>
        <linearGradient id="iv-logo-right" x1="580" y1="195" x2="1180" y2="900" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4E74DE" />
          <stop offset="1" stopColor="#1737A8" />
        </linearGradient>
      </defs>
      {onDark ? (
        <rect
          x={withWordmark ? 0 : 4}
          y={withWordmark ? 4 : 4}
          width="132"
          height="132"
          rx="30"
          fill="#ffffff"
        />
      ) : null}
      <svg
        x={withWordmark ? 0 : 4}
        y="4"
        width="132"
        height="132"
        viewBox="0 0 1400 1400"
      >
        <g
          transform="translate(128 178) scale(0.94)"
          fill="none"
          strokeWidth="62"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d={HEX_TOP} stroke="url(#iv-logo-top)" />
          <path d={HEX_BOTTOM} stroke="url(#iv-logo-bottom)" />
          <path d={HEX_RIGHT} stroke="url(#iv-logo-right)" />
        </g>
      </svg>
      {withWordmark ? (
        <text
          x="142"
          y="89"
          fontSize="46"
          fontWeight="600"
          letterSpacing="3"
          fill={onDark ? "#ffffff" : "currentColor"}
        >
          IDEAVEN
        </text>
      ) : null}
    </svg>
  );
}
