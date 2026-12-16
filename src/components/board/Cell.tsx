"use client";

import { memo } from "react";
import { BoneIcon } from "@/components/BoneIcon";

export type CellView = {
  index: number;
  /** Board size: digits per row (4, 6 or 9). */
  n: number;
  /** Rows / columns in one box (2×2, 2×3 or 3×3). */
  boxRows: number;
  boxCols: number;
  value: number | null;
  given: boolean;
  notes: number[];
  /** Color for a user-entered value (owner's player color). */
  valueColor: string | null;
  selected: boolean;
  related: boolean;
  sameValue: boolean;
  /** Digit from the currently selected filled cell — matching notes are bolded. */
  highlightNote: number | null;
  error: boolean;
  /** Ring color when another player has this cell selected. */
  peerRingColor: string | null;
  hasBone?: boolean;
  bonePop?: boolean;
};

type Props = {
  cell: CellView;
  onSelect: (index: number) => void;
};

/** Value font per board size: bigger cells get bigger digits. */
const VALUE_FONT: Record<number, string> = {
  4: "min(11vw, 3.2rem)",
  6: "min(7.6vw, 2.2rem)",
  9: "min(5.2vw, 1.5rem)",
};

/** Pencil-mark font per board size. */
const NOTE_FONT: Record<number, string> = {
  4: "min(4.6vw, 1.15rem)",
  6: "min(3.4vw, 0.85rem)",
  9: "min(2.4vw, 0.6rem)",
};

function CellInner({ cell, onSelect }: Props) {
  const { n, boxRows, boxCols } = cell;
  const c = cell.index % n;
  const r = Math.floor(cell.index / n);

  const borderClasses = [
    "border-r border-b",
    (c + 1) % boxCols === 0 && c !== n - 1
      ? "border-r-2 border-r-[var(--grid-line-bold)]"
      : "",
    (r + 1) % boxRows === 0 && r !== n - 1
      ? "border-b-2 border-b-[var(--grid-line-bold)]"
      : "",
    c === 0 ? "border-l" : "",
    r === 0 ? "border-t" : "",
  ].join(" ");

  let bg = "bg-[var(--cell-bg)]";
  if (cell.error) bg = "bg-[var(--cell-error)]";
  else if (cell.selected) bg = "bg-[var(--cell-selected)]";
  else if (cell.sameValue) bg = "bg-[var(--cell-peer)]";
  else if (cell.related) bg = "bg-[var(--cell-highlight)]";

  const textColor = cell.error
    ? "var(--cell-error-text)"
    : cell.given
      ? "var(--cell-given)"
      : (cell.valueColor ?? "var(--foreground)");

  return (
    <button
      type="button"
      onClick={() => onSelect(cell.index)}
      className={`relative flex min-h-0 min-w-0 items-center justify-center border-[var(--grid-line)] ${borderClasses} ${bg} no-select transition-colors duration-75`}
      style={
        cell.peerRingColor
          ? { boxShadow: `inset 0 0 0 2px ${cell.peerRingColor}` }
          : undefined
      }
    >
      {cell.hasBone && !cell.value && cell.notes.length === 0 && (
        <span className="pointer-events-none absolute right-0.5 top-0.5 opacity-70">
          <BoneIcon size={10} />
        </span>
      )}
      {cell.bonePop && (
        <span
          className="pointer-events-none absolute inset-0 flex items-center justify-center animate-bone-pop"
          aria-hidden
        >
          <BoneIcon size={22} />
        </span>
      )}
      {cell.value ? (
        <span
          className="font-display leading-none"
          style={{
            color: textColor,
            fontWeight: cell.given ? 800 : 700,
            fontSize: VALUE_FONT[n] ?? VALUE_FONT[9],
          }}
        >
          {cell.value}
        </span>
      ) : cell.notes.length > 0 ? (
        // Notes sit in a mini box shaped like the board's boxes: 2×2, 2×3, 3×3.
        <div
          className="grid h-full w-full p-[1px] text-[var(--muted)]"
          style={{
            gridTemplateColumns: `repeat(${boxCols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${boxRows}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: n }, (_, i) => i + 1).map((d) => {
            const highlighted = cell.highlightNote === d && cell.notes.includes(d);
            return (
              <span
                key={d}
                className="flex items-center justify-center leading-none"
                style={{
                  fontSize: NOTE_FONT[n] ?? NOTE_FONT[9],
                  fontWeight: highlighted ? 800 : 400,
                  color: highlighted ? "var(--foreground)" : undefined,
                }}
              >
                {cell.notes.includes(d) ? d : ""}
              </span>
            );
          })}
        </div>
      ) : null}
    </button>
  );
}

export const Cell = memo(CellInner);
