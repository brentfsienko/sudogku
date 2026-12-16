"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GameScreen } from "@/components/board/GameScreen";
import {
  isActiveSolo,
  loadActiveSolo,
  upsertActiveSolo,
} from "@/lib/game/activeSolo";
import { createSnapshot, useLocalGame, type GameSnapshot } from "@/lib/game/store";
import { getProfile } from "@/lib/profile";
import {
  abandonSoloGame,
  loadUserData,
  recordSoloGame,
  STATS_UPDATED_EVENT,
} from "@/lib/stats/store";
import { loadLocal } from "@/lib/stats/local";
import { liveStreak } from "@/lib/stats/types";
import {
  DAILY_SIZES,
  dayDifficulty,
  getDailyActiveId,
  getDailyPuzzle,
  getPSTDate,
} from "@/lib/daily/puzzle";
import { useDailySizesCompletion } from "@/lib/daily/useDailySizes";
import {
  BOARD_SIZE_LABELS,
  isBoardSize,
  type BoardSize,
} from "@/lib/sudoku/geometry";
import { DIFFICULTY_LABELS } from "@/lib/game/types";
import { formatDurationExact } from "@/lib/stats/progress";
import {
  CheckCircleIcon,
  ChevronLeftIcon,
  XCircleIcon,
} from "@/components/icons";
import { fetchMyDailyResult, submitDailyResult } from "@/lib/daily/api";
import { DailyTimeCurve } from "@/components/board/DailyTimeCurve";
import { saveDailyResultLocal } from "@/lib/daily/local";
import { useDailyCompletion } from "@/lib/daily/useDailyCompletion";
import { DailyLeaderboard } from "@/components/home/DailyLeaderboard";
import { LoadingPaws } from "@/app/play/page";
import { fetchFriends } from "@/lib/friends/api";
import { getSupabase } from "@/lib/supabase/client";
import type { Friend } from "@/lib/friends/types";
import { useTrackRedditGameStart } from "@/lib/analytics/useTrackRedditGameStart";
import { useIsClient } from "@/lib/hooks/useIsClient";

function buildInitialSnapshot(activeId: string, size: BoardSize): GameSnapshot {
  const saved = loadActiveSolo(activeId);
  if (saved && isActiveSolo(saved.snapshot)) {
    // Always enforce penalty mode for daily — no heart limit, even for snapshots
    // saved before this feature was introduced.
    return { ...saved.snapshot, maxMistakes: null };
  }

  const dateStr = getPSTDate();
  const puzzle = getDailyPuzzle(dateStr, size);
  return createSnapshot({
    puzzle: puzzle.puzzle,
    solution: puzzle.solution,
    difficulty: puzzle.difficulty,
    mode: "single",
    maxMistakes: null,
  });
}

/**
 * Renders the daily puzzle game.
 *
 * After the game ends, ResultsOverlay Home calls onDone() → friends/daily tab.
 * Mid-game back-button taps call onExit() → home.
 */
function DailyGame({
  activeId,
  dateStr,
  size,
  streak,
  savedBones,
  onExit,
  onDone,
}: {
  activeId: string;
  dateStr: string;
  size: BoardSize;
  streak: number;
  savedBones: number;
  onExit: () => void;
  onDone: () => void;
}) {
  useTrackRedditGameStart("daily");
  const [snapshot] = useState(() => buildInitialSnapshot(activeId, size));
  const [me] = useState(() => {
    const p = getProfile();
    return { name: p.username, dogId: p.dogId, role: "player-1" as const };
  });

  const controller = useLocalGame(snapshot);
  const controllerRef = useRef(controller);
  controllerRef.current = controller;

  const finishedRef = useRef(false);

  useEffect(() => {
    if (!isActiveSolo(controller.snapshot)) return;
    const id = setTimeout(() => {
      const s = controllerRef.current.snapshot;
      if (!isActiveSolo(s)) return;
      upsertActiveSolo(s, activeId);
    }, 250);
    return () => clearTimeout(id);
  }, [controller.snapshot, activeId]);

  useEffect(() => {
    return () => {
      const s = controllerRef.current.snapshot;
      if (isActiveSolo(s)) upsertActiveSolo(s, activeId, { pauseIfPlaying: true });
    };
  }, [activeId]);

  // Save a paused copy right away when the app is backgrounded — the debounced
  // save above may never run if the OS freezes or kills the tab.
  useEffect(() => {
    const persistPaused = () => {
      if (document.visibilityState !== "hidden") return;
      const s = controllerRef.current.snapshot;
      if (isActiveSolo(s)) upsertActiveSolo(s, activeId, { pauseIfPlaying: true });
    };
    document.addEventListener("visibilitychange", persistPaused);
    window.addEventListener("pagehide", persistPaused);
    return () => {
      document.removeEventListener("visibilitychange", persistPaused);
      window.removeEventListener("pagehide", persistPaused);
    };
  }, [activeId]);

  // Called when the user taps the back button (mid-game) or Home in the overlay.
  const handleExit = () => {
    const s = controller.snapshot;
    if (isActiveSolo(s)) upsertActiveSolo(s, activeId, { pauseIfPlaying: true });

    if (s.status === "done" || finishedRef.current) {
      onDone();
    } else {
      onExit();
    }
  };

  const abandonAndExit = () => {
    void (async () => {
      await abandonSoloGame(activeId, controller.snapshot);
      finishedRef.current = true;
      onDone();
    })();
  };

  return (
    <GameScreen
      controller={controller}
      me={me}
      streak={streak}
      savedBones={savedBones}
      analyticsMode="daily"
      dailyDate={dateStr}
      onExit={handleExit}
      onAbandon={abandonAndExit}
      // No rematch for daily — the overlay will only show the Home button.
      onFinish={async ({
        solved,
        score,
        elapsedSeconds,
        mistakes,
        hintsUsed,
        squaresFilled,
        bonesFound,
      }) => {
        await recordSoloGame(
          {
            won: solved,
            score,
            difficulty: snapshot.difficulty,
            size,
            elapsedSeconds,
            mistakes,
            hintsUsed,
            squaresFilled,
            bonesFound,
            daily: true,
          },
          { activeId },
        );

        saveDailyResultLocal(dateStr, solved ? elapsedSeconds : 0, solved, size);
        const submitted = await submitDailyResult(
          dateStr,
          elapsedSeconds,
          mistakes,
          solved,
          solved ? snapshot.solution : undefined,
          size,
        );
        if (!submitted.ok) {
          console.warn("[daily] submit failed:", submitted.error);
          await new Promise((r) => setTimeout(r, 800));
          const retry = await submitDailyResult(
            dateStr,
            elapsedSeconds,
            mistakes,
            solved,
            solved ? snapshot.solution : undefined,
            size,
          );
          if (!retry.ok) {
            console.warn("[daily] submit retry failed:", retry.error);
          }
        }

        finishedRef.current = true;
      }}
    />
  );
}

function longDateLabel(dateStr: string) {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

/**
 * Today's three dailies (4×4, 6×6, 9×9): pick one to play, or open its
 * leaderboard once it's done.
 */
function DailyPicker() {
  const router = useRouter();
  const dateStr = getPSTDate();
  const sizes = useDailySizesCompletion(dateStr);
  const [inProgress] = useState(
    () =>
      new Set(
        DAILY_SIZES.filter((size) => {
          const saved = loadActiveSolo(getDailyActiveId(dateStr, size));
          return saved != null && isActiveSolo(saved.snapshot);
        }),
      ),
  );

  return (
    <div className="flex min-h-dvh flex-1 flex-col items-center bg-[var(--background)] p-4 pt-safe">
      <div className="w-full max-w-md pt-2">
        <div className="mb-5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.push("/")}
            className="flex h-9 w-9 items-center justify-center px-panel px-press bg-white text-[var(--paw)]"
            aria-label="Back"
          >
            <ChevronLeftIcon width={22} height={22} />
          </button>
          <div>
            <h1 className="font-pixel text-base tracking-tighter text-[var(--foreground)]">
              Daily Challenge
            </h1>
            <p className="text-xs text-[var(--muted)]">{longDateLabel(dateStr)}</p>
          </div>
        </div>

        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
          Pick a size
        </p>
        <div className="flex flex-col gap-2">
          {DAILY_SIZES.map((size) => {
            const c = sizes[size];
            const difficulty = DIFFICULTY_LABELS[dayDifficulty(dateStr, size)];
            let status: ReactNode = (
              <span className="text-[var(--muted)]">
                {inProgress.has(size) ? "In progress" : "Not played yet"}
              </span>
            );
            if (c.complete && c.solved !== false) {
              status = (
                <span className="font-semibold text-[var(--primary)]">
                  Solved{c.myTime != null ? ` in ${formatDurationExact(c.myTime)}` : ""}
                </span>
              );
            } else if (c.complete) {
              status = <span className="font-semibold text-red-500">Not solved</span>;
            }
            return (
              <button
                key={size}
                type="button"
                onClick={() => router.push(`/play/daily?s=${size}`)}
                className="px-panel px-press flex w-full items-center gap-3 bg-white px-4 py-3 text-left"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center bg-[var(--primary-soft)] font-pixel text-[11px] tracking-tighter text-[var(--primary)]">
                  {BOARD_SIZE_LABELS[size]}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="font-display text-sm font-bold text-[var(--foreground)]">
                      {BOARD_SIZE_LABELS[size]} · {difficulty}
                    </p>
                    {c.complete && c.solved !== false && (
                      <CheckCircleIcon className="h-4 w-4 shrink-0 text-green-500" />
                    )}
                    {c.complete && c.solved === false && (
                      <XCircleIcon className="h-4 w-4 shrink-0 text-red-500" />
                    )}
                  </div>
                  <p className="text-xs">{c.loading && !c.complete ? "…" : status}</p>
                </div>
                <span className="px-chip shrink-0 px-2.5 py-1.5">
                  {c.complete ? "Leaderboard" : inProgress.has(size) ? "Resume" : "Play"}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-4 text-center text-[11px] text-[var(--muted)]">
          Everyone gets the same three puzzles. A new set drops at midnight Pacific.
        </p>
      </div>
    </div>
  );
}

/**
 * Saves and results live in localStorage, so the picker and the board are only
 * built in the browser: the server and hydration render the loading screen.
 */
function DailyInner() {
  const isClient = useIsClient();
  return isClient ? <DailyClient /> : <LoadingPaws />;
}

function DailyClient() {
  const params = useSearchParams();
  const raw = Number(params.get("s"));
  if (!isBoardSize(raw)) return <DailyPicker />;
  return <DailySizeScreen key={raw} size={raw} />;
}

function DailySizeScreen({ size }: { size: BoardSize }) {
  const router = useRouter();
  const dateStr = getPSTDate();
  const activeId = getDailyActiveId(dateStr, size);

  const [wallet, setWallet] = useState({ streak: 0, bones: 0 });
  const [userId, setUserId] = useState<string | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const { complete, loading: checkingDone } = useDailyCompletion(dateStr, size);
  const [gate, setGate] = useState<"wait" | "play" | "done">("wait");
  const [myTime, setMyTime] = useState<number | null>(null);

  // Reopening a finished daily lands on the leaderboard: show the time curve
  // there too, from your saved result.
  useEffect(() => {
    if (gate !== "done") return;
    let active = true;
    void fetchMyDailyResult(dateStr, size).then((r) => {
      if (active && r?.solved && r.elapsedSeconds > 0) setMyTime(r.elapsedSeconds);
    });
    return () => {
      active = false;
    };
  }, [gate, dateStr, size]);

  useEffect(() => {
    if (gate !== "wait" || checkingDone) return;
    setGate(complete ? "done" : "play");
  }, [checkingDone, complete, gate]);

  useEffect(() => {
    void loadUserData().then((d) => {
      setWallet({ streak: liveStreak(d.solo), bones: d.bones ?? 0 });
    });

    void (async () => {
      const session = await getSupabase()?.auth.getSession();
      const uid = session?.data.session?.user?.id ?? null;
      setUserId(uid);
      if (uid) {
        const f = await fetchFriends(uid);
        setFriends(f);
      }
    })();
  }, []);

  useEffect(() => {
    const onStats = () => {
      const d = loadLocal();
      setWallet({ streak: liveStreak(d.solo), bones: d.bones ?? 0 });
    };
    window.addEventListener(STATS_UPDATED_EVENT, onStats);
    return () => window.removeEventListener(STATS_UPDATED_EVENT, onStats);
  }, []);

  if (gate === "wait") {
    return <LoadingPaws />;
  }

  if (gate === "done") {
    return (
      <div className="flex min-h-dvh flex-1 flex-col items-center bg-[var(--background)] p-4 pt-safe">
        <div className="w-full max-w-md pt-8">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => router.push("/play/daily")}
                className="flex h-9 w-9 items-center justify-center px-panel px-press bg-white text-[var(--paw)]"
                aria-label="Back to daily sizes"
              >
                <ChevronLeftIcon width={22} height={22} />
              </button>
              <h1 className="font-pixel text-base text-[var(--foreground)] tracking-tighter">
                Daily Leaderboard
              </h1>
            </div>
            <button
              onClick={() => router.push("/?tab=friends&sub=daily")}
              className="text-sm font-semibold text-[var(--primary)]"
            >
              Done
            </button>
          </div>
          {myTime != null && (
            <div className="mb-4 px-panel bg-[var(--surface)] px-4 pb-4 pt-1">
              <DailyTimeCurve dateStr={dateStr} mySeconds={myTime} size={size} />
            </div>
          )}
          <DailyLeaderboard
            friends={friends}
            myId={userId ?? ""}
            initialDate={dateStr}
            initialSize={size}
          />
        </div>
      </div>
    );
  }

  return (
    <DailyGame
      activeId={activeId}
      dateStr={dateStr}
      size={size}
      streak={wallet.streak}
      savedBones={wallet.bones}
      onExit={() => router.push("/")}
      onDone={() => router.push("/?tab=friends&sub=daily")}
    />
  );
}

export default function DailyPage() {
  return (
    <Suspense fallback={<LoadingPaws />}>
      <DailyInner />
    </Suspense>
  );
}
