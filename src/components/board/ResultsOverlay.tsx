"use client";

import type { GameSnapshot } from "@/lib/game/store";
import type { GameMode, PlayerRole } from "@/lib/game/types";
import { cellContributions } from "@/lib/game/engine";
import { formatTime } from "@/lib/game/scoring";
import { BoneIcon } from "@/components/BoneIcon";
import { DogAvatar } from "@/components/DogAvatar";
import { playerColor } from "@/lib/theme/dogs";
import { DailyTimeCurve } from "./DailyTimeCurve";
import { SaveProgressOffer } from "./SaveProgressOffer";
import { sizeOfPuzzle } from "@/lib/sudoku/geometry";

type Player = { name: string; dogId: string; role: PlayerRole };

type Props = {
  snapshot: GameSnapshot;
  elapsedSeconds: number;
  mode: GameMode;
  me: Player;
  opponent?: Player | null;
  finalScore: number;
  solved: boolean;
  onRematch?: () => void;
  onHome: () => void;
  /** Multiplayer: single action that returns everyone to the waiting room. */
  onNext?: () => void;
  bonesFound?: number;
  winBoneBonus?: number;
  /** Total time penalty added (daily only). When set, shows a "Time penalty" row. */
  penaltySeconds?: number;
  /** Daily only: puzzle date, to show where your time lands among today's. */
  dailyDate?: string;
};

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <span className="text-[var(--muted)]">{label}</span>
      <span className="font-display font-bold text-[var(--foreground)]">{value}</span>
    </div>
  );
}

export function ResultsOverlay({
  snapshot,
  elapsedSeconds,
  mode,
  me,
  opponent,
  finalScore,
  solved,
  onRematch,
  onHome,
  onNext,
  bonesFound = 0,
  winBoneBonus = 0,
  penaltySeconds,
  dailyDate,
}: Props) {
  const contrib = cellContributions(snapshot.puzzle, snapshot.solution, snapshot.cells);

  let title: string;
  let subtitle: string;
  let heroDogId = me.dogId;
  let heroRing = playerColor(me.role).hex;

  if (mode === "competitive" && opponent) {
    const myCount = contrib[me.role];
    const oppCount = contrib[opponent.role];
    if (snapshot.lostRole) {
      const iLost = snapshot.lostRole === me.role;
      const winner = iLost ? opponent : me;
      heroDogId = winner.dogId;
      heroRing = playerColor(winner.role).hex;
      const loser = iLost ? me : opponent;
      title = iLost ? `${winner.name} wins!` : "You win!";
      subtitle = iLost
        ? "You made too many mistakes"
        : `${loser.name} made too many mistakes`;
    } else if (myCount === oppCount) {
      title = "It's a tie!";
      subtitle = `${myCount} squares each`;
    } else {
      const iWon = myCount > oppCount;
      const winner = iWon ? me : opponent;
      heroDogId = winner.dogId;
      heroRing = playerColor(winner.role).hex;
      title = iWon ? "You win!" : `${winner.name} wins!`;
      subtitle = `${Math.max(myCount, oppCount)} squares vs ${Math.min(myCount, oppCount)}`;
    }
  } else if (!solved) {
    title = "Out of hearts";
    subtitle = "The pups need another go!";
  } else if (mode === "coop") {
    title = "Puzzle solved!";
    subtitle = "Great teamwork! 🐾";
  } else {
    title = "Puzzle solved!";
    subtitle = "Nicely done! 🐾";
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-5 backdrop-blur-sm animate-float-in">
      <div className="animate-pop max-h-full w-full max-w-sm overflow-y-auto px-dialog bg-[var(--surface)] p-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <DogAvatar dogId={heroDogId} size={88} ringColor={heroRing} />
          <h2 className="font-pixel text-lg text-[var(--foreground)] tracking-tighter">
            {title}
          </h2>
          <p className="text-sm text-[var(--muted)]">{subtitle}</p>
        </div>

        <div className="mt-5 rounded-md bg-[var(--surface-soft)] px-4 py-2">
          <StatRow label="Time" value={formatTime(elapsedSeconds)} />
          {penaltySeconds != null && penaltySeconds > 0 && (
            <StatRow
              label="Time penalty"
              value={`+${penaltySeconds}s`}
            />
          )}
          <StatRow label="Mistakes" value={`${snapshot.mistakes}`} />
          <StatRow label="Hints used" value={`${snapshot.hintsUsed}`} />
          {mode === "single" && solved && (
            <StatRow label="Score" value={finalScore.toLocaleString()} />
          )}
          {bonesFound > 0 && (
            <div className="flex items-center justify-between py-1.5">
              <span className="text-[var(--muted)]">Bones found</span>
              <span className="flex items-center gap-1 font-display font-bold text-[var(--foreground)]">
                +{bonesFound} <BoneIcon size={16} />
              </span>
            </div>
          )}
          {winBoneBonus > 0 && (
            <div className="flex items-center justify-between py-1.5">
              <span className="text-[var(--muted)]">Win bonus</span>
              <span className="flex items-center gap-1 font-display font-bold text-[var(--foreground)]">
                +{winBoneBonus} <BoneIcon size={16} />
              </span>
            </div>
          )}
        </div>

        {/* Above the curve: a phone in Safari cuts the dialog off about here. */}
        {mode === "single" && solved && (
          <SaveProgressOffer
            timeLabel={formatTime(elapsedSeconds).replace(/^0(?=\d:)/, "")}
          />
        )}

        {dailyDate && solved && (
          <DailyTimeCurve
            dateStr={dailyDate}
            mySeconds={elapsedSeconds}
            size={sizeOfPuzzle(snapshot.puzzle)}
          />
        )}

        {opponent && (
          <div className="mt-4 space-y-2">
            <h3 className="text-sm font-semibold text-[var(--muted)]">
              {mode === "competitive" ? "Squares filled" : "Squares each"}
            </h3>
            <PlayerScore player={me} count={contrib[me.role]} total={contrib.total} />
            <PlayerScore
              player={opponent}
              count={contrib[opponent.role]}
              total={contrib.total}
            />
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2">
          {onNext ? (
            <button
              type="button"
              onClick={onNext}
              className="px-btn font-display rounded-md bg-[var(--primary)] py-3.5 text-lg font-extrabold text-white"
            >
              Next
            </button>
          ) : (
            <>
              {onRematch && (
                <button
                  type="button"
                  onClick={onRematch}
                  className="px-btn font-display rounded-md bg-[var(--primary)] py-3.5 text-lg font-extrabold text-white"
                >
                  Rematch
                </button>
              )}
              <button
                type="button"
                onClick={onHome}
                className="px-panel px-press font-display bg-white py-3.5 text-lg font-extrabold text-[var(--foreground)]"
              >
                Home
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function PlayerScore({
  player,
  count,
  total,
}: {
  player: Player;
  count: number;
  total: number;
}) {
  const color = playerColor(player.role);
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <DogAvatar dogId={player.dogId} size={36} ringColor={color.hex} />
      <div className="flex-1">
        <div className="flex justify-between text-sm">
          <span className="font-display font-bold" style={{ color: color.hex }}>
            {player.name}
          </span>
          <span className="font-display font-bold text-[var(--foreground)]">
            {count}
          </span>
        </div>
        <div className="mt-1 h-2 overflow-hidden rounded bg-[var(--surface-soft)]">
          <div
            className="h-full rounded"
            style={{ width: `${pct}%`, backgroundColor: color.hex }}
          />
        </div>
      </div>
    </div>
  );
}
