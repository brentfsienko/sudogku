/**
 * Board shapes. A puzzle string's length says its size (16 / 36 / 81), so
 * saved games, rooms and records from before sizes existed read as 9×9
 * without any migration.
 */

export type BoardSize = 4 | 6 | 9;

export const BOARD_SIZES: BoardSize[] = [4, 6, 9];

export const BOARD_SIZE_LABELS: Record<BoardSize, string> = {
  4: "4×4",
  6: "6×6",
  9: "9×9",
};

export type Geometry = {
  /** Digits / rows / columns (4, 6 or 9). */
  n: BoardSize;
  /** Rows in one box (2, 2, 3). */
  boxRows: number;
  /** Columns in one box (2, 3, 3). */
  boxCols: number;
  /** n * n. */
  cells: number;
  /** Indices sharing a row, column or box with each cell (cell excluded). */
  peers: number[][];
};

const BOX: Record<BoardSize, [number, number]> = {
  4: [2, 2],
  6: [2, 3],
  9: [3, 3],
};

function buildGeometry(n: BoardSize): Geometry {
  const [boxRows, boxCols] = BOX[n];
  const cells = n * n;
  const peers: number[][] = [];
  for (let index = 0; index < cells; index++) {
    const row = Math.floor(index / n);
    const col = index % n;
    const br = Math.floor(row / boxRows) * boxRows;
    const bc = Math.floor(col / boxCols) * boxCols;
    const set = new Set<number>();
    for (let c = 0; c < n; c++) set.add(row * n + c);
    for (let r = 0; r < n; r++) set.add(r * n + col);
    for (let r = 0; r < boxRows; r++) {
      for (let c = 0; c < boxCols; c++) set.add((br + r) * n + (bc + c));
    }
    set.delete(index);
    peers.push([...set]);
  }
  return { n, boxRows, boxCols, cells, peers };
}

const GEOMETRIES: Record<BoardSize, Geometry> = {
  4: buildGeometry(4),
  6: buildGeometry(6),
  9: buildGeometry(9),
};

export function geometry(size: BoardSize): Geometry {
  return GEOMETRIES[size];
}

/** Board size from the number of cells (16 / 36 / 81). Anything else is 9×9. */
export function sizeFromCells(cells: number): BoardSize {
  if (cells === 16) return 4;
  if (cells === 36) return 6;
  return 9;
}

/** Board size of a puzzle or solution string. */
export function sizeOfPuzzle(puzzle: string): BoardSize {
  return sizeFromCells(puzzle.length);
}

/** Geometry of a puzzle or solution string. */
export function geometryFor(puzzle: string): Geometry {
  return GEOMETRIES[sizeOfPuzzle(puzzle)];
}

export function isBoardSize(value: unknown): value is BoardSize {
  return value === 4 || value === 6 || value === 9;
}

/** Parse a `?s=` style value; anything unknown is 9×9. */
export function parseBoardSize(value: string | number | null | undefined): BoardSize {
  const n = Number(value);
  return isBoardSize(n) ? n : 9;
}
