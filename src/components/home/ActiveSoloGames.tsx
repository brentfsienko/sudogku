"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DogAvatar } from "@/components/DogAvatar";
import { FriendListPanel, homeSectionTitleClass } from "@/components/home/FriendListPanel";
import {
  ACTIVE_SOLO_UPDATED_EVENT,
  type ActiveSoloSave,
  isActiveSolo,
  loadActiveSolo,
  loadActiveSolos,
} from "@/lib/game/activeSolo";
import { claimSoloFinish } from "@/lib/game/finishedSolo";
import { abandonSoloGame, loadUserData, STATS_UPDATED_EVENT } from "@/lib/stats/store";
import { formatGameClock } from "@/lib/game/format";
import { elapsedSeconds, type GameSnapshot } from "@/lib/game/store";
import { DIFFICULTY_LABELS } from "@/lib/game/types";
import { BOARD_SIZE_LABELS, sizeOfPuzzle } from "@/lib/sudoku/geometry";
import type { Profile } from "@/lib/stats/types";
import { dogIdForUsername } from "@/lib/theme/dogs";

const SOLO_ACCENT = "#a06bd6";
const DAILY_ACCENT = "#f59e0b";
const SWIPE_THRESHOLD = 60; // px to trigger quit confirm

function displayUsername(raw: string): string {
  const clean = raw.replace(/^@/, "").trim();
  return clean || "pup";
}

function ModeBadge({ daily }: { daily: boolean }) {
  return (
    <span
      className="shrink-0 rounded px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-white"
      style={{ backgroundColor: daily ? DAILY_ACCENT : SOLO_ACCENT }}
    >
      {daily ? "Daily" : "Solo"}
    </span>
  );
}

function ActiveSoloRow({
  snapshot,
  profile,
  userEmail,
  daily,
  divider,
  onOpen,
  onQuit,
}: {
  snapshot: GameSnapshot;
  profile: Profile;
  userEmail?: string | null;
  daily: boolean;
  divider: boolean;
  onOpen: () => void;
  onQuit: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [swipeX, setSwipeX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const startX = useRef(0);
  const startY = useRef(0);
  const isHorizontal = useRef<boolean | null>(null);

  const meName = displayUsername(profile.username);
  const spent = elapsedSeconds(snapshot, now);
  const paused = snapshot.status === "paused";

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  function onTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    startX.current = t.clientX;
    startY.current = t.clientY;
    isHorizontal.current = null;
    setSwiping(true);
  }

  function onTouchMove(e: React.TouchEvent) {
    if (!swiping) return;
    const t = e.touches[0];
    const dx = t.clientX - startX.current;
    const dy = t.clientY - startY.current;

    if (isHorizontal.current === null) {
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        isHorizontal.current = Math.abs(dx) > Math.abs(dy);
      }
    }

    if (!isHorizontal.current) return;
    e.preventDefault();
    const clamped = Math.max(-(SWIPE_THRESHOLD * 2), Math.min(0, dx));
    setSwipeX(clamped);
  }

  function onTouchEnd() {
    setSwiping(false);
    if (swipeX <= -SWIPE_THRESHOLD) {
      setConfirming(true);
    }
    setSwipeX(0);
    isHorizontal.current = null;
  }

  function resetSwipe() {
    setSwipeX(0);
    setConfirming(false);
  }

  if (confirming) {
    return (
      <div
        className={`flex w-full items-center justify-between gap-3 px-3 py-2 animate-slide-in-right ${
          divider ? "border-b border-white/70" : ""
        }`}
      >
        <span className="text-sm font-semibold text-[var(--foreground)]">
          Quit this game?
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetSwipe}
            className="px-panel px-press rounded bg-white px-3 py-1 text-xs font-bold text-[var(--muted)]"
          >
            Keep
          </button>
          <button
            type="button"
            onClick={onQuit}
            className="rounded bg-red-500 px-3 py-1 text-xs font-bold text-white active:scale-95"
          >
            Quit
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden ${divider ? "border-b border-white/70" : ""}`}
    >
      {/* Sliding row — solid background so nothing bleeds through */}
      <button
        type="button"
        onClick={swipeX === 0 ? onOpen : resetSwipe}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{
          transform: `translateX(${swipeX}px)`,
          transition: swiping ? "none" : "transform 0.22s ease",
        }}
        className="relative z-10 flex w-full items-center gap-2.5 bg-[var(--list-panel)] px-3 py-2 text-left active:bg-white/50"
      >
        <DogAvatar
          dogId={dogIdForUsername(meName, profile.dogId, userEmail)}
          username={meName}
          email={userEmail}
          size={40}
          bare
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-bold text-[var(--foreground)]">
              @{meName}
            </span>
            <ModeBadge daily={daily} />
          </div>
          <span className="text-[10px] font-semibold text-[var(--muted)]">
            {paused ? "Paused" : "In progress"} · {BOARD_SIZE_LABELS[sizeOfPuzzle(snapshot.puzzle)]}{" "}
            {DIFFICULTY_LABELS[snapshot.difficulty]}
          </span>
        </div>
        <span className="shrink-0 text-[10px] font-semibold leading-none text-[var(--muted)]">
          {formatGameClock(spent)}
        </span>
      </button>
    </div>
  );
}

type Props = {
  profile: Profile;
  userEmail?: string | null;
};

export function ActiveSoloGames({ profile, userEmail }: Props) {
  const router = useRouter();
  // Parent only mounts us after stats are ready, so device cache is already merged.
  const [actives, setActives] = useState<ActiveSoloSave[]>(() => loadActiveSolos());

  useEffect(() => {
    let syncing = false;
    const refreshLocal = () => setActives(loadActiveSolos());
    const syncFromAccount = async () => {
      if (syncing) return;
      syncing = true;
      try {
        await loadUserData();
        refreshLocal();
      } finally {
        syncing = false;
      }
    };
    void syncFromAccount();
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncFromAccount();
    };
    const onFocus = () => void syncFromAccount();
    window.addEventListener(ACTIVE_SOLO_UPDATED_EVENT, refreshLocal);
    window.addEventListener(STATS_UPDATED_EVENT, refreshLocal);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(ACTIVE_SOLO_UPDATED_EVENT, refreshLocal);
      window.removeEventListener(STATS_UPDATED_EVENT, refreshLocal);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  function handleQuit(id: string) {
    const saved = loadActiveSolo(id) ?? actives.find((a) => a.id === id);
    // Remove from UI immediately
    setActives((prev) => prev.filter((a) => a.id !== id));
    if (saved?.snapshot) {
      void abandonSoloGame(id, saved.snapshot);
    } else {
      // Fallback if snapshot already gone
      claimSoloFinish(id);
    }
  }

  const rows = actives.filter((item) => isActiveSolo(item.snapshot));
  if (rows.length === 0) return null;

  return (
    <section className="mb-5">
      <FriendListPanel title="Active games" titleClassName={homeSectionTitleClass}>
        {rows.map((item, index) => {
          const daily = item.id.startsWith("daily-");
          return (
            <ActiveSoloRow
              key={item.id}
              snapshot={item.snapshot}
              profile={profile}
              userEmail={userEmail}
              daily={daily}
              divider={index < rows.length - 1}
              onOpen={() =>
                router.push(
                  daily
                    ? `/play/daily?s=${sizeOfPuzzle(item.snapshot.puzzle)}`
                    : `/play?resume=${encodeURIComponent(item.id)}`,
                )
              }
              onQuit={() => handleQuit(item.id)}
            />
          );
        })}
      </FriendListPanel>
    </section>
  );
}
