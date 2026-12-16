"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { DailyLeaderboardEntry } from "@/lib/daily/api";
import { dayDifficulty } from "@/lib/daily/puzzle";
import { BOARD_SIZE_LABELS, type BoardSize } from "@/lib/sudoku/geometry";
import { DailyTimeCurve } from "@/components/board/DailyTimeCurve";
import { DIFFICULTY_LABELS } from "@/lib/game/types";
import { mistakePenaltySeconds } from "@/lib/game/engine";
import { formatDurationExact } from "@/lib/stats/progress";

type Props = {
  entry: DailyLeaderboardEntry;
  dateStr: string;
  /** Board size of this daily (defaults to 9×9). */
  size?: BoardSize;
  /** 0-based place among solvers on this leaderboard; null if not solved. */
  rank: number | null;
  /** How many solved on this leaderboard (you + friends). */
  solvedCount: number;
  onClose: () => void;
};

function ordinal(n: number) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

function longDate(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <span className="text-[var(--muted)]">{label}</span>
      <span className="font-display font-bold text-[var(--foreground)]">{value}</span>
    </div>
  );
}

/** Your stats for one daily puzzle, opened from your leaderboard row. */
export function DailyResultSheet({
  entry,
  dateStr,
  size = 9,
  rank,
  solvedCount,
  onClose,
}: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const penalty = mistakePenaltySeconds(entry.mistakes);

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-5 backdrop-blur-sm animate-float-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Your daily stats"
    >
      <div
        className="animate-pop max-h-full w-full max-w-sm overflow-y-auto px-dialog bg-[var(--surface)] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-center">
          <h2 className="font-pixel text-base text-[var(--foreground)] tracking-tighter">
            Your daily
          </h2>
          <p className="text-sm text-[var(--muted)]">
            {longDate(dateStr)} · {BOARD_SIZE_LABELS[size]}{" "}
            {DIFFICULTY_LABELS[dayDifficulty(dateStr, size)]}
          </p>
        </div>

        <div className="mt-4 rounded-md bg-[var(--surface-soft)] px-4 py-2">
          <Row
            label="Time"
            value={entry.solved ? formatDurationExact(entry.elapsedSeconds) : "Not solved"}
          />
          <Row label="Mistakes" value={`${entry.mistakes}`} />
          {penalty > 0 && <Row label="Time penalty" value={`+${penalty}s`} />}
          {rank != null && solvedCount > 1 && (
            <Row label="Among friends" value={`${ordinal(rank + 1)} of ${solvedCount}`} />
          )}
        </div>

        {entry.solved && entry.elapsedSeconds > 0 && (
          <DailyTimeCurve dateStr={dateStr} mySeconds={entry.elapsedSeconds} size={size} />
        )}

        <button
          type="button"
          onClick={onClose}
          className="px-btn font-display mt-5 w-full rounded-md bg-[var(--primary)] py-3 text-lg font-extrabold text-white"
        >
          Done
        </button>
      </div>
    </div>,
    document.body,
  );
}
