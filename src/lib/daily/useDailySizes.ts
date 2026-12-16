"use client";

import type { BoardSize } from "@/lib/sudoku/geometry";
import { useDailyCompletion, type DailyCompletion } from "./useDailyCompletion";

export type DailySizesCompletion = Record<BoardSize, DailyCompletion> & {
  /** Every size finished (solved or given up) today. */
  allComplete: boolean;
  /** At least one size finished today. */
  anyComplete: boolean;
  loading: boolean;
};

/** Today's completion for each daily size (4×4, 6×6, 9×9). */
export function useDailySizesCompletion(dateStr: string): DailySizesCompletion {
  const s4 = useDailyCompletion(dateStr, 4);
  const s6 = useDailyCompletion(dateStr, 6);
  const s9 = useDailyCompletion(dateStr, 9);
  return {
    4: s4,
    6: s6,
    9: s9,
    allComplete: s4.complete && s6.complete && s9.complete,
    anyComplete: s4.complete || s6.complete || s9.complete,
    loading: s4.loading || s6.loading || s9.loading,
  };
}
