import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface RecordDrawerProps {
  open: boolean;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer?: ReactNode;
  widthClass?: string;
  children: ReactNode;
}

/** Accessible side panel on desktop, full screen on phones. */
export function RecordDrawer({
  open,
  eyebrow,
  title,
  subtitle,
  onClose,
  footer,
  widthClass = "sm:max-w-xl",
  children,
}: RecordDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastActiveRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    lastActiveRef.current = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      lastActiveRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="on-white fixed inset-0 z-[92] flex justify-end bg-black/60"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-drawer-title"
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "flex h-full w-full flex-col border-foreground bg-background text-foreground sm:border-l-2",
          widthClass,
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b-2 border-foreground px-4 py-4 sm:px-6">
          <div className="min-w-0 space-y-0.5">
            {eyebrow ? (
              <p className="text-xs font-extrabold uppercase tracking-[0.1em] text-muted-foreground">
                {eyebrow}
              </p>
            ) : null}
            <h2
              id="record-drawer-title"
              className="break-words text-xl font-extrabold tracking-tight sm:text-2xl"
            >
              {title}
            </h2>
            {subtitle ? (
              <p className="break-words text-sm text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border-2 border-foreground text-foreground hover:bg-foreground hover:text-background"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
          {children}
        </div>

        {/* Sticky footer */}
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t-2 border-foreground bg-background px-4 py-3.5 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
