"use client";

type Props = {
  /** Count of each digit (1-9) already correctly placed. */
  counts: Record<number, number>;
  disabled?: boolean;
  onInput: (digit: number) => void;
};

export function NumberPad({ counts, disabled, onInput }: Props) {
  return (
    <div className="grid grid-cols-9 gap-1.5" data-number-pad>
      {Array.from({ length: 9 }, (_, i) => i + 1).map((n) => {
        const done = counts[n] >= 9;
        return (
          <button
            key={n}
            type="button"
            disabled={disabled || done}
            onClick={() => onInput(n)}
            className="px-panel px-press font-pixel flex aspect-[3/4] items-center justify-center bg-white text-[var(--primary)] disabled:opacity-30"
            style={{ fontSize: "min(5.6vw, 1.35rem)" }}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}
