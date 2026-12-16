"use client";

type Props = {
  /** Board size: one key per digit 1..size. */
  size: number;
  /** Count of each digit (1-size) already correctly placed. */
  counts: Record<number, number>;
  disabled?: boolean;
  onInput: (digit: number) => void;
};

export function NumberPad({ size, counts, disabled, onInput }: Props) {
  // Keep keys the 9×9 width on small boards (centered), so they don't balloon.
  const keyWidth = `calc((100% - ${8 * 0.375}rem) / 9)`;
  return (
    <div className="flex justify-center gap-1.5" data-number-pad>
      {Array.from({ length: size }, (_, i) => i + 1).map((n) => {
        const done = (counts[n] ?? 0) >= size;
        return (
          <button
            key={n}
            type="button"
            disabled={disabled || done}
            onClick={() => onInput(n)}
            className="px-panel px-press font-pixel flex aspect-[3/4] items-center justify-center bg-white text-[var(--primary)] disabled:opacity-30"
            style={{
              width: size === 9 ? keyWidth : `calc(${keyWidth} * 1.25)`,
              fontSize: "min(5.6vw, 1.35rem)",
            }}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}
