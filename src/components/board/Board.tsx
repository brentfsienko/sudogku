"use client";

import { useMemo } from "react";
import type { GameSnapshot } from "@/lib/game/store";
import type { PeerCursor } from "@/lib/game/types";
import { geometryFor } from "@/lib/sudoku/geometry";
import {
  isGiven,
  relatedCells,
  solutionDigit,
  valueAt,
} from "@/lib/game/engine";
import { playerColor } from "@/lib/theme/dogs";
import { Cell, type CellView } from "./Cell";

type Props = {
  snapshot: GameSnapshot;
  selectedCell: number | null;
  peers: PeerCursor[];
  boneCells?: Set<number>;
  collectedBones?: Set<number>;
  popCell?: number | null;
  onSelect: (index: number) => void;
};

export function Board({
  snapshot,
  selectedCell,
  peers,
  boneCells,
  collectedBones,
  popCell,
  onSelect,
}: Props) {
  const { puzzle, solution, cells } = snapshot;
  const geo = geometryFor(puzzle);

  const relatedSet = useMemo(() => {
    if (selectedCell == null) return new Set<number>();
    return new Set(relatedCells(selectedCell, geo.n));
  }, [selectedCell, geo.n]);

  const selectedValue =
    selectedCell != null ? valueAt(puzzle, cells, selectedCell) : null;

  const peerByCell = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of peers) {
      if (p.selectedCell != null) {
        map.set(p.selectedCell, playerColor(p.role).hex);
      }
    }
    return map;
  }, [peers]);

  const views: CellView[] = useMemo(() => {
    return Array.from({ length: geo.cells }, (_, index) => {
      const given = isGiven(puzzle, index);
      const value = valueAt(puzzle, cells, index);
      const entry = cells[index];
      const correct =
        value != null && value === solutionDigit(solution, index);
      const error = !given && value != null && !correct;

      const hasBone =
        boneCells?.has(index) &&
        !collectedBones?.has(index) &&
        !given &&
        !entry?.correct;

      return {
        index,
        n: geo.n,
        boxRows: geo.boxRows,
        boxCols: geo.boxCols,
        value,
        given,
        notes: entry?.notes ?? [],
        valueColor: given ? null : playerColor(entry?.owner).hex,
        selected: selectedCell === index,
        related: relatedSet.has(index),
        sameValue:
          selectedValue != null &&
          value === selectedValue &&
          selectedCell !== index,
        highlightNote: selectedValue,
        error,
        peerRingColor: peerByCell.get(index) ?? null,
        hasBone,
        bonePop: popCell === index,
      } satisfies CellView;
    });
  }, [
    geo,
    puzzle,
    solution,
    cells,
    selectedCell,
    selectedValue,
    relatedSet,
    peerByCell,
    boneCells,
    collectedBones,
    popCell,
  ]);

  return (
    <div
      className="box-border flex h-full w-full flex-col bg-white p-1.5 shadow-[0_4px_0_0_rgba(43,33,25,0.3)]"
      style={{ willChange: "transform" }}
    >
      <div
        className="grid min-h-0 min-w-0 flex-1 overflow-hidden border-[3px] border-[var(--foreground)]"
        style={{
          gridTemplateColumns: `repeat(${geo.n}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${geo.n}, minmax(0, 1fr))`,
        }}
      >
        {views.map((cell) => (
          <Cell key={cell.index} cell={cell} onSelect={onSelect} />
        ))}
      </div>
    </div>
  );
}
