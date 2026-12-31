import { useEffect, useState } from "react";
import { RotateCcw, X } from "lucide-react";

export interface UndoToastItem {
  id: number;
  label: string;
  undoing?: boolean;
}

export function UndoToast({
  item,
  durationMs = 8000,
  onUndo,
  onDismiss,
}: {
  item: UndoToastItem | null;
  durationMs?: number;
  onUndo: () => void;
  onDismiss: () => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(durationMs / 1000));

  useEffect(() => {
    if (!item) return;
    const deadline = Date.now() + durationMs;
    setSecondsLeft(Math.ceil(durationMs / 1000));

    const timer = window.setTimeout(() => {
      onDismiss();
    }, durationMs);
    const interval = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(rem);
    }, 250);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [item?.id, durationMs, onDismiss]);

  if (!item) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="on-black fixed inset-x-4 bottom-4 z-[96] mx-auto flex max-w-lg items-center justify-between gap-3 border-2 border-white bg-black px-4 py-3 text-white sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-full"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-bold">{item.label}</p>
        <p className="text-xs text-muted-foreground tabular-nums">
          Undo available for {secondsLeft}s
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          disabled={item.undoing}
          onClick={onUndo}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 bg-white px-3 text-xs font-extrabold uppercase tracking-[0.06em] text-black hover:bg-muted disabled:opacity-60"
        >
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          <span>{item.undoing ? "Restoring…" : "Undo"}</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="flex h-11 w-11 cursor-pointer items-center justify-center border border-white/40 text-white hover:border-white"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
