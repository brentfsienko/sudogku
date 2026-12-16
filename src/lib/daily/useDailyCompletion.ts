"use client";

import { useEffect, useState } from "react";
import { fetchMyDailyResult } from "@/lib/daily/api";
import { hydrateDailyFromRemote } from "@/lib/daily/hydrate";
import { loadDailyResultLocal } from "@/lib/daily/local";
import { getDailyActiveId } from "@/lib/daily/puzzle";
import { isSoloFinished } from "@/lib/game/finishedSolo";
import { STATS_UPDATED_EVENT } from "@/lib/stats/store";
import { onAppResume } from "@/lib/hooks/onAppResume";
import type { BoardSize } from "@/lib/sudoku/geometry";

// Play and Leaderboard (and the daily picker) each ask about all three sizes;
// share one request per size for a little while instead of one per caller.
const REMOTE_TTL_MS = 30_000;
const remoteCache = new Map<
  string,
  { at: number; result: ReturnType<typeof fetchMyDailyResult> }
>();

function fetchMyDailyResultShared(dateStr: string, size: BoardSize) {
  const key = `${dateStr}:${size}`;
  const hit = remoteCache.get(key);
  if (hit && Date.now() - hit.at < REMOTE_TTL_MS) return hit.result;
  const result = fetchMyDailyResult(dateStr, size);
  remoteCache.set(key, { at: Date.now(), result });
  // Don't cache a failed request.
  result.catch(() => remoteCache.delete(key));
  return result;
}

export type DailyCompletion = {
  complete: boolean;
  solved: boolean | null;
  myTime: number | null;
  loading: boolean;
};

function readLocal(
  dateStr: string,
  size: BoardSize,
): Omit<DailyCompletion, "loading"> {
  const local = loadDailyResultLocal(dateStr, size);
  if (local) {
    return {
      complete: true,
      solved: local.solved,
      myTime: local.solved ? local.elapsedSeconds : null,
    };
  }
  if (isSoloFinished(getDailyActiveId(dateStr, size))) {
    return { complete: true, solved: null, myTime: null };
  }
  return { complete: false, solved: null, myTime: null };
}

/**
 * Daily completion for this device, reconciled with Supabase so a solve on
 * phone/laptop shows as done on the other.
 */
export function useDailyCompletion(
  dateStr: string,
  size: BoardSize = 9,
): DailyCompletion {
  const [state, setState] = useState<DailyCompletion>(() => {
    const local = readLocal(dateStr, size);
    return { ...local, loading: !local.complete };
  });

  useEffect(() => {
    let cancelled = false;

    async function refresh() {
      const local = readLocal(dateStr, size);
      setState((prev) => ({ ...prev, ...local, loading: prev.loading && !local.complete }));
      // Result saved on this device: the cloud can't tell us anything new.
      // (Finished elsewhere shows up as complete with no result; fetch that.)
      if (local.complete && local.solved !== null) return;

      const remote = await fetchMyDailyResultShared(dateStr, size);
      if (cancelled) return;
      if (remote) {
        hydrateDailyFromRemote(dateStr, remote, size);
        setState({
          complete: true,
          solved: remote.solved,
          myTime: remote.solved ? remote.elapsedSeconds : null,
          loading: false,
        });
        return;
      }
      setState({ ...readLocal(dateStr, size), loading: false });
    }

    void refresh();

    const onStats = () => void refresh();
    const stopResume = onAppResume(onStats);
    window.addEventListener(STATS_UPDATED_EVENT, onStats);
    return () => {
      cancelled = true;
      stopResume();
      window.removeEventListener(STATS_UPDATED_EVENT, onStats);
    };
  }, [dateStr, size]);

  return state;
}
