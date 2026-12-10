"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
  getDailyActiveId,
  getDailyPuzzle,
  getPSTDate,
} from "@/lib/daily/puzzle";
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

function buildInitialSnapshot(activeId: string): GameSnapshot {
  const saved = loadActiveSolo(activeId);
  if (saved && isActiveSolo(saved.snapshot)) {
    // Always enforce penalty mode for daily — no heart limit, even for snapshots
    // saved before this feature was introduced.
    return { ...saved.snapshot, maxMistakes: null };
  }

  const dateStr = getPSTDate();
  const puzzle = getDailyPuzzle(dateStr);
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
  streak,
  savedBones,
  onExit,
  onDone,
}: {
  activeId: string;
  dateStr: string;
  streak: number;
  savedBones: number;
  onExit: () => void;
  onDone: () => void;
}) {
  useTrackRedditGameStart("daily");
  const [snapshot] = useState(() => buildInitialSnapshot(activeId));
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
            elapsedSeconds,
            mistakes,
            hintsUsed,
            squaresFilled,
            bonesFound,
            daily: true,
          },
          { activeId },
        );

        saveDailyResultLocal(dateStr, solved ? elapsedSeconds : 0, solved);
        const submitted = await submitDailyResult(
          dateStr,
          elapsedSeconds,
          mistakes,
          solved,
          solved ? snapshot.solution : undefined,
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

function DailyInner() {
  const router = useRouter();
  const dateStr = getPSTDate();
  const activeId = getDailyActiveId(dateStr);

  const [wallet, setWallet] = useState({ streak: 0, bones: 0 });
  const [userId, setUserId] = useState<string | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const { complete, loading: checkingDone } = useDailyCompletion(dateStr);
  const [gate, setGate] = useState<"wait" | "play" | "done">("wait");
  const [myTime, setMyTime] = useState<number | null>(null);

  // Reopening a finished daily lands on the leaderboard: show the time curve
  // there too, from your saved result.
  useEffect(() => {
    if (gate !== "done") return;
    let active = true;
    void fetchMyDailyResult(dateStr).then((r) => {
      if (active && r?.solved && r.elapsedSeconds > 0) setMyTime(r.elapsedSeconds);
    });
    return () => {
      active = false;
    };
  }, [gate, dateStr]);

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
            <h1 className="font-display text-xl font-extrabold text-[var(--foreground)]">
              Daily Leaderboard
            </h1>
            <button
              onClick={() => router.push("/?tab=friends&sub=daily")}
              className="text-sm font-semibold text-[var(--primary)]"
            >
              Done
            </button>
          </div>
          {myTime != null && (
            <div className="mb-4 rounded-lg bg-[var(--surface)] px-4 pb-4 pt-1 shadow-sm">
              <DailyTimeCurve dateStr={dateStr} mySeconds={myTime} />
            </div>
          )}
          <DailyLeaderboard
            friends={friends}
            myId={userId ?? ""}
            initialDate={dateStr}
          />
        </div>
      </div>
    );
  }

  return (
    <DailyGame
      activeId={activeId}
      dateStr={dateStr}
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
