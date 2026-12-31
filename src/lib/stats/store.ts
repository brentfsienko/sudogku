"use client";

import {
  ACTIVE_SOLO_UPDATED_EVENT,
  loadActiveSolos,
  removeActiveSolo,
  replaceActiveSolosLocal,
} from "@/lib/game/activeSolo";
import {
  applyFinishedIds,
  claimSoloFinish,
  getFinishedIds,
  isSoloFinished,
} from "@/lib/game/finishedSolo";
import { getSupabase } from "@/lib/supabase/client";
import {
  getStorageScopeUserId,
  rememberStorageScopeUserId,
} from "@/lib/auth/storageScope";
import { loadLocal, saveLocal } from "./local";
import {
  applyWallet,
  awardGameBonesRemote,
  getBoneWalletRemote,
  loadRemote,
  upsertRemote,
  walletFromData,
} from "./remote";
import { getInstallPlatform, hasInstallCoachCompleted } from "@/lib/pwa/iosInstall";
import { settleGuestProgress } from "@/lib/auth/guestProgress";
import {
  applyMultiResult,
  applySoloResult,
  emptyUserData,
  ensurePlayStreakForToday,
  mergeActiveSolos,
  mergeUserData,
  multiBoneAward,
  soloBoneAward,
  type MultiResult,
  type SoloResult,
  type UserData,
} from "./types";
import { boardSizeOf, countCorrectPlaced } from "@/lib/game/engine";
import { elapsedSeconds, type GameSnapshot } from "@/lib/game/store";
import { saveDailyResultLocal } from "@/lib/daily/local";
import { submitDailyResult } from "@/lib/daily/api";
import { isStaleDailyActiveId, parseDailyActiveId } from "@/lib/daily/puzzle";
import { liveScore } from "@/lib/game/scoring";
import { seedPup } from "@/lib/pup/hunger";

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

async function currentUserId(): Promise<string | null> {
  const persisted = getStorageScopeUserId();
  const sb = getSupabase();
  if (!sb) return persisted;
  try {
    const result = await withTimeout<
      Awaited<ReturnType<typeof sb.auth.getSession>> | null
    >(sb.auth.getSession(), 8000, null);
    if (!result) {
      // Timed out — keep the last signed-in id so a phone does not write guest stats.
      return persisted;
    }
    const id = result.data.session?.user?.id ?? null;
    if (id) rememberStorageScopeUserId(id);
    return id;
  } catch {
    return persisted;
  }
}

function bindStorageScope(uid: string | null): void {
  if (uid) rememberStorageScopeUserId(uid);
}

/** Include this device's in-progress solos AND finished IDs in the blob. */
function withDeviceData(data: UserData): UserData {
  const platform = getInstallPlatform();
  const byPlatform = { ...data.installCoachSeenByPlatform };
  if (platform && hasInstallCoachCompleted(platform)) {
    byPlatform[platform] = true;
  }
  return {
    ...data,
    activeSolos: mergeActiveSolos(data.activeSolos, loadActiveSolos()),
    finishedSoloIds: [...new Set([...(data.finishedSoloIds ?? []), ...getFinishedIds()])],
    installCoachSeen: Boolean(data.installCoachSeen),
    installCoachPathSeen: Boolean(data.installCoachPathSeen),
    installCoachSeenByPlatform: byPlatform,
  };
}

const withDeviceActiveSolos = withDeviceData;

/**
 * Adopt a full pup the first time we see an account (or guest) without one.
 * Signed in, the next stats upsert stores it; after that only feed_pup moves it.
 */
function withPup(data: UserData): UserData {
  return data.pup ? data : { ...data, pup: seedPup() };
}

function applyActiveSolosToDeviceCache(data: UserData): void {
  replaceActiveSolosLocal(data.activeSolos ?? []);
}

function applyFinishedIdsToDevice(data: UserData): void {
  if (data.finishedSoloIds?.length) {
    applyFinishedIds(data.finishedSoloIds);
  }
}

/**
 * Account whose cloud save was read since the page loaded. Until then the
 * local copy may be missing what the cloud has, so it must not replace it.
 */
let cloudReadUid: string | null = null;

async function loadRemoteRetry(uid: string) {
  let loaded = await withTimeout(loadRemote(uid), 6000, { ok: false } as const);
  if (!loaded.ok) {
    loaded = await withTimeout(loadRemote(uid), 6000, { ok: false } as const);
  }
  if (loaded.ok) cloudReadUid = uid;
  return loaded;
}

/**
 * Loads stats. When signed in, gameplay fields merge local+remote, but bones
 * and owned exclusives always come from the central user_data wallet.
 */
export function loadUserData(): Promise<UserData> {
  // Several hooks load on mount and on resume at the same moment; share one
  // round trip instead of downloading the save blob once per caller.
  if (!loadInFlight) {
    loadInFlight = loadUserDataUncached().finally(() => {
      loadInFlight = null;
    });
  }
  return loadInFlight;
}

let loadInFlight: Promise<UserData> | null = null;

/**
 * This device's copy, with no network. Right after saveUserData the local
 * copy already holds the merged cloud data and wallet.
 */
export function loadUserDataLocal(): UserData {
  return withDeviceActiveSolos(loadLocal());
}

async function loadUserDataUncached(): Promise<UserData> {
  const uid = await currentUserId();
  bindStorageScope(uid);
  // Just signed up: bring over what they did as a guest before anything loads.
  if (uid) await settleGuestProgress(uid);

  let data = withDeviceActiveSolos(loadLocal());
  if (uid && data.accountId && data.accountId !== uid) {
    data = emptyUserData();
  }

  if (!uid) {
    data = withPup(data);
    applyActiveSolosToDeviceCache(data);
    saveLocal(data);
    await expireStaleDailyActives();
    return withDeviceActiveSolos(loadLocal());
  }

  const remote = await loadRemoteRetry(uid);
  if (remote.ok && remote.data) {
    data = mergeUserData(data, remote.data);
    if (
      data.solo.streak > remote.data.solo.streak ||
      data.solo.bestStreak > remote.data.solo.bestStreak ||
      data.solo.lastPlayedDate !== remote.data.solo.lastPlayedDate
    ) {
      void upsertRemote(uid, { ...data, accountId: uid });
    }
  }
  const wallet = await getBoneWalletRemote();
  if (wallet) data = applyWallet(data, wallet);
  data = withPup({ ...data, accountId: uid });
  applyFinishedIdsToDevice(data);
  applyActiveSolosToDeviceCache(data);
  saveLocal(data);
  await expireStaleDailyActives();
  return withDeviceActiveSolos(loadLocal());
}

export const STATS_UPDATED_EVENT = "sudogku:stats-updated";

export async function saveUserData(
  data: UserData,
  opts: {
    /** `data` was merged with the cloud copy moments ago; skip re-downloading it. */
    remoteFresh?: boolean;
  } = {},
): Promise<void> {
  const uid = await currentUserId();
  bindStorageScope(uid);
  let next = withDeviceActiveSolos(uid ? { ...data, accountId: uid } : data);
  applyActiveSolosToDeviceCache(next);
  saveLocal(next);
  if (uid) {
    const remote = opts.remoteFresh && cloudReadUid === uid
      ? ({ ok: true, data: null } as const)
      : await loadRemoteRetry(uid);
    if (remote.ok && remote.data) {
      next = mergeUserData(next, remote.data);
      saveLocal(next);
    } else if (!remote.ok) {
      const empty =
        !next.solo.lastPlayedDate &&
        next.solo.played === 0 &&
        (next.history?.length ?? 0) === 0;
      // Kept on this device; the next load merges it into the cloud copy.
      if (empty || cloudReadUid !== uid) {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event(STATS_UPDATED_EVENT));
        }
        return;
      }
    }
    const saved = await upsertRemote(uid, next);
    if (saved) {
      next = applyWallet(next, walletFromData(saved));
      saveLocal(next);
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(STATS_UPDATED_EVENT));
  }
}

/** Seed first cloud row for a signed-in user with no remote data yet. */
export async function seedRemoteIfMissing(): Promise<void> {
  const uid = await currentUserId();
  if (!uid) return;
  bindStorageScope(uid);
  const remote = await loadRemoteRetry(uid);
  if (!remote.ok) return;
  if (!remote.data) void upsertRemote(uid, withDeviceActiveSolos(loadLocal()));
}

async function loadForWrite(): Promise<UserData> {
  const uid = await currentUserId();
  bindStorageScope(uid);
  let data = loadLocal();
  if (uid && data.accountId && data.accountId !== uid) {
    data = emptyUserData();
  }
  if (!uid) return data;
  const remote = await loadRemoteRetry(uid);
  if (remote.ok && remote.data) data = mergeUserData(data, remote.data);
  const wallet = await getBoneWalletRemote();
  if (wallet) data = applyWallet(data, wallet);
  return uid ? { ...data, accountId: uid } : data;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Award bones on the server ledger, then pin the returned wallet locally. */
async function commitGameWithBones(
  dataAfter: UserData,
  gameId: string,
  awardAmount: number,
): Promise<void> {
  let next = dataAfter;
  const uid = await currentUserId();
  if (uid) {
    let wallet =
      awardAmount > 0
        ? await awardGameBonesRemote(gameId, awardAmount)
        : await getBoneWalletRemote();
    if (awardAmount > 0 && !wallet) {
      await sleep(500);
      wallet = await awardGameBonesRemote(gameId, awardAmount);
    }
    if (!wallet) wallet = await getBoneWalletRemote();
    if (wallet) {
      next = applyWallet(dataAfter, wallet);
    } else if (awardAmount > 0) {
      // Don't keep an optimistic local total — the DB wallet is source of truth.
      next = {
        ...dataAfter,
        bones: Math.max(0, (dataAfter.bones ?? 0) - awardAmount),
      };
    }
  }
  await saveUserData(next);
}

const finishLocks = new Map<string, Promise<void>>();

export async function recordSoloGame(
  result: SoloResult,
  opts?: { activeId?: string },
): Promise<void> {
  if (activeSoloPersistTimer) {
    clearTimeout(activeSoloPersistTimer);
    activeSoloPersistTimer = null;
  }

  const gameId =
    opts?.activeId ??
    `solo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  const pending = finishLocks.get(gameId);
  if (pending) {
    await pending;
    return;
  }

  let release = () => {};
  const lock = new Promise<void>((resolve) => {
    release = resolve;
  });
  finishLocks.set(gameId, lock);

  try {
    await recordSoloGameOnce(result, gameId, opts?.activeId);
  } finally {
    finishLocks.delete(gameId);
    release();
  }
}

async function recordSoloGameOnce(
  result: SoloResult,
  gameId: string,
  activeId?: string,
): Promise<void> {
  const awardAmount = soloBoneAward(result);
  if (activeId) removeActiveSolo(activeId);

  let data = await loadForWrite();
  if (activeId) {
    data = {
      ...data,
      activeSolos: mergeActiveSolos([], data.activeSolos).filter(
        (item) => item.id !== activeId,
      ),
    };
  }

  const alreadyRecorded = isSoloFinished(gameId);
  const bonesFound = Math.max(0, result.bonesFound);

  // A prior attempt may have claimed the id before the streak write landed
  // (common on phones when the first persist dies). Still bump the day streak.
  if (alreadyRecorded) {
    data = ensurePlayStreakForToday(data);
    await commitGameWithBones(data, gameId, awardAmount);
    return;
  }

  const after = applySoloResult(data, { ...result, bonesFound });
  await commitGameWithBones(after, gameId, awardAmount);
  claimSoloFinish(gameId);
}

/**
 * Quit / End Game: remove from active list and append an unsolved recent-game row.
 */
export async function abandonSoloGame(
  activeId: string,
  snapshot: GameSnapshot,
  opts?: { bonesFound?: number },
): Promise<void> {
  const dailyId = parseDailyActiveId(activeId);
  const daily = dailyId != null;
  const dateStr = dailyId?.dateStr ?? null;
  const size = boardSizeOf(snapshot.puzzle);
  // If this game was already recorded (solved/quit elsewhere), only strip the
  // leftover active — don't overwrite a solved daily with "not solved".
  const shouldMarkDailyFail = Boolean(daily && dateStr && !isSoloFinished(activeId));
  const now = Date.now();
  const elapsed = elapsedSeconds(snapshot, now);
  const squaresFilled = countCorrectPlaced(snapshot.puzzle, snapshot.cells);
  const score = liveScore({
    difficulty: snapshot.difficulty,
    correctPlaced: squaresFilled,
    mistakes: snapshot.mistakes,
    hintsUsed: snapshot.hintsUsed,
  });

  await recordSoloGame(
    {
      won: false,
      score,
      difficulty: snapshot.difficulty,
      size,
      elapsedSeconds: elapsed,
      mistakes: snapshot.mistakes,
      hintsUsed: snapshot.hintsUsed,
      squaresFilled,
      bonesFound: Math.max(0, opts?.bonesFound ?? 0),
      daily: daily || undefined,
    },
    { activeId },
  );

  if (shouldMarkDailyFail && dateStr) {
    saveDailyResultLocal(dateStr, 0, false, size);
    await submitDailyResult(
      dateStr,
      elapsed,
      snapshot.mistakes,
      false,
      undefined,
      size,
    );
  }
}

/**
 * When the next daily is released, any in-progress daily from a prior PST day
 * is removed from Active games and recorded as not solved.
 */
export async function expireStaleDailyActives(): Promise<void> {
  if (typeof window === "undefined") return;
  const stale = loadActiveSolos().filter((item) => isStaleDailyActiveId(item.id));
  for (const item of stale) {
    await abandonSoloGame(item.id, item.snapshot);
  }
}

/** Remove an active solo without writing history (prefer abandonSoloGame). */
export async function deleteActiveSolo(id: string): Promise<void> {
  if (activeSoloPersistTimer) {
    clearTimeout(activeSoloPersistTimer);
    activeSoloPersistTimer = null;
  }
  claimSoloFinish(id);
  removeActiveSolo(id);
  const uid = await currentUserId();
  if (!uid) return;
  try {
    let data = await loadForWrite();
    data = {
      ...data,
      activeSolos: mergeActiveSolos([], data.activeSolos).filter(
        (item) => item.id !== id,
      ),
    };
    await saveUserData(data);
  } catch {
    // local already removed — acceptable failure
  }
}

export async function recordMultiGame(
  result: MultiResult,
  opts?: { roomCode?: string },
): Promise<void> {
  const gameId = `multi-${opts?.roomCode ?? "room"}-${Date.now()}`;
  claimSoloFinish(gameId);
  const data = await loadForWrite();
  const bonesFound = Math.max(0, result.bonesFound);
  const after = applyMultiResult(data, { ...result, bonesFound });
  await commitGameWithBones(after, gameId, multiBoneAward({ ...result, bonesFound }));
}

let activeSoloPersistTimer: ReturnType<typeof setTimeout> | null = null;
let lastActiveSoloPersistAt = 0;

/**
 * Cloud copy of in-progress games, so another device can resume them. Every
 * move already lands in this device's storage at once; the cloud gets at most
 * one write per ACTIVE_SOLO_CLOUD_INTERVAL_MS, plus right away when the app is
 * backgrounded.
 */
const ACTIVE_SOLO_CLOUD_INTERVAL_MS = 20_000;

async function persistActiveSolosToAccount(): Promise<void> {
  if (finishLocks.size > 0) return;
  const uid = await currentUserId();
  if (!uid) return;
  bindStorageScope(uid);
  const local = loadLocal();
  if (local.accountId && local.accountId !== uid) return;
  lastActiveSoloPersistAt = Date.now();
  try {
    // saveUserData merges the cloud copy and pins the server wallet itself,
    // so there's no need to download the save first.
    await saveUserData(withDeviceActiveSolos(local));
  } catch {
    // ignore — local actives still on device
  }
}

function flushActiveSolosNow(): void {
  if (!activeSoloPersistTimer) return;
  clearTimeout(activeSoloPersistTimer);
  activeSoloPersistTimer = null;
  void persistActiveSolosToAccount();
}

function schedulePersistActiveSolos(): void {
  // Backgrounded: the OS may freeze or kill the tab before a timer runs.
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    if (activeSoloPersistTimer) clearTimeout(activeSoloPersistTimer);
    activeSoloPersistTimer = null;
    void persistActiveSolosToAccount();
    return;
  }
  // A write is already queued; it reads the latest local state when it runs.
  if (activeSoloPersistTimer) return;
  const wait = Math.max(
    500,
    lastActiveSoloPersistAt + ACTIVE_SOLO_CLOUD_INTERVAL_MS - Date.now(),
  );
  activeSoloPersistTimer = setTimeout(() => {
    activeSoloPersistTimer = null;
    void persistActiveSolosToAccount();
  }, wait);
}

if (typeof window !== "undefined") {
  window.addEventListener(ACTIVE_SOLO_UPDATED_EVENT, schedulePersistActiveSolos);
  window.addEventListener("pagehide", flushActiveSolosNow);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushActiveSolosNow();
  });
}
