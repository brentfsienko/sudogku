"use client";

/**
 * Carries what a guest did on this device into the account they just opened.
 *
 * Signing in switches storage to the account's own keys and clears the guest
 * ones (clearUnscopedUserStorage). Before that happens the guest copy is
 * stashed under STASH_KEY, tagged with the account id, and loadUserData
 * settles it: stats, streak, pup, unfinished games, bones and recent dailies.
 *
 * - An account with no games yet always gets the guest's progress.
 * - An existing account gets it only when the player asked to save it (the win
 *   screen offer); a plain sign-in still never mixes guest data in, since it
 *   may be someone else's play on a shared browser.
 *
 * The stash stays until the server has everything, so a dropped connection
 * just means the next load tries again. Every step is safe to repeat.
 */
import { exclusiveOwnershipCost } from "@/lib/bones/ownership";
import { fetchMyDailyResult, submitDailyResult } from "@/lib/daily/api";
import { saveDailyResultLocal, type DailyLocalResult } from "@/lib/daily/local";
import { DAILY_SIZES, getDailyPuzzle, getPSTDate } from "@/lib/daily/puzzle";
import {
  replaceActiveSolosLocal,
  type ActiveSoloSave,
} from "@/lib/game/activeSolo";
import { applyFinishedIds } from "@/lib/game/finishedSolo";
import { loadLocal, saveLocal } from "@/lib/stats/local";
import {
  applyWallet,
  awardGameBonesRemote,
  getBoneWalletRemote,
  loadRemote,
  purchaseExclusiveDogRemote,
  upsertRemote,
} from "@/lib/stats/remote";
import {
  emptyUserData,
  hasCompletedFirstGame,
  mergeActiveSolos,
  mergeUserData,
  normalizeUserData,
  type UserData,
} from "@/lib/stats/types";
import type { BoardSize } from "@/lib/sudoku/geometry";
import { clearUnscopedUserStorage } from "./clearUserStorage";
import { setStorageScopeUserId } from "./storageScope";

const STASH_KEY = "sudogku-guest-progress";
/** Give up after this many tries that reached the server (offline is free). */
const MAX_ATTEMPTS = 5;
const LOAD_TIMEOUT_MS = 8_000;
/** award_game_bones caps one game at 20 bones. */
const MAX_BONES_PER_GAME = 20;

type GuestDaily = DailyLocalResult & {
  dateStr: string;
  size: BoardSize;
  mistakes: number;
};

type GuestStash = {
  uid: string;
  /** The player asked to save it, so it may join an account with games. */
  keep: boolean;
  attempts: number;
  data: UserData;
  finishedIds: string[];
  dailies: GuestDaily[];
};

let keepRequested = false;

/** The next sign-in should bring this guest's games along (win screen offer). */
export function requestKeepGuestProgress(keep: boolean): void {
  keepRequested = keep;
}

/** Bare guest keys, whatever account the storage scope points at by now. */
function readGuest<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Today's and yesterday's dailies (Pacific): the boards still being looked at. */
function readGuestDailies(data: UserData): GuestDaily[] {
  const out: GuestDaily[] = [];
  for (const dateStr of [getPSTDate(), getPSTDate(new Date(Date.now() - 86_400_000))]) {
    for (const size of DAILY_SIZES) {
      const result = readGuest<DailyLocalResult>(
        `sudogku-daily-result-${dateStr}${size === 9 ? "" : `-s${size}`}`,
      );
      if (!result || typeof result.elapsedSeconds !== "number") continue;
      const log = data.history.findLast(
        (l) =>
          l.daily && (l.size ?? 9) === size && getPSTDate(new Date(l.t)) === dateStr,
      );
      out.push({ ...result, dateStr, size, mistakes: log?.mistakes ?? 0 });
    }
  }
  return out;
}

function readStash(uid: string): GuestStash | null {
  const stash = readGuest<GuestStash>(STASH_KEY);
  return stash?.uid === uid && stash.data ? stash : null;
}

/** True while guest progress is still waiting to reach this account. */
export function hasPendingGuestProgress(uid: string): boolean {
  return readStash(uid) != null;
}

function writeStash(stash: GuestStash | null): void {
  try {
    if (stash) window.localStorage.setItem(STASH_KEY, JSON.stringify(stash));
    else window.localStorage.removeItem(STASH_KEY);
  } catch {
    // Storage full: the in-memory copy still settles on this load.
  }
}

/**
 * Set the guest's progress aside for `uid` and clear the guest keys. Call it
 * as soon as an account signs in; does nothing when no guest has played.
 */
export function stashGuestProgress(uid: string): GuestStash | null {
  if (typeof window === "undefined") return null;
  const keep = keepRequested;
  keepRequested = false;

  const raw = readGuest<Partial<UserData>>("floof-sudoku-data");
  if (!raw || (raw.accountId && raw.accountId !== uid)) {
    clearUnscopedUserStorage();
    return readStash(uid);
  }

  const data = normalizeUserData(raw);
  data.activeSolos = mergeActiveSolos(
    data.activeSolos,
    readGuest<ActiveSoloSave[]>("floof-active-solos") ?? [],
  );
  const hasProgress =
    hasCompletedFirstGame(data) ||
    data.activeSolos.length > 0 ||
    data.profileUpdatedAt != null;
  if (!hasProgress) {
    clearUnscopedUserStorage();
    return readStash(uid);
  }

  const finishedIds = [
    ...new Set([
      ...(data.finishedSoloIds ?? []),
      ...(readGuest<string[]>("sudogku-finished-solo-ids") ?? []),
    ]),
  ];
  const stash: GuestStash = {
    uid,
    keep,
    attempts: 0,
    data,
    finishedIds,
    dailies: readGuestDailies(data),
  };
  writeStash(stash);
  clearUnscopedUserStorage();
  return stash;
}

let settling: { uid: string; done: Promise<void> } | null = null;

/**
 * Move any stashed guest progress into the signed-in account. Runs before the
 * account's data loads; costs nothing when there is no guest progress.
 */
export function settleGuestProgress(uid: string): Promise<void> {
  if (settling?.uid === uid) return settling.done;
  const stash = stashGuestProgress(uid);
  if (!stash) return Promise.resolve();
  const done = settle(stash)
    .catch((err) => {
      console.warn("[guest] could not save guest progress yet:", err);
    })
    .finally(() => {
      settling = null;
    });
  settling = { uid, done };
  return done;
}

async function settle(stash: GuestStash): Promise<void> {
  const { uid } = stash;
  setStorageScopeUserId(uid);
  if (stash.attempts >= MAX_ATTEMPTS) {
    writeStash(null);
    return;
  }

  const remote = await Promise.race([
    loadRemote(uid),
    new Promise<{ ok: false }>((resolve) =>
      setTimeout(() => resolve({ ok: false }), LOAD_TIMEOUT_MS),
    ),
  ]);
  if (!remote.ok) {
    // Offline or flaky: try again on the next load. Until then show their own
    // pup, not a random one that would also become their public name.
    if (loadLocal().accountId !== uid) {
      saveLocal({ ...emptyUserData(stash.data.profile), accountId: uid });
    }
    return;
  }
  writeStash({ ...stash, attempts: stash.attempts + 1 });

  const isNew = !hasCompletedFirstGame(remote.data);
  // A retry after the stats landed finds games in the account. They're the
  // guest's own, so finish the job.
  const alreadyStarted =
    remote.data != null && sharesGames(stash.data, remote.data);
  if (!isNew && !stash.keep && !alreadyStarted) {
    writeStash(null);
    return;
  }

  const merged = mergeGuest(stash.data, remote.data, uid, isNew);

  applyFinishedIds(stash.finishedIds);
  replaceActiveSolosLocal(merged.activeSolos ?? []);
  for (const d of stash.dailies) {
    saveDailyResultLocal(d.dateStr, d.elapsedSeconds, d.solved, d.size);
  }
  saveLocal(merged);

  // The stats row goes first: awarding bones would otherwise create a bare one.
  const saved = await upsertRemote(uid, merged);
  if (!saved) return;

  const [bonesOk, dailiesOk] = await Promise.all([
    moveBones(stash),
    submitDailies(stash.dailies),
  ]);

  const wallet = await getBoneWalletRemote();
  if (wallet) {
    // Re-apply the guest's pup: an exclusive one only sticks once it's owned.
    saveLocal(applyWallet({ ...loadLocal(), profile: merged.profile }, wallet));
  }
  if (bonesOk && dailiesOk) writeStash(null);
}

function sharesGames(guest: UserData, account: UserData): boolean {
  const mine = new Set(account.history.map((l) => `${l.t}:${l.mode}`));
  return guest.history.some((l) => mine.has(`${l.t}:${l.mode}`));
}

function mergeGuest(
  guest: UserData,
  account: UserData | null,
  uid: string,
  isNew: boolean,
): UserData {
  if (!account) return { ...guest, accountId: uid };
  // An account with games keeps its own pup and name.
  const merged = mergeUserData({ ...guest, profileUpdatedAt: undefined }, account);
  return {
    ...merged,
    accountId: uid,
    ...(isNew
      ? {
          profile: guest.profile,
          profileUpdatedAt: guest.profileUpdatedAt ?? Date.now(),
        }
      : null),
  };
}

/**
 * Bones live in the server wallet, which only grows through award_game_bones:
 * once per game, 20 at most. Hand the guest's balance over against the games
 * that earned it. Same games and amounts on every try, so a repeat adds nothing.
 */
async function moveBones(stash: GuestStash): Promise<boolean> {
  const owned = stash.data.ownedExclusiveDogs ?? [];
  let left = Math.max(0, stash.data.bones ?? 0) + exclusiveOwnershipCost(owned);
  for (const id of stash.finishedIds) {
    if (left <= 0) break;
    if (id.length < 4 || id.length > 80) continue;
    const amount = Math.min(MAX_BONES_PER_GAME, left);
    if (!(await awardGameBonesRemote(id, amount))) return false;
    left -= amount;
  }
  // Pups bought as a guest are bought again with the bones they cost.
  for (const dog of owned) {
    if (!(await purchaseExclusiveDogRemote(dog))) return false;
  }
  return true;
}

async function submitDailies(dailies: GuestDaily[]): Promise<boolean> {
  const results = await Promise.all(
    dailies.map(async (d) => {
      // The account's own result stands, even if the guest replay was faster.
      if (await fetchMyDailyResult(d.dateStr, d.size)) return true;
      const { ok } = await submitDailyResult(
        d.dateStr,
        d.elapsedSeconds,
        d.mistakes,
        d.solved,
        d.solved ? getDailyPuzzle(d.dateStr, d.size).solution : undefined,
        d.size,
      );
      return ok;
    }),
  );
  return results.every(Boolean);
}
