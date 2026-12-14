"use client";

import { useState, type CSSProperties } from "react";
import { pupArt } from "@/lib/pup/art";
import { PUP_FULL_LEVEL, PUP_RED_BELOW } from "@/lib/pup/hunger";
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

/** Seconds after a feed until the needle has swung onto its new notch. */
const NEEDLE_SETTLE_S = 0.45;

/**
 * Green notches by how many hearts they earn: the one below Full a few,
 * Full a burst. (Tier 1, a single heart, is for a longer green half.)
 */
type Tier = 0 | 1 | 2 | 3;
function heartTier(level: number): Tier {
  if (level < PUP_RED_BELOW) return 0;
  if (level >= PUP_FULL_LEVEL) return 3;
  if (level >= PUP_FULL_LEVEL - 2) return 2;
  return 1;
}

type Float = { dx: number; delay: number };

/**
 * Idle hearts, looping: where each starts across the head and its head start
 * (s). Each heart rises for ~3s, then rests until its next turn: one every
 * 7s, then one every 2s, then one every 1.2s when full.
 */
const LOOP: Record<Exclude<Tier, 0>, { hearts: Float[]; cls: string; period: number }> = {
  1: { hearts: [{ dx: 0, delay: 0 }], cls: "animate-pup-heart-slow", period: 7 },
  2: {
    hearts: [
      { dx: -30, delay: 0 },
      { dx: 4, delay: 2 },
      { dx: 34, delay: 4 },
    ],
    cls: "animate-pup-heart",
    period: 6,
  },
  3: {
    hearts: [
      { dx: -44, delay: 0 },
      { dx: 22, delay: 1.2 },
      { dx: -12, delay: 2.4 },
      { dx: 46, delay: 3.6 },
      { dx: 2, delay: 4.8 },
    ],
    cls: "animate-pup-heart",
    period: 6,
  },
};

/** One-off hearts right after the needle moves into or along the green. */
const RISE: Record<1 | 2, Float[]> = {
  1: [{ dx: 0, delay: 0 }],
  2: [
    { dx: -30, delay: 0 },
    { dx: 34, delay: 0.18 },
    { dx: 4, delay: 0.36 },
  ],
};
const RISE_S = 2;

/** Full: a burst of hearts fanning up and out from behind the head. */
const BURST = Array.from({ length: 10 }, (_, i) => {
  const angle = ((-165 + (150 / 9) * i) * Math.PI) / 180;
  const dist = i % 2 ? 92 : 66;
  return {
    bx: Math.round(Math.cos(angle) * dist),
    by: Math.round(Math.sin(angle) * dist),
    delay: (i % 3) * 0.05,
  };
});
const BURST_S = 1.5;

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
 * Pixel hearts floating up from behind the pup's head while the needle is in
 * the green: one at a time in the first three notches, a few in the next
 * two, a stream when full. Each feed that moves the needle sends a matching
 * wave the moment the needle lands (a burst when it lands on full).
 * Render before the head art so the head covers them until they rise clear.
 */
export function PupHearts({ dogId, level }: { dogId: DogId; level: number }) {
  // Count feeds that raise the needle while mounted (not the first load).
  const [seenLevel, setSeenLevel] = useState(level);
  const [wave, setWave] = useState(0);
  if (level !== seenLevel) {
    setSeenLevel(level);
    if (level > seenLevel) setWave(wave + 1);
  }

  const tier = heartTier(level);
  if (tier === 0) return null;

  const top = pupArt(dogId).head + 14;
  const at = (dx: number): CSSProperties => ({ left: 128 + dx - W / 2, top });

  const riseHearts = tier === 3 ? [] : RISE[tier];
  const waveEnd =
    wave === 0
      ? 0
      : NEEDLE_SETTLE_S +
        (tier === 3
          ? Math.max(...BURST.map((b) => b.delay)) + BURST_S
          : Math.max(...riseHearts.map((h) => h.delay)) + RISE_S);
  const loop = LOOP[tier];

  return (
    <>
      {/* Idle stream; after a wave it waits for the wave to clear first */}
      {loop.hearts.map(({ dx, delay }) => (
        <span
          key={`loop-${wave}-${tier}-${dx}`}
          aria-hidden
          className={`pointer-events-none absolute ${loop.cls}`}
          style={{
            ...at(dx),
            // Before any wave, start mid-stream; after one, line up behind it.
            animationDelay: `${wave === 0 ? delay - loop.period : waveEnd + delay}s`,
          }}
        >
          <Heart />
        </span>
      ))}

      {wave > 0 &&
        riseHearts.map(({ dx, delay }) => (
          <span
            key={`rise-${wave}-${dx}`}
            aria-hidden
            className="animate-pup-heart-once pointer-events-none absolute"
            style={{ ...at(dx), animationDelay: `${NEEDLE_SETTLE_S + delay}s` }}
          >
            <Heart />
          </span>
        ))}

      {wave > 0 &&
        tier === 3 &&
        BURST.map(({ bx, by, delay }) => (
          <span
            key={`burst-${wave}-${bx}-${by}`}
            aria-hidden
            className="animate-pup-heart-burst pointer-events-none absolute"
            style={
              {
                ...at(0),
                "--bx": `${bx}px`,
                "--by": `${by}px`,
                animationDelay: `${NEEDLE_SETTLE_S + delay}s`,
              } as CSSProperties
            }
          >
            <Heart />
          </span>
        ))}
    </>
  );
}
