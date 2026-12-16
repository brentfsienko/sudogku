"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False while the server renders and while React hydrates that HTML, true
 * after. Gate anything that differs between server and browser (a random new
 * puzzle, a save read from localStorage) so hydration never sees two versions
 * and swaps the board under the player.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
