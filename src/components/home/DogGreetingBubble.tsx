"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { BoneIcon } from "@/components/BoneIcon";
import {
  clearGreetingDismiss,
  currentDayHalf,
  dismissGreetingForHalf,
  greetingDateKey,
  greetingForUser,
  isGreetingDismissedForHalf,
  markIntroGreetingSeen,
  pendingIntroHalf,
} from "@/lib/greetings";

type Props = {
  /** Signed-in user id; guests only hear from the pup when it's hungry. */
  userId: string | null;
  /** Incremented when the user taps the dog to reopen the bubble. */
  reopenToken?: number;
  /**
   * Begging line while the hunger needle is in the red. Replaces the normal
   * greeting and shows on every visit until the pup is fed.
   */
  hungerLine?: string | null;
  /** One-off line (e.g. after a feed); a new token shows it. */
  reaction?: { text: string; token: number } | null;
  /** Where the bubble sits (left/top/width), off the pup's lower right. */
  style: CSSProperties;
  /** How far the tail reaches left to the pup's cheek, in px. */
  tailLength: number;
};

const APPEAR_DELAY_MS = 750;
/** Per-character delay — 50% slower than the original 38ms. */
const CHAR_MS = 76;

/** Tail sits this far down from the bubble's top edge (level with the first line). */
const TAIL_TOP = 6;

/**
 * Stepped 8-bit speech tail in 2px "pixels" off the bubble's left side: 5
 * tall where it meets the bubble, tapering to a point and rising a little
 * as it reaches `length` px left to the pup's cheek. Column 0 sits over the
 * bubble's left border so the bubble opens into the tail.
 */
function tailShadow(length: number): string {
  const cols = Math.max(4, Math.round(length / 2));
  const rise = Math.min(3, Math.max(1, Math.round(cols / 4)));
  const px: Array<[number, number, "b" | "f"]> = [];
  for (let y = 1; y <= 4; y++) px.push([0, y, "f"]);
  for (let c = 1; c <= cols; c++) {
    const t = cols === 1 ? 1 : (c - 1) / (cols - 1);
    const top = Math.round(-rise * t);
    const bottom = Math.round(4 + (-rise - 4) * t);
    for (let y = top; y <= bottom; y++) {
      px.push([c, y, y === top || y === bottom ? "b" : "f"]);
    }
  }
  return px
    .map(
      ([c, y, k]) =>
        `${-2 - c * 2}px ${y * 2}px 0 0 ${k === "b" ? "var(--foreground)" : "#fff6d6"}`,
    )
    .join(", ");
}

/** 5×5 pixel "x" in the corner so it's clear the bubble can be closed. */
const CLOSE_X = [
  [0, 0], [4, 0], [1, 1], [3, 1], [2, 2], [1, 3], [3, 3], [0, 4], [4, 4],
] as const;

function TypeCursor() {
  return (
    <span
      className="animate-greeting-cursor ml-0.5 inline-block h-[0.9em] w-[0.45em] translate-y-px bg-[var(--foreground)] align-[-0.05em]"
      aria-hidden
    />
  );
}

export function DogGreetingBubble({
  userId,
  reopenToken = 0,
  hungerLine = null,
  reaction = null,
  style,
  tailLength,
}: Props) {
  const [greeting, setGreeting] = useState<string | null>(null);
  const [reactionText, setReactionText] = useState<string | null>(null);
  const [shouldShow, setShouldShow] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [typedLen, setTypedLen] = useState(0);
  const [showBone, setShowBone] = useState(false);
  /** Bumps when a new talk sequence should start (load / reopen / noon). */
  const [talkSeq, setTalkSeq] = useState(0);

  const message = reactionText ?? hungerLine ?? greeting;

  // Normal greeting for signed-in players (respects the half-day dismiss).
  // Tapping the pup (reopenToken) brings back whatever it has to say.
  useEffect(() => {
    const now = new Date();
    const intro = pendingIntroHalf(now);
    if (userId) setGreeting(greetingForUser(userId, now));

    if (reopenToken > 0) {
      setReactionText(null);
      if (userId) {
        clearGreetingDismiss();
        if (intro) markIntroGreetingSeen(intro);
      }
      setShouldShow(true);
      setTalkSeq((n) => n + 1);
      return;
    }

    if (!userId) return;
    const show = !isGreetingDismissedForHalf(greetingDateKey(now), currentDayHalf(now));
    if (show) {
      setShouldShow(true);
      setTalkSeq((n) => n + 1);
      if (intro) markIntroGreetingSeen(intro);
    }
  }, [userId, reopenToken]);

  // A hungry pup speaks up on every visit, even if the greeting was dismissed.
  const [seenHungerLine, setSeenHungerLine] = useState<string | null>(null);
  if (hungerLine !== seenHungerLine) {
    setSeenHungerLine(hungerLine);
    if (hungerLine) {
      setShouldShow(true);
      setTalkSeq((n) => n + 1);
    }
  }

  // Reactions (e.g. "nom nom") interrupt whatever is showing.
  const [seenReactionToken, setSeenReactionToken] = useState(0);
  if (reaction && reaction.token !== seenReactionToken) {
    setSeenReactionToken(reaction.token);
    setReactionText(reaction.text);
    setShouldShow(true);
    setTalkSeq((n) => n + 1);
  }

  // When the clock crosses noon (or midnight), pick up the new half-day message.
  useEffect(() => {
    if (!userId) return;

    const tick = () => {
      const now = new Date();
      const dateKey = greetingDateKey(now);
      const half = currentDayHalf(now);
      const intro = pendingIntroHalf(now);
      setGreeting(greetingForUser(userId, now));
      if (!isGreetingDismissedForHalf(dateKey, half)) {
        setShouldShow(true);
        setTalkSeq((n) => n + 1);
        if (intro) markIntroGreetingSeen(intro);
      }
    };

    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, [userId]);

  // Delay, then start the typewriter for each talk sequence.
  useEffect(() => {
    if (!shouldShow || !message || talkSeq === 0) {
      setRevealed(false);
      setTypedLen(0);
      setShowBone(false);
      return;
    }

    setRevealed(false);
    setTypedLen(0);
    setShowBone(false);

    const t = window.setTimeout(() => setRevealed(true), APPEAR_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [shouldShow, message, talkSeq]);

  // Letter-by-letter reveal.
  useEffect(() => {
    if (!revealed || !message) return;
    if (typedLen >= message.length) {
      setShowBone(true);
      return;
    }
    const t = window.setTimeout(() => setTypedLen((n) => n + 1), CHAR_MS);
    return () => window.clearTimeout(t);
  }, [revealed, typedLen, message]);

  if (!shouldShow || !message || !revealed) return null;

  const typed = message.slice(0, typedLen);

  return (
    <div
      /* Off the pup's lower right, under the streak/bones box, with its tail
         reaching left to the pup's cheek. */
      className="absolute z-[70]"
      style={style}
      role="status"
    >
      <button
        type="button"
        onClick={() => {
          const now = new Date();
          // Hides the greeting for this half-day; a hungry pup asks again next visit.
          if (userId) dismissGreetingForHalf(greetingDateKey(now), currentDayHalf(now));
          setReactionText(null);
          setShouldShow(false);
          setRevealed(false);
        }}
        className="pointer-events-auto relative w-full rounded-none border-2 border-[var(--foreground)] bg-[#fff6d6] px-1.5 py-1 text-left shadow-[3px_3px_0_0_rgba(73,59,47,0.3)] active:translate-y-px"
        aria-label="Dismiss pup message"
      >
        <span
          aria-hidden
          className="pointer-events-none absolute left-0 h-[2px] w-[2px]"
          style={{ top: TAIL_TOP, boxShadow: tailShadow(tailLength) }}
        />
        <svg
          aria-hidden
          className="pointer-events-none absolute right-[3px] top-[3px] opacity-70"
          width={10}
          height={10}
          viewBox="0 0 10 10"
          shapeRendering="crispEdges"
        >
          {CLOSE_X.map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x * 2} y={y * 2} width={2} height={2} fill="var(--foreground)" />
          ))}
        </svg>

        <p className="font-typewriter line-clamp-2 break-words pr-3 text-[11px] font-normal leading-snug text-[var(--foreground)]">
          <span>{typed}</span>
          {showBone && (
            <span className="ml-0.5 inline-flex -translate-y-0.5 align-middle">
              <BoneIcon size={11} />
            </span>
          )}
          <TypeCursor />
        </p>
      </button>
    </div>
  );
}
