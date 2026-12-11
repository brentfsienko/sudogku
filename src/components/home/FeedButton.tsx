"use client";

import { useState } from "react";
import { toast } from "sonner";
import { BoneIcon } from "@/components/BoneIcon";
import { PUP_FEED_COST } from "@/lib/pup/hunger";
import type { FeedPupResult } from "@/lib/stats/useUserData";

type Props = {
  bones: number;
  full: boolean;
  onFeed: () => Promise<FeedPupResult>;
  /** Called after a successful feed (pup reaction, etc.). */
  onFed?: () => void;
  /** Must position the wrapper (relative / absolute); defaults to relative. */
  className?: string;
};

/** Big round yellow FEED key: spends bones to move the hunger needle. */
export function FeedButton({ bones, full, onFeed, onFed, className }: Props) {
  const [pressed, setPressed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pops, setPops] = useState(0);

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
      toast(`Feeding costs ${PUP_FEED_COST} bones`, {
        description: `You have ${bones}. Win a puzzle to dig up more!`,
      });
      return;
    }
    setBusy(true);
    setPops((n) => n + 1);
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
        <span className="feed-key__base" aria-hidden />
        <span className="feed-key__face" aria-hidden>
          <span className="font-pixel text-[13px] leading-none">
            {full ? "FULL" : "FEED"}
          </span>
          {!full && (
            <span
              className={`flex items-center gap-0.5 font-pixel text-[7px] leading-none ${
                short ? "text-[#c0392b]" : ""
              }`}
            >
              {PUP_FEED_COST}
              <BoneIcon size={11} />
            </span>
          )}
        </span>
      </button>

      {/* A bone hops out of the key on every press */}
      {pops > 0 && (
        <span
          key={pops}
          className="animate-bone-pop pointer-events-none absolute left-1/2 top-1 -ml-[9px]"
          aria-hidden
        >
          <BoneIcon size={18} />
        </span>
      )}
    </div>
  );
}
