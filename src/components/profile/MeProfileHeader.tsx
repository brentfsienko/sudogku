"use client";

import { useState } from "react";
import { dismissCoachmark, type CoachmarkStep } from "@/lib/onboarding";
import { BoneIcon } from "@/components/BoneIcon";
import { DogAvatar } from "@/components/DogAvatar";
import { TabScreenHeader } from "@/components/home/TabScreenHeader";
import { FriendCodeModal } from "@/components/profile/FriendCodeModal";
import { ProfileEditModal } from "@/components/profile/ProfileEditModal";
import { ProfileEditForm } from "@/components/profile/ProfileEditForm";
import { PuzzledDaysCalendar } from "@/components/stats/PuzzledDaysCalendar";
import { FlameIcon, PencilIcon, SettingsIcon, ShareIcon } from "@/components/icons";
import type { UseFriends } from "@/lib/friends/useFriends";
import { emptyUserData, type GameLog, type Profile } from "@/lib/stats/types";
import type { UseUserData } from "@/lib/stats/useUserData";
import { useOnline } from "@/lib/hooks/useOnline";

const FEEDBACK_EMAIL = "playsudogku@gmail.com";
const FEEDBACK_MAILTO = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent("Sudogku feedback")}`;

type Props = {
  profile: Profile;
  history: GameLog[];
  soloStreak: number;
  bones: number;
  userData: UseUserData;
  /** The home screen's shared friends list. */
  friends: UseFriends;
  onSignIn: () => void;
  coachmarkStep?: CoachmarkStep | null;
  onCoachmarkDismiss?: () => void;
};

export function MeProfileHeader({
  profile,
  history,
  soloStreak,
  bones,
  userData,
  friends,
  onSignIn,
  coachmarkStep,
  onCoachmarkDismiss,
}: Props) {
  const online = useOnline();
  const [editing, setEditing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [friendCodeOpen, setFriendCodeOpen] = useState(false);

  const showAvatarCoachmark = coachmarkStep === "avatar";

  function openEditing() {
    setEditing(true);
    if (showAvatarCoachmark) {
      dismissCoachmark();
      onCoachmarkDismiss?.();
    }
  }

  const username = friends.myProfile?.username ?? profile.username;
  const statsData = userData.data ?? emptyUserData(profile);

  return (
    <div className="flex flex-col gap-6">
      <TabScreenHeader
        title="Me"
        action={
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            className="rounded-md p-2 text-[var(--foreground)] active:bg-[var(--surface-soft)]"
            aria-label="Settings"
          >
            <SettingsIcon width={24} height={24} />
          </button>
        }
      />

      {settingsOpen && (
        <div className="px-panel rounded-md bg-white p-3 text-sm">
          {userData.user ? (
            <>
              <p className="mb-2 truncate text-xs text-[var(--muted)]">
                {userData.user.email}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  openEditing();
                }}
                className="block w-full py-2 text-left font-semibold text-[var(--foreground)]"
              >
                Edit profile
              </button>
              <a
                href={FEEDBACK_MAILTO}
                onClick={() => setSettingsOpen(false)}
                className="block w-full py-2 text-left font-semibold text-[var(--foreground)]"
              >
                Send feedback
              </a>
              <button
                type="button"
                onClick={() => void userData.signOut()}
                className="block w-full py-2 text-left font-semibold text-[var(--paw)]"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={!online}
                onClick={() => {
                  if (!online) return;
                  setSettingsOpen(false);
                  onSignIn();
                }}
                className="block w-full py-2 text-left font-semibold text-[var(--primary)] disabled:opacity-45"
              >
                {online ? "Sign in" : "Sign in (needs connection)"}
              </button>
              <a
                href={FEEDBACK_MAILTO}
                onClick={() => setSettingsOpen(false)}
                className="block w-full py-2 text-left font-semibold text-[var(--foreground)]"
              >
                Send feedback
              </a>
            </>
          )}
        </div>
      )}

      <div className="flex flex-col items-center gap-4 text-center">
        <div className="relative mx-auto w-fit px-12">
          <button
            type="button"
            onClick={openEditing}
            className="relative block rounded-full active:scale-95"
            aria-label="Edit profile"
          >
            {showAvatarCoachmark && (
              <div className="absolute bottom-8 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap">
                <div className="relative px-readout bg-[var(--foreground)] px-3.5 py-2 text-xs font-semibold text-white">
                  Tap to customize your pup! 🐾
                  <span className="absolute left-1/2 top-full -translate-x-1/2 border-[6px] border-transparent border-t-[var(--foreground)]" />
                </div>
              </div>
            )}
            <DogAvatar
              dogId={profile.dogId}
              size={128}
              bare
              username={username}
              email={userData.user?.email}
              userData={statsData}
            />
            <span className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-md border-2 border-white bg-[var(--surface-soft)] text-[var(--muted)]">
              <PencilIcon width={14} height={14} />
            </span>
          </button>
          {friends.myProfile && (
            <button
              type="button"
              onClick={() => setFriendCodeOpen(true)}
              className="px-panel px-press absolute right-0 top-2 flex h-10 w-10 items-center justify-center rounded-md bg-white text-[var(--foreground)]"
              aria-label="Share friend code"
            >
              <ShareIcon width={20} height={20} />
            </button>
          )}
        </div>

        <p className="font-pixel max-w-full px-2 text-xs leading-relaxed text-[var(--foreground)]">
          Here are your stats,{" "}
          <span>{username}</span>.
        </p>
      </div>

      <div className="flex w-full max-w-xs justify-center gap-10 self-center">
        <div className="flex flex-col items-center gap-1">
          <span className="text-[var(--primary)]">
            <FlameIcon width={22} height={22} />
          </span>
          <p className="font-display text-2xl font-extrabold text-[var(--foreground)]">
            {soloStreak}
          </p>
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
            Day streak
          </p>
        </div>
        <div className="flex flex-col items-center gap-1">
          <BoneIcon size={22} />
          <p className="font-display text-2xl font-extrabold text-[var(--foreground)]">
            {bones}
          </p>
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
            Bones
          </p>
        </div>
      </div>

      <PuzzledDaysCalendar history={history} />

      <ProfileEditModal open={editing} onClose={() => setEditing(false)}>
        <ProfileEditForm
          profile={profile}
          userData={statsData}
          userEmail={userData.user?.email}
          currentUsername={friends.myProfile?.username ?? profile.username}
          userId={userData.user?.id ?? null}
          onSaveUsername={async (uname) => {
            if (userData.user) {
              const res = await friends.setUsername(uname);
              if (res.ok) await userData.updateProfile({ username: uname });
              return res;
            }
            await userData.updateProfile({ username: uname });
            return { ok: true };
          }}
          onSaveDog={async (dogId) => {
            await userData.updateProfile({ dogId });
          }}
          onPurchaseExclusiveDog={(dogId) =>
            userData.purchaseExclusiveDog(dogId)
          }
          onDone={() => setEditing(false)}
        />
      </ProfileEditModal>

      {friendCodeOpen && friends.myProfile && (
        <FriendCodeModal
          username={friends.myProfile.username}
          onClose={() => setFriendCodeOpen(false)}
        />
      )}
    </div>
  );
}
