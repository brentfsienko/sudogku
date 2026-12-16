"use client";

import { useEffect, useState } from "react";
import {
  fetchDailyDistribution,
  peekDailyDistribution,
  type DailyDistribution,
} from "@/lib/daily/api";
import { formatTime } from "@/lib/game/scoring";
import type { BoardSize } from "@/lib/sudoku/geometry";

const W = 320;
const H = 132;
/** Band above the curve for the "Fastest" label (only when it's drawn). */
const FAST_BAND = 16;
const PAD_X = 10;
const TOP = 22; // room for the "You" label above the peak
const BASE = 100; // baseline y
const SAMPLES = 96;
// With one other time there's no spread to draw; from two on, show the curve.
const MIN_PLAYERS = 2;
const TICK_STEPS = [10, 15, 30, 60, 120, 180, 300, 600, 900, 1800, 3600];

type Props = {
  dateStr: string;
  /** Your final daily time, penalties included (same as what was submitted). */
  mySeconds: number;
  /** Board size of this daily (each size has its own curve). Defaults to 9×9. */
  size?: BoardSize;
};

function normalPdf(x: number, mean: number, sd: number) {
  const z = (x - mean) / sd;
  return Math.exp(-0.5 * z * z);
}

function tickLabel(s: number) {
  // "4:30" reads better than "04:30" on a small axis.
  return formatTime(s).replace(/^0(?=\d:)/, "");
}

/**
 * Normal curve fit to today's solved daily times, with a marker where you
 * landed. Right is faster. The percentage is from the actual times, not the fit.
 */
export function DailyTimeCurve({ dateStr, mySeconds, size = 9 }: Props) {
  // Preloaded data (e.g. from the leaderboard) renders right away.
  const [dist, setDist] = useState<DailyDistribution | null | "loading">(
    () => peekDailyDistribution(dateStr, mySeconds, size) ?? "loading",
  );

  useEffect(() => {
    let active = true;
    // Your own row is left out server-side, so the submit racing this is fine.
    void fetchDailyDistribution(dateStr, mySeconds, size).then((d) => {
      if (active) setDist(d);
    });
    return () => {
      active = false;
    };
  }, [dateStr, mySeconds, size]);

  if (dist === "loading") {
    return (
      <div className="mt-4 h-[150px] animate-pulse rounded-md bg-[var(--surface-soft)]" />
    );
  }
  if (!dist) return null;

  if (dist.count < MIN_PLAYERS) {
    return (
      <p className="mt-4 text-center text-sm font-semibold text-[var(--muted)]">
        You&apos;re one of the first pups to finish today 🐾
      </p>
    );
  }

  const mean = dist.mean;
  // A tiny spread (few, similar times) would draw a spike; keep it readable.
  const sd = Math.max(dist.sd, mean * 0.12, 15);
  // Today's fastest solve by someone else, unless you were the fastest.
  const fastest = dist.min > 0 && dist.min < mySeconds ? dist.min : null;
  const lo = Math.max(
    0,
    Math.min(mean - 3 * sd, mySeconds - sd * 0.5, (fastest ?? Infinity) - sd * 0.3),
  );
  const hi = Math.max(mean + 3 * sd, mySeconds + sd * 0.5);

  // Faster times on the right, slower on the left.
  const xOf = (s: number) => W - PAD_X - ((s - lo) / (hi - lo)) * (W - PAD_X * 2);
  const yOf = (s: number) => BASE - normalPdf(s, mean, sd) * (BASE - TOP);

  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const s = lo + ((hi - lo) * i) / SAMPLES;
    pts.push([xOf(s), yOf(s)]);
  }
  const line = pts
    .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L${xOf(hi).toFixed(1)},${BASE} L${xOf(lo).toFixed(1)},${BASE} Z`;

  const meX = xOf(mySeconds);
  const meY = yOf(mySeconds);
  // Players you beat: everything slower, to the left of you.
  const beatPts = pts.filter(([x]) => x <= meX);
  const beatArea =
    `M${meX.toFixed(1)},${BASE} L${meX.toFixed(1)},${meY.toFixed(1)} ` +
    beatPts.map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(" ") +
    ` L${xOf(hi).toFixed(1)},${BASE} Z`;

  const step =
    TICK_STEPS.find((st) => (hi - lo) / st <= 5) ?? TICK_STEPS[TICK_STEPS.length - 1];
  const ticks: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);

  const pct = dist.betterThan == null ? null : Math.round(dist.betterThan * 100);
  const headline =
    pct == null ? null : `Faster than ${pct}% of all other players`;

  const fastX = fastest == null ? null : xOf(fastest);
  // Keep the "You" label inside the chart near the edges, and off the
  // fastest line just to its right.
  const nearFast = fastX != null && fastX - meX < 22;
  const labelAnchor =
    meX < 40 ? "start" : meX > W - 40 || nearFast ? "end" : "middle";
  const fastLabel = fastest == null ? "" : `Fastest ${tickLabel(fastest)}`;
  const fastAnchor =
    fastX == null ? "middle" : fastX < 50 ? "start" : fastX > W - 50 ? "end" : "middle";
  const top = fastest == null ? 0 : FAST_BAND;

  return (
    <div className="mt-4">
      <svg
        viewBox={`0 ${-top} ${W} ${H + top}`}
        className="w-full"
        role="img"
        aria-label={`Today's daily times. You finished in ${formatTime(mySeconds)}${
          headline ? `, ${headline.toLowerCase()}` : ""
        }.${fastest == null ? "" : ` The fastest time was ${formatTime(fastest)}.`}`}
      >
        {fastX != null && (
          <g>
            <line
              x1={fastX}
              x2={fastX}
              y1={-top + 13}
              y2={BASE}
              stroke="var(--foreground)"
              strokeWidth={1.5}
              strokeDasharray="3 3"
              opacity={0.75}
            />
            <text
              x={fastX}
              y={-top + 9}
              textAnchor={fastAnchor}
              fontSize={10}
              fontWeight={800}
              fill="var(--foreground)"
              className="font-display"
            >
              {fastLabel}
            </text>
          </g>
        )}
        <path d={area} fill="var(--accent)" fillOpacity={0.14} />
        <path d={beatArea} fill="var(--accent)" fillOpacity={0.32} />
        <path
          d={line}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        <line
          x1={PAD_X}
          x2={W - PAD_X}
          y1={BASE}
          y2={BASE}
          stroke="var(--grid-line-bold)"
          strokeWidth={1}
        />
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={xOf(t)}
              x2={xOf(t)}
              y1={BASE}
              y2={BASE + 4}
              stroke="var(--grid-line-bold)"
            />
            <text
              x={xOf(t)}
              y={BASE + 16}
              textAnchor="middle"
              fontSize={10}
              fill="var(--muted)"
            >
              {tickLabel(t)}
            </text>
          </g>
        ))}
        <line
          x1={meX}
          x2={meX}
          y1={meY}
          y2={BASE}
          stroke="var(--primary)"
          strokeWidth={2}
        />
        <circle cx={meX} cy={meY} r={5} fill="var(--primary)" stroke="white" strokeWidth={1.5} />
        <text
          x={meX}
          y={meY - 10}
          textAnchor={labelAnchor}
          fontSize={11}
          fontWeight={800}
          fill="var(--primary)"
          className="font-display"
        >
          You
        </text>
        <text x={PAD_X} y={H - 2} fontSize={9} fill="var(--muted)">
          ← slower
        </text>
        <text x={W - PAD_X} y={H - 2} fontSize={9} fill="var(--muted)" textAnchor="end">
          faster →
        </text>
      </svg>
      {headline && (
        <p className="font-display mt-1 text-center text-sm font-extrabold text-[var(--foreground)]">
          {headline}
        </p>
      )}
      <p className="text-center text-xs text-[var(--muted)]">
        {dist.count.toLocaleString()} other {dist.count === 1 ? "player" : "players"} solved today
      </p>
    </div>
  );
}
