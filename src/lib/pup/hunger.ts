/**
 * Pup hunger — your pup gets hungrier for every day it isn't fed bones.
 *
 * The meter is a half circle of 4 notches, 45° each. The needle sits in one
 * notch: 0 is the far left ("Needs bones", red) and 3 the far right ("Full",
 * green). Every midnight, in the player's own time zone, moves it one notch
 * left; every feed moves it one notch right. Notches 0–1 are the red half.
 *
 * Pups saved before the meter had 4 notches (12 then) carry no `notches`
 * field; their level is read as the 4-notch segment it fell in.
 *
 * How the pup looks and what it says follow the needle, so a starving pup
 * perks up a notch at a time as it's fed.
 *
 * Days are the player's local calendar days, like the play streak.
 */

export const PUP_NOTCHES = 4;
export const PUP_NOTCH_DEGREES = 180 / PUP_NOTCHES;
/** Notches on the old meter, for reading pups saved before the change. */
const OLD_NOTCHES = 12;
export const PUP_FULL_LEVEL = PUP_NOTCHES - 1;
/** Levels below this are in the red half. */
export const PUP_RED_BELOW = PUP_NOTCHES / 2;
/** Bones spent per feed (the server enforces the same cost). */
export const PUP_FEED_COST = 5;

export type PupState = {
  /** Needle notch right after the last feed (0 = needs bones, 3 = full). */
  level: number;
  /** Notches on the meter this level counts (absent on old 12-notch pups). */
  notches: typeof PUP_NOTCHES;
  /** Local day (YYYY-MM-DD) of the last feed, or the day the pup was adopted. */
  fedDay: string;
  /** Epoch ms of the last change. */
  updatedAt: number;
};

/**
 * Where the needle sits: healthy = green half (2–3); hungry = 1;
 * dying = pinned at 0. ("ill" was a step of the old 12-notch meter.)
 */
export type PupPhase = "healthy" | "hungry" | "ill" | "dying";

export type PupStatus = {
  level: number;
  /** Local midnights since the last feed (one notch each). */
  missedDays: number;
  phase: PupPhase;
  /** Needle is in the red half. */
  needsBones: boolean;
  full: boolean;
};

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Local calendar date YYYY-MM-DD. */
export function pupDayKey(now = Date.now()): string {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function daysBetween(earlier: string, later: string): number {
  const a = DAY_RE.exec(earlier);
  const b = DAY_RE.exec(later);
  if (!a || !b) return 0;
  const ms =
    Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3])) -
    Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  return Math.round(ms / 86_400_000);
}

function clampLevel(level: number): number {
  return Math.min(PUP_FULL_LEVEL, Math.max(0, Math.round(level)));
}

/** A newly adopted pup: full, counted as fed today. */
export function seedPup(now = Date.now()): PupState {
  return { level: PUP_FULL_LEVEL, notches: PUP_NOTCHES, fedDay: pupDayKey(now), updatedAt: now };
}

/** Local midnights since the last feed: fed yesterday → 1, fed today → 0. */
export function pupMissedDays(state: PupState, today = pupDayKey()): number {
  return Math.max(0, daysBetween(state.fedDay, today));
}

export function pupPhaseFor(level: number): PupPhase {
  if (level <= 0) return "dying";
  if (level < PUP_RED_BELOW) return "hungry";
  return "healthy";
}

export function pupStatus(
  state: PupState | null | undefined,
  now = Date.now(),
): PupStatus {
  const pup = state ?? seedPup(now);
  const missedDays = pupMissedDays(pup, pupDayKey(now));
  const level = clampLevel(pup.level - missedDays);
  return {
    level,
    missedDays,
    phase: pupPhaseFor(level),
    needsBones: level < PUP_RED_BELOW,
    full: level >= PUP_FULL_LEVEL,
  };
}

/** State after one feed today (one notch toward Full, clamped). */
export function feedPupState(
  state: PupState | null | undefined,
  now = Date.now(),
): PupState {
  const pup = state ?? seedPup(now);
  const today = pupDayKey(now);
  return {
    level: clampLevel(pupStatus(pup, now).level + 1),
    notches: PUP_NOTCHES,
    // Never move the anchor back (another device may be a timezone ahead).
    fedDay: pup.fedDay > today ? pup.fedDay : today,
    updatedAt: now,
  };
}

/** Needle angle in degrees from the left end of the half circle. */
export function pupNeedleDegrees(level: number): number {
  return clampLevel(level) * PUP_NOTCH_DEGREES + PUP_NOTCH_DEGREES / 2;
}

export function normalizePup(raw: unknown): PupState | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const oldScale = obj.notches !== PUP_NOTCHES;
  const saved = Number(obj.level);
  // Old 12-notch pups: the segment of 3 notches that level fell in.
  const level = oldScale ? Math.floor((saved * PUP_NOTCHES) / OLD_NOTCHES) : saved;
  const fedDay = typeof obj.fedDay === "string" ? obj.fedDay : "";
  if (!Number.isFinite(level) || !DAY_RE.test(fedDay)) return undefined;
  const updatedAt = Number(obj.updatedAt);
  return {
    level: clampLevel(level),
    notches: PUP_NOTCHES,
    fedDay,
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : 0,
  };
}

/* ── What the pup says while the needle is in the red ───────────────────── */

/** Right after a feed that left the needle in the red. */
const STILL_HUNGRY = [
  "thank u!! …one more bone?",
  "my tummy's still rumbly",
  "that was yummy. more pls?",
];

const HUNGRY = [
  "please feed me a bone?",
  "my tummy is rumbling…",
  "is it bone o'clock yet?",
  "sniff sniff… no bones?",
  "i could really use a bone rn",
];

const ILL = [
  "i don't feel so good… bone pls",
  "so weak… need a bone…",
  "*whimper* please feed me",
  "my legs are wobbly… bone?",
];

const DYING = [
  "i… can't… go on… bone…",
  "i see a light… is it a bone?",
  "tell the pack i loved them…",
  "one… last… bone… please…",
];

const HUNGER_LINES: Record<Exclude<PupPhase, "healthy">, string[]> = {
  hungry: HUNGRY,
  ill: ILL,
  dying: DYING,
};

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A begging line for today, or null when the needle is in the green. */
export function pupHungerLine(
  status: PupStatus,
  seed: string,
  now = Date.now(),
): string | null {
  if (status.phase === "healthy") return null;
  const pool = HUNGER_LINES[status.phase];
  return pool[hashSeed(`${seed}|${pupDayKey(now)}|${status.phase}`) % pool.length]!;
}

const FED_LINES = ["nom nom nom!", "crunch crunch… yum!", "best. bone. ever.", "*happy tail wags*"];

/** What the pup says right after a feed. */
export function pupFedLine(status: PupStatus): string {
  if (status.full) return "so full… thank you!!";
  const pool = status.needsBones ? STILL_HUNGRY : FED_LINES;
  return pool[Math.floor(Math.random() * pool.length)]!;
}
