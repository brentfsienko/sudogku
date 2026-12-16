"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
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
import {
  BONE_GROW_MS,
  BONE_TICK_MS,
  StreakBonePill,
} from "@/components/home/StreakBonePill";
import { DailySection } from "@/components/home/DailySection";
import { HungerMeter } from "@/components/home/HungerMeter";
import { FeedButton } from "@/components/home/FeedButton";
import { PupTear } from "@/components/home/PupTear";
import { PupHearts } from "@/components/home/PupHearts";
import { displayDogId } from "@/lib/dogs/display";
import { pupArt } from "@/lib/pup/art";
import { usePupClock } from "@/lib/pup/usePupClock";
import {
  PUP_FEED_COST,
  feedPupState,
  pupFedLine,
  pupHungerLine,
  pupStatus,
} from "@/lib/pup/hunger";
import { PawIcon, UsersIcon } from "@/components/icons";
import { createGameInvite } from "@/lib/friends/api";
import type { PublicProfile } from "@/lib/friends/types";
import type { UseFriends } from "@/lib/friends/useFriends";
import { newRoomCode } from "@/lib/game/room";
import { useOnline } from "@/lib/hooks/useOnline";
import { trackPupFed } from "@/lib/analytics/pup";
import { usePullableSheet } from "@/lib/hooks/usePullableSheet";
import type { UseUserData } from "@/lib/stats/useUserData";
import { liveStreak, type UserData } from "@/lib/stats/types";

/** Space reserved for pinned title (must match header + scroll padding-top). */
const PLAY_HEADER_HEIGHT =
  "calc(env(safe-area-inset-top) + 1.75rem + 2.75rem + 0.75rem)";

/** Sky band between the title and the white sheet; the pup's head sits on its edge. */
const PUP_SADDLE_HEIGHT = "8.5rem";

/** The head art's native size, and the most the Play tab scales it up. */
const PUP_ART_SIZE = 256;
const PUP_MAX_SCALE = 1.1475;

/** Art row of the face's middle, which sits on the sheet edge. */
const PUP_EDGE_ROW = 124;

/**
 * Where the pup's nose lands across the sheet: under the "D" of the wordmark
 * (header padding 20px + the D's middle at 101px of the 38.5px-tall logo).
 */
const PUP_NOSE_X = 20 + 101 + 2;
/**
 * The head never reaches the hunger meter, streak/bones box or FEED: it keeps
 * this gap from the gauges' left edge, and this margin from the screen edge.
 * Where a wide breed doesn't fit with its nose under the D, it slides left,
 * then shrinks.
 */
const PUP_GAUGE_GAP = 6;
const PUP_SCREEN_MARGIN = 8;
/** Gauges' left edge on a 375px phone, until it's measured. */
const GAUGE_LEFT_DEFAULT = 375 - 6 - 160;

/**
 * FEED sits centered under the streak/bones box (10rem wide). Its key is
 * 84px wide with the socket; the sheet needs 106px under its edge (the heading tucks in beside the key).
 */
/** The bubble keeps its old right edge and is drawn over FEED's left side. */
const BUBBLE_RIGHT_RESERVE = 6 + 84 + 6;
const FEED_CLEARANCE = 106;

/**
 * Speech bubble: just left of the FEED key, its tail reaching left to the
 * pup's jaw (art row ≈168; the bubble top sits the tail's 9px above it).
 * Wide jaws tuck under the bubble rather than squeezing its text.
 */
const BUBBLE_MIN_LEFT = 163;
const BUBBLE_MAX_LEFT = 180;
const BUBBLE_GAP = 10;
const BUBBLE_MIN_TAIL = 8;

/** Min height for white sheet so it reaches the nav when content is short. */
const PLAY_SHEET_MIN_HEIGHT = `calc(var(--app-height, 100dvh) - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 1.75rem - 2.75rem - 0.75rem - ${PUP_SADDLE_HEIGHT} - 3.5rem)`;

type Props = {
  data: UserData;
  userData: UseUserData;
  onSignIn: () => void;
  onViewDailyLeaderboard: () => void;
  /** The home screen's shared friends list. */
  friends: UseFriends;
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
  friends,
  onReady,
}: Props) {
  const router = useRouter();
  const online = useOnline();
  const readyData = userData.data;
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
  const [boneFlight, setBoneFlight] = useState<{
    token: number;
    from: { x: number; y: number };
    to: { x: number; y: number };
  } | null>(null);
  const pillBoneRef = useRef<HTMLSpanElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const gaugeRef = useRef<HTMLDivElement>(null);
  /** Gauges' left edge within the tab, measured (it moves with screen width). */
  const [gaugeLeft, setGaugeLeft] = useState<number | null>(null);
  useEffect(() => {
    const root = containerRef.current;
    const gauge = gaugeRef.current;
    if (!root || !gauge) return;
    const ro = new ResizeObserver(() => {
      setGaugeLeft(
        Math.round(gauge.getBoundingClientRect().left - root.getBoundingClientRect().left),
      );
    });
    ro.observe(root);
    return () => ro.disconnect();
  }, [containerRef]);
  const readySent = useRef(false);

  const streak = liveStreak(readyData?.solo ?? data.solo);
  const bones = readyData?.bones ?? data.bones ?? 0;
  // Wait for stats (+ username reconcile) before painting name-bearing lists
  // or wallet/streak — avoids emptyUserData / local-first flashes.
  const statsReady = !userData.loading && !!readyData;
  // Ticks over at local midnight so the needle drops a notch live.
  const pupClock = usePupClock();
  const pup = pupStatus(readyData?.pup, pupClock);
  const hungerLine = statsReady
    ? pupHungerLine(pup, userData.user?.id ?? "guest", pupClock)
    : null;
  const pupTint =
    pup.phase === "dying" ? "pup-dying" : pup.phase === "ill" ? "pup-ill" : "";
  const shownDogId = displayDogId(readyData?.profile.dogId ?? data.profile.dogId, {
    username: readyData?.profile.username ?? data.profile.username,
    email: userData.user?.email,
    userData: readyData ?? data,
  });
  const art = pupArt(shownDogId);
  // Fit the head beside the gauges (see PUP_GAUGE_GAP).
  const gaugeEdge = (gaugeLeft ?? GAUGE_LEFT_DEFAULT) - PUP_GAUGE_GAP;
  const pupScale = Math.min(
    PUP_MAX_SCALE,
    (gaugeEdge - PUP_SCREEN_MARGIN) / (art.right - art.left),
  );
  const pupSize = PUP_ART_SIZE * pupScale;
  const pupLeft = Math.max(
    PUP_SCREEN_MARGIN - art.left * pupScale,
    Math.min(PUP_NOSE_X - 128 * pupScale, gaugeEdge - art.right * pupScale),
  );
  // The face's middle sits on the sheet edge, level with the streak/bones box.
  const pupAboveEdge = PUP_EDGE_ROW * pupScale;
  // Bubble top: the tail's 9px above the jaw (art row ≈168).
  const bubbleTop = Math.round((168 - PUP_EDGE_ROW) * pupScale) - 9;
  // Seat the bubble left of FEED with its tail reaching the jaw; very wide
  // faces (corgi ears, the hero's cape) tuck under it.
  const cheekX = pupLeft + art.cheek * pupScale;
  const bubbleLeft = Math.round(
    Math.min(BUBBLE_MAX_LEFT, Math.max(BUBBLE_MIN_LEFT, cheekX + BUBBLE_GAP)),
  );
  // A few px past the measured edge so the tip overlaps the art's soft outline.
  const bubbleTail = Math.max(BUBBLE_MIN_TAIL, bubbleLeft - cheekX + 6);
  // Room under the sheet edge for FEED, or for long ears and capes.
  const pupClearance = Math.max(
    FEED_CLEARANCE,
    Math.round((art.chin - PUP_EDGE_ROW) * pupScale) + 10,
  );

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
      router.push(
        `/play?d=${result.difficulty}${result.size === 9 ? "" : `&s=${result.size}`}`,
      );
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

  /** Five bones hop out of the bone counter and arc into the pup's mouth. */
  function handleSpend() {
    const root = containerRef.current;
    const bone = pillBoneRef.current;
    const head = headRef.current;
    if (!root || !bone || !head) return;
    const r = root.getBoundingClientRect();
    const b = bone.getBoundingClientRect();
    const h = head.getBoundingClientRect();
    setBoneFlight((f) => ({
      token: (f?.token ?? 0) + 1,
      from: { x: b.left + b.width / 2 - r.left, y: b.top + b.height / 2 - r.top },
      to: {
        x: h.left + 128 * pupScale - r.left,
        y: h.top + (art.eye[1] + 34) * pupScale - r.top,
      },
    }));
  }

  function handleFed() {
    // Pre-feed state from this render, plus the notch the feed just added.
    const after = pupStatus(feedPupState(readyData?.pup));
    trackPupFed(after.full);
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

      {boneFlight && (
        <div
          key={boneFlight.token}
          className="bone-flight pointer-events-none absolute inset-0 z-[80]"
          aria-hidden
        >
          {Array.from({ length: PUP_FEED_COST }, (_, i) => {
            // Each bone leaves as the counter ticks down by one.
            const delay = `${(BONE_GROW_MS + i * BONE_TICK_MS) / 1000}s`;
            return (
              <span
                key={i}
                className="bone-fly-x absolute"
                style={
                  {
                    left: boneFlight.from.x - 9,
                    top: boneFlight.from.y - 9,
                    "--dx": `${boneFlight.to.x - boneFlight.from.x}px`,
                    "--dy": `${boneFlight.to.y - boneFlight.from.y}px`,
                    animationDelay: delay,
                  } as CSSProperties
                }
                onAnimationEnd={
                  i === PUP_FEED_COST - 1 ? () => setBoneFlight(null) : undefined
                }
              >
                <span className="bone-fly-y block" style={{ animationDelay: delay }}>
                  <span className="bone-fly-spin block">
                    <BoneIcon size={18} />
                  </span>
                </span>
              </span>
            );
          })}
        </div>
      )}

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
              ref={headRef}
              className="pointer-events-none absolute z-[60]"
              style={{
                left: pupLeft,
                top: `calc(100% - ${pupAboveEdge}px)`,
                width: pupSize,
                height: pupSize,
              }}
            >
              {/* Hold space until profile is loaded so we never flash the default golden pup. */}
              {userData.loading || !userData.data ? (
                <span
                  className="block"
                  style={{ width: pupSize, height: pupSize }}
                  aria-hidden
                />
              ) : (
                <button
                  type="button"
                  className="pointer-events-none relative block active:scale-[0.98]"
                  style={{ width: pupSize, height: pupSize }}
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
                      transform: `scale(${pupScale})`,
                      transformOrigin: "0 0",
                    }}
                  >
                    <span
                      className={`relative block h-full w-full ${pup.phase === "dying" ? "pup-droop" : ""}`}
                      style={{ transformOrigin: "50% 75%" }}
                    >
                      {statsReady && <PupHearts dogId={shownDogId} level={pup.level} />}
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
                  top: `calc(100% + ${bubbleTop}px)`,
                  width: `min(7.25rem, calc(100% - ${bubbleLeft + BUBBLE_RIGHT_RESERVE}px))`,
                }}
                tailLength={bubbleTail}
              />
            )}
          </div>

          <div className="relative">
            {/* Hunger meter stacked on the streak/bones counter, centered on the
                sheet edge, with the FEED key under the counter */}
            {/* Above the pup so big ears tuck behind the gauges */}
            <div className="pointer-events-none absolute right-1.5 top-0 z-[65] sm:right-3">
              <div ref={gaugeRef} className="relative w-[10rem] -translate-y-1/2">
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
                      boneRef={pillBoneRef}
                      className="pointer-events-auto w-full justify-between"
                    />
                    <FeedButton
                      className="pointer-events-auto absolute left-1/2 top-full mt-2 -translate-x-1/2"
                      bones={bones}
                      full={pup.full}
                      onFeed={userData.feedPup}
                      onSpend={handleSpend}
                      onFed={handleFed}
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
              {/* Room under the edge for the pup's chin, the bubble and FEED */}
              <div style={{ height: pupClearance }} aria-hidden />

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
                    subtitle="Pick size and difficulty when you start"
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
