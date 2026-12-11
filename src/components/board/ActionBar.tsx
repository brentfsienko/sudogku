"use client";

import { BulbIcon, ChatIcon, PencilIcon, UndoIcon } from "@/components/icons";

type Props = {
  notesMode: boolean;
  hintsRemaining: number;
  canUndo?: boolean;
  disabled?: boolean;
  onUndo: () => void;
  onToggleNotes: () => void;
  onHint: () => void;
  /** Multiplayer chat — shown only when provided. */
  onChat?: () => void;
  chatUnread?: boolean;
};

function ActionButton({
  label,
  badge,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  badge?: string | number;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="relative flex flex-1 flex-col items-center gap-1 text-[var(--muted)] transition active:scale-95 disabled:opacity-30"
    >
      <span
        className={`px-panel relative flex h-12 w-12 items-center justify-center ${
          active ? "bg-[var(--primary)] text-white" : "bg-white text-[var(--paw)]"
        }`}
      >
        {children}
        {badge != null && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center border-2 border-[var(--foreground)] bg-[var(--accent)] px-1 font-pixel text-[9px] text-white">
            {badge}
          </span>
        )}
      </span>
      <span className="text-xs font-semibold">{label}</span>
    </button>
  );
}

export function ActionBar({
  notesMode,
  hintsRemaining,
  canUndo = false,
  disabled,
  onUndo,
  onToggleNotes,
  onHint,
  onChat,
  chatUnread,
}: Props) {
  return (
    <div className="flex items-start justify-around gap-2">
      <ActionButton
        label="Undo"
        disabled={disabled || !canUndo}
        onClick={onUndo}
      >
        <UndoIcon width={22} height={22} />
      </ActionButton>
      <ActionButton
        label={`Notes ${notesMode ? "ON" : "OFF"}`}
        active={notesMode}
        disabled={disabled}
        onClick={onToggleNotes}
      >
        <PencilIcon width={22} height={22} />
      </ActionButton>
      <ActionButton
        label="Hint"
        badge={hintsRemaining}
        disabled={disabled || hintsRemaining <= 0}
        onClick={onHint}
      >
        <BulbIcon width={22} height={22} />
      </ActionButton>
      {onChat && (
        <ActionButton label="Chat" onClick={onChat}>
          <span className="relative">
            <ChatIcon width={22} height={22} />
            {chatUnread && (
              <span className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-red-500" />
            )}
          </span>
        </ActionButton>
      )}
    </div>
  );
}
