"use client";

import { useEffect } from "react";
import { trackVisit } from "@/lib/analytics/visit";
import { onAppResume } from "@/lib/hooks/onAppResume";

/** Reports one new-or-returning visit per day, including when the app is reopened. */
export function VisitTracker() {
  useEffect(() => {
    trackVisit();
    return onAppResume(trackVisit);
  }, []);
  return null;
}
