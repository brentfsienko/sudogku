import type { DogId } from "@/lib/theme/dogs";

/**
 * Just under each pup's left eye (as you look at it), in the 256×256 art's
 * own pixels. The head is drawn at its native size on the Play tab.
 */
const UNDER_EYE: Record<DogId, [number, number]> = {
  golden: [104, 123],
  shiba: [104, 119],
  pug: [97, 157],
  beagle: [98, 126],
  poodle: [98, 131],
  pomeranian: [104, 124],
  husky: [94, 148],
  corgi: [94, 128],
  royal: [93, 145],
  hero: [81, 128],
  galaxy: [103, 129],
  party: [104, 128],
  bee: [93, 88],
};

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
  const [x, y] = UNDER_EYE[dogId] ?? UNDER_EYE.golden;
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
