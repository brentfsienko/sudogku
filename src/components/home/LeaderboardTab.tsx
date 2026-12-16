"use client";

import { useRouter } from "next/navigation";
import { TabScreenHeader } from "@/components/home/TabScreenHeader";
import { DailyLeaderboard } from "@/components/home/DailyLeaderboard";
import { ChevronRightIcon, UserPlusIcon } from "@/components/icons";
import type { BoardSize } from "@/lib/sudoku/geometry";
import { getPSTDate } from "@/lib/daily/puzzle";
import { useDailySizesCompletion } from "@/lib/daily/useDailySizes";
import type { UseFriends } from "@/lib/friends/useFriends";
import type { UseUserData } from "@/lib/stats/useUserData";
import { useOnline } from "@/lib/hooks/useOnline";

type Props = {
  userData: UseUserData;
  friends: UseFriends;
  onSignIn: () => void;
  /** Opens the Friends tab (used when there's nobody to compete with yet). */
  onAddFriends: () => void;
  /** Board size the leaderboard opens on (deep link ?s=4|6|9). */
  initialSize?: BoardSize;
};

export function LeaderboardTab({
  userData,
  friends,
  onSignIn,
  onAddFriends,
  initialSize,
}: Props) {
  const router = useRouter();
  const online = useOnline();
  const { allComplete: dailyDone } = useDailySizesCompletion(getPSTDate());

  if (!userData.authConfigured) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-sm text-[var(--muted)]">
          Leaderboards need Supabase to be configured on this deployment.
        </p>
      </div>
    );
  }

  if (!userData.user) {
    return (
      <div className="flex flex-1 flex-col gap-6">
        <TabScreenHeader title="Leaderboard" />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-2 text-center">
          <p className="font-serif-title text-lg text-[var(--foreground)]">
            {online ? "Sign in to compete with friends" : "Leaderboards need a connection"}
          </p>
          <p className="max-w-xs text-sm text-[var(--muted)]">
            {online
              ? "See how your daily times stack up against your pack."
              : "You can still play solo or daily offline. Sign in when you're back online."}
          </p>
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

  const noFriends = !friends.loading && friends.friends.length === 0;

  return (
    <div className="flex flex-col gap-5">
      <TabScreenHeader title="Leaderboard" />
      {!dailyDone && (
        <button
          type="button"
          onClick={() => router.push("/play/daily")}
          className="flex w-full items-center justify-between rounded-md bg-[var(--primary)] px-5 py-3.5 text-left text-white active:opacity-90 border-2 border-[#2b2119] shadow-[0_3px_0_0_#2b2119]"
        >
          <div>
            <p className="font-display text-sm font-extrabold">Today&apos;s Daily Challenge</p>
            <p className="text-xs opacity-80">Play now to get on the leaderboard</p>
          </div>
          <ChevronRightIcon className="h-5 w-5 shrink-0 opacity-80" />
        </button>
      )}
      {noFriends && (
        <button
          type="button"
          onClick={onAddFriends}
          className="px-panel flex w-full items-center gap-3 rounded-md bg-[var(--surface)] px-4 py-3 text-left active:opacity-90"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[var(--primary-soft)] text-[var(--primary)]">
            <UserPlusIcon width={22} height={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-[var(--foreground)]">
              Add friends to compete
            </span>
            <span className="block text-xs text-[var(--muted)]">
              Your daily times show up next to theirs.
            </span>
          </span>
          <ChevronRightIcon className="h-5 w-5 shrink-0 text-[var(--muted)]" />
        </button>
      )}
      <DailyLeaderboard
        key={initialSize ?? 9}
        friends={friends.friends}
        myId={userData.user.id}
        myProfile={friends.myProfile}
        initialSize={initialSize}
      />
    </div>
  );
}
