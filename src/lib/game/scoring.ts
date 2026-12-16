import type { Difficulty } from "./types";
import type { BoardSize } from "@/lib/sudoku/geometry";

/** Share of the 9×9 base points a smaller board is worth. */
const SIZE_POINT_SCALE: Record<BoardSize, number> = { 4: 0.1, 6: 0.35, 9: 1 };

/** Seconds over which the time bonus decays to zero, by board size. */
const TIME_BONUS_WINDOW: Record<BoardSize, number> = { 4: 120, 6: 480, 9: 1200 };

/** Base points awarded for completing a puzzle, by difficulty. */
const BASE_POINTS: Record<Difficulty, number> = {
  easy: 1000,
  medium: 2000,
  hard: 3500,
  expert: 5500,
  master: 8000,
};

const POINTS_PER_CORRECT = 20;
const MISTAKE_PENALTY = 60;
const HINT_PENALTY = 100;

/** Live, in-progress score shown on the board. */
export function liveScore(opts: {
  difficulty: Difficulty;
  correctPlaced: number;
  mistakes: number;
  hintsUsed: number;
}): number {
  const raw =
    opts.correctPlaced * POINTS_PER_CORRECT -
    opts.mistakes * MISTAKE_PENALTY -
    opts.hintsUsed * HINT_PENALTY;
  return Math.max(0, raw);
}

/** Final score including a time bonus that decays as the solve takes longer. */
export function finalScore(opts: {
  difficulty: Difficulty;
  /** Board size; defaults to 9×9. */
  size?: BoardSize;
  elapsedSeconds: number;
  mistakes: number;
  hintsUsed: number;
}): number {
  const size = opts.size ?? 9;
  const base = Math.round(BASE_POINTS[opts.difficulty] * SIZE_POINT_SCALE[size]);
  // Time bonus: up to the base again, decaying to 0 over the size's window
  // (20 min on 9×9, 8 min on 6×6, 2 min on 4×4).
  const window = TIME_BONUS_WINDOW[size];
  const timeBonus = Math.max(
    0,
    Math.round(base * (1 - Math.min(opts.elapsedSeconds, window) / window)),
  );
  const penalties =
    opts.mistakes * MISTAKE_PENALTY + opts.hintsUsed * HINT_PENALTY;
  return Math.max(0, base + timeBonus - penalties);
}

export function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}
