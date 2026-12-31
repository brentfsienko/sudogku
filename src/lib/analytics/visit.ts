"use client";

import { pageview } from "@vercel/analytics";
import { pupDayKey } from "@/lib/pup/hunger";

const FIRST_KEY = "sudogku-first-visit-day";
const LAST_KEY = "sudogku-last-visit-day";
/** First-visit value for players who were here before this was tracked. */
const EARLIER = "earlier";

/**
 * New vs. returning players, as virtual page views. Vercel forgets who a
 * visitor is every day, so the browser remembers its own first day and reports
 * once per local day. In Vercel Analytics → Pages:
 *
 *   /visit/new                     first day on this browser
 *   /visit/returning/day-1         back the day after the first visit
 *   /visit/returning/day-2-to-6    …and so on, by days since the first visit
 *   /visit/returning/day-7-to-29
 *   /visit/returning/day-30-plus
 *   /visit/returning/earlier       here before this tracking existed
 *
 * Next-day retention = day-1 views ÷ the previous day's /visit/new views.
 */
export function trackVisit(): void {
  try {
    const today = pupDayKey(Date.now());
    if (localStorage.getItem(LAST_KEY) === today) return;

    let first = localStorage.getItem(FIRST_KEY);
    const isNew = !first && !playedBefore();
    if (!first) {
      first = isNew ? today : EARLIER;
      localStorage.setItem(FIRST_KEY, first);
    }
    localStorage.setItem(LAST_KEY, today);

    const path = isNew ? "/visit/new" : `/visit/returning/${bucket(first, today)}`;
    pageview({ route: isNew ? path : "/visit/returning", path });
  } catch {
    // No storage (private mode): can't tell new from returning, so skip it.
  }
}

function bucket(first: string, today: string): string {
  if (first === EARLIER) return EARLIER;
  const days = Math.round((Date.parse(today) - Date.parse(first)) / 86_400_000);
  if (days <= 1) return "day-1";
  if (days < 7) return "day-2-to-6";
  if (days < 30) return "day-7-to-29";
  return "day-30-plus";
}

/** Signed in here, or finished a game as a guest. */
function playedBefore(): boolean {
  if (localStorage.getItem("sudogku-storage-owner")) return true;
  const raw = localStorage.getItem("floof-sudoku-data");
  if (!raw) return false;
  const data = JSON.parse(raw) as { solo?: { played?: number } };
  return (data.solo?.played ?? 0) > 0;
}
