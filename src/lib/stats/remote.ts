"use client";

import { getSupabase } from "@/lib/supabase/client";
import type { ExclusiveDogId } from "@/lib/theme/dogs";
import { normalizePup, type PupState } from "@/lib/pup/hunger";
import {
  normalizeUserData,
  repairSoloStreak,
  splitActiveSolosForCloud,
  sumHistorySquares,
  type UserData,
} from "./types";

type WalletSnapshot = {
  bones: number;
  ownedExclusiveDogs: ExclusiveDogId[];
  bonesUpdatedAt?: number;
};

function walletFromData(data: UserData): WalletSnapshot {
  return {
    bones: Math.max(0, data.bones ?? 0),
    ownedExclusiveDogs: data.ownedExclusiveDogs ?? [],
    bonesUpdatedAt: data.bonesUpdatedAt,
  };
}

function applyWallet(data: UserData, wallet: WalletSnapshot): UserData {
  return normalizeUserData({
    ...data,
    bones: wallet.bones,
    ownedExclusiveDogs: wallet.ownedExclusiveDogs,
    bonesUpdatedAt: wallet.bonesUpdatedAt,
  });
}

/** Reads the signed-in user's saved data row. */
export type RemoteLoad =
  | { ok: true; data: UserData }
  | { ok: true; data: null }
  | { ok: false };

const repairedUserIds = new Set<string>();

export async function loadRemote(userId: string): Promise<RemoteLoad> {
  const sb = getSupabase();
  if (!sb) return { ok: false };
  const [{ data, error }, dailyDays] = await Promise.all([
    sb.from("user_data").select("data").eq("user_id", userId).maybeSingle(),
    fetchDailyPlayDays(userId),
  ]);
  if (error) {
    console.warn("[stats] remote fetch failed:", error.message);
    return { ok: false };
  }
  if (!data) return { ok: true, data: null };
  const raw = data.data as Partial<UserData>;
  let normalized = normalizeUserData(raw);
  // A solved daily counts as a play day even if its history row never synced.
  if (dailyDays.length > 0) {
    normalized = {
      ...normalized,
      solo: repairSoloStreak(normalized.solo, normalized.history, dailyDays),
    };
  }
  const needsRepair =
    sumHistorySquares(raw.history) < sumHistorySquares(normalized.history) ||
    JSON.stringify(raw.history ?? []) !== JSON.stringify(normalized.history) ||
    JSON.stringify(raw.multi?.opponents ?? {}) !==
      JSON.stringify(normalized.multi.opponents) ||
    normalized.solo.streak !== (raw.solo?.streak ?? 0) ||
    normalized.solo.bestStreak !== (raw.solo?.bestStreak ?? 0) ||
    normalized.solo.lastPlayedDate !== (raw.solo?.lastPlayedDate ?? null);
  // Once per page load: a repair write echoes back as a change, and if the
  // fix doesn't stick, repairing on every load would loop.
  if (needsRepair && !repairedUserIds.has(userId)) {
    repairedUserIds.add(userId);
    void upsertRemote(userId, normalized);
  }
  return { ok: true, data: normalized };
}

/** Pacific dates of every daily this user has a result for (oldest first). */
async function fetchDailyPlayDays(userId: string): Promise<string[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb
    .from("daily_results")
    .select("puzzle_date")
    .eq("user_id", userId)
    .order("puzzle_date", { ascending: true });
  if (error || !data) {
    if (error) console.warn("[stats] daily days fetch failed:", error.message);
    return [];
  }
  // One row per size played, so a day can appear up to three times.
  return [...new Set(data.map((row) => String(row.puzzle_date)))];
}

/** Reads the signed-in user's saved data row, or null if none / fetch failed. */
export async function fetchRemote(userId: string): Promise<UserData | null> {
  const loaded = await loadRemote(userId);
  return loaded.ok ? loaded.data : null;
}

function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error("remote upsert timeout")), ms);
    }),
  ]);
}

/**
 * Upsert gameplay stats. Server preserves bones / ownedExclusiveDogs.
 * Returns the saved blob (with server wallet) so every device can pin to it.
 */
export async function upsertRemote(
  userId: string,
  data: UserData,
): Promise<UserData | null> {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data: returned, error } = await withTimeout(
      sb.rpc("upsert_user_stats", { p_data: splitActiveSolosForCloud(data) }),
      12_000,
    );
    if (error) {
      console.warn("[stats] upsert_user_stats failed:", error.message);
      return null;
    }
    if (!returned || typeof returned !== "object") return null;
    return normalizeUserData(returned as Partial<UserData>);
  } catch (err) {
    console.warn("[stats] remote upsert failed:", err);
    return null;
  }
}

function parseWalletPayload(raw: unknown): WalletSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const rawBones = obj.bones;
  const bonesNum =
    typeof rawBones === "number"
      ? rawBones
      : typeof rawBones === "string" && rawBones.trim() !== ""
        ? Number(rawBones)
        : NaN;
  if (!Number.isFinite(bonesNum)) return null;
  const owned = Array.isArray(obj.ownedExclusiveDogs)
    ? (obj.ownedExclusiveDogs as ExclusiveDogId[])
    : [];
  return {
    bones: Math.max(0, bonesNum),
    ownedExclusiveDogs: owned,
    bonesUpdatedAt:
      typeof obj.bonesUpdatedAt === "number" && obj.bonesUpdatedAt > 0
        ? obj.bonesUpdatedAt
        : Date.now(),
  };
}

/**
 * Atomically award bones for a finished game id (server-capped + deduped).
 */
export async function awardGameBonesRemote(
  gameId: string,
  amount: number,
): Promise<WalletSnapshot | null> {
  if (!gameId || amount < 0) return null;
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc("award_game_bones", {
    p_game_id: gameId,
    p_amount: amount,
  });
  if (error) {
    console.warn("[stats] award_game_bones failed:", error.message);
    return null;
  }
  return parseWalletPayload(data);
}

/** Wallet fields from a user_data row's `data` (e.g. a Realtime change). */
export function walletFromRow(raw: unknown): WalletSnapshot | null {
  return parseWalletPayload(raw);
}

/** Current server wallet (ledger-backed). */
export async function getBoneWalletRemote(): Promise<WalletSnapshot | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc("get_bone_wallet");
  if (error) {
    console.warn("[stats] get_bone_wallet failed:", error.message);
    return null;
  }
  return parseWalletPayload(data);
}

/** @deprecated Use awardGameBonesRemote — positive add_bones is rejected server-side. */
export async function addBonesRemote(
  amount: number,
): Promise<WalletSnapshot | null> {
  if (amount <= 0) return null;
  return null;
}

export type PurchaseRemoteResult = {
  ok: boolean;
  error?: string;
  alreadyOwned?: boolean;
  wallet: WalletSnapshot;
};

/** Atomically purchase an exclusive pup on the server wallet. */
export async function purchaseExclusiveDogRemote(
  dogId: ExclusiveDogId,
): Promise<PurchaseRemoteResult | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc("purchase_exclusive_dog", {
    p_dog: dogId,
  });
  if (error) {
    console.warn("[stats] purchase_exclusive_dog failed:", error.message);
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const obj = data as Record<string, unknown>;
  const wallet = parseWalletPayload(data);
  if (!wallet) return null;
  return {
    ok: obj.ok === true,
    error: typeof obj.error === "string" ? obj.error : undefined,
    alreadyOwned: obj.alreadyOwned === true,
    wallet,
  };
}

export type FeedPupRemoteResult = {
  ok: boolean;
  /** Why the server refused: the pup is already full, or the wallet is short. */
  reason?: "full" | "bones" | "date";
  wallet: WalletSnapshot;
  pup?: PupState;
};

/**
 * Spend bones on one pup feed. The server debits the bone wallet (ledger kind
 * "feed") and moves the stored meter in the same transaction.
 */
export async function feedPupRemote(
  today: string,
): Promise<FeedPupRemoteResult | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc("feed_pup", { p_today: today });
  if (error) {
    console.warn("[stats] feed_pup failed:", error.message);
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const obj = data as Record<string, unknown>;
  const wallet = parseWalletPayload(data);
  if (!wallet) return null;
  const reason =
    obj.reason === "full" || obj.reason === "bones" || obj.reason === "date"
      ? obj.reason
      : undefined;
  return {
    ok: obj.ok === true,
    reason,
    wallet,
    pup: normalizePup(obj.pup),
  };
}

export { applyWallet, walletFromData };
export type { WalletSnapshot };
