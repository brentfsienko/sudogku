"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BoneIcon } from "@/components/BoneIcon";
import { usePullToRefresh } from "@/lib/hooks/usePullToRefresh";
import { ActiveSoloGames } from "@/components/home/ActiveSoloGames";
import { ActiveMultiGame } from "@/components/home/ActiveMultiGame";
import { GameHistoryList } from "@/components/home/GameHistoryList";
import { DogAvatar } from "@/components/DogAvatar";
import { PlayTabHeader } from "@/components/home/PlayTabHeader";
import {
  GameSetupSheet,
  type GameSetupResult,
} from "@/components/home/GameSetupSheet";
import { DailyDogCard } from "@/components/home/DailyDogCard";
import { homeSectionTitleClass } from "@/components/home/FriendListPanel";
import { StartGameSheet } from "@/components/home/StartGameSheet";
import { DogGreetingBubble } from "@/components/home/DogGreetingBubble";
import { StreakBonePill } from "@/components/home/StreakBonePill";
import { DailySection } from "@/components/home/DailySection";
import { HungerMeter } from "@/components/home/HungerMeter";
import { FeedButton } from "@/components/home/FeedButton";
import { PupTear } from "@/components/home/PupTear";
import { PupHearts } from "@/components/home/PupHearts";
import { displayDogId } from "@/lib/dogs/display";
import { pupArt } from "@/lib/pup/art";
import {
  feedPupState,
  pupFedLine,
  pupHungerLine,
  pupStatus,
} from "@/lib/pup/hunger";
import { PawIcon, UsersIcon } from "@/components/icons";
import { createGameInvite } from "@/lib/friends/api";
import type { PublicProfile } from "@/lib/friends/types";
import { useFriends } from "@/lib/friends/useFriends";
import { newRoomCode } from "@/lib/game/room";
import { useOnline } from "@/lib/hooks/useOnline";
import { usePullableSheet } from "@/lib/hooks/usePullableSheet";
import type { UseUserData } from "@/lib/stats/useUserData";
import { liveStreak, type UserData } from "@/lib/stats/types";

/** Space reserved for pinned title (must match header + scroll padding-top). */
const PLAY_HEADER_HEIGHT =
  "calc(env(safe-area-inset-top) + 1.75rem + 2.75rem + 0.75rem)";

/** Sky band between the title and the white sheet; the pup's head sits on its edge. */
const PUP_SADDLE_HEIGHT = "8.5rem";

/** The head art's native size, and how much bigger the Play tab draws it. */
const PUP_ART_SIZE = 256;
const PUP_SCALE = 1.5;
/** Pup head box on the Play tab (3× the old 128px). */
const PUP_SIZE = PUP_ART_SIZE * PUP_SCALE;

/**
 * How far the head box reaches above the sheet edge: the face's middle
 * (art y≈124) sits on the edge, level with the streak/bones box.
 */
const PUP_ABOVE_EDGE = 124 * PUP_SCALE;

/**
 * Where the pup's nose lands across the sheet: under the "D" of the wordmark
 * (header padding 20px + the D's middle at 92px of the 35px-tall logo).
 */
const PUP_NOSE_X = 20 + 92 + 2;
/** Head box left edge that puts the nose (art x 128) at PUP_NOSE_X. */
const PUP_LEFT = PUP_NOSE_X - 128 * PUP_SCALE;

/**
 * Speech bubble: just under the streak/bones box, off the pup's lower right,
 * as close to the cheek as the right-hand column allows.
 */
const BUBBLE_TOP = 30;
const BUBBLE_MIN_LEFT = 200;
const BUBBLE_MAX_LEFT = 236;
const BUBBLE_GAP = 12;
const BUBBLE_MIN_TAIL = 8;

/** Min height for white sheet so it reaches the nav when content is short. */
const PLAY_SHEET_MIN_HEIGHT = `calc(var(--app-height, 100dvh) - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 1.75rem - 2.75rem - 0.75rem - ${PUP_SADDLE_HEIGHT} - 3.5rem)`;

type Props = {
  data: UserData;
  userData: UseUserData;
  onSignIn: () => void;
  onViewDailyLeaderboard: () => void;
  /** Fired once when stats are loaded and the play UI has painted. */
  onReady?: () => void;
};

function PlayRow({
  icon,
  title,
  subtitle,
  onClick,
  disabled = false,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="px-panel px-press flex w-full items-center gap-3 bg-[var(--list-panel)] px-4 py-3 text-left disabled:cursor-not-allowed disabled:opacity-55"
    >
      <div className="flex h-12 w-12 shrink-0 items-center justify-center bg-[var(--primary-soft)] text-[var(--primary)]">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-display text-sm font-bold text-[var(--foreground)]">
          {title}
        </p>
        <p className="text-xs text-[var(--muted)]">{subtitle}</p>
      </div>
      <span className="px-chip shrink-0 px-2.5 py-1.5">
        {disabled ? "Offline" : "Start"}
      </span>
    </button>
  );
}

export function MainTab({
  data,
  userData,
  onSignIn,
  onViewDailyLeaderboard,
  onReady,
}: Props) {
  const router = useRouter();
  const online = useOnline();
  const readyData = userData.data;
  const friends = useFriends(userData.user, readyData?.profile ?? null);
  const { sheetRef, offset, pulling } = usePullableSheet();
  const { containerRef, pull, progress, state: ptrState, snapping } = usePullToRefresh(
    () => userData.refresh(),
  );
  const [inviteSheetOpen, setInviteSheetOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupKind, setSetupKind] = useState<"solo" | "multiplayer">("solo");
  const [pendingMulti, setPendingMulti] = useState<Extract<
    GameSetupResult,
    { kind: "multiplayer" }
  > | null>(null);
  const [greetingReopenToken, setGreetingReopenToken] = useState(0);
  const [pupReaction, setPupReaction] = useState<{ text: string; token: number } | null>(
    null,
  );
  const readySent = useRef(false);

  const streak = liveStreak(readyData?.solo ?? data.solo);
  const bones = readyData?.bones ?? data.bones ?? 0;
  // Wait for stats (+ username reconcile) before painting name-bearing lists
  // or wallet/streak — avoids emptyUserData / local-first flashes.
  const statsReady = !userData.loading && !!readyData;
  const pup = pupStatus(readyData?.pup);
  const hungerLine = statsReady
    ? pupHungerLine(pup, userData.user?.id ?? "guest")
    : null;
  const pupTint =
    pup.phase === "dying" ? "pup-dying" : pup.phase === "ill" ? "pup-ill" : "";
  const shownDogId = displayDogId(readyData?.profile.dogId ?? data.profile.dogId, {
    username: readyData?.profile.username ?? data.profile.username,
    email: userData.user?.email,
    userData: readyData ?? data,
  });
  // Seat the bubble off the pup's lower right with its tail reaching the
  // cheek; very wide faces (corgi ears, the hero's cape) tuck under it.
  const cheekX = PUP_NOSE_X + (pupArt(shownDogId).cheek - 128) * PUP_SCALE;
  const bubbleLeft = Math.round(
    Math.min(BUBBLE_MAX_LEFT, Math.max(BUBBLE_MIN_LEFT, cheekX + BUBBLE_GAP)),
  );
  // A few px past the measured edge so the tip overlaps the art's soft outline.
  const bubbleTail = Math.max(BUBBLE_MIN_TAIL, bubbleLeft - cheekX + 6);

  useEffect(() => {
    if (!statsReady || readySent.current || !onReady) return;
    let cancelled = false;
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (cancelled || readySent.current) return;
        readySent.current = true;
        onReady();
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(id);
    };
  }, [statsReady, onReady]);

  const sheetMotion = {
    transform: `translateY(${offset}px)`,
    transition: pulling ? "none" : "transform 0.28s cubic-bezier(0.32, 0.72, 0, 1)",
  };

  function openSoloSetup() {
    setPendingMulti(null);
    setSetupKind("solo");
    setSetupOpen(true);
  }

  function openMultiSetup() {
    if (!online) return;
    if (!userData.authConfigured || !userData.user) {
      onSignIn();
      return;
    }
    setPendingMulti(null);
    setSetupKind("multiplayer");
    setSetupOpen(true);
  }

  function handleSetupConfirm(result: GameSetupResult) {
    setSetupOpen(false);

    if (result.kind === "solo") {
      router.push(`/play?d=${result.difficulty}`);
      return;
    }

    if (!userData.user) {
      onSignIn();
      return;
    }

    setPendingMulti(result);
    setInviteSheetOpen(true);
  }

  async function handleConfirmGuests(guests: PublicProfile[]) {
    if (!userData.user || !pendingMulti) return;
    const code = newRoomCode();
    for (const guest of guests) {
      await createGameInvite(
        userData.user.id,
        guest.userId,
        code,
        pendingMulti.mode,
        pendingMulti.difficulty,
        userData.data?.profile?.username ?? "Someone",
      );
    }
    const { mode, difficulty } = pendingMulti;
    setInviteSheetOpen(false);
    setPendingMulti(null);
    router.push(`/game/${code}?host=1&m=${mode}&d=${difficulty}`);
  }

  function handleQuickStartLobby() {
    if (!pendingMulti) return;
    const code = newRoomCode();
    const { mode, difficulty } = pendingMulti;
    setInviteSheetOpen(false);
    setPendingMulti(null);
    router.push(`/game/${code}?host=1&m=${mode}&d=${difficulty}`);
  }

  function handleFed() {
    // Pre-feed state from this render, plus the notch the feed just added.
    const after = pupStatus(feedPupState(readyData?.pup));
    setPupReaction((r) => ({ text: pupFedLine(after), token: (r?.token ?? 0) + 1 }));
  }

  const isRefreshing = ptrState === "refreshing";
  // Bone is pinned — only opacity changes. Sheet moves to reveal/cover it.
  const boneOpacity = Math.min(1, progress * 1.4);
  const sheetPullOffset = Math.min(pull, 72);

  return (
    <div
      ref={containerRef}
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--accent)]"
    >
      {/* Bone pinned in dog-saddle zone (below title, above white card).
          IMPORTANT: animation transform and position transform must live on
          separate elements — CSS animations override inline style.transform,
          so combining them would snap the bone to the container origin. */}
      <div
        className="pointer-events-none absolute inset-x-0 z-[15] flex justify-center"
        style={{
          /* 32 px bone just under the title, in the sky band above the pup.
             The pup, bubble and meter slide down past it while pulling. */
          top: `calc(${PLAY_HEADER_HEIGHT} + 0.625rem)`,
          opacity: boneOpacity,
          transition: snapping ? "opacity 0.4s ease" : "none",
        }}
      >
        {/* Animation on inner element so rotate() doesn't fight with top positioning */}
        <div className={pull > 0 || isRefreshing ? "animate-bone-spin" : ""}>
          <BoneIcon size={32} />
        </div>
      </div>

      {/* Pinned title — lower z so the sheet can slide over it when scrolling */}
      <header
        className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-[var(--accent)] px-5"
        style={{
          paddingTop: "calc(env(safe-area-inset-top) + 1.75rem)",
          height: PLAY_HEADER_HEIGHT,
        }}
      >
        <PlayTabHeader />
      </header>

      <div
        ref={sheetRef}
        data-ptr-scroll
        className="relative z-20 min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-y-contain"
        style={{
          transform: `translateY(${sheetPullOffset}px)`,
          // Snap back smoothly; no transition while actively pulling
          transition: snapping
            ? "transform 0.5s cubic-bezier(0.32, 0.72, 0, 1)"
            : isRefreshing
              ? "none"
              : "transform 0.2s ease",
        }}
      >
        <div
          className="relative flex flex-col"
          style={{ ...sheetMotion, paddingTop: PLAY_HEADER_HEIGHT }}
        >
          {/* Dog saddle — sky band above the sheet; the pup's head sits on its edge */}
          <div className="relative shrink-0" style={{ height: PUP_SADDLE_HEIGHT }}>
            <div
              className="pointer-events-none absolute z-[60]"
              style={{
                left: PUP_LEFT,
                top: `calc(100% - ${PUP_ABOVE_EDGE}px)`,
                width: PUP_SIZE,
                height: PUP_SIZE,
              }}
            >
              {/* Hold space until profile is loaded so we never flash the default golden pup. */}
              {userData.loading || !userData.data ? (
                <span
                  className="block"
                  style={{ width: PUP_SIZE, height: PUP_SIZE }}
                  aria-hidden
                />
              ) : (
                <button
                  type="button"
                  className="pointer-events-none relative block active:scale-[0.98]"
                  style={{ width: PUP_SIZE, height: PUP_SIZE }}
                  onClick={() => setGreetingReopenToken((n) => n + 1)}
                  aria-label="Show pup message"
                >
                  {/* Head layer at the art's own size, scaled up as a whole so
                      the tear and hearts stay pinned to the art's pixels. */}
                  <span
                    className="absolute left-0 top-0 block"
                    style={{
                      width: PUP_ART_SIZE,
                      height: PUP_ART_SIZE,
                      transform: `scale(${PUP_SCALE})`,
                      transformOrigin: "0 0",
                    }}
                  >
                    <span
                      className={`relative block h-full w-full ${pup.phase === "dying" ? "pup-droop" : ""}`}
                      style={{ transformOrigin: "50% 75%" }}
                    >
                      {statsReady && !pup.needsBones && (
                        <PupHearts dogId={shownDogId} full={pup.full} />
                      )}
                      <span className={`relative block ${pupTint}`}>
                        <DogAvatar
                          dogId={userData.data.profile.dogId}
                          username={userData.data.profile.username}
                          email={userData.user?.email}
                          userData={userData.data}
                          size={PUP_ART_SIZE}
                          bare
                        />
                      </span>
                      {statsReady && pup.needsBones && <PupTear dogId={shownDogId} />}
                    </span>
                  </span>
                  {/* Tap target is the head only, not the art's empty corners */}
                  <span
                    className="pointer-events-auto absolute inset-[20%] rounded-full"
                    aria-hidden
                  />
                </button>
              )}
            </div>
            {!userData.loading && userData.data && (
              <DogGreetingBubble
                userId={userData.user?.id ?? null}
                reopenToken={greetingReopenToken}
                hungerLine={hungerLine}
                reaction={pupReaction}
                style={{
                  left: bubbleLeft,
                  top: `calc(100% + ${BUBBLE_TOP}px)`,
                  width: `min(9.5rem, calc(100% - ${bubbleLeft + 6}px))`,
                }}
                tailLength={bubbleTail}
              />
            )}
          </div>

          <div className="relative">
            {/* Hunger meter stacked on the streak/bones counter, centered on the sheet edge */}
            {/* Above the pup so big ears tuck behind the gauges */}
            <div className="pointer-events-none absolute right-1.5 top-0 z-[65] sm:right-3">
              <div className="relative w-[10rem] -translate-y-1/2">
                {statsReady ? (
                  <>
                    <HungerMeter
                      level={pup.level}
                      phase={pup.phase}
                      className="absolute bottom-full right-0 mb-2 w-full"
                    />
                    <StreakBonePill
                      streak={streak}
                      bones={bones}
                      className="pointer-events-auto w-full justify-between"
                    />
                  </>
                ) : (
                  <>
                    <div
                      className="absolute bottom-full right-0 mb-2 h-[6.5rem] w-full animate-pulse rounded-t-full bg-[var(--foreground)]/25"
                      aria-hidden
                    />
                    <div
                      className="h-11 w-full animate-pulse bg-[var(--foreground)]/25"
                      aria-hidden
                    />
                  </>
                )}
              </div>
            </div>

            <div
              className="relative border-t-[3px] border-[var(--foreground)] bg-white px-5 pb-4"
              style={{ minHeight: PLAY_SHEET_MIN_HEIGHT }}
            >
              {/* Room for the big pup head; FEED sits on the right under the
                  speech bubble, above the first section heading. */}
              <div className="relative h-[10.5rem]">
                {statsReady && (
                  <FeedButton
                    className="absolute right-[30px] top-[77px] z-[65]"
                    bones={bones}
                    full={pup.full}
                    onFeed={userData.feedPup}
                    onFed={handleFed}
                  />
                )}
              </div>

              <ActiveMultiGame />
              {statsReady && readyData ? (
                <ActiveSoloGames
                  profile={readyData.profile}
                  userEmail={userData.user?.email}
                />
              ) : null}

              <DailySection onViewLeaderboard={onViewDailyLeaderboard} />

              <section className="mb-5">
                <h2 className={`${homeSectionTitleClass} mb-2.5`}>Play</h2>
                <div className="flex flex-col gap-2">
                  <PlayRow
                    icon={<PawIcon width={24} height={24} />}
                    title="Solo play"
                    subtitle="Pick difficulty when you start"
                    onClick={openSoloSetup}
                  />
                  <PlayRow
                    icon={<UsersIcon width={24} height={24} />}
                    title="Multiplayer"
                    subtitle={
                      online
                        ? "Friends, search, and invites"
                        : "Needs a connection"
                    }
                    onClick={openMultiSetup}
                    disabled={!online}
                  />
                </div>
              </section>

              {userData.user ? <DailyDogCard /> : null}

              {statsReady && readyData ? (
                <GameHistoryList
                  history={readyData.history}
                  profile={readyData.profile}
                  opponents={readyData.multi.opponents}
                  userId={userData.user?.id ?? null}
                  userEmail={userData.user?.email}
                  authConfigured={userData.authConfigured}
                />
              ) : (
                <section className="mb-5" aria-busy aria-label="Loading recent games">
                  <div className="mb-2.5 h-4 w-28 animate-pulse rounded bg-[var(--list-panel)]" />
                  <div className="space-y-2 rounded-md bg-[var(--list-panel)] p-3">
                    <div className="h-14 animate-pulse rounded-md bg-white/60" />
                    <div className="h-14 animate-pulse rounded-md bg-white/60" />
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      </div>

      <GameSetupSheet
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        kind={setupKind}
        onConfirm={handleSetupConfirm}
      />

      <StartGameSheet
        open={inviteSheetOpen}
        onClose={() => {
          setInviteSheetOpen(false);
          setPendingMulti(null);
        }}
        userData={userData}
        friends={friends}
        maxGuests={Math.max(1, (pendingMulti?.playerCount ?? 2) - 1)}
        onConfirmGuests={(guests) => void handleConfirmGuests(guests)}
        onQuickStart={handleQuickStartLobby}
        onSignIn={onSignIn}
      />
    </div>
  );
}
