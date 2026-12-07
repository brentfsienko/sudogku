"use client";

import { useEffect, useState } from "react";
import { isEditableFocused } from "@/lib/layout/standalone";

export type KeyboardLayout = {
  /** Top of the visible area, in layout-viewport (position: fixed) pixels. */
  visibleTop: number;
  /** Height of the visible area (above the software keyboard). */
  visibleHeight: number;
  /** True while a field is focused and the keyboard is taking up space. */
  keyboardOpen: boolean;
};

const KEYBOARD_MIN_PX = 120;

function read(): KeyboardLayout {
  const vv = window.visualViewport;
  const layoutHeight = document.documentElement.clientHeight;
  const visibleHeight = vv?.height ?? window.innerHeight;
  const visibleTop = vv?.offsetTop ?? 0;
  return {
    visibleTop: Math.round(visibleTop),
    visibleHeight: Math.round(visibleHeight),
    keyboardOpen:
      isEditableFocused() && layoutHeight - visibleHeight > KEYBOARD_MIN_PX,
  };
}

/**
 * Tracks the visible part of the screen so overlays can sit exactly on it,
 * above the software keyboard.
 *
 * Don't derive the keyboard from `innerHeight - visualViewport.height`: iOS
 * Safari shrinks `innerHeight` with the keyboard, so that difference is ~0
 * and the sheet stays parked behind the keys. Positioning against
 * `visualViewport.offsetTop/height` works on iOS and Android alike.
 */
export function useKeyboardInset(): KeyboardLayout {
  const [layout, setLayout] = useState<KeyboardLayout>(() =>
    typeof window !== "undefined"
      ? read()
      : { visibleTop: 0, visibleHeight: 360, keyboardOpen: false },
  );

  useEffect(() => {
    const vv = window.visualViewport;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const next = read();
        setLayout((prev) =>
          prev.visibleTop === next.visibleTop &&
          prev.visibleHeight === next.visibleHeight &&
          prev.keyboardOpen === next.keyboardOpen
            ? prev
            : next,
        );
      });
    };
    // iOS animates the keyboard in after focus; re-measure a few times so we
    // land on the final size even if a resize event is missed.
    const settle = () => {
      update();
      window.setTimeout(update, 120);
      window.setTimeout(update, 350);
    };

    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    window.addEventListener("focusin", settle);
    window.addEventListener("focusout", settle);
    return () => {
      cancelAnimationFrame(raf);
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("focusin", settle);
      window.removeEventListener("focusout", settle);
    };
  }, []);

  return layout;
}
