"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SignInGate } from "@/components/auth/SignInGate";
import { AppFrame } from "@/components/layout/AppFrame";
import { MobileAppRoot } from "@/components/layout/MobileAppRoot";
import { MainTab } from "@/components/home/MainTab";
import { TabScreenHeader } from "@/components/home/TabScreenHeader";
import { BottomNav, type HomeTab } from "@/components/home/BottomNav";
import { FriendsTab } from "@/components/home/FriendsTab";
import { LeaderboardTab } from "@/components/home/LeaderboardTab";
import { AppSplash } from "@/components/AppSplash";
import { MeProfileHeader } from "@/components/profile/MeProfileHeader";
import { DogAvatar } from "@/components/DogAvatar";
import { ProgressChart } from "@/components/stats/ProgressChart";
import { WinLossBar } from "@/components/stats/WinLossBar";
import {
  ChartIcon,
  ClockIcon,
  PawIcon,
  TargetIcon,
  TrophyIcon,
  UserIcon,
} from "@/components/icons";
import {
  DIFFICULTIES_BY_SIZE,
  DIFFICULTY_LABELS,
  GAME_MODE_LABELS,
  type Difficulty,
} from "@/lib/game/types";
import { BOARD_SIZE_LABELS, isBoardSize, type BoardSize } from "@/lib/sudoku/geometry";
import type { DogId } from "@/lib/theme/dogs";
import { formatTime } from "@/lib/game/scoring";
import { hasAuthIntroCompleted } from "@/lib/auth/onboarding";
import { useOnlineFriends } from "@/lib/friends/useOnlineFriends";
import { useFriends, type UseFriends } from "@/lib/friends/useFriends";
import { useNotifications } from "@/lib/friends/useNotifications";
import { getStorageScopeUserId } from "@/lib/auth/storageScope";
import { turnOffDevicePush } from "@/lib/push/device";
import { usePushNotifications } from "@/lib/push/usePushNotifications";
import {
  hasPushPromptBeenSeen,
  markPushPromptSeen,
} from "@/lib/push/prompt";
import { PushPermissionPrompt } from "@/components/pwa/PushPermissionPrompt";
import { IosInstallCoach } from "@/components/pwa/IosInstallCoach";
import { ReinstallIconPrompt } from "@/components/pwa/ReinstallIconPrompt";
import { useOnline } from "@/lib/hooks/useOnline";
import {
  getCoachmarkStep,
  advanceCoachmarkToAvatar,
  type CoachmarkStep,
} from "@/lib/onboarding";
import { useUserData } from "@/lib/stats/useUserData";
import {
  COOP_ACCENT,
  VERSUS_ACCENT,
  compWinLoss,
  coopWinLoss,
  filterHistory,
  mostPlayedOpponentForMode,
  opponentModeGames,
  type HistoryFilter,
} from "@/lib/stats/multi";
import {
  emptyUserData,
  hasCompletedFirstGame,
  lifetimeSquares,
  liveStreak,
  smallBoardWins,
  type GameLog,
  type MultiStats,
  type OpponentRecord,
  type Profile,
  type SoloStats,
} from "@/lib/stats/types";
import {
  formatDuration,
  METRICS,
  thisWeekTotals,
  weeklySeries,
  weekStarts,
  type Metric,
} from "@/lib/stats/progress";

export function HomePage() {
  const router = useRouter();
  const [tab, setTab] = useState<HomeTab>("main");
  // Board size the Leaderboard tab opens on (deep link ?s=4|6|9).
  const [leaderboardSize, setLeaderboardSize] = useState<BoardSize | undefined>();
  // The leaderboard fetches on mount, so mount it only once it's been opened.
  const [leaderboardOpened, setLeaderboardOpened] = useState(false);
  const [coachmarkStep, setCoachmarkStep] = useState<CoachmarkStep | null>(null);
  const [playReady, setPlayReady] = useState(false);

  useEffect(() => {
    setCoachmarkStep(getCoachmarkStep());
  }, []);

  // Deep-link from daily finish (and similar): /?tab=leaderboard&s=6
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    let tabParam = params.get("tab");
    // Old links (and old cached pages) used the Friends tab's Daily pill.
    if (tabParam === "friends" && params.get("sub") === "daily") tabParam = "leaderboard";
    if (
      tabParam !== "main" &&
      tabParam !== "leaderboard" &&
      tabParam !== "friends" &&
      tabParam !== "me"
    ) {
      return;
    }

    if (tabParam === "leaderboard") {
      const sizeParam = Number(params.get("s"));
      if (isBoardSize(sizeParam)) setLeaderboardSize(sizeParam);
      setLeaderboardOpened(true);
    }
    setTab(tabParam);
    window.history.replaceState(null, "", "/");
  }, []);

  function handleTabChange(next: HomeTab) {
    if (next === "me" && coachmarkStep === "nav") {
      advanceCoachmarkToAvatar();
      setCoachmarkStep("avatar");
    }
    if (next === "leaderboard") setLeaderboardOpened(true);
    setTab(next);
  }

  const userData = useUserData();
  const data = userData.data;
  // One friends list for every tab (each copy cost four requests per load).
  const friends = useFriends(userData.user, data?.profile ?? null);
  // Always-on presence, limited to friends.
  const onlineIds = useOnlineFriends(
    userData.user?.id ?? null,
    friends.friends.map((f) => f.userId),
  );
  const online = useOnline();

  // Push notification subscription
  const push = usePushNotifications(userData.user?.id ?? null);
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [installCoachFinished, setInstallCoachFinished] = useState(false);
  const [reinstallPromptFinished, setReinstallPromptFinished] = useState(false);

  // Real-time toasts for friend requests and game invites
  const handleGameInvite = useCallback(
    ({ roomCode }: { roomCode: string }) => {
      router.push(`/game/${roomCode}`);
    },
    [router],
  );
  useNotifications({
    userId: userData.user?.id ?? null,
    onRefresh: () => void friends.refresh(), // show the new request / invite
    onGameInvite: handleGameInvite,
    // Backup: if the one-time popup hasn't shown yet, offer it on first invite.
    onFirstNotification: () => {
      if (
        push.supported &&
        push.permission !== "denied" &&
        !push.subscribed &&
        !hasPushPromptBeenSeen()
      ) {
        setShowPushPrompt(true);
      }
    },
  });
  const statsForMe = data ?? emptyUserData();
  const [signInGateOpen, setSignInGateOpen] = useState(false);
  const statsReady = !userData.loading && !!data;
  const hasPlayed = hasCompletedFirstGame(data);

  // If we land on a non-play tab first, dismiss splash once stats are ready
  // (Play tab reports readiness itself via onReady).
  useEffect(() => {
    if (playReady || !statsReady || tab === "main") return;
    let cancelled = false;
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!cancelled) setPlayReady(true);
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(id);
    };
  }, [playReady, statsReady, tab]);

  function requestSignIn() {
    if (!online) return;
    setSignInGateOpen(true);
  }

  useEffect(() => {
    if (!online) {
      setSignInGateOpen(false);
      return;
    }
    // First visit: skip the gate so they can play. Prompt only after a
    // finished game, once they're back on home with the splash gone.
    if (
      playReady &&
      hasPlayed &&
      !userData.loading &&
      userData.authConfigured &&
      !userData.user &&
      !hasAuthIntroCompleted()
    ) {
      setSignInGateOpen(true);
    }
  }, [
    playReady,
    hasPlayed,
    userData.loading,
    userData.authConfigured,
    userData.user,
    online,
  ]);

  // Signed out here before sign-out turned notifications off: do it now. The
  // storage owner is only cleared by signing out, so a slow session is safe.
  useEffect(() => {
    if (userData.loading || userData.user || !push.subscribed) return;
    if (getStorageScopeUserId() == null) void turnOffDevicePush(null);
  }, [userData.loading, userData.user, push.subscribed]);

  useEffect(() => {
    if (!playReady || signInGateOpen || coachmarkStep || userData.loading) return;
    if (!userData.user) return;
    if (!installCoachFinished || !reinstallPromptFinished) return;
    if (!push.supported || push.permission === "denied" || push.subscribed) return;
    if (hasPushPromptBeenSeen()) return;
    setShowPushPrompt(true);
  }, [
    playReady,
    signInGateOpen,
    coachmarkStep,
    userData.loading,
    userData.user,
    installCoachFinished,
    reinstallPromptFinished,
    push.supported,
    push.permission,
    push.subscribed,
  ]);

  return (
    <>
      <SignInGate
        open={signInGateOpen}
        userData={userData}
        onClose={() => setSignInGateOpen(false)}
      />
      {showPushPrompt && userData.user && (
        <PushPermissionPrompt
          onAllow={async () => {
            markPushPromptSeen();
            setShowPushPrompt(false);
            await push.subscribe();
          }}
          onDismiss={() => {
            markPushPromptSeen();
            setShowPushPrompt(false);
          }}
        />
      )}
      <IosInstallCoach
        ready={
          playReady &&
          hasPlayed &&
          !signInGateOpen &&
          !coachmarkStep &&
          !userData.loading
        }
        accountSeenPlatforms={userData.data?.installCoachSeenByPlatform}
        onFinished={() => setInstallCoachFinished(true)}
      />
      <ReinstallIconPrompt
        ready={
          playReady &&
          !signInGateOpen &&
          !coachmarkStep &&
          !showPushPrompt &&
          !userData.loading
        }
        signedIn={!!userData.user}
        onSignIn={
          online && userData.authConfigured ? () => setSignInGateOpen(true) : undefined
        }
        onFinished={() => setReinstallPromptFinished(true)}
      />
      <AppSplash ready={playReady} />
    <MobileAppRoot>
      <AppFrame variant={tab === "main" ? "accent" : "background"}>
        <main
          className={`relative flex min-h-0 flex-1 flex-col overflow-hidden ${
            tab === "main" ? "bg-[var(--accent)]" : "bg-[var(--background)]"
          }`}
        >
          {(tab === "main" || !playReady) && (
            <div
              className={
                tab === "main"
                  ? "flex min-h-0 flex-1 flex-col overflow-hidden"
                  : "pointer-events-none invisible absolute inset-0"
              }
              aria-hidden={tab !== "main"}
            >
              <MainTab
                data={statsForMe}
                userData={userData}
                onSignIn={requestSignIn}
                onReady={() => setPlayReady(true)}
                onViewDailyLeaderboard={() => handleTabChange("leaderboard")}
                friends={friends}
              />
            </div>
          )}

          {(tab === "leaderboard" || leaderboardOpened) && (
            <div
              className={
                tab === "leaderboard"
                  ? "flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto bg-[var(--background)] px-5 pb-6"
                  : "pointer-events-none invisible absolute inset-0"
              }
              style={
                tab === "leaderboard"
                  ? { paddingTop: "calc(env(safe-area-inset-top) + 1.25rem)" }
                  : undefined
              }
              aria-hidden={tab !== "leaderboard"}
            >
              <LeaderboardTab
                userData={userData}
                friends={friends}
                onSignIn={requestSignIn}
                onAddFriends={() => handleTabChange("friends")}
                initialSize={leaderboardSize}
              />
            </div>
          )}

          {(tab === "friends" || playReady) && (
            <div
              className={
                tab === "friends"
                  ? "flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto bg-[var(--background)] px-5 pb-6"
                  : "pointer-events-none invisible absolute inset-0"
              }
              style={
                tab === "friends"
                  ? { paddingTop: "calc(env(safe-area-inset-top) + 1.25rem)" }
                  : undefined
              }
              aria-hidden={tab !== "friends"}
            >
              <FriendsTab
                userData={userData}
                friends={friends}
                onSignIn={requestSignIn}
                onlineIds={onlineIds}
              />
            </div>
          )}

          {tab === "me" && (
            <div
              className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto bg-[var(--background)] px-5 pb-6"
              style={{ paddingTop: "calc(env(safe-area-inset-top) + 1.25rem)" }}
            >
            {userData.loading ? (
              <div className="flex flex-1 items-center justify-center">
                <span className="font-display animate-pulse text-[var(--muted)]">
                  Loading your stats… 🐾
                </span>
              </div>
            ) : (
              <MeTab
                data={{
                  profile: statsForMe.profile,
                  solo: statsForMe.solo,
                  multi: statsForMe.multi,
                  history: statsForMe.history,
                  bones: statsForMe.bones ?? 0,
                }}
                userData={userData}
                friends={friends}
                onSignIn={requestSignIn}
                coachmarkStep={coachmarkStep}
                onCoachmarkDismiss={() => setCoachmarkStep(null)}
              />
            )}
            </div>
          )}
        </main>
        <BottomNav active={tab} onChange={handleTabChange} variant="inline" coachmarkStep={coachmarkStep} />
      </AppFrame>
      <BottomNav active={tab} onChange={handleTabChange} variant="dock" coachmarkStep={coachmarkStep} />
    </MobileAppRoot>
    </>
  );
}

const DIFFICULTY_ORDER: Difficulty[] = [
  "easy",
  "medium",
  "hard",
  "expert",
  "master",
];

const DIFFICULTY_COLORS: Record<Difficulty, string> = {
  easy: "#5cc98b",
  medium: "#f4a259",
  hard: "#ef8f4a",
  expert: "#ef6f6c",
  master: "#a06bd6",
};

function MeTab({
  data,
  userData,
  friends,
  onSignIn,
  coachmarkStep,
  onCoachmarkDismiss,
}: {
  data: {
    profile: Profile;
    solo: SoloStats;
    multi: MultiStats;
    history: GameLog[];
    bones: number;
  };
  userData: ReturnType<typeof useUserData>;
  friends: UseFriends;
  onSignIn: () => void;
  coachmarkStep?: import("@/lib/onboarding").CoachmarkStep | null;
  onCoachmarkDismiss?: () => void;
}) {
  const online = useOnline();
  const { profile, solo, multi, history } = data;
  const [statsTab, setStatsTab] = useState<"solo" | "multi">("solo");

  if (!userData.authConfigured) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-sm text-[var(--muted)]">
          Profiles need Supabase to be configured on this deployment.
        </p>
      </div>
    );
  }

  if (!userData.user) {
    return (
      <div className="flex flex-1 flex-col gap-6">
        <TabScreenHeader title="Me" />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-2 text-center">
          <p className="font-serif-title text-lg text-[var(--foreground)]">
            {online
              ? "Sign in or create an account to customize your puzzle pup profile"
              : "Profile needs a connection"}
          </p>
          {!online ? (
            <p className="max-w-xs text-sm text-[var(--muted)]">
              You can still play solo or daily offline. Sign in when you&apos;re back online.
            </p>
          ) : null}
          <button
            type="button"
            onClick={onSignIn}
            disabled={!online}
            className="px-btn ui-button rounded-md bg-[var(--foreground)] px-6 py-3 text-sm font-bold text-white disabled:opacity-45"
          >
            {online ? "Sign in" : "Offline"}
          </button>
        </div>
      </div>
    );
  }
  const coop = coopWinLoss(multi);
  const versus = compWinLoss(multi);
  const lifetime = lifetimeSquares({
    profile,
    solo,
    multi,
    history,
    bones: data.bones,
    ownedExclusiveDogs: userData.data?.ownedExclusiveDogs ?? [],
  });

  return (
    <div className="flex flex-col gap-5">
      <MeProfileHeader
        profile={profile}
        history={history}
        soloStreak={liveStreak(solo)}
        bones={data.bones ?? 0}
        userData={userData}
        friends={friends}
        onSignIn={onSignIn}
        coachmarkStep={coachmarkStep}
        onCoachmarkDismiss={onCoachmarkDismiss}
      />

      <div className="px-panel flex rounded-md bg-[var(--surface-soft)] p-1">
        {(
          [
            { id: "solo", label: "Solo" },
            { id: "multi", label: "Multiplayer" },
          ] as const
        ).map((t) => {
          const active = statsTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatsTab(t.id)}
              className={`font-display flex-1 rounded-md py-2.5 text-sm font-bold transition active:scale-[0.98] ${
                active
                  ? "bg-white text-[var(--foreground)] shadow-sm"
                  : "text-[var(--muted)]"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {statsTab === "solo" ? (
        <>
          <SoloSection solo={solo} />
          <ProgressSection
            history={history}
            lifetimeSquares={lifetime}
            scope="solo"
          />
        </>
      ) : (
        <>
          <div className="flex flex-col gap-5">
            <WinLossBar
              {...coop}
              title={GAME_MODE_LABELS.coop}
              subtitle={
                coop.played > 0
                  ? `${coop.wins} solved · ${coop.played} played`
                  : "No games yet"
              }
              color={COOP_ACCENT}
            />
            <WinLossBar
              wins={versus.wins}
              losses={versus.losses}
              winPct={versus.winPct}
              title={GAME_MODE_LABELS.competitive}
              subtitle={
                versus.played > 0
                  ? `${versus.record} W-L-T · ${versus.played} played`
                  : "No games yet"
              }
              color={VERSUS_ACCENT}
            />
          </div>
          <CoopSection multi={multi} />
          <VersusSection multi={multi} />
          <ProgressSection
            history={history}
            lifetimeSquares={lifetime}
            scope="multi"
          />
        </>
      )}
    </div>
  );
}

const METRIC_COLORS: Record<Metric, string> = {
  games: "#f4a259",
  time: "#4ea1a3",
  squares: "#7c6fdc",
};

const HISTORY_FILTERS: { id: HistoryFilter; label: string; color: string }[] = [
  { id: "all", label: "All", color: METRIC_COLORS.games },
  { id: "coop", label: GAME_MODE_LABELS.coop, color: COOP_ACCENT },
  { id: "competitive", label: "Versus", color: VERSUS_ACCENT },
  { id: "solo", label: "Solo", color: "#a06bd6" },
];

const MULTI_HISTORY_FILTERS = HISTORY_FILTERS.filter(
  (f) => f.id === "all" || f.id === "coop" || f.id === "competitive",
);

function ProgressSection({
  history,
  lifetimeSquares: lifetimeTotal,
  scope,
}: {
  history: GameLog[];
  lifetimeSquares: number;
  scope: "solo" | "multi";
}) {
  const [metric, setMetric] = useState<Metric>("games");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>(
    scope === "solo" ? "solo" : "all",
  );
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);

  useEffect(() => {
    setHistoryFilter(scope === "solo" ? "solo" : "all");
    setSelectedWeek(null);
  }, [scope]);

  const scopedHistory = useMemo(() => {
    if (scope === "solo") return filterHistory(history, "solo");
    return history.filter(
      (log) => log.mode === "coop" || log.mode === "competitive",
    );
  }, [history, scope]);

  const filteredHistory = useMemo(() => {
    if (scope === "solo") return scopedHistory;
    if (historyFilter === "all") return scopedHistory;
    return filterHistory(scopedHistory, historyFilter);
  }, [scopedHistory, scope, historyFilter]);

  const starts = useMemo(() => weekStarts(12), []);
  const series = useMemo(
    () => weeklySeries(filteredHistory, metric, 12),
    [filteredHistory, metric],
  );
  const week = useMemo(() => thisWeekTotals(filteredHistory), [filteredHistory]);

  const selectedWeekTotals = useMemo(() => {
    if (selectedWeek === null) return null;
    const startMs = starts[selectedWeek];
    const endMs = startMs + 7 * 24 * 60 * 60 * 1000;
    const t = { games: 0, seconds: 0, squares: 0 };
    for (const log of filteredHistory) {
      if (log.t >= startMs && log.t < endMs) {
        t.games += 1;
        t.seconds += log.seconds;
        t.squares += log.squares ?? 0;
      }
    }
    return t;
  }, [selectedWeek, starts, filteredHistory]);

  const chartColor =
    MULTI_HISTORY_FILTERS.find((f) => f.id === historyFilter)?.color ??
    (scope === "solo" ? "#a06bd6" : METRIC_COLORS[metric]);
  const color =
    scope === "multi" && historyFilter !== "all"
      ? chartColor
      : scope === "solo"
        ? "#a06bd6"
        : METRIC_COLORS[metric];

  const displayWeek = selectedWeekTotals ?? week;
  const weekLabel = selectedWeek !== null
    ? (() => {
        const d = new Date(starts[selectedWeek]);
        return `Week of ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
      })()
    : "This week";

  return (
    <section className="flex flex-col gap-3 border-t border-[var(--border)] pt-5">
      <SectionHeader
        icon={<ChartIcon width={18} height={18} />}
        title="Progress"
      />

      {/* Metric selector pills */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {METRICS.map((m) => {
          const active = m.id === metric;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMetric(m.id)}
              className="font-display shrink-0 rounded border-2 px-4 py-1.5 text-sm font-bold transition active:scale-95"
              style={{
                borderColor: active ? METRIC_COLORS[m.id] : "var(--border)",
                backgroundColor: active ? METRIC_COLORS[m.id] : "transparent",
                color: active ? "#fff" : "var(--muted)",
              }}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {scope === "multi" && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {MULTI_HISTORY_FILTERS.map((f) => {
            const active = f.id === historyFilter;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setHistoryFilter(f.id);
                  setSelectedWeek(null);
                }}
                className="shrink-0 rounded border-2 px-3 py-1 text-xs font-bold transition active:scale-95"
                style={{
                  borderColor: active ? f.color : "var(--border)",
                  backgroundColor: active ? f.color : "transparent",
                  color: active ? "#fff" : "var(--muted)",
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Week stats — changes when a week is selected in the chart */}
      <div className="flex items-center justify-between">
        <div className="font-display text-sm font-extrabold text-[var(--foreground)]">
          {weekLabel}
        </div>
        {selectedWeek !== null && (
          <button
            type="button"
            onClick={() => setSelectedWeek(null)}
            className="text-xs font-semibold text-[var(--muted)] underline underline-offset-2"
          >
            Clear
          </button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <WeekStat label="Games" value={displayWeek.games.toLocaleString()} />
        <WeekStat label="Time" value={formatDuration(displayWeek.seconds)} />
        <WeekStat label="Squares" value={displayWeek.squares.toLocaleString()} />
      </div>
      {metric === "squares" && selectedWeek === null && (
        <p className="text-xs font-semibold text-[var(--muted)]">
          {lifetimeTotal.toLocaleString()} lifetime · chart shows squares per week
        </p>
      )}

      <div className="pt-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
        Past 12 weeks · tap a week to inspect
      </div>
      <ProgressChart
        series={series}
        starts={starts}
        metric={metric}
        color={color}
        selectedIndex={selectedWeek}
        onSelect={setSelectedWeek}
      />
    </section>
  );
}

function WeekStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="font-display text-lg font-extrabold leading-tight text-[var(--foreground)]">
        {value}
      </div>
      <div className="text-[11px] font-semibold leading-tight text-[var(--muted)]">
        {label}
      </div>
    </div>
  );
}

function SoloSection({ solo }: { solo: SoloStats }) {
  const played = solo.played;
  const won = solo.won;
  const losses = Math.max(0, played - won);
  const winPct = played > 0 ? Math.round((won / played) * 100) : 0;
  // Score and time totals are 9×9 only, so average them over 9×9 wins.
  const bigWon = Math.max(0, won - smallBoardWins(solo));
  const avgScore = bigWon > 0 ? Math.round(solo.totalScore / bigWon) : 0;
  const avgSolve = bigWon > 0 ? Math.round(solo.totalSolveSeconds / bigWon) : 0;

  const favorite = DIFFICULTY_ORDER.reduce<{ d: Difficulty; n: number } | null>(
    (best, d) => {
      const n = solo.playsByDifficulty?.[d] ?? 0;
      if (n > 0 && (!best || n > best.n)) return { d, n };
      return best;
    },
    null,
  );

  const fastestDifficulty =
    solo.fastestSolveSeconds != null
      ? (DIFFICULTY_ORDER.find(
          (d) => solo.bestTimeByDifficulty?.[d] === solo.fastestSolveSeconds,
        ) ?? null)
      : null;

  return (
    <section className="flex flex-col gap-3">
      <SectionHeader
        icon={<PawIcon width={18} height={18} />}
        title="Solo"
        trailing={`${winPct}% win rate`}
      />

      {/* Win / loss bar (flat) */}
      <div className="flex items-center gap-3">
        <div className="text-center">
          <div className="font-display text-2xl font-extrabold text-[var(--foreground)]">
            {won}
          </div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Wins
          </div>
        </div>
        <div className="h-2.5 flex-1 overflow-hidden rounded bg-[var(--surface-soft)]">
          <div
            className="h-full rounded bg-[var(--primary)] transition-all"
            style={{ width: `${winPct}%` }}
          />
        </div>
        <div className="text-center">
          <div className="font-display text-2xl font-extrabold text-[var(--muted)]">
            {losses}
          </div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Losses
          </div>
        </div>
      </div>

      <StatGrid
        items={[
          { value: played.toLocaleString(), label: "Played" },
          { value: avgScore.toLocaleString(), label: "Avg Score" },
          { value: solo.bestScore.toLocaleString(), label: "Best Score" },
          { value: String(liveStreak(solo)), label: "Day Streak" },
          { value: String(solo.bestStreak), label: "Best Streak" },
          { value: String(solo.perfectGames), label: "Perfect" },
          {
            value:
              solo.fastestSolveSeconds != null
                ? formatTime(solo.fastestSolveSeconds)
                : "--:--",
            label: "Fastest",
          },
          {
            value: bigWon > 0 ? formatTime(avgSolve) : "--:--",
            label: "Avg Time",
          },
          {
            value: favorite ? DIFFICULTY_LABELS[favorite.d] : "—",
            label: "Favorite",
          },
        ]}
      />

      {/* Best times by difficulty (flat list) */}
      <div className="flex flex-col gap-2.5 pt-1">
        <div className="flex items-center gap-1.5 text-[var(--muted)]">
          <ClockIcon width={15} height={15} />
          <span className="text-xs font-bold uppercase tracking-wide">
            Best Times
          </span>
          {fastestDifficulty && (
            <span className="ml-auto text-[11px] font-semibold text-[var(--muted)]">
              <TargetIcon width={12} height={12} className="mr-1 inline" />
              best on {DIFFICULTY_LABELS[fastestDifficulty]}
            </span>
          )}
        </div>
        {DIFFICULTY_ORDER.map((d) => {
          const t = solo.bestTimeByDifficulty?.[d];
          return (
            <div
              key={d}
              className="flex items-center gap-3 border-b border-[var(--border)] pb-2 last:border-b-0"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: DIFFICULTY_COLORS[d] }}
              />
              <span className="text-sm font-semibold text-[var(--foreground)]">
                {DIFFICULTY_LABELS[d]}
              </span>
              <span className="ml-auto font-display font-bold text-[var(--foreground)]">
                {t != null ? formatTime(t) : "--:--"}
              </span>
            </div>
          );
        })}
      </div>

      {SMALL_SIZES.map((size) => {
        const rec = solo.bySize?.[String(size) as "4" | "6"];
        if (!rec || rec.played === 0) return null;
        return (
          <div key={size} className="flex flex-col gap-2.5 pt-1">
            <div className="flex items-center gap-1.5 text-[var(--muted)]">
              <ClockIcon width={15} height={15} />
              <span className="text-xs font-bold uppercase tracking-wide">
                {BOARD_SIZE_LABELS[size]} Best Times
              </span>
              <span className="ml-auto text-[11px] font-semibold text-[var(--muted)]">
                {rec.won}/{rec.played} solved
              </span>
            </div>
            {DIFFICULTIES_BY_SIZE[size].map((d) => {
              const t = rec.bestTimeByDifficulty?.[d];
              return (
                <div
                  key={d}
                  className="flex items-center gap-3 border-b border-[var(--border)] pb-2 last:border-b-0"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: DIFFICULTY_COLORS[d] }}
                  />
                  <span className="text-sm font-semibold text-[var(--foreground)]">
                    {DIFFICULTY_LABELS[d]}
                  </span>
                  <span className="ml-auto font-display font-bold text-[var(--foreground)]">
                    {t != null ? formatTime(t) : "--:--"}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}

const SMALL_SIZES = [4, 6] as const;

function CoopSection({ multi }: { multi: MultiStats }) {
  const coop = coopWinLoss(multi);
  const top = mostPlayedOpponentForMode(multi, "coop");

  return (
    <section className="flex flex-col gap-3 border-t border-[var(--border)] pt-5">
      <SectionHeader
        icon={<PawIcon width={18} height={18} />}
        title={GAME_MODE_LABELS.coop}
        trailing={`${coop.played} games`}
        accent={COOP_ACCENT}
      />

      <StatGrid
        items={[
          { value: `${coop.wins}/${coop.played}`, label: "Solved" },
          { value: `${coop.winPct}%`, label: "Solve Rate" },
          { value: multi.coopSquares.toLocaleString(), label: "Squares Filled" },
        ]}
      />

      <OpponentHighlight
        top={top}
        mode="coop"
        emptyMessage="Play co-op with a friend to track your puzzle partners. 🐶🐶"
      />
    </section>
  );
}

function VersusSection({ multi }: { multi: MultiStats }) {
  const versus = compWinLoss(multi);
  const top = mostPlayedOpponentForMode(multi, "competitive");

  return (
    <section className="flex flex-col gap-3 border-t border-[var(--border)] pt-5">
      <SectionHeader
        icon={<TrophyIcon width={18} height={18} />}
        title={GAME_MODE_LABELS.competitive}
        trailing={`${versus.played} games`}
        accent={VERSUS_ACCENT}
      />

      <StatGrid
        items={[
          { value: versus.record, label: "W-L-T" },
          { value: String(versus.wins), label: "Wins" },
          { value: multi.compSquares.toLocaleString(), label: "Squares Filled" },
        ]}
      />

      <OpponentHighlight
        top={top}
        mode="competitive"
        emptyMessage="Challenge a friend head-to-head to see your rival stats. 🏆"
      />
    </section>
  );
}

function OpponentHighlight({
  top,
  mode,
  emptyMessage,
}: {
  top: OpponentRecord | null;
  mode: "coop" | "competitive";
  emptyMessage: string;
}) {
  const games = top ? opponentModeGames(top, mode) : 0;
  const label = mode === "coop" ? "Top co-op partner" : "Top rival";

  return (
    <>
      <div className="flex items-center gap-1.5 pt-1 text-[var(--muted)]">
        <UserIcon width={15} height={15} />
        <span className="text-xs font-bold uppercase tracking-wide">{label}</span>
      </div>
      {top && games > 0 ? (
        <div className="flex items-center gap-3 rounded-md bg-[var(--surface-soft)] p-3">
          <DogAvatar dogId={top.dogId as DogId} size={44} />
          <div className="min-w-0 flex-1">
            <div className="font-display truncate font-bold text-[var(--foreground)]">
              {top.name}
            </div>
            <div className="text-xs text-[var(--muted)]">
              {games} {games === 1 ? "game" : "games"}{" "}
              {mode === "coop" ? "together" : "versus"}
            </div>
          </div>
          {mode === "competitive" && (
            <div className="text-right">
              <div className="font-display text-lg font-extrabold text-[var(--foreground)]">
                {top.compWins}-{Math.max(0, top.compGames - top.compWins)}
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                vs them
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="rounded-md bg-[var(--surface-soft)] p-3 text-center text-sm text-[var(--muted)]">
          {emptyMessage}
        </p>
      )}
    </>
  );
}

function SectionHeader({
  icon,
  title,
  trailing,
  accent,
}: {
  icon: React.ReactNode;
  title: string;
  trailing?: string;
  accent?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span style={{ color: accent ?? "var(--primary)" }}>{icon}</span>
      <h3 className="font-pixel text-xs tracking-tighter text-[var(--foreground)]">
        {title}
      </h3>
      {trailing && (
        <span className="ml-auto text-xs font-semibold text-[var(--muted)]">
          {trailing}
        </span>
      )}
    </div>
  );
}

function StatGrid({ items }: { items: { value: string; label: string }[] }) {
  return (
    <div className="grid grid-cols-3 overflow-hidden rounded-md bg-white shadow-sm">
      {items.map((it, i) => (
        <div
          key={i}
          className="flex flex-col items-center justify-center gap-1 border-[var(--border)] px-2 py-4 [&:not(:nth-child(3n))]:border-r [&:nth-child(n+4)]:border-t"
        >
          <div className="font-display text-xl font-extrabold leading-tight text-[var(--foreground)]">
            {it.value}
          </div>
          <div className="text-[11px] font-semibold leading-tight text-[var(--muted)]">
            {it.label}
          </div>
        </div>
      ))}
    </div>
  );
}
