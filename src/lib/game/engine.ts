import type { CellEntry } from "./types";
import { stringToGrid } from "@/lib/sudoku/generator";
import {
  geometry,
  geometryFor,
  sizeOfPuzzle,
  type BoardSize,
} from "@/lib/sudoku/geometry";

export const MAX_MISTAKES = 3;
export const MAX_HINTS = 3;

/**
 * Total time penalty (seconds) accumulated after `n` mistakes in daily mode.
 * Sequence: 5, 15, 35, 75, … (5 * (2^n - 1))
 */
export function mistakePenaltySeconds(n: number): number {
  if (n <= 0) return 0;
  return 5 * (Math.pow(2, n) - 1);
}

/** Cost of the *next* mistake (the (n+1)th): 5, 10, 20, 40, … */
export function nextMistakePenaltySeconds(currentMistakes: number): number {
  return 5 * Math.pow(2, currentMistakes);
}

export type BoardCells = Record<number, CellEntry>;

/** Indices sharing a row/col/box with `index` (for highlighting). */
export function relatedCells(index: number, size: BoardSize): number[] {
  return geometry(size).peers[index] ?? [];
}

/** Remove `digit` from notes in every cell that shares a row, column, or box. */
export function stripNoteFromPeers(
  cells: BoardCells,
  index: number,
  digit: number,
  size: BoardSize,
): BoardCells {
  let next = cells;
  for (const peer of relatedCells(index, size)) {
    const peerCell = next[peer];
    if (peerCell && peerCell.notes.includes(digit)) {
      if (next === cells) next = { ...cells };
      next[peer] = {
        ...peerCell,
        notes: peerCell.notes.filter((n) => n !== digit),
      };
    }
  }
  return next;
}

export function isGiven(puzzle: string, index: number): boolean {
  const ch = puzzle[index];
  return ch !== "." && ch !== "0";
}

/** The correct digit (1-n) for a cell from the solution string. */
export function solutionDigit(solution: string, index: number): number {
  return Number(solution[index]);
}

/** The visible value of a cell, factoring in givens + user entries. */
export function valueAt(
  puzzle: string,
  cells: BoardCells,
  index: number,
): number | null {
  if (isGiven(puzzle, index)) return Number(puzzle[index]);
  return cells[index]?.value ?? null;
}

/** Count of each digit (1-n) already correctly placed on the board. */
export function digitCounts(
  puzzle: string,
  solution: string,
  cells: BoardCells,
): Record<number, number> {
  const { n, cells: total } = geometryFor(puzzle);
  const counts: Record<number, number> = {};
  for (let d = 1; d <= n; d++) counts[d] = 0;
  for (let i = 0; i < total; i++) {
    const v = valueAt(puzzle, cells, i);
    if (v && v === solutionDigit(solution, i)) counts[v]++;
  }
  return counts;
}

/** True once every cell holds its correct value. */
export function isSolved(
  puzzle: string,
  solution: string,
  cells: BoardCells,
): boolean {
  for (let i = 0; i < puzzle.length; i++) {
    if (valueAt(puzzle, cells, i) !== solutionDigit(solution, i)) return false;
  }
  return true;
}

/** Number of non-given cells left empty or wrong. */
export function remainingCells(
  puzzle: string,
  solution: string,
  cells: BoardCells,
): number {
  let remaining = 0;
  for (let i = 0; i < puzzle.length; i++) {
    if (isGiven(puzzle, i)) continue;
    if (valueAt(puzzle, cells, i) !== solutionDigit(solution, i)) remaining++;
  }
  return remaining;
}

/** Picks an empty (or wrong) non-given cell to reveal for a hint. */
export function pickHintCell(
  puzzle: string,
  solution: string,
  cells: BoardCells,
  preferred: number | null,
): number | null {
  const isWrong = (i: number) =>
    !isGiven(puzzle, i) &&
    valueAt(puzzle, cells, i) !== solutionDigit(solution, i);

  if (preferred != null && isWrong(preferred)) return preferred;
  for (let i = 0; i < puzzle.length; i++) {
    if (isWrong(i)) return i;
  }
  return null;
}

export function emptyCells(): BoardCells {
  return {};
}

/** Correctly-placed cell counts attributed to each player (excludes givens). */
export function cellContributions(
  puzzle: string,
  solution: string,
  cells: BoardCells,
): Record<string, number> & { total: number } {
  const result: Record<string, number> & { total: number } = { total: 0 };
  for (let i = 0; i < puzzle.length; i++) {
    if (isGiven(puzzle, i)) continue;
    const entry = cells[i];
    if (!entry || !entry.correct || entry.value == null) continue;
    if (entry.value !== solutionDigit(solution, i)) continue;
    result.total++;
    if (entry.owner) result[entry.owner] = (result[entry.owner] ?? 0) + 1;
  }
  return result;
}

/** Correct non-given cells the player has filled (for history / abandon). */
export function countCorrectPlaced(puzzle: string, cells: BoardCells): number {
  let n = 0;
  for (let i = 0; i < puzzle.length; i++) {
    if (isGiven(puzzle, i)) continue;
    const entry = cells[i];
    if (entry?.correct && entry.value != null) n++;
  }
  return n;
}

/** Board size (4 / 6 / 9) of a game, from its puzzle string. */
export function boardSizeOf(puzzle: string): BoardSize {
  return sizeOfPuzzle(puzzle);
}

/** Convenience: parse a puzzle string to a numeric grid. */
export function parseGrid(str: string): number[] {
  return stringToGrid(str);
}
