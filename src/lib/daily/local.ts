"use client";

/**
 * Local fallback storage for daily puzzle results.
 * Stores { elapsedSeconds, solved } per date so the home tab can display
 * the user's result even if the Supabase daily_results table is unavailable.
 */
import { scopedKey } from "@/lib/auth/storageScope";
import type { BoardSize } from "@/lib/sudoku/geometry";

const KEY_PREFIX = "sudogku-daily-result-";

export type DailyLocalResult = { elapsedSeconds: number; solved: boolean };

/** 9×9 keeps its pre-sizes key; small boards add `-s4` / `-s6`. */
function resultKey(dateStr: string, size: BoardSize): string {
  return scopedKey(`${KEY_PREFIX}${dateStr}${size === 9 ? "" : `-s${size}`}`);
}

export function saveDailyResultLocal(
  dateStr: string,
  elapsedSeconds: number,
  solved: boolean,
  size: BoardSize = 9,
): void {
  if (typeof window === "undefined") return;
  try {
    const val: DailyLocalResult = { elapsedSeconds, solved };
    localStorage.setItem(resultKey(dateStr, size), JSON.stringify(val));
  } catch {
    // ignore quota
  }
}

export function loadDailyResultLocal(
  dateStr: string,
  size: BoardSize = 9,
): DailyLocalResult | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(resultKey(dateStr, size));
    if (!raw) return null;
    // Backward-compat: old format stored a plain number (always assumed solved).
    const n = Number(raw);
    if (Number.isFinite(n)) return { elapsedSeconds: n, solved: true };
    return JSON.parse(raw) as DailyLocalResult;
  } catch {
    return null;
  }
}
