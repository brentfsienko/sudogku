"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Board } from "./Board";
import { NumberPad } from "./NumberPad";
import { ActionBar } from "./ActionBar";
import { StatsBar } from "./StatsBar";
import { ResultsOverlay } from "./ResultsOverlay";
import { GameCountdown } from "./GameCountdown";
import { PlayerBadge } from "@/components/PlayerBadge";
import { StreakBonePill } from "@/components/home/StreakBonePill";
import { countCollectedBones } from "@/lib/bones/collect";
import { useGameBones } from "@/lib/bones/useGameBones";
import { winBoneBonus as winBoneBonusFor } from "@/lib/bones/config";
import { BOARD_SIZE_LABELS, sizeOfPuzzle } from "@/lib/sudoku/geometry";
import { ChevronLeftIcon, PlayIcon } from "@/components/icons";
import type { RoomChatReturn } from "@/lib/liveblocks/useRoomChat";
import type { GameController } from "@/lib/game/store";
import { elapsedSeconds } from "@/lib/game/store";
import { useCountdownPhase } from "@/lib/game/countdown";
import {
  cellContributions,
  digitCounts,
  isSolved,
  MAX_MISTAKES,
  mistakePenaltySeconds,
  nextMistakePenaltySeconds,
} from "@/lib/game/engine";
import { finalScore, liveScore } from "@/lib/game/scoring";
import {
  DIFFICULTY_LABELS,
  GAME_MODE_LABELS,
  type PeerCursor,
  type PlayerRole,
} from "@/lib/game/types";
import { playerColor } from "@/lib/theme/dogs";
import {
  trackGameFinish,
  trackGameStart,
  type GameFinishMode,
} from "@/lib/analytics/gameFinish";

type Player = { name: string; dogId: string; role: PlayerRole };

type Props = {
  controller: GameController;
  me: Player;
  opponent?: Player | null;
  /** Full player list (self + all peers) in role order. When provided, used
   *  to render the players strip instead of the 2-player me/opponent layout. */
  allPlayers?: Player[];
  peers?: PeerCursor[];
  onExit: () => void;
  /** End Game from pause — quit without saving progress as active. */
  onAbandon?: () => void;
  onRematch?: () => void;
  /** Multiplayer: after stats, return everyone to the waiting room. */
  onNext?: () => void;
  onToggleChat?: () => void;
  /** Analytics mode for finish metric (solo / daily / multiplayer). */
  analyticsMode?: GameFinishMode;
  /** Daily only: puzzle date, for the "where you land" time curve. */
  dailyDate?: string;
  /** Called once when the game reaches a finished state. */
  streak?: number;
  savedBones?: number;
  /** Multiplayer room chat — only provided in multiplayer context. */
  chat?: RoomChatReturn;
  onFinish?: (info: {
    solved: boolean;
    score: number;
    elapsedSeconds: number;
    mistakes: number;
    hintsUsed: number;
    squaresFilled: number;
    bonesFound: number;
    winBoneBonus: number;
  }) => void | Promise<void>;
};

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

export function GameScreen({
  controller,
  me,
  opponent,
  allPlayers,
  peers = [],
  onExit,
  onAbandon,
  onRematch,
  onNext,
  onToggleChat,
  onFinish,
  analyticsMode,
  dailyDate,
  streak = 0,
  savedBones = 0,
  chat,
}: Props) {
  const { snapshot } = controller;
  const bonePlay = useGameBones(
    controller,
    snapshot.puzzle,
    snapshot.difficulty,
    savedBones,
  );
  const mode = snapshot.mode;
  const isMulti = mode !== "single";
  const done = snapshot.status === "done";
  const paused = snapshot.status === "paused";
  const finishAnalyticsMode: GameFinishMode =
    analyticsMode ?? (mode === "single" ? "solo" : "multiplayer");

  const now = useNow(snapshot.status === "playing");
  const countPhase = useCountdownPhase(
    snapshot.status === "playing" ? snapshot.startedAt : null,
  );
  const countingDown = countPhase !== null;
  const locked = paused || countingDown;
  const rawElapsed = elapsedSeconds(snapshot, now);

  // Daily penalty mode: no heart limit, add exponential time per mistake.
  const isDailyPenalty = snapshot.maxMistakes === null;
  const penaltySeconds = isDailyPenalty ? mistakePenaltySeconds(snapshot.mistakes) : 0;
  const elapsed = rawElapsed + penaltySeconds;

  // Flash "+Xs" when a daily mistake is registered.
  const prevMistakesRef = useRef(snapshot.mistakes);
  const [penaltyFlash, setPenaltyFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!isDailyPenalty) return;
    if (snapshot.mistakes > prevMistakesRef.current) {
      const cost = nextMistakePenaltySeconds(prevMistakesRef.current);
      setPenaltyFlash(`+${cost}s`);
      const id = setTimeout(() => setPenaltyFlash(null), 1800);
      prevMistakesRef.current = snapshot.mistakes;
      return () => clearTimeout(id);
    }
    prevMistakesRef.current = snapshot.mistakes;
  }, [snapshot.mistakes, isDailyPenalty]);

  const boardSize = sizeOfPuzzle(snapshot.puzzle);
  const counts = useMemo(
    () => digitCounts(snapshot.puzzle, snapshot.solution, snapshot.cells),
    [snapshot.puzzle, snapshot.solution, snapshot.cells],
  );
  const contrib = useMemo(
    () => cellContributions(snapshot.puzzle, snapshot.solution, snapshot.cells),
    [snapshot.puzzle, snapshot.solution, snapshot.cells],
  );
  const solved = useMemo(
    () => isSolved(snapshot.puzzle, snapshot.solution, snapshot.cells),
    [snapshot.puzzle, snapshot.solution, snapshot.cells],
  );

  const score = liveScore({
    difficulty: snapshot.difficulty,
    correctPlaced: contrib.total,
    mistakes: snapshot.mistakes,
    hintsUsed: snapshot.hintsUsed,
  });

  const computedFinal = solved
    ? finalScore({
        difficulty: snapshot.difficulty,
        size: boardSize,
        elapsedSeconds: elapsed,
        mistakes: snapshot.mistakes,
        hintsUsed: snapshot.hintsUsed,
      })
    : score;

  // Notify parent once when finished.
  const winBoneBonus = useMemo(() => {
    if (!solved) return 0;
    const bonus = winBoneBonusFor(boardSize);
    if (mode === "single") return bonus;
    if (mode === "coop") return bonus;
    if (mode === "competitive" && opponent) {
      if (snapshot.lostRole) {
        return snapshot.lostRole !== me.role ? bonus : 0;
      }
      const myCount = contrib[me.role];
      const oppCount = contrib[opponent.role];
      return myCount > oppCount ? bonus : 0;
    }
    return 0;
  }, [solved, mode, opponent, contrib, me.role, snapshot.lostRole, boardSize]);

  const finishReported = useRef(false);
  const startReported = useRef(false);
  const persistRef = useRef<Promise<void>>(Promise.resolve());
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    finishReported.current = false;
    startReported.current = false;
  }, [snapshot.puzzle, snapshot.startedAt]);

  useEffect(() => {
    if (startReported.current) return;
    if (snapshot.status === "lobby" || snapshot.status === "done") return;
    if (
      snapshot.startedAt != null &&
      snapshot.startedAt > Date.now()
    ) {
      return;
    }
    startReported.current = true;
    trackGameStart({
      mode: finishAnalyticsMode,
      difficulty: snapshot.difficulty,
      size: boardSize,
    });
  }, [
    snapshot.puzzle,
    snapshot.startedAt,
    snapshot.status,
    snapshot.difficulty,
    boardSize,
    finishAnalyticsMode,
    countingDown,
  ]);

  useLayoutEffect(() => {
    if (!done || finishReported.current) return;
    finishReported.current = true;

    const fromBoard = countCollectedBones(snapshot, bonePlay.boneCells);
    const bonesFound = Math.max(fromBoard, bonePlay.sessionBones);

    trackGameFinish({
      mode: finishAnalyticsMode,
      solved,
      difficulty: snapshot.difficulty,
      size: boardSize,
      elapsedSeconds: elapsed,
      mistakes: snapshot.mistakes,
    });
    persistRef.current = Promise.resolve(
      onFinishRef.current?.({
        solved,
        score: computedFinal,
        elapsedSeconds: elapsed,
        mistakes: snapshot.mistakes,
        hintsUsed: snapshot.hintsUsed,
        squaresFilled: contrib[me.role] ?? contrib.total,
        bonesFound,
        winBoneBonus,
      }),
    ).then(() => undefined);
    // Fire once when the board hits "done". Layout effect runs before paint
    // so Home can't navigate away before persist is scheduled.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, snapshot.puzzle, snapshot.startedAt]);

  // Solo games: pause automatically when the app goes to the background (phone
  // locked, tab switched) so the clock doesn't keep running while away.
  const { setPaused } = controller;
  useEffect(() => {
    if (isMulti) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") setPaused(true);
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [isMulti, setPaused]);

  // Basic keyboard support for desktop testing.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (snapshot.status !== "playing") return;
      if (snapshot.startedAt != null && snapshot.startedAt > Date.now()) return;
      if (e.key >= "1" && e.key <= String(boardSize)) {
        controller.inputDigit(Number(e.key));
      }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        controller.undo();
      } else if (e.key === "Backspace" || e.key === "Delete") controller.erase();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [controller, snapshot.status, boardSize]);

  return (
    <div
      className="game-viewport mx-auto flex w-full max-w-md flex-1 flex-col bg-[var(--background)]"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-3">
        <button
          type="button"
          onClick={onExit}
          className="flex h-9 w-9 items-center justify-center px-panel px-press bg-white text-[var(--paw)]"
          aria-label="Back"
        >
          <ChevronLeftIcon width={22} height={22} />
        </button>
        <div className="font-pixel text-sm tracking-tighter text-[var(--foreground)]">
          {isMulti ? GAME_MODE_LABELS[mode] : DIFFICULTY_LABELS[snapshot.difficulty]}
        </div>
        <StreakBonePill
          streak={streak}
          bones={bonePlay.displayBones}
          className="scale-[0.88] origin-top-right"
        />
      </div>

      {/* Players strip (multiplayer) */}
      {isMulti && (
        <div className="flex items-center justify-between gap-1.5 px-4 pb-2">
          {(allPlayers ?? [me, ...(opponent ? [opponent] : [])]).map((player, idx) => {
            const isMe = player.role === me.role;
            const isOnline = isMe || peers.some((p) => p.role === player.role);
            const sep = mode === "competitive" ? "vs" : "🐾";
            return (
              <div key={player.role} className="flex min-w-0 flex-1 items-center gap-1.5">
                {idx > 0 && (
                  <span className="shrink-0 font-display text-xs font-bold text-[var(--muted)]">
                    {sep}
                  </span>
                )}
                <div className={`min-w-0 flex-1 ${idx > 0 ? "" : ""}`}>
                  <PlayerStat
                    player={player}
                    you={isMe}
                    count={contrib[player.role]}
                    showCount={mode === "competitive"}
                    mistakes={
                      mode === "competitive"
                        ? snapshot.mistakesByRole?.[player.role] ?? 0
                        : undefined
                    }
                    online={isOnline}
                    alignRight={idx > 0 && (allPlayers ?? []).length <= 2}
                    bubble={chat?.latestByRole[player.role] ?? undefined}
                    bubbleAlign={idx === 0 ? "left" : "right"}
                  />
                </div>
              </div>
            );
          })}
          {!allPlayers && !opponent && (
            <span className="animate-pulse text-sm text-[var(--muted)]">
              Waiting for friend…
            </span>
          )}
        </div>
      )}

      <div className="px-4">
        <StatsBar
          difficultyLabel={
            boardSize === 9
              ? DIFFICULTY_LABELS[snapshot.difficulty]
              : `${BOARD_SIZE_LABELS[boardSize]} ${DIFFICULTY_LABELS[snapshot.difficulty]}`
          }
          mistakes={
            mode === "competitive"
              ? snapshot.mistakesByRole?.[me.role] ?? 0
              : snapshot.mistakes
          }
          maxMistakes={snapshot.maxMistakes ?? MAX_MISTAKES}
          unlimitedMistakes={isDailyPenalty}
          timeLabel={formatClock(elapsed)}
          penaltyFlash={penaltyFlash}
          score={score}
          paused={paused}
          showPause={!isMulti && !countingDown}
          onTogglePause={() => {
            if (countingDown) return;
            controller.setPaused(!paused);
          }}
        />
      </div>

      {/* Board */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-3 py-3 [container-type:size]">
        <div className="relative aspect-square h-[min(100%,100cqmin)] w-[min(100%,100cqmin)]">
          <Board
            snapshot={snapshot}
            selectedCell={controller.selectedCell}
            peers={peers}
            boneCells={bonePlay.boneCells}
            collectedBones={bonePlay.collectedBones}
            popCell={bonePlay.popCell}
            onSelect={locked ? () => {} : controller.select}
          />
          <GameCountdown phase={countPhase} />
        </div>
        {paused && !countingDown && (
          <div className="absolute inset-3 flex flex-col items-center justify-center gap-5 bg-[var(--background)]/95">
            <span className="text-[var(--primary)]">
              <PlayIcon width={52} height={52} />
            </span>
            <span className="font-pixel text-base tracking-tighter text-[var(--foreground)]">
              Paused
            </span>
            <div className="flex flex-col items-center gap-2.5 w-full max-w-[180px]">
              <button
                type="button"
                onClick={() => controller.setPaused(false)}
                className="px-btn font-display w-full rounded-md bg-[var(--primary)] py-3 text-base font-extrabold text-white"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={onAbandon ?? onExit}
                className="px-panel px-press font-display w-full rounded-md bg-white py-3 text-base font-extrabold text-[var(--foreground)]"
              >
                End Game
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex shrink-0 flex-col gap-3 px-4 pb-4">
        <ActionBar
          notesMode={controller.notesMode}
          hintsRemaining={controller.hintsRemaining}
          canUndo={controller.canUndo}
          disabled={done || locked}
          onUndo={controller.undo}
          onToggleNotes={controller.toggleNotes}
          onHint={controller.hint}
          onChat={
            onToggleChat
              ? () => {
                  onToggleChat();
                  chat?.markRead();
                }
              : undefined
          }
          chatUnread={chat?.unread}
        />
        <NumberPad
          size={boardSize}
          counts={counts}
          disabled={done || locked}
          onInput={controller.inputDigit}
        />
      </div>

      {done && (
        <ResultsOverlay
          snapshot={snapshot}
          elapsedSeconds={elapsed}
          mode={mode}
          me={me}
          opponent={opponent}
          finalScore={computedFinal}
          solved={solved}
          onRematch={
            onRematch
              ? () => {
                  void persistRef.current
                    .catch((err) => {
                      console.warn("[game] persist failed:", err);
                    })
                    .then(onRematch);
                }
              : undefined
          }
          onNext={
            onNext
              ? () => {
                  void persistRef.current
                    .catch((err) => {
                      console.warn("[game] persist failed:", err);
                    })
                    .then(onNext);
                }
              : undefined
          }
          onHome={() => {
            void persistRef.current
              .catch((err) => {
                console.warn("[game] persist failed:", err);
              })
              .then(onExit);
          }}
          winBoneBonus={winBoneBonus}
          bonesFound={bonePlay.sessionBones}
          penaltySeconds={penaltySeconds > 0 ? penaltySeconds : undefined}
          dailyDate={dailyDate}
        />
      )}
    </div>
  );
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function PlayerStat({
  player,
  count,
  showCount,
  mistakes,
  you,
  online,
  alignRight,
  bubble,
  bubbleAlign,
}: {
  player: Player;
  count: number;
  showCount: boolean;
  mistakes?: number;
  you?: boolean;
  online: boolean;
  alignRight?: boolean;
  bubble?: string | null;
  bubbleAlign?: "left" | "center" | "right";
}) {
  const color = playerColor(player.role);
  return (
    <div className={`flex items-center gap-2 ${alignRight ? "flex-row-reverse text-right" : ""}`}>
      <PlayerBadge
        name=""
        dogId={player.dogId}
        role={player.role}
        size={36}
        compact
        online={online}
        bubble={bubble}
        bubbleAlign={bubbleAlign}
      />
      <div>
        <div className="font-display text-sm font-bold leading-tight" style={{ color: color.hex }}>
          {player.name}
          {you ? " (You)" : ""}
        </div>
        {showCount && (
          <div className="font-display text-lg font-extrabold leading-tight text-[var(--foreground)]">
            {count}
          </div>
        )}
        {mistakes !== undefined && (
          <div
            className={`font-display text-xs font-bold leading-tight ${mistakes > 0 ? "text-[var(--cell-error-text)]" : "text-[var(--muted)]"}`}
          >
            {mistakes}/{MAX_MISTAKES} mistakes
          </div>
        )}
      </div>
    </div>
  );
}
