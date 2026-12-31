"use client";

import { authHeader } from "@/lib/supabase/client";
import { forgetPushPromptSeen } from "./prompt";

/** Signing out shouldn't hang on a slow connection. */
const MAX_WAIT_MS = 3_000;

/**
 * Stop notifications on this device, for when an account signs out of it.
 * Call it before the session ends so the server copy goes too; without a
 * session or connection, dropping the browser's side is enough (the push
 * service then reports it gone and the next send cleans it up).
 *
 * `userId` is offered notifications again the next time they sign in here.
 */
export function turnOffDevicePush(userId: string | null): Promise<void> {
  return Promise.race([
    turnOff(userId).catch((err) => console.warn("[push] turn off failed:", err)),
    new Promise<void>((resolve) => setTimeout(resolve, MAX_WAIT_MS)),
  ]);
}

async function turnOff(userId: string | null): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  // Not `ready`: that never settles when there's no service worker.
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;

  // Read the session before anything slow, while it still exists.
  const authorization = await authHeader();
  const [local] = await Promise.allSettled([
    sub.unsubscribe(),
    authorization
      ? fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json", ...authorization },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        })
      : null,
  ]);
  if (userId) forgetPushPromptSeen(userId);
  if (local.status === "rejected") throw local.reason;
}
