import { pupArt } from "@/lib/pup/art";
import type { DogId } from "@/lib/theme/dogs";

/** 7×6 pixel heart: o = outline, r = red, w = shine. */
const HEART = [
  ".oo.oo.",
  "orworro",
  "orrrrro",
  ".orrro.",
  "..oro..",
  "...o...",
];
const PX = 3;
const COLORS = { o: "#8c1027", r: "#ff3d6e", w: "#ffd1dc" } as const;
const W = HEART[0]!.length * PX;
const H = HEART.length * PX;

/** Where each heart starts across the head (art px from the middle) and its head start. */
const ONE = [{ dx: 0, delay: 0 }];
const MANY = [
  { dx: -30, delay: 0 },
  { dx: 4, delay: -1.1 },
  { dx: 34, delay: -2.2 },
];

function Heart() {
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} shapeRendering="crispEdges">
      {HEART.flatMap((row, r) =>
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

/**
 * Pixel hearts that float up from behind the pup's head: one while the
 * needle is in the green, a little stream of them when it's full.
 * Render before the head art so the head covers them until they rise clear.
 */
export function PupHearts({ dogId, full }: { dogId: DogId; full: boolean }) {
  const top = pupArt(dogId).head + 14;
  const hearts = full ? MANY : ONE;
  return (
    <>
      {hearts.map(({ dx, delay }) => (
        <span
          key={dx}
          aria-hidden
          className={`pointer-events-none absolute ${full ? "animate-pup-heart" : "animate-pup-heart-slow"}`}
          style={{
            left: 128 + dx - W / 2,
            top,
            animationDelay: `${delay}s`,
          }}
        >
          <Heart />
        </span>
      ))}
    </>
  );
}
