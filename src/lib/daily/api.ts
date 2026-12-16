"use client";

import { getSupabase } from "@/lib/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDailyPuzzle, getPSTDate } from "@/lib/daily/puzzle";
import { loadDailyResultLocal } from "@/lib/daily/local";
import type { BoardSize } from "@/lib/sudoku/geometry";

export type DailyLeaderboardEntry = {
  userId: string;
  elapsedSeconds: number;
  mistakes: number;
  solved: boolean;
  completedAt: string;
};

export type DailySubmitResult = { ok: boolean; error?: string };

const SELECT_WITH_SOLVED =
  "user_id, elapsed_seconds, mistakes, solved, completed_at";
const SELECT_LEGACY = "user_id, elapsed_seconds, mistakes, completed_at";

function isMissingSolvedColumn(
  error: { message?: string; code?: string } | null,
): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42703" ||
    (msg.includes("solved") && msg.includes("does not exist"))
  );
}

/** True when daily_results has no `size` column yet (migration not run). */
function isMissingSizeColumn(
  error: { message?: string; code?: string } | null,
): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return msg.includes("size") && (error.code === "42703" || msg.includes("does not exist"));
}

function mapRow(row: Record<string, unknown>): DailyLeaderboardEntry {
  return {
    userId: row.user_id as string,
    elapsedSeconds: row.elapsed_seconds as number,
    mistakes: row.mistakes as number,
    solved: (row.solved ?? true) as boolean,
    completedAt: row.completed_at as string,
  };
}

async function selectDailyRows(
  sb: SupabaseClient,
  dateStr: string,
  userIds: string[],
  size: BoardSize,
) {
  let withSolved = await sb
    .from("daily_results")
    .select(SELECT_WITH_SOLVED)
    .eq("puzzle_date", dateStr)
    .eq("size", size)
    .in("user_id", userIds);

  // Before the sizes migration every row is a 9×9; small boards have none.
  if (withSolved.error && isMissingSizeColumn(withSolved.error)) {
    if (size !== 9) return { data: [], error: null, usedSolvedColumn: true };
    withSolved = await sb
      .from("daily_results")
      .select(SELECT_WITH_SOLVED)
      .eq("puzzle_date", dateStr)
      .in("user_id", userIds);
  }

  if (!withSolved.error) {
    return { data: withSolved.data, error: null, usedSolvedColumn: true };
  }

  if (isMissingSolvedColumn(withSolved.error)) {
    const legacy = await sb
      .from("daily_results")
      .select(SELECT_LEGACY)
      .eq("puzzle_date", dateStr)
      .in("user_id", userIds);
    return {
      data: legacy.data,
      error: legacy.error,
      usedSolvedColumn: false,
    };
  }

  return {
    data: withSolved.data,
    error: withSolved.error,
    usedSolvedColumn: true,
  };
}

/**
 * Fetches the current user's own result for a given date, or null if not attempted.
 */
export async function fetchMyDailyResult(
  dateStr: string,
  size: BoardSize = 9,
): Promise<DailyLeaderboardEntry | null> {
  const sb = getSupabase();
  if (!sb) return null;

  const {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) return null;

  let { data, error } = await sb
    .from("daily_results")
    .select(SELECT_WITH_SOLVED)
    .eq("user_id", session.user.id)
    .eq("puzzle_date", dateStr)
    .eq("size", size)
    .maybeSingle();

  // Before the sizes migration every row is a 9×9; small boards have none.
  if (error && isMissingSizeColumn(error)) {
    if (size !== 9) return null;
    ({ data, error } = await sb
      .from("daily_results")
      .select(SELECT_WITH_SOLVED)
      .eq("user_id", session.user.id)
      .eq("puzzle_date", dateStr)
      .maybeSingle());
  }

  if (error && isMissingSolvedColumn(error)) {
    ({ data, error } = await sb
      .from("daily_results")
      .select(SELECT_LEGACY)
      .eq("user_id", session.user.id)
      .eq("puzzle_date", dateStr)
      .maybeSingle());
  }

  if (error || !data) return null;
  return mapRow(data as Record<string, unknown>);
}

/**
 * Submits a daily result via the server verify endpoint.
 * When solved, `board` must be the full solution grid (size² chars).
 */
export async function submitDailyResult(
  dateStr: string,
  elapsedSeconds: number,
  mistakes: number,
  solved: boolean,
  board?: string,
  size: BoardSize = 9,
): Promise<DailySubmitResult> {
  const sb = getSupabase();
  if (!sb) return { ok: false, error: "Not configured" };

  const {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) return { ok: false, error: "Not signed in" };

  const payload = {
    dateStr,
    elapsedSeconds,
    mistakes,
    solved,
    size,
    board: solved ? board : undefined,
  };

  const post = async (): Promise<DailySubmitResult> => {
    try {
      const res = await fetch("/api/daily/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) return { ok: true };
      let message = `Submit failed (${res.status})`;
      try {
        const body = (await res.json()) as { error?: string };
        if (body.error) message = body.error;
      } catch {
        // ignore parse errors
      }
      return { ok: false, error: message };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  };

  const first = await post();
  if (first.ok) return first;
  // One retry for transient network failures only.
  if (first.error === "Network error") {
    return post();
  }
  return first;
}

/**
 * If this device finished today's daily but the cloud row is missing
 * (e.g. elapsed floor rejected a fast solve), re-submit from local storage.
 */
export async function ensureDailyResultSynced(
  dateStr: string,
  size: BoardSize = 9,
): Promise<{ ok: boolean; error?: string }> {
  const remote = await fetchMyDailyResult(dateStr, size);
  if (remote) return { ok: true };

  const local = loadDailyResultLocal(dateStr, size);
  if (!local) return { ok: false, error: "No local result to sync" };

  const board = local.solved ? getDailyPuzzle(dateStr, size).solution : undefined;
  return submitDailyResult(
    dateStr,
    local.elapsedSeconds,
    0,
    local.solved,
    board,
    size,
  );
}

/**
 * Fetches the leaderboard for a given date, filtered to the current user and
 * their friends. Returns solved entries sorted by time, then failed entries.
 */
export async function fetchLeaderboard(
  dateStr: string,
  friendIds: string[],
  myId: string,
  size: BoardSize = 9,
): Promise<DailyLeaderboardEntry[]> {
  const sb = getSupabase();
  if (!sb) return [];

  const userIds = [...new Set([myId, ...friendIds].filter(Boolean))];
  if (userIds.length === 0) return [];

  const result = await selectDailyRows(sb, dateStr, userIds, size);
  if (result.error || !result.data) return [];

  const entries: DailyLeaderboardEntry[] = result.data.map((row) =>
    mapRow(row as Record<string, unknown>),
  );

  const solved = entries
    .filter((e) => e.solved)
    .sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
  const failed = entries.filter((e) => !e.solved);

  return [...solved, ...failed];
}

export type DailyDistribution = {
  /** Other players with a solved time today (you are left out). */
  count: number;
  mean: number;
  sd: number;
  min: number;
  max: number;
  /** Share (0–1) of those players slower than `mySeconds`. */
  betterThan: number | null;
};

type DistributionCacheEntry = {
  at: number;
  promise: Promise<DailyDistribution | null>;
  /** Set once the request resolves, so the curve can render without waiting. */
  value?: DailyDistribution | null;
};

const distributionCache = new Map<string, DistributionCacheEntry>();
/** Today's numbers move as people finish; past days don't. */
const TODAY_TTL_MS = 60_000;

function distributionKey(dateStr: string, mySeconds: number, size: BoardSize) {
  return `${dateStr}:${size}:${Math.round(mySeconds)}`;
}

function isFresh(entry: DistributionCacheEntry, dateStr: string) {
  return dateStr < getPSTDate() || Date.now() - entry.at < TODAY_TTL_MS;
}

/** Already-loaded curve data, if any, for an instant render. */
export function peekDailyDistribution(
  dateStr: string,
  mySeconds: number,
  size: BoardSize = 9,
): DailyDistribution | undefined {
  const entry = distributionCache.get(distributionKey(dateStr, mySeconds, size));
  if (!entry || !isFresh(entry, dateStr)) return undefined;
  return entry.value ?? undefined;
}

/**
 * Today's spread of solved daily times, for the "where you land" curve.
 * Cached per date and time (shared in-flight requests too), so preloading
 * from the leaderboard makes opening the curve instant.
 */
export function fetchDailyDistribution(
  dateStr: string,
  mySeconds: number,
  size: BoardSize = 9,
): Promise<DailyDistribution | null> {
  const key = distributionKey(dateStr, mySeconds, size);
  const cached = distributionCache.get(key);
  if (cached && isFresh(cached, dateStr)) return cached.promise;

  const entry: DistributionCacheEntry = {
    at: Date.now(),
    promise: requestDailyDistribution(dateStr, mySeconds, size),
  };
  distributionCache.set(key, entry);
  void entry.promise.then((value) => {
    // Don't keep failures around; the next open retries.
    if (value) entry.value = value;
    else if (distributionCache.get(key) === entry) distributionCache.delete(key);
  });
  return entry.promise;
}

/** Warm the cache ahead of time (e.g. when the leaderboard shows your row). */
export function prefetchDailyDistribution(
  dateStr: string,
  mySeconds: number,
  size: BoardSize = 9,
) {
  if (mySeconds > 0) void fetchDailyDistribution(dateStr, mySeconds, size);
}

async function requestDailyDistribution(
  dateStr: string,
  mySeconds: number,
  size: BoardSize,
): Promise<DailyDistribution | null> {
  try {
    const session = (await getSupabase()?.auth.getSession())?.data.session;
    const headers: Record<string, string> = {};
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    const qs = new URLSearchParams({
      date: dateStr,
      t: String(Math.round(mySeconds)),
      size: String(size),
    });
    const res = await fetch(`/api/daily/distribution?${qs}`, {
      headers,
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as DailyDistribution;
  } catch {
    return null;
  }
}
