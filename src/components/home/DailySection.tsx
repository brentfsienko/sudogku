"use client";

import { useRouter } from "next/navigation";
import { getPSTDate, dayDifficulty } from "@/lib/daily/puzzle";
import { useDailyCompletion } from "@/lib/daily/useDailyCompletion";
import { formatDurationExact } from "@/lib/stats/progress";
import { DIFFICULTY_LABELS } from "@/lib/game/types";
import { homeSectionTitleClass } from "@/components/home/FriendListPanel";
import { CalendarIcon, CheckCircleIcon, XCircleIcon } from "@/components/icons";

type Props = {
  onViewLeaderboard: () => void;
};

export function DailySection({ onViewLeaderboard }: Props) {
  const router = useRouter();
  const dateStr = getPSTDate();
  const difficulty = dayDifficulty(dateStr);
  const diffLabel = DIFFICULTY_LABELS[difficulty];
  const { complete, solved, myTime, loading } = useDailyCompletion(dateStr);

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
        onClick={() => complete ? onViewLeaderboard() : router.push("/play/daily")}
        className="px-panel px-press flex w-full items-center gap-3 bg-[var(--list-panel)] px-4 py-3 text-left"
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center bg-[var(--primary-soft)] text-[var(--primary)]">
          <CalendarIcon />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="font-display text-sm font-bold text-[var(--foreground)]">
              {dateLabel}
            </p>
            {complete && solved && (
              <CheckCircleIcon className="h-4 w-4 shrink-0 text-green-500" />
            )}
            {complete && solved === false && (
              <XCircleIcon className="h-4 w-4 shrink-0 text-red-500" />
            )}
          </div>
          <p className="text-xs text-[var(--muted)]">
            {diffLabel}
            {complete && solved && myTime !== null && (
              <>
                {" · "}
                <span className="font-semibold text-[var(--primary)]">
                  {formatDurationExact(myTime)}
                </span>
              </>
            )}
            {complete && solved === false && (
              <span className="font-semibold text-red-500"> · Not solved</span>
            )}
          </p>
        </div>

        <span className="px-chip shrink-0 px-2.5 py-1.5">
          {complete ? "Leaderboard" : loading ? "…" : "Play"}
        </span>
      </button>
    </section>
  );
}
