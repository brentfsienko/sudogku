"use client";

import { useEffect, useState } from "react";
import {
  fetchLeaderboard,
  ensureDailyResultSynced,
  prefetchDailyDistribution,
  type DailyLeaderboardEntry,
} from "@/lib/daily/api";
import { DAILY_SIZES, getPSTDate } from "@/lib/daily/puzzle";
import { BOARD_SIZE_LABELS, type BoardSize } from "@/lib/sudoku/geometry";
import { loadDailyResultLocal } from "@/lib/daily/local";
import { formatDurationExact } from "@/lib/stats/progress";
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "@/components/icons";
import { mistakePenaltySeconds } from "@/lib/game/engine";
import { fetchMyPublicProfile } from "@/lib/friends/api";
import { DogAvatar } from "@/components/DogAvatar";
import type { Friend } from "@/lib/friends/types";
import type { PublicProfile } from "@/lib/friends/types";
import { DailyResultSheet } from "./DailyResultSheet";
import { onAppResume } from "@/lib/hooks/onAppResume";

// Dates/sizes whose local result is known to be in daily_results already.
const syncedResults = new Set<string>();

type Props = {
  friends: Friend[];
  myId: string;
  /** Your public profile, if already loaded (saves a request). */
  myProfile?: PublicProfile | null;
  initialDate?: string;
  /** Board size shown first (defaults to 9×9). */
  initialSize?: BoardSize;
};

function formatDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function addDays(dateStr: string, n: number): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const d = new Date(year, month - 1, day + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const MEDALS = ["🥇", "🥈", "🥉"];

function LeaderboardRow({
  entry,
  rank,
  isMe,
  profile,
  isLast,
  isFailed,
  onOpen,
}: {
  entry: DailyLeaderboardEntry;
  rank: number | null;
  isMe: boolean;
  profile: PublicProfile | undefined;
  isLast: boolean;
  isFailed: boolean;
  /** Set on your own row: tap to see your stats for this puzzle. */
  onOpen?: () => void;
}) {
  const name = profile?.username ?? (isMe ? "You" : "Unknown");
  const dogId = profile?.dogId ?? "golden";
  const medal = rank !== null ? (MEDALS[rank] ?? `${rank + 1}.`) : null;

  return (
    <li
      className={`flex items-center gap-3 px-4 py-3 ${!isLast ? "border-b border-[var(--border)]" : ""} ${isMe ? "bg-[var(--primary-soft)]" : ""} ${onOpen ? "cursor-pointer active:brightness-95" : ""}`}
      onClick={onOpen}
      onKeyDown={
        onOpen
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpen();
              }
            }
          : undefined
      }
      role={onOpen ? "button" : undefined}
      tabIndex={onOpen ? 0 : undefined}
      aria-label={onOpen ? "See your stats for this puzzle" : undefined}
    >
      {/* Rank / failure indicator */}
      <span className="w-6 shrink-0 text-center text-base leading-none">
        {isFailed ? (
          <XIcon className="mx-auto h-4 w-4 text-red-500" />
        ) : typeof medal === "string" && medal.length <= 2 ? (
          medal
        ) : (
          <span className="text-sm font-bold text-[var(--muted)]">{medal}</span>
        )}
      </span>

      {/* Avatar */}
      <DogAvatar dogId={dogId} username={name} size={36} bare />

      {/* Name + mistakes */}
      <div className="min-w-0 flex-1">
        <p className={`font-display text-sm font-bold leading-tight ${isMe ? "text-[var(--primary)]" : "text-[var(--foreground)]"}`}>
          {name}
          {isMe && <span className="ml-1 text-xs font-normal text-[var(--primary)]">(you)</span>}
        </p>
        {entry.mistakes > 0 && (
          <p className="text-[11px] text-[var(--muted)]">
            {entry.mistakes} {entry.mistakes === 1 ? "mistake" : "mistakes"}
            {" · "}+{mistakePenaltySeconds(entry.mistakes)}s
          </p>
        )}
      </div>

      {/* Time or "Not solved" */}
      {isFailed ? (
        <span className="text-sm font-semibold text-red-500">Not solved</span>
      ) : (
        <span className="font-display text-sm font-extrabold tabular-nums text-[var(--foreground)]">
          {formatDurationExact(entry.elapsedSeconds)}
        </span>
      )}
      {onOpen && (
        <ChevronRightIcon className="-mr-1 h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden />
      )}
    </li>
  );
}

/** Size filter for the daily board: 4×4 / 6×6 / 9×9. */
function SizeFilter({
  value,
  onChange,
}: {
  value: BoardSize;
  onChange: (size: BoardSize) => void;
}) {
  return (
    <div className="flex gap-2" role="tablist" aria-label="Puzzle size">
      {DAILY_SIZES.map((size) => {
        const active = size === value;
        return (
          <button
            key={size}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(size)}
            className={`font-pixel flex-1 rounded-md border-2 py-2 text-xs tracking-tighter transition active:scale-[0.98] ${
              active
                ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--foreground)]"
                : "border-[var(--border)] bg-white text-[var(--muted)]"
            }`}
          >
            {BOARD_SIZE_LABELS[size]}
          </button>
        );
      })}
    </div>
  );
}

export function DailyLeaderboard({
  friends,
  myId,
  myProfile: knownMyProfile,
  initialDate,
  initialSize,
}: Props) {
  const today = getPSTDate();
  const [viewingDate, setViewingDate] = useState(initialDate ?? today);
  const [size, setSize] = useState<BoardSize>(initialSize ?? 9);
  const [entries, setEntries] = useState<DailyLeaderboardEntry[]>([]);
  const [profiles, setProfiles] = useState<Map<string, PublicProfile>>(new Map());
  const [loading, setLoading] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);
  const [syncHint, setSyncHint] = useState<string | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);

  const friendIds = friends.map((f) => f.userId);

  useEffect(() => {
    if (!myId) {
      setLoading(true);
      return;
    }
    setLoading(true);
    setSyncHint(null);

    let cancelled = false;
    void (async () => {
      // Recover local completions that never made it to daily_results.
      // Only a result saved on this device can be missing from the cloud,
      // and once it's there it stays there.
      const syncKey = `${viewingDate}:${size}`;
      const local =
        viewingDate === today ? loadDailyResultLocal(viewingDate, size) : null;
      if (local && !syncedResults.has(syncKey)) {
        const synced = await ensureDailyResultSynced(viewingDate, size);
        if (synced.ok) syncedResults.add(syncKey);
        else if (!cancelled) {
          setSyncHint(synced.error ?? "Couldn't sync your score. Tap retry.");
        }
      }
      if (cancelled) return;

      // The friends list already carries each friend's name and pup.
      const [results, myProfile] = await Promise.all([
        fetchLeaderboard(viewingDate, friendIds, myId, size),
        knownMyProfile ?? fetchMyPublicProfile(myId),
      ]);
      if (cancelled) return;

      const profileMap = new Map<string, PublicProfile>();
      if (myProfile) profileMap.set(myId, myProfile);
      for (const f of friends) profileMap.set(f.userId, f);

      // Preload your time curve so tapping your row opens it instantly.
      const mine = results.find((e) => e.userId === myId);
      if (mine?.solved) {
        prefetchDailyDistribution(viewingDate, mine.elapsedSeconds, size);
      }

      setEntries(results);
      setProfiles(profileMap);
      if (results.some((e) => e.userId === myId)) setSyncHint(null);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [viewingDate, size, myId, friendIds.join(","), reloadToken, today]); // eslint-disable-line react-hooks/exhaustive-deps

  // Friends' new times when the app comes back (throttled).
  useEffect(() => onAppResume(() => setReloadToken((n) => n + 1)), []);

  const canGoForward = viewingDate < today;

  const solvedEntries = entries.filter((e) => e.solved);
  const failedEntries = entries.filter((e) => !e.solved);
  const myEntry = entries.find((e) => e.userId === myId) ?? null;
  const myRankIdx = solvedEntries.findIndex((e) => e.userId === myId);
  const openMine = () => setStatsOpen(true);
  const missingMine =
    !loading &&
    viewingDate === today &&
    !entries.some((e) => e.userId === myId) &&
    loadDailyResultLocal(viewingDate, size) != null;

  return (
    <div className="flex flex-col gap-3">
      {/* Date navigation */}
      <div className="flex items-center justify-between rounded-md bg-[var(--list-panel)] px-4 py-2.5">
        <button
          onClick={() => setViewingDate((d) => addDays(d, -1))}
          className="rounded-md p-1.5 text-[var(--primary)] active:bg-black/5"
          aria-label="Previous day"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>

        <div className="text-center">
          <p className="font-display text-sm font-bold text-[var(--foreground)]">
            {formatDate(viewingDate)}
          </p>
          {viewingDate === today && (
            <p className="text-[11px] text-[var(--primary)] font-semibold">Today</p>
          )}
        </div>

        <button
          onClick={() => setViewingDate((d) => addDays(d, 1))}
          disabled={!canGoForward}
          className="rounded-md p-1.5 text-[var(--primary)] disabled:opacity-30 active:bg-black/5"
          aria-label="Next day"
        >
          <ChevronRightIcon className="h-5 w-5" />
        </button>
      </div>

      <SizeFilter value={size} onChange={setSize} />

      {(syncHint || missingMine) && (
        <button
          type="button"
          onClick={() => setReloadToken((n) => n + 1)}
          className="px-panel px-press rounded-md bg-white px-4 py-3 text-left active:bg-[var(--surface-soft)]"
        >
          <p className="font-display text-sm font-bold text-[var(--foreground)]">
            Your score isn’t on the board yet
          </p>
          <p className="text-xs text-[var(--muted)]">
            {syncHint ?? "Tap to sync your daily time."}
          </p>
        </button>
      )}

      {/* Leaderboard rows */}
      <div className="rounded-md bg-[var(--list-panel)] overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-10 text-sm text-[var(--muted)]">
            Loading…
          </div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 py-10">
            <p className="text-sm font-semibold text-[var(--muted)]">No results yet</p>
            <p className="text-xs text-[var(--muted)]">
              Be the first to complete {viewingDate === today ? "today's" : "this"}{" "}
              {BOARD_SIZE_LABELS[size]} puzzle!
            </p>
          </div>
        ) : (
          <ul>
            {solvedEntries.map((entry, i) => (
              <LeaderboardRow
                key={entry.userId}
                entry={entry}
                rank={i}
                isMe={entry.userId === myId}
                profile={profiles.get(entry.userId)}
                isLast={i === entries.length - 1}
                isFailed={false}
                onOpen={entry.userId === myId ? openMine : undefined}
              />
            ))}

            {/* Divider between solvers and failures */}
            {failedEntries.length > 0 && solvedEntries.length > 0 && (
              <li className="border-t border-[var(--border)] px-4 py-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Did not solve
                </p>
              </li>
            )}

            {failedEntries.map((entry, i) => (
              <LeaderboardRow
                key={entry.userId}
                entry={entry}
                rank={null}
                isMe={entry.userId === myId}
                profile={profiles.get(entry.userId)}
                isLast={i === failedEntries.length - 1}
                isFailed={true}
                onOpen={entry.userId === myId ? openMine : undefined}
              />
            ))}
          </ul>
        )}
      </div>

      {statsOpen && myEntry && (
        <DailyResultSheet
          entry={myEntry}
          dateStr={viewingDate}
          size={size}
          rank={myRankIdx >= 0 ? myRankIdx : null}
          solvedCount={solvedEntries.length}
          onClose={() => setStatsOpen(false)}
        />
      )}
    </div>
  );
}
