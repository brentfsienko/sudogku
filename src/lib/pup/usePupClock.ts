"use client";

import { useEffect, useState } from "react";
import { pupDayKey } from "@/lib/pup/hunger";

/**
 * A timestamp for reading the hunger meter that moves on at each local
 * midnight, so the needle drops a notch right then if the app is open.
 * Also catches up when the tab wakes after sleeping past midnight.
 */
export function usePupClock(): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let timer = 0;
    const catchUp = () => {
      const t = Date.now();
      // Only re-render when the local day actually changed.
      setNow((prev) => (pupDayKey(prev) === pupDayKey(t) ? prev : t));
    };
    const scheduleMidnight = () => {
      window.clearTimeout(timer);
      const d = new Date();
      // Local midnight, DST-safe: the Date constructor works in local time.
      const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
      timer = window.setTimeout(() => {
        catchUp();
        scheduleMidnight();
      }, midnight - d.getTime() + 250);
    };
    const onWake = () => {
      if (document.visibilityState === "hidden") return;
      catchUp();
      scheduleMidnight();
    };

    scheduleMidnight();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, []);

  return now;
}
