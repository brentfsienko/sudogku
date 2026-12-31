"use client";

import { pageview } from "@vercel/analytics";

/** Where a sign-up started: the offer on the win screen, or anywhere on home. */
export type SignUpSource = "win" | "home";

/**
 * Sign-up funnel as virtual page views, like the daily funnel (Vercel
 * Analytics counts page views on Hobby; custom events need Pro). The player
 * doesn't navigate. In Vercel Analytics → Pages, with /win or /home at the end:
 *
 *   /signup/offered/win   a guest won and saw the "save your progress" offer
 *   /signup/opened/…      the sign-in / create-account dialog opened
 *   /signup/completed/…   an account was created
 */
export function trackSignUpStep(
  step: "offered" | "opened" | "completed",
  source: SignUpSource,
): void {
  try {
    pageview({ route: `/signup/${step}`, path: `/signup/${step}/${source}` });
  } catch {
    // Analytics must never break signing up.
  }
}
