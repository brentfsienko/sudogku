import type { GeneratedPuzzle } from "@/lib/sudoku/types";
import type { BoardSize } from "@/lib/sudoku/geometry";
import { isSoloFinished } from "@/lib/game/finishedSolo";
import { generateDailyPuzzle } from "./seed";

/**
 * Returns the PST/PDT calendar date of a moment (default: now) as "YYYY-MM-DD".
 * Uses Intl.DateTimeFormat so it respects Daylight Saving Time.
 */
export function getPSTDate(at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);

  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export { DAILY_SIZES, dayDifficulty } from "./seed";

/**
 * Deterministically generates the daily puzzle for a given PST date and size.
 * Same date and size always yield the same puzzle for all users.
 */
export function getDailyPuzzle(
  dateStr?: string,
  size: BoardSize = 9,
): GeneratedPuzzle {
  return generateDailyPuzzle(dateStr ?? getPSTDate(), size);
}

/**
 * The active solo ID for a date's daily: `daily-YYYY-MM-DD` for the 9×9 (as
 * before sizes), `daily-YYYY-MM-DD-s4` / `-s6` for the smaller boards.
 */
export function getDailyActiveId(dateStr?: string, size: BoardSize = 9): string {
  const date = dateStr ?? getPSTDate();
  return size === 9 ? `daily-${date}` : `daily-${date}-s${size}`;
}

/** Date and size from a daily active id, or null if it isn't one. */
export function parseDailyActiveId(
  activeId: string,
): { dateStr: string; size: BoardSize } | null {
  const m = /^daily-(\d{4}-\d{2}-\d{2})(?:-s([46]))?$/.exec(activeId);
  if (!m) return null;
  return { dateStr: m[1], size: m[2] ? (Number(m[2]) as BoardSize) : 9 };
}

/** Parse "YYYY-MM-DD" from a `daily-YYYY-MM-DD` active id, or null. */
export function dailyDateFromActiveId(activeId: string): string | null {
  return parseDailyActiveId(activeId)?.dateStr ?? null;
}

/**
 * True when this active id is a daily from a previous PST calendar day
 * (i.e. the next daily has already been released).
 */
export function isStaleDailyActiveId(
  activeId: string,
  today: string = getPSTDate(),
): boolean {
  const dateStr = dailyDateFromActiveId(activeId);
  return dateStr != null && dateStr < today;
}

/** Returns true if today's daily puzzle of this size has already been completed. */
export function isTodayComplete(size: BoardSize = 9): boolean {
  return isSoloFinished(getDailyActiveId(undefined, size));
}
