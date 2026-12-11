import { pupArt } from "@/lib/pup/art";
import type { DogId } from "@/lib/theme/dogs";

/** 5×6 pixel teardrop: o = outline, f = fill, w = shine. */
const TEAR = [
  "..o..",
  ".ofo.",
  "offfo",
  "owffo",
  "offfo",
  ".ooo.",
];
const PX = 3;
const COLORS = { o: "#1d5fae", f: "#7fd6ff", w: "#ffffff" } as const;

/** A pixel tear that wells up under the pup's eye and rolls down its cheek. */
export function PupTear({ dogId }: { dogId: DogId }) {
  const [x, y] = pupArt(dogId).eye;
  const w = TEAR[0]!.length * PX;
  return (
    <svg
      aria-hidden
      className="animate-pup-tear pointer-events-none absolute"
      style={{ left: x - w / 2, top: y - PX }}
      width={w}
      height={TEAR.length * PX}
      viewBox={`0 0 ${w} ${TEAR.length * PX}`}
      shapeRendering="crispEdges"
    >
      {TEAR.flatMap((row, r) =>
        [...row].map((c, col) =>
          c === "." ? null : (
            <rect
              key={`${r}-${col}`}
              x={col * PX}
              y={r * PX}
              width={PX}
              height={PX}
              fill={COLORS[c as keyof typeof COLORS]}
            />
          ),
        ),
      )}
    </svg>
  );
}
