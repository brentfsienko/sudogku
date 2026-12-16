"use client";

import { useRouter } from "next/navigation";
import { DAILY_SIZES, getPSTDate } from "@/lib/daily/puzzle";
import { useDailySizesCompletion } from "@/lib/daily/useDailySizes";
import { formatDurationExact } from "@/lib/stats/progress";
import { BOARD_SIZE_LABELS } from "@/lib/sudoku/geometry";
import { homeSectionTitleClass } from "@/components/home/FriendListPanel";
import { CalendarIcon, CheckCircleIcon, XCircleIcon } from "@/components/icons";

type Props = {
  onViewLeaderboard: () => void;
};

export function DailySection({ onViewLeaderboard }: Props) {
  const router = useRouter();
  const dateStr = getPSTDate();
  const sizes = useDailySizesCompletion(dateStr);

  const [year, month, day] = dateStr.split("-").map(Number);
  const dateLabel = new Date(year, month - 1, day).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  return (
    <section className="mb-5">
      <h2 className={`${homeSectionTitleClass} mb-2.5`}>Daily Challenge</h2>

      <button
        type="button"
        onClick={() =>
          sizes.allComplete ? onViewLeaderboard() : router.push("/play/daily")
        }
        className="px-panel px-press flex w-full items-center gap-3 bg-[var(--list-panel)] px-4 py-3 text-left"
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center bg-[var(--primary-soft)] text-[var(--primary)]">
          <CalendarIcon />
        </div>

        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold text-[var(--foreground)]">
            {dateLabel}
          </p>
          {/* One mark per size: green check solved, red X not solved, empty to play. */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {DAILY_SIZES.map((size) => {
              const c = sizes[size];
              const solved = c.complete && c.solved !== false;
              const failed = c.complete && c.solved === false;
              return (
                <span
                  key={size}
                  className="flex items-center gap-1 text-xs text-[var(--muted)]"
                  title={
                    solved && c.myTime != null
                      ? `${BOARD_SIZE_LABELS[size]} solved in ${formatDurationExact(c.myTime)}`
                      : undefined
                  }
                >
                  {solved ? (
                    <CheckCircleIcon className="h-3.5 w-3.5 shrink-0 text-green-500" />
                  ) : failed ? (
                    <XCircleIcon className="h-3.5 w-3.5 shrink-0 text-red-500" />
                  ) : (
                    <span
                      aria-hidden
                      className="inline-block h-3 w-3 shrink-0 border-2 border-[var(--border)] bg-white"
                    />
                  )}
                  <span
                    className={`font-semibold ${solved ? "text-[var(--foreground)]" : ""}`}
                  >
                    {BOARD_SIZE_LABELS[size]}
                  </span>
                  <span className="sr-only">
                    {solved ? "solved" : failed ? "not solved" : "not played"}
                  </span>
                </span>
              );
            })}
          </div>
        </div>

        <span className="px-chip shrink-0 px-2.5 py-1.5">
          {sizes.allComplete
            ? "Leaderboard"
            : sizes.loading && !sizes.anyComplete
              ? "…"
              : "Play"}
        </span>
      </button>
    </section>
  );
}
