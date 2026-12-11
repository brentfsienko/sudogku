"use client";

import { useState } from "react";
import { toast } from "sonner";
import { BoneIcon } from "@/components/BoneIcon";
import { trackPupNoBones } from "@/lib/analytics/pup";
import { PUP_FEED_COST } from "@/lib/pup/hunger";
import type { FeedPupResult } from "@/lib/stats/useUserData";

type Props = {
  bones: number;
  full: boolean;
  onFeed: () => Promise<FeedPupResult>;
  /** Called the moment a feed goes ahead (bones start flying). */
  onSpend?: () => void;
  /** Called after a successful feed (pup reaction, etc.). */
  onFed?: () => void;
  /** Must position the wrapper (relative / absolute); defaults to relative. */
  className?: string;
};

/**
 * Big round yellow FEED key in a dark arcade socket: spends bones to move the
 * hunger needle.
 */
export function FeedButton({ bones, full, onFeed, onSpend, onFed, className }: Props) {
  const [pressed, setPressed] = useState(false);
  const [busy, setBusy] = useState(false);

  const short = bones < PUP_FEED_COST;
  const dim = full || short;

  async function handleClick() {
    if (busy) return;
    if (full) {
      toast("Your pup is stuffed! 🐾", {
        description: "Skip a day and the meter drops a notch.",
      });
      return;
    }
    if (short) {
      trackPupNoBones();
      toast(`Feeding costs ${PUP_FEED_COST} bones`, {
        description: `You have ${bones}. Win a puzzle to dig up more!`,
      });
      return;
    }
    setBusy(true);
    onSpend?.();
    try {
      const result = await onFeed();
      if (result.ok) {
        onFed?.();
      } else if (result.reason === "full") {
        toast("Your pup is stuffed! 🐾");
      } else if (result.reason === "bones") {
        toast(`Feeding costs ${PUP_FEED_COST} bones`);
      } else if (result.reason === "offline") {
        toast("Couldn't reach the food bowl — try again in a moment.");
      }
    } finally {
      setBusy(false);
    }
  }

  const release = () => setPressed(false);

  return (
    <div className={className ?? "relative"}>
      <button
        type="button"
        className="feed-key"
        data-pressed={pressed ? "true" : undefined}
        data-dim={dim ? "true" : undefined}
        aria-label={
          full
            ? "Pup is full"
            : short
              ? `Feed pup — needs ${PUP_FEED_COST} bones, you have ${bones}`
              : `Feed pup for ${PUP_FEED_COST} bones`
        }
        aria-busy={busy || undefined}
        onPointerDown={() => setPressed(true)}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        onClick={() => void handleClick()}
      >
        <span className="feed-key__socket" aria-hidden />
        <span className="feed-key__base" aria-hidden />
        <span className="feed-key__face" aria-hidden>
          <span className="feed-key__label font-pixel text-[13.65px] leading-none">
            {full ? "FULL" : "FEED"}
          </span>
          {!full && (
            <span
              className={`flex items-center gap-0.5 font-pixel text-[7.7px] leading-none ${
                short ? "text-[#c0392b]" : ""
              }`}
            >
              {PUP_FEED_COST}
              <BoneIcon size={12} />
            </span>
          )}
        </span>
      </button>
    </div>
  );
}
