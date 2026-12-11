"use client";

import { useEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import { BoneIcon } from "@/components/BoneIcon";
import { FlameIcon } from "@/components/icons";

/** When bones are spent the count grows for this long, then ticks down. */
export const BONE_GROW_MS = 160;
/** One tick per bone (the Play tab sends one flying per tick). */
export const BONE_TICK_MS = 110;
/** How long the new total stays big before shrinking back. */
const BONE_HOLD_MS = 320;
/** Big drops (a sync, say) still tick in whole numbers, just fewer of them. */
const BONE_MAX_TICKS = 12;

type Props = {
  streak: number;
  bones: number;
  /** The bone icon, so the Play tab can fling bones out of it. */
  boneRef?: Ref<HTMLSpanElement>;
  className?: string;
};

/**
 * Bones as shown: when the balance drops, the number grows, counts down one
 * whole bone at a time to the new balance, then shrinks back. Rises show
 * straight away.
 */
function useBoneCountdown(bones: number) {
  const [ticker, setTicker] = useState<{ shown: number; big: boolean } | null>(null);
  const shownRef = useRef(bones);

  useEffect(() => {
    const from = shownRef.current;
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    const show = (shown: number, big: boolean) => {
      shownRef.current = shown;
      setTicker({ shown, big });
    };
    const settle = () => {
      shownRef.current = bones;
      setTicker(null);
    };

    if (bones >= from) {
      at(0, settle);
    } else {
      const step = Math.ceil((from - bones) / BONE_MAX_TICKS);
      const ticks = Math.ceil((from - bones) / step);
      at(0, () => show(from, true));
      for (let i = 1; i <= ticks; i++) {
        at(BONE_GROW_MS + (i - 1) * BONE_TICK_MS, () =>
          show(Math.max(bones, from - i * step), true),
        );
      }
      at(BONE_GROW_MS + (ticks - 1) * BONE_TICK_MS + BONE_HOLD_MS, settle);
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [bones]);

  return { shown: ticker?.shown ?? bones, big: ticker?.big ?? false };
}

const BIG_COUNT: CSSProperties = {
  lineHeight: 1,
  transform: "scale(1.8)",
  color: "#ffd23f",
};
const SMALL_COUNT: CSSProperties = { lineHeight: 1, transform: "scale(1)" };

export function StreakBonePill({ streak, bones, boneRef, className }: Props) {
  const count = useBoneCountdown(bones);
  return (
    <div
      className={`px-readout flex shrink-0 items-center bg-[var(--foreground)] py-1.5 pl-1.5 pr-2 ${className ?? ""}`}
    >
      <div className="flex min-w-0 items-center gap-1.5 pr-1.5">
        <span className="shrink-0 text-[var(--primary)]">
          <FlameIcon width={14} height={14} />
        </span>
        <div className="leading-none">
          <p className="text-[9px] font-bold uppercase tracking-wide text-white/65">
            Streak
          </p>
          <p className="font-pixel mt-1 text-[8px] text-white" style={{ lineHeight: 1 }}>
            {streak} {streak === 1 ? "day" : "days"}
          </p>
        </div>
      </div>
      <div className="mx-0.5 h-7 w-[2px] shrink-0 bg-white/25" aria-hidden />
      <div className="flex min-w-0 items-center gap-1.5 pl-1.5">
        <span ref={boneRef} className="shrink-0">
          <BoneIcon size={16} />
        </span>
        <div className="leading-none">
          <p className="text-[9px] font-bold uppercase tracking-wide text-white/65">
            Bones
          </p>
          {/* Grows from its left edge so it never shoves the pill around */}
          <p
            className="font-pixel mt-1 origin-left text-[8px] text-white transition-transform duration-150 [transition-timing-function:steps(3,end)]"
            style={count.big ? BIG_COUNT : SMALL_COUNT}
          >
            {count.shown}
          </p>
        </div>
      </div>
    </div>
  );
}
