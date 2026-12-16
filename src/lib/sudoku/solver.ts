import type { Grid } from "./types";
import { geometry, sizeFromCells, type Geometry } from "./geometry";

function geometryOfGrid(grid: Grid): Geometry {
  return geometry(sizeFromCells(grid.length));
}

export function isValidPlacement(
  grid: Grid,
  index: number,
  value: number,
): boolean {
  for (const peer of geometryOfGrid(grid).peers[index]) {
    if (grid[peer] === value) return false;
  }
  return true;
}

/** Finds the empty cell with the fewest candidates (MRV heuristic). */
function findBestCell(
  grid: Grid,
  geo: Geometry,
): { index: number; candidates: number[] } | null {
  let best: { index: number; candidates: number[] } | null = null;
  for (let i = 0; i < geo.cells; i++) {
    if (grid[i] !== 0) continue;
    const used = new Set<number>();
    for (const peer of geo.peers[i]) {
      if (grid[peer] !== 0) used.add(grid[peer]);
    }
    const candidates: number[] = [];
    for (let v = 1; v <= geo.n; v++) if (!used.has(v)) candidates.push(v);
    if (candidates.length === 0) return { index: i, candidates };
    if (!best || candidates.length < best.candidates.length) {
      best = { index: i, candidates };
      if (candidates.length === 1) break;
    }
  }
  return best;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function fill(grid: Grid, geo: Geometry, rng: () => number): boolean {
  const cell = findBestCell(grid, geo);
  if (!cell) return true; // solved
  if (cell.candidates.length === 0) return false; // dead end

  for (const value of shuffle(cell.candidates, rng)) {
    grid[cell.index] = value;
    if (fill(grid, geo, rng)) return true;
    grid[cell.index] = 0;
  }
  return false;
}

/**
 * Fills the grid in place with a valid random complete solution. The grid's
 * length (16 / 36 / 81) picks the board size.
 */
export function fillSolution(grid: Grid, rng: () => number): boolean {
  return fill(grid, geometryOfGrid(grid), rng);
}

function count(grid: Grid, geo: Geometry, limit: number): number {
  const cell = findBestCell(grid, geo);
  if (!cell) return 1;
  if (cell.candidates.length === 0) return 0;

  let total = 0;
  for (const value of cell.candidates) {
    grid[cell.index] = value;
    total += count(grid, geo, limit - total);
    grid[cell.index] = 0;
    if (total >= limit) break;
  }
  return total;
}

/**
 * Counts solutions up to `limit`. Used to verify puzzle uniqueness.
 * Returns as soon as the count reaches `limit`.
 */
export function countSolutions(grid: Grid, limit = 2): number {
  return count(grid, geometryOfGrid(grid), limit);
}

/** Solves a puzzle (returns the first solution found) or null. */
export function solve(grid: Grid): Grid | null {
  const work = [...grid];
  return fillSolution(work, Math.random) ? work : null;
}
