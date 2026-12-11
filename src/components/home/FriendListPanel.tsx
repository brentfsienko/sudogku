import type { ReactNode } from "react";

/** Section headings on the home tab (Play, Recent games, etc.) */
export const homeSectionTitleClass =
  "font-pixel text-left text-sm leading-snug tracking-tighter text-[var(--foreground)]";

type Props = {
  title: string;
  children: ReactNode;
  empty?: string;
  /** Override section heading style (defaults to FriendListPanel title) */
  titleClassName?: string;
};

export function FriendListPanel({
  title,
  children,
  empty,
  titleClassName,
}: Props) {
  return (
    <section className="flex flex-col gap-2">
      <h2
        className={
          titleClassName ??
          "font-pixel text-sm tracking-tighter text-[var(--foreground)]"
        }
      >
        {title}
      </h2>
      <div className="px-panel overflow-hidden bg-[var(--list-panel)]">
        {empty ? (
          <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">{empty}</p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

type RowProps = {
  avatar: ReactNode;
  primary: ReactNode;
  secondary?: string;
  action: ReactNode;
  divider?: boolean;
};

export function FriendListRow({
  avatar,
  primary,
  secondary,
  action,
  divider = true,
}: RowProps) {
  return (
    <div
      className={`flex items-center gap-3 px-4 py-3.5 ${
        divider ? "border-b border-white/70 last:border-b-0" : ""
      }`}
    >
      {avatar}
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-bold leading-snug text-[var(--foreground)]">
          {primary}
        </div>
        {secondary && (
          <div className="truncate text-xs text-[var(--muted)]">{secondary}</div>
        )}
      </div>
      {action}
    </div>
  );
}

export function FriendPillButton({
  children,
  onClick,
  variant = "neutral",
  compact = false,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  variant?: "neutral" | "primary";
  compact?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`shrink-0 rounded font-bold transition active:scale-95 disabled:opacity-40 disabled:active:scale-100 ${
        compact ? "px-2.5 py-0.5 text-[11px]" : "px-4 py-1.5 text-sm"
      } ${
        variant === "primary"
          ? "bg-[var(--foreground)] text-white"
          : "border border-[var(--border)] bg-white text-[var(--foreground)]"
      }`}
    >
      {children}
    </button>
  );
}
