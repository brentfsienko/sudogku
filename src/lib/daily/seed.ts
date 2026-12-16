/**
 * Daily puzzle seeding, shared by the client and the /api/daily/submit route
 * (no client-only imports here). The 9×9 seed is unchanged from before board
 * sizes existed, so every past and present 9×9 daily stays the same puzzle.
 */
import { clampDifficulty, type Difficulty } from "@/lib/game/types";
import type { GeneratedPuzzle } from "@/lib/sudoku/types";
import { generatePuzzle } from "@/lib/sudoku/generator";
import type { BoardSize } from "@/lib/sudoku/geometry";

/** Daily sizes, smallest first: 4×4, 6×6, 9×9. */
export const DAILY_SIZES: BoardSize[] = [4, 6, 9];

/**
 * Maps day-of-week to difficulty.
 * Mon=easy, Tue=easy, Wed=medium, Thu=medium, Fri=hard, Sat=hard, Sun=hard.
 * Max difficulty is "hard" (no expert/master for daily). Smaller boards use
 * the same days, capped at their hardest level (4×4 tops out at medium).
 */
export function dayDifficulty(dateStr: string, size: BoardSize = 9): Difficulty {
  // dateStr: "YYYY-MM-DD"
  const date = new Date(`${dateStr}T12:00:00-08:00`); // noon PST to avoid DST edge cases
  const dow = date.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  let d: Difficulty = "hard";
  if (dow === 1 || dow === 2) d = "easy";
  else if (dow === 3 || dow === 4) d = "medium";
  return clampDifficulty(d, size);
}

/** Seeded PRNG (mulberry32). Returns a function that returns values in [0, 1). */
export function mulberry32(seed: number): () => number {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Numeric seed for a date's daily of the given size. */
export function dailySeed(dateStr: string, size: BoardSize = 9): number {
  const key = size === 9 ? dateStr : `${dateStr}-s${size}`;
  return key
    .split("")
    .filter((c) => c !== "-")
    .reduce((acc, c) => acc * 31 + c.charCodeAt(0), 0);
}

/** The daily puzzle for a PST date and size: the same for everyone. */
export function generateDailyPuzzle(
  dateStr: string,
  size: BoardSize = 9,
): GeneratedPuzzle {
  const rng = mulberry32(dailySeed(dateStr, size));
  return generatePuzzle(dayDifficulty(dateStr, size), rng, size);
}
