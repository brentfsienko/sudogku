"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  PawIcon,
  SearchIcon,
  ShareIcon,
  UserIcon,
  XCircleIcon,
} from "@/components/icons";
import {
  hasReinstallPromptBeenSeen,
  hasStatusBarGap,
  markReinstallPromptSeen,
  readViewport,
} from "@/lib/pwa/statusBarGap";

type Props = {
  /** Wait until splash / sign-in / other popups are out of the way. */
  ready: boolean;
  signedIn: boolean;
  /** Guests are offered sign-in first: deleting the icon wipes local progress. */
  onSignIn?: () => void;
  /** Fired once: dismissed, already seen, or this icon has no gap. */
  onFinished?: () => void;
};

type Step = { icon: ReactNode; title: string; sub: string };

/** Let the home-screen app settle its size after launch before measuring. */
const SETTLE_MS = 1200;

/**
 * One-time popup for iPhone home-screen icons added with the old status bar
 * setting, which leaves a blank strip at the bottom until the icon is re-added.
 */
export function ReinstallIconPrompt({ ready, signedIn, onSignIn, onFinished }: Props) {
  const [open, setOpen] = useState(false);
  const doneRef = useRef(false);
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  });

  const done = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onFinishedRef.current?.();
  }, []);

  useEffect(() => {
    if (!ready || open || doneRef.current) return;
    if (hasReinstallPromptBeenSeen()) {
      done();
      return;
    }
    const id = window.setTimeout(() => {
      if (hasStatusBarGap(readViewport())) setOpen(true);
      else done();
    }, SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [ready, open, done]);

  function dismiss() {
    markReinstallPromptSeen();
    setOpen(false);
    done();
  }

  function signInFirst() {
    // Not marked seen: once signed in, the popup comes back with the steps.
    setOpen(false);
    onSignIn?.();
  }

  if (!open) return null;

  const offerSignIn = !signedIn && !!onSignIn;
  const steps: Step[] = [
    ...(signedIn
      ? []
      : [
          {
            icon: <UserIcon width={20} height={20} />,
            title: "Sign in first",
            sub: "Deleting the icon also deletes the streak, bones and stats saved on this phone.",
          },
        ]),
    {
      icon: <XCircleIcon width={20} height={20} />,
      title: "Delete this icon",
      sub: "Press and hold Sudogku on your home screen, then remove it.",
    },
    {
      icon: <SearchIcon width={20} height={20} />,
      title: "Open sudogku.com",
      sub: "In Safari or Chrome. Pull down to refresh the page once.",
    },
    {
      icon: <ShareIcon width={20} height={20} />,
      title: "Add to Home Screen",
      sub: "Tap Share, then Add to Home Screen.",
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-5 backdrop-blur-sm animate-float-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reinstall-prompt-title"
    >
      <div className="animate-pop max-h-full w-full max-w-sm overflow-y-auto px-dialog bg-[var(--surface)] p-5">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="text-[var(--primary)]">
            <PawIcon width={32} height={32} />
          </span>
          <h2
            id="reinstall-prompt-title"
            className="font-pixel text-base text-[var(--foreground)] tracking-tighter"
          >
            Re-add Sudogku
          </h2>
          <p className="text-sm text-[var(--muted)]">
            This icon is from an older version, so your iPhone leaves a blank
            strip at the bottom. A fresh icon fills the whole screen.
          </p>
        </div>

        <ol className="mt-4 flex flex-col gap-2">
          {steps.map((step, i) => (
            <li
              key={step.title}
              className="flex items-center gap-3 rounded-md border-2 border-[var(--primary)] bg-[var(--primary-soft)] px-3 py-2"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[var(--foreground)] text-xs font-bold text-white">
                {i + 1}
              </span>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center px-panel bg-white text-[var(--foreground)]">
                {step.icon}
              </span>
              <div className="min-w-0 text-left">
                <p className="text-sm font-bold leading-tight text-[var(--foreground)]">
                  {step.title}
                </p>
                <p className="mt-0.5 text-[11px] font-medium leading-snug text-[var(--muted)]">
                  {step.sub}
                </p>
              </div>
            </li>
          ))}
        </ol>

        {signedIn && (
          <p className="mt-3 text-center text-xs font-semibold text-[var(--muted)]">
            Your progress is saved to your account, so nothing is lost.
          </p>
        )}

        <div className="mt-5 flex flex-col gap-2">
          {offerSignIn && (
            <button
              type="button"
              onClick={signInFirst}
              className="px-btn font-display w-full rounded-md bg-[var(--primary)] py-3 text-base font-extrabold text-white"
            >
              Sign in
            </button>
          )}
          <button
            type="button"
            onClick={dismiss}
            className={
              offerSignIn
                ? "px-panel px-press font-display w-full rounded-md bg-white py-3 text-base font-extrabold text-[var(--foreground)]"
                : "px-btn font-display w-full rounded-md bg-[var(--primary)] py-3 text-base font-extrabold text-white"
            }
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
