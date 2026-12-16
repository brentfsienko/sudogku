"use client";

import { isStandalonePwa } from "@/lib/pwa/standalone";

/**
 * Home-screen icons added before Dec 15, 2026 keep the old see-through
 * (`black-translucent`) status bar: iOS never updates it for an existing
 * icon (WebKit bug 260508). On current iPhones that leaves a dead strip,
 * as tall as the status bar, under the page. Only re-adding the icon fixes
 * it, so the app asks once.
 */
const SEEN_KEY = "sudogku-reinstall-icon-prompt-v1";

export type ViewportReading = {
  standalone: boolean;
  iphone: boolean;
  width: number;
  height: number;
  screenHeight: number;
  /** env(safe-area-inset-top) in CSS px. */
  safeTop: number;
};

/**
 * The old icon's tell: the page is drawn under the status bar (top inset)
 * yet stops short of the screen bottom by about that much. A fresh icon
 * either starts below the status bar (no top inset) or runs the full height.
 */
export function hasStatusBarGap(r: ViewportReading): boolean {
  if (!r.standalone || !r.iphone) return false;
  if (r.width >= r.height) return false;
  if (r.safeTop < 20) return false;
  return r.screenHeight - r.height >= r.safeTop - 4;
}

function safeAreaTop(): number {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top)";
  document.body.appendChild(probe);
  const top = parseFloat(getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  return top;
}

export function readViewport(): ViewportReading {
  return {
    standalone: isStandalonePwa(),
    iphone: /iPhone|iPod/.test(window.navigator.userAgent),
    width: window.innerWidth,
    height: Math.max(window.innerHeight, document.documentElement.clientHeight),
    screenHeight: window.screen.height,
    safeTop: safeAreaTop(),
  };
}

export function hasReinstallPromptBeenSeen(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

export function markReinstallPromptSeen(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // ignore quota / private mode
  }
}
