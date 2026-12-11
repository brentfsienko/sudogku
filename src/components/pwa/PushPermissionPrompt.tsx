"use client";

import { PawIcon } from "@/components/icons";

type Props = {
  onAllow: () => void;
  onDismiss: () => void;
};

/**
 * One-time popup asking signed-in users to enable push notifications.
 */
export function PushPermissionPrompt({ onAllow, onDismiss }: Props) {
  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-5 backdrop-blur-sm animate-float-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="push-prompt-title"
    >
      <div className="animate-pop w-full max-w-sm px-dialog bg-[var(--surface)] p-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="text-[var(--primary)]">
            <PawIcon width={36} height={36} />
          </span>
          <h2
            id="push-prompt-title"
            className="font-pixel text-base text-[var(--foreground)] tracking-tighter"
          >
            Enable notifications?
          </h2>
          <p className="text-sm text-[var(--muted)]">
            Get a ping when a friend invites you to play — even if Sudogku is closed.
          </p>
        </div>

        <div className="mt-6 flex flex-col gap-2">
          <button
            type="button"
            onClick={onAllow}
            className="px-btn font-display w-full rounded-md bg-[var(--primary)] py-3 text-base font-extrabold text-white"
          >
            Enable
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="px-panel px-press font-display w-full rounded-md bg-white py-3 text-base font-extrabold text-[var(--foreground)]"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
