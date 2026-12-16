"use client";

/**
 * Calls `cb` when the app comes back to the foreground (tab shown, window
 * focused, page restored from the back/forward cache).
 *
 * Those three events usually fire together, so they are coalesced into one
 * call, and calls closer than `minIntervalMs` apart are dropped. Every
 * Supabase request costs log ingestion and egress, so reloads on resume
 * should go through here rather than listening to the events directly.
 *
 * Returns an unsubscribe function.
 */
export function onAppResume(
  cb: () => void,
  { minIntervalMs = 60_000 }: { minIntervalMs?: number } = {},
): () => void {
  // Mounting already loaded fresh data, so the first resume waits out the interval too.
  let lastRun = Date.now();
  let pending: ReturnType<typeof setTimeout> | null = null;

  const trigger = () => {
    if (document.visibilityState !== "visible") return;
    if (pending) return;
    pending = setTimeout(() => {
      pending = null;
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastRun < minIntervalMs) return;
      lastRun = now;
      cb();
    }, 250);
  };

  document.addEventListener("visibilitychange", trigger);
  window.addEventListener("focus", trigger);
  window.addEventListener("pageshow", trigger);
  return () => {
    if (pending) clearTimeout(pending);
    document.removeEventListener("visibilitychange", trigger);
    window.removeEventListener("focus", trigger);
    window.removeEventListener("pageshow", trigger);
  };
}
