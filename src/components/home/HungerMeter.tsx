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

/** Far left (deep red) → middle → far right (deep green). */
const NOTCH_COLORS = [
  "#b02e29",
  "#c3372f",
  "#d34236",
  "#df4f40",
  "#e85e4c",
  "#ef6e58",
  "#8fd472",
  "#7cc963",
  "#6abd56",
  "#59b14b",
  "#4aa443",
  "#3c973b",
];

function point(deg: number, radius: number): string {
  const a = (deg * Math.PI) / 180;
  const x = CX - radius * Math.cos(a);
  const y = CY - radius * Math.sin(a);
  return `${x.toFixed(2)} ${y.toFixed(2)}`;
}

function notchPath(i: number): string {
  const a0 = i * PUP_NOTCH_DEGREES + GAP / 2;
  const a1 = (i + 1) * PUP_NOTCH_DEGREES - GAP / 2;
  return [
    `M ${point(a0, R_OUT)}`,
    `A ${R_OUT} ${R_OUT} 0 0 1 ${point(a1, R_OUT)}`,
    `L ${point(a1, R_IN)}`,
    `A ${R_IN} ${R_IN} 0 0 0 ${point(a0, R_IN)}`,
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
      className={`px-readout bg-[var(--foreground)] px-1.5 pb-1.5 pt-1 ${className ?? ""}`}
    >
      <svg
        viewBox={`0 0 ${W} 62`}
        width="100%"
        className="block"
        aria-hidden
      >
        {Array.from({ length: PUP_NOTCHES }, (_, i) => (
          <path
            key={i}
            d={notchPath(i)}
            fill={NOTCH_COLORS[i]}
            opacity={i === level ? 1 : 0.82}
            stroke={i === level ? "#fff6d6" : "none"}
            strokeWidth={i === level ? 1.5 : 0}
          />
        ))}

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
      <div className="mt-0.5 flex items-end justify-between font-pixel text-[6px] uppercase leading-none tracking-normal">
        <span className="text-[#ff9a88]">Needs bones</span>
        <span className="text-[#9be08a]">Full</span>
      </div>
    </div>
  );
}
