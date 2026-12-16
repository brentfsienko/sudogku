"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GameScreen } from "@/components/board/GameScreen";
import {
  isActiveSolo,
  loadActiveSolo,
  loadLatestActiveSolo,
  newActiveSoloId,
  removeActiveSolo,
  upsertActiveSolo,
} from "@/lib/game/activeSolo";
import { createSnapshot, useLocalGame, type GameSnapshot } from "@/lib/game/store";
import { generatePuzzle } from "@/lib/sudoku/generator";
import { clampDifficulty, DIFFICULTIES, type Difficulty } from "@/lib/game/types";
import { boardSizeOf } from "@/lib/game/engine";
import { parseBoardSize, type BoardSize } from "@/lib/sudoku/geometry";
import { getProfile } from "@/lib/profile";
import {
  abandonSoloGame,
  loadUserData,
  recordSoloGame,
  STATS_UPDATED_EVENT,
} from "@/lib/stats/store";
import { loadLocal } from "@/lib/stats/local";
import { liveStreak } from "@/lib/stats/types";
import { useTrackRedditGameStart } from "@/lib/analytics/useTrackRedditGameStart";
import { useIsClient } from "@/lib/hooks/useIsClient";

function parseDifficulty(value: string | null): Difficulty {
  return DIFFICULTIES.includes(value as Difficulty)
    ? (value as Difficulty)
    : "medium";
}

function resolveResumeId(resumeParam: string | null): string | null {
  if (!resumeParam) return null;
  if (resumeParam === "1") return loadLatestActiveSolo()?.id ?? null;
  return loadActiveSolo(resumeParam) ? resumeParam : null;
}

function initialState(
  playId: string,
  difficulty: Difficulty,
  size: BoardSize,
): GameSnapshot {
  const saved = loadActiveSolo(playId);
  if (saved) {
    if (!isActiveSolo(saved.snapshot)) {
      removeActiveSolo(playId);
    } else {
      return saved.snapshot;
    }
  }
  const puzzle = generatePuzzle(clampDifficulty(difficulty, size), Math.random, size);
  return createSnapshot({
    puzzle: puzzle.puzzle,
    solution: puzzle.solution,
    difficulty: puzzle.difficulty,
    mode: "single",
  });
}

function SoloGame({
  activeId,
  difficulty,
  size,
  streak,
  savedBones,
  onExit,
  onRematch,
  onWalletSync,
}: {
  activeId: string;
  difficulty: Difficulty;
  size: BoardSize;
  streak: number;
  savedBones: number;
  onExit: () => void;
  onRematch: () => void;
  onWalletSync: () => void;
}) {
  useTrackRedditGameStart("solo");
  const [snapshot] = useState(() => initialState(activeId, difficulty, size));
  const [me] = useState(() => {
    const p = getProfile();
    return { name: p.username, dogId: p.dogId, role: "player-1" as const };
  });

  const controller = useLocalGame(snapshot);
  const controllerRef = useRef(controller);
  controllerRef.current = controller;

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

  const persistAndExit = () => {
    const s = controller.snapshot;
    if (isActiveSolo(s)) upsertActiveSolo(s, activeId, { pauseIfPlaying: true });
    onExit();
  };

  const abandonAndExit = () => {
    void (async () => {
      const s = controller.snapshot;
      await abandonSoloGame(activeId, s);
      onWalletSync();
      onExit();
    })();
  };

  return (
    <GameScreen
      controller={controller}
      me={me}
      streak={streak}
      savedBones={savedBones}
      analyticsMode="solo"
      onExit={persistAndExit}
      onAbandon={abandonAndExit}
      onRematch={onRematch}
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
            size: boardSizeOf(snapshot.puzzle),
            elapsedSeconds,
            mistakes,
            hintsUsed,
            squaresFilled,
            bonesFound,
          },
          { activeId },
        );
        onWalletSync();
      }}
    />
  );
}

/**
 * The puzzle is random (or resumed from localStorage), so it is only built in
 * the browser: the server and hydration render the loading screen.
 */
function PlayInner() {
  const isClient = useIsClient();
  return isClient ? <PlayClient /> : <LoadingPaws />;
}

function PlayClient() {
  const router = useRouter();
  const params = useSearchParams();
  const resumeParam = params.get("resume");
  const difficulty = parseDifficulty(params.get("d"));
  const size = parseBoardSize(params.get("s"));
  const [round, setRound] = useState(0);
  const [wallet, setWallet] = useState({ streak: 0, bones: 0 });

  const [playId, setPlayId] = useState(
    () => resolveResumeId(resumeParam) ?? newActiveSoloId(),
  );

  const syncWallet = () => {
    const d = loadLocal();
    setWallet({ streak: liveStreak(d.solo), bones: d.bones ?? 0 });
  };

  useEffect(() => {
    void loadUserData().then((d) => {
      setWallet({ streak: liveStreak(d.solo), bones: d.bones ?? 0 });
    });
  }, [round]);

  useEffect(() => {
    const onStats = () => syncWallet();
    window.addEventListener(STATS_UPDATED_EVENT, onStats);
    return () => window.removeEventListener(STATS_UPDATED_EVENT, onStats);
  }, []);

  return (
    <SoloGame
      key={`${playId}-${round}`}
      activeId={playId}
      difficulty={difficulty}
      size={size}
      streak={wallet.streak}
      savedBones={wallet.bones}
      onExit={() => router.push("/")}
      onRematch={() => {
        removeActiveSolo(playId);
        setPlayId(newActiveSoloId());
        setRound((r) => r + 1);
      }}
      onWalletSync={syncWallet}
    />
  );
}

export default function PlayPage() {
  return (
    <Suspense fallback={<LoadingPaws />}>
      <PlayInner />
    </Suspense>
  );
}

export function LoadingPaws() {
  return (
    <div className="flex min-h-dvh flex-1 items-center justify-center bg-[var(--background)]">
      <div className="font-display animate-pulse text-lg font-bold text-[var(--muted)]">
        Fetching a fresh puzzle… 🐾
      </div>
    </div>
  );
}
