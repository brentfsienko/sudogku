import type { Difficulty } from "@/lib/game/types";
import type { ExclusiveDogId } from "@/lib/theme/dogs";
import type { BoardSize } from "@/lib/sudoku/geometry";

export const BONE_IMAGE = "/bone.png";

/** Bones awarded for winning a 9×9 game (solo, co-op solve, or versus win). */
export const GAME_WIN_BONE_BONUS = 5;

/** Win bonus by board size: small boards solve in seconds, so they pay less. */
export const WIN_BONE_BONUS_BY_SIZE: Record<BoardSize, number> = {
  4: 1,
  6: 2,
  9: GAME_WIN_BONE_BONUS,
};

export function winBoneBonus(size: BoardSize = 9): number {
  return WIN_BONE_BONUS_BY_SIZE[size] ?? GAME_WIN_BONE_BONUS;
}

/** Bone cost to unlock each exclusive profile pup. */
export const EXCLUSIVE_BONE_COSTS: Record<ExclusiveDogId, number> = {
  royal: 50,
  hero: 100,
  party: 150,
  galaxy: 250,
};

/** How many hidden bone bonuses are placed on a 9×9 board by difficulty. */
export const BONE_CELLS_BY_DIFFICULTY: Record<Difficulty, number> = {
  easy: 2,
  medium: 3,
  hard: 5,
  expert: 7,
  master: 9,
};

/** Hidden bone cells on 4×4 and 6×6 boards. */
const SMALL_BONE_CELLS: Record<4 | 6, Partial<Record<Difficulty, number>>> = {
  4: { easy: 1, medium: 1 },
  6: { easy: 1, medium: 1, hard: 2 },
};

export function boneCellCount(difficulty: Difficulty, size: BoardSize = 9): number {
  if (size === 9) return BONE_CELLS_BY_DIFFICULTY[difficulty];
  return SMALL_BONE_CELLS[size][difficulty] ?? 1;
}
