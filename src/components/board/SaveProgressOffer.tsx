"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { SignInGate } from "@/components/auth/SignInGate";
import { CheckCircleIcon } from "@/components/icons";
import { trackSignUpStep } from "@/lib/analytics/signUp";
import {
  hasPendingGuestProgress,
  requestKeepGuestProgress,
} from "@/lib/auth/guestProgress";
import { markAuthIntroCompleted } from "@/lib/auth/onboarding";
import { getStorageScopeUserId } from "@/lib/auth/storageScope";
import { useOnline } from "@/lib/hooks/useOnline";
import { liveStreak } from "@/lib/stats/types";
import { useUserData } from "@/lib/stats/useUserData";
import { isSupabaseConfigured } from "@/lib/supabase/client";

type Props = {
  /** The time they just set, e.g. "3:42". */
  timeLabel: string;
};

/**
 * On the win screen, offers a guest an account that keeps what they just
 * earned. Signed-in players never see it.
 */
export function SaveProgressOffer({ timeLabel }: Props) {
  // Decided once: it stays up to say "saved" after the guest signs up.
  const [wasGuest] = useState(
    () => isSupabaseConfigured && getStorageScopeUserId() == null,
  );
  return wasGuest ? <GuestOffer timeLabel={timeLabel} /> : null;
}

function GuestOffer({ timeLabel }: Props) {
  const userData = useUserData();
  const online = useOnline();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    trackSignUpStep("offered", "win");
    // They've been asked at the best moment; don't also pop the sign-in
    // dialog when they get back home.
    markAuthIntroCompleted();
    return () => requestKeepGuestProgress(false);
  }, []);

  if (userData.user) {
    return (
      <p
        className="mt-4 flex items-center justify-center gap-1.5 text-center text-sm font-semibold text-[var(--foreground)]"
        role="status"
      >
        {userData.loading ? (
          "Saving your progress…"
        ) : hasPendingGuestProgress(userData.user.id) ? (
          "Couldn't save everything yet. We'll try again next time you open Sudogku."
        ) : (
          <>
            <CheckCircleIcon className="h-4 w-4 shrink-0 text-green-500" />
            Saved to your account
          </>
        )}
      </p>
    );
  }
  if (!online) return null;

  const streak = userData.data ? liveStreak(userData.data.solo) : 0;

  return (
    <div className="px-panel mt-4 bg-[var(--primary-soft)] p-3 text-center">
      <p className="font-display text-base font-extrabold leading-tight text-[var(--foreground)]">
        Save your {timeLabel}
        {streak > 0 && ` and ${streak}-day streak`}
      </p>
      <p className="mt-1 text-xs text-[var(--muted)]">
        Right now they&apos;re only on this device.
      </p>
      <button
        type="button"
        onClick={() => {
          requestKeepGuestProgress(true);
          setOpen(true);
        }}
        className="px-btn font-display mt-3 w-full rounded-md bg-[var(--foreground)] py-2.5 text-sm font-extrabold text-white"
      >
        Create free account
      </button>
      {open &&
        createPortal(
          <SignInGate
            open
            userData={userData}
            initialMode="signup"
            source="win"
            onClose={() => {
              requestKeepGuestProgress(false);
              setOpen(false);
            }}
          />,
          document.body,
        )}
    </div>
  );
}
