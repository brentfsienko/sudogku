import type { Difficulty } from "@/lib/game/types";
import type { BoardSize } from "./geometry";

/** n*n array (16 / 36 / 81), 0 = empty, 1-n = filled. */
export type Grid = number[];

/** Compact n*n-char string form ("0" or ".") used over the wire. */
export type GridString = string;

export type GeneratedPuzzle = {
  difficulty: Difficulty;
  size: BoardSize;
  /** n*n-char puzzle string with "." for blanks. */
  puzzle: GridString;
  /** n*n-char fully solved string. */
  solution: GridString;
  /** Number of pre-filled clues. */
  clues: number;
};
