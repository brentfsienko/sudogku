import {
  PUP_NOTCHES,
  PUP_NOTCH_DEGREES,
  PUP_RED_BELOW,
  pupNeedleDegrees,
  type PupPhase,
} from "@/lib/pup/hunger";

type Props = {
  level: number;
  phase: PupPhase;
  className?: string;
};

const W = 112;
const CX = W / 2;
const CY = 56;
const R_OUT = 52;
const R_IN = 31;
/** Gap between notches, in degrees, so each reads as its own block. */
const GAP = 1.6;

/** Far left (deep cherry red) → hot red-orange | lime → far right (emerald). */
const NOTCH_COLORS = [
  "#c8001e",
  "#e0001f",
  "#f70d26",
  "#ff2a2a",
  "#ff4a26",
  "#ff6a1f",
  "#a8f22a",
  "#7fe82c",
  "#52dc31",
  "#27cc3a",
  "#0cb945",
  "#00a650",
];
/** Thin band along each notch's outer edge, for a pixel-art shine. */
const SHINE_R = R_OUT - 4;

function point(deg: number, radius: number): string {
  const a = (deg * Math.PI) / 180;
  const x = CX - radius * Math.cos(a);
  const y = CY - radius * Math.sin(a);
  return `${x.toFixed(2)} ${y.toFixed(2)}`;
}

function notchPath(i: number, outer = R_OUT, inner = R_IN): string {
  const a0 = i * PUP_NOTCH_DEGREES + GAP / 2;
  const a1 = (i + 1) * PUP_NOTCH_DEGREES - GAP / 2;
  return [
    `M ${point(a0, outer)}`,
    `A ${outer} ${outer} 0 0 1 ${point(a1, outer)}`,
    `L ${point(a1, inner)}`,
    `A ${inner} ${inner} 0 0 0 ${point(a0, inner)}`,
    "Z",
  ].join(" ");
}

const PHASE_LABEL: Record<PupPhase, string> = {
  healthy: "happy",
  hungry: "hungry",
  ill: "feeling ill",
  dying: "starving",
};

/**
 * Half-circle hunger gauge: 12 notches of 15°, red half "Needs bones",
 * green half "Full". The needle sits in the notch for `level` (0–11).
 */
export function HungerMeter({ level, phase, className }: Props) {
  const needleDeg = pupNeedleDegrees(level);
  const red = level < PUP_RED_BELOW;
  const shiver = phase === "ill" || phase === "dying";

  return (
    <div
      role="meter"
      aria-label={`Pup hunger: ${PHASE_LABEL[phase]}`}
      aria-valuemin={0}
      aria-valuemax={PUP_NOTCHES - 1}
      aria-valuenow={level}
      aria-valuetext={red ? "Needs bones" : "Full enough"}
      className={`px-readout bg-[var(--foreground)] px-2 pb-2 pt-1.5 ${className ?? ""}`}
    >
      <svg
        viewBox={`0 0 ${W} 62`}
        width="100%"
        className="block"
        aria-hidden
      >
        {Array.from({ length: PUP_NOTCHES }, (_, i) => {
          const here = i === level;
          return (
            <g
              key={i}
              opacity={here ? 1 : 0.88}
              style={
                here
                  ? { filter: `drop-shadow(0 0 2.5px ${NOTCH_COLORS[i]})` }
                  : undefined
              }
            >
              <path
                d={notchPath(i)}
                fill={NOTCH_COLORS[i]}
                stroke={here ? "#fff6d6" : "none"}
                strokeWidth={here ? 1.5 : 0}
              />
              <path d={notchPath(i, R_OUT - 0.75, SHINE_R)} fill="#ffffff" opacity={0.35} />
            </g>
          );
        })}

        {/* Needle: drawn pointing left, rotated clockwise into its notch. */}
        <g
          style={{
            transformBox: "view-box",
            transformOrigin: `${CX}px ${CY}px`,
            transform: `rotate(${needleDeg}deg)`,
            transition: "transform 0.55s cubic-bezier(0.34, 1.56, 0.64, 1)",
          }}
        >
          <g
            className={shiver ? "animate-needle-shiver" : undefined}
            style={{ transformBox: "view-box", transformOrigin: `${CX}px ${CY}px` }}
          >
            <polygon
              points={`${CX + 2},${CY - 3} ${CX - (R_OUT - 3)},${CY} ${CX + 2},${CY + 3}`}
              fill="#fff6d6"
              stroke="#2b2119"
              strokeWidth={1}
              strokeLinejoin="miter"
            />
          </g>
        </g>
        <rect
          x={CX - 5}
          y={CY - 5}
          width={10}
          height={10}
          fill="#fff6d6"
          stroke="#2b2119"
          strokeWidth={1.5}
          shapeRendering="crispEdges"
        />
        <rect
          x={CX - 2}
          y={CY - 2}
          width={4}
          height={4}
          fill="#2b2119"
          shapeRendering="crispEdges"
        />
      </svg>
      <div className="mt-1 flex items-end justify-between font-pixel text-[7px] uppercase leading-none tracking-normal">
        <span className="text-[#ff5a4a]">Needs bones</span>
        <span className="text-[#7fe82c]">Full</span>
      </div>
    </div>
  );
}
