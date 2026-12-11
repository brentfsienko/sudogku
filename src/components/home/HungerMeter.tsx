"use client";

import { useId } from "react";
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

/* Geometry in viewBox units; the whole meter is one SVG so its frame can
   follow the arc. The frame is a dome: half circle on top, flat bottom. */
const VW = 124;
const CX = VW / 2;
/** Frame outline width (≈2px at the meter's usual size). */
const SW = 1.6;
/** Dome radius (to the middle of its outline). */
const R_DOME = CX - SW / 2;
/** Center of the arc, the dome, and the needle hub. */
const CY = R_DOME + SW / 2;
const R_OUT = 53;
const R_IN = 32;
/** Baseline of the end labels, and the bottom of the frame. */
const LABEL_Y = CY + 13;
const VH = CY + 19;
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

const FRAME_PATH = [
  `M ${SW / 2} ${CY}`,
  `A ${R_DOME} ${R_DOME} 0 0 1 ${VW - SW / 2} ${CY}`,
  `L ${VW - SW / 2} ${VH - SW / 2}`,
  `L ${SW / 2} ${VH - SW / 2}`,
  "Z",
].join(" ");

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
 * Half-circle hunger gauge: 12 glowing notches of 15°, red half
 * "Needs bones", green half "Full", in a dome-shaped frame. The needle sits
 * in the notch for `level` (0–11).
 */
export function HungerMeter({ level, phase, className }: Props) {
  const uid = useId().replace(/:/g, "");
  const glowId = `${uid}-glow`;
  const haloId = `${uid}-halo`;
  const needleDeg = pupNeedleDegrees(level);
  const red = level < PUP_RED_BELOW;
  const shiver = phase === "ill" || phase === "dying";
  const notches = Array.from({ length: PUP_NOTCHES }, (_, i) => i);

  return (
    <div
      role="meter"
      aria-label={`Pup hunger: ${PHASE_LABEL[phase]}`}
      aria-valuemin={0}
      aria-valuemax={PUP_NOTCHES - 1}
      aria-valuenow={level}
      aria-valuetext={red ? "Needs bones" : "Full enough"}
      className={className}
    >
      <svg
        viewBox={`0 0 ${VW} ${VH}`}
        width="100%"
        className="block overflow-visible drop-shadow-[0_3px_0_rgba(43,33,25,0.45)]"
        aria-hidden
      >
        <defs>
          {/* Crisp notch with a soft bloom around it */}
          <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="bloom" />
            <feMerge>
              <feMergeNode in="bloom" />
              <feMergeNode in="bloom" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          {/* Wide, soft light spilling onto the frame */}
          <filter id={haloId} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>

        <path d={FRAME_PATH} fill="#2b2119" stroke="#1a130d" strokeWidth={SW} />

        {/* Light from the whole arc spilling onto the dark frame */}
        <g filter={`url(#${haloId})`} opacity={0.75}>
          {notches.map((i) => (
            <path key={i} d={notchPath(i, R_OUT + 2, R_IN - 2)} fill={NOTCH_COLORS[i]} />
          ))}
        </g>

        {/* Extra, pulsing light around the needle's notch */}
        <path
          d={notchPath(level, R_OUT + 5, R_IN - 5)}
          fill={NOTCH_COLORS[level]}
          filter={`url(#${haloId})`}
          className="animate-meter-halo"
        />

        <g filter={`url(#${glowId})`}>
          {notches.map((i) => (
            <path
              key={i}
              d={notchPath(i)}
              fill={NOTCH_COLORS[i]}
              opacity={i === level ? 1 : 0.9}
            />
          ))}
        </g>

        {notches.map((i) => (
          <path
            key={i}
            d={notchPath(i, R_OUT - 0.75, SHINE_R)}
            fill="#ffffff"
            opacity={i === level ? 0.55 : 0.35}
          />
        ))}
        <path
          d={notchPath(level)}
          fill="none"
          stroke="#fff6d6"
          strokeWidth={1.5}
        />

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
              stroke="#1a130d"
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
          stroke="#1a130d"
          strokeWidth={1.5}
          shapeRendering="crispEdges"
        />
        <rect
          x={CX - 2}
          y={CY - 2}
          width={4}
          height={4}
          fill="#1a130d"
          shapeRendering="crispEdges"
        />

        <text x={6} y={LABEL_Y} fontSize={5.2} fill="#ff5a4a" className="font-pixel">
          NEEDS BONES
        </text>
        <text
          x={VW - 6}
          y={LABEL_Y}
          fontSize={5.2}
          fill="#7fe82c"
          textAnchor="end"
          className="font-pixel"
        >
          FULL
        </text>
      </svg>
    </div>
  );
}
