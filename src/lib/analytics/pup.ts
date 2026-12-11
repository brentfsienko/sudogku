"use client";

import { pageview } from "@vercel/analytics";
import { pupDayKey } from "@/lib/pup/hunger";

/**
 * Pup-feeding traction as virtual page views, like the daily funnel
 * (Vercel Analytics counts page views on Hobby; custom events need Pro).
 * The player doesn't navigate. In Vercel Analytics → Pages:
 *
 *   /pup/fed          every successful feed (page views = feeds,
 *                     visitors = distinct feeders)
 *   /pup/fed-to-full  feeds that topped the meter up to Full
 *   /pup/no-bones     tapped FEED without 5 bones (once per browser per day)
 *
 * Signed-in feeds are also in Supabase: bone_ledger rows with kind 'feed'
 * (see supabase/pup_feed_traction.sql).
 */
export function trackPupFed(reachedFull: boolean): void {
  send("/pup/fed");
  if (reachedFull) send("/pup/fed-to-full");
}

export function trackPupNoBones(): void {
  try {
    const key = `sudogku:pup-pageview:no-bones:${pupDayKey(Date.now())}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
  } catch {
    // Storage unavailable (private mode): still count it.
  }
  send("/pup/no-bones");
}

function send(path: string): void {
  try {
    pageview({ route: path, path });
  } catch {
    // Analytics must never break feeding.
  }
}
