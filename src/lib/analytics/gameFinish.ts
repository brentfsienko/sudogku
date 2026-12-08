"use client";

import { pageview } from "@vercel/analytics";
import { getSupabase } from "@/lib/supabase/client";
import { getPSTDate } from "@/lib/daily/puzzle";

export type GameFinishMode = "solo" | "daily" | "multiplayer";

export type GameFinishEvent = {
  mode: GameFinishMode;
  solved: boolean;
  difficulty: string;
  elapsedSeconds: number;
  mistakes: number;
};

export type GameStartEvent = {
  mode: GameFinishMode;
  difficulty: string;
};

/**
 * Fire-and-forget game-start metric → `/api/metrics/game-start`.
 * Shows up in Vercel Runtime Logs (search `[metric] game_start`).
 */
export function trackGameStart(event: GameStartEvent): void {
  if (event.mode === "daily") dailyPageview("started");
  void sendMetric("/api/metrics/game-start", event);
}

/**
 * Fire-and-forget game-finish metric → `/api/metrics/game-finish`.
 * Shows up in Vercel Runtime Logs on Hobby (search `[metric] game_finish`).
 */
export function trackGameFinish(event: GameFinishEvent): void {
  if (event.mode === "daily") dailyPageview("finished");
  void sendMetric("/api/metrics/game-finish", event);
}

async function sendMetric(
  path: string,
  event: GameStartEvent | GameFinishEvent,
): Promise<void> {
  try {
    const sb = getSupabase();
    const session = (await sb?.auth.getSession())?.data.session ?? null;
    const userId = session?.user?.id ?? "anonymous";
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }

    await fetch(path, {
      method: "POST",
      headers,
      body: JSON.stringify({ ...event, userId }),
      keepalive: true,
    });
  } catch {
    // Metrics must never break gameplay.
  }
}

/**
 * Virtual page view for the daily funnel: `/play/daily/started` and
 * `/play/daily/finished` show up as pages in Vercel Analytics, which counts
 * page views on Hobby (custom events need Pro). The player doesn't navigate.
 * Sent once per browser per daily puzzle, so reloading mid-game doesn't
 * double count.
 */
function dailyPageview(step: "started" | "finished"): void {
  try {
    const key = `sudogku:daily-pageview:${step}:${getPSTDate()}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
  } catch {
    // Storage unavailable (private mode): still count it.
  }
  const path = `/play/daily/${step}`;
  pageview({ route: path, path });
}
