import { AlertCircle, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";

export function KitLoadingBlock({
  label = "Loading…",
  rows = 3,
}: {
  label?: string;
  rows?: number;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className="flex flex-col gap-3 py-4"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="admin-skeleton h-10 w-full border border-border/50"
          style={{ width: i === rows - 1 ? "68%" : "100%" }}
        />
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function KitErrorPanel({
  title = "Could not load data",
  message = "Something went wrong while preparing this view.",
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 border border-foreground bg-muted p-5 text-foreground sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="min-w-0">
          <p className="font-bold">{title}</p>
          <p className="text-sm text-muted-foreground">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <Button
          type="button"
          onClick={onRetry}
          className="btn-line admin-btn-compact shrink-0"
        >
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function KitEmptyPanel({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 border border-dashed border-border px-5 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center border border-foreground text-foreground">
        <Inbox aria-hidden="true" className="h-5 w-5" />
      </div>
      <div className="max-w-md space-y-1">
        <p className="font-bold text-foreground">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {actionLabel ? (
        <Button
          type="button"
          onClick={onAction}
          className="admin-btn-compact mt-1"
        >
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}
