import { CalendarPlus, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  buildIcsContent,
  formatDuration,
  formatIstDate,
  formatIstMonthDay,
  formatIstTime,
  formatIstWeekday,
} from "../lib/format";
import type { MeetingEvent } from "../lib/ui-types";
import { KitErrorPanel, KitLoadingBlock } from "./state-panels";

function downloadIcs(event: MeetingEvent): void {
  const ics = buildIcsContent(event);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${event.id}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface EventCardProps {
  event?: MeetingEvent;
  overlapping?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpen?: (event: MeetingEvent) => void;
}

export function EventCard({
  event,
  overlapping = false,
  loading = false,
  error = null,
  onRetry,
  onOpen,
}: EventCardProps) {
  if (loading) {
    return (
      <div className="admin-panel-sm p-4">
        <KitLoadingBlock label="Loading meeting" rows={2} />
      </div>
    );
  }

  if (error) {
    return <KitErrorPanel message={error} onRetry={onRetry} />;
  }

  if (!event) {
    return null;
  }

  const { month, day } = formatIstMonthDay(event.startAt);
  const weekday = formatIstWeekday(event.startAt);
  const dateLabel = formatIstDate(event.startAt);
  const startTime = formatIstTime(event.startAt);
  const endTime = formatIstTime(event.endAt);
  const duration = formatDuration(event.startAt, event.endAt);

  return (
    <article
      className={cn(
        "admin-panel-sm flex min-w-0 flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between",
        overlapping && "border-foreground",
      )}
    >
      <div className="flex min-w-0 items-start gap-4">
        {/* Date block */}
        <div
          aria-hidden="true"
          className="flex h-16 w-14 shrink-0 flex-col items-center justify-center border border-foreground bg-foreground text-background"
        >
          <span className="text-[11px] font-bold uppercase tracking-[0.08em]">
            {month}
          </span>
          <span className="text-2xl font-extrabold leading-none tabular-nums">
            {day}
          </span>
        </div>

        {/* Details */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {onOpen ? (
              <button
                type="button"
                onClick={() => onOpen(event)}
                className="cursor-pointer break-words text-left text-base font-extrabold leading-snug text-foreground hover:underline"
              >
                {event.title}
              </button>
            ) : (
              <h3 className="break-words text-base font-extrabold leading-snug text-foreground">
                {event.title}
              </h3>
            )}
            {overlapping ? (
              <span className="inline-flex items-center border-2 border-foreground bg-background px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-[0.06em] text-foreground">
                Overlap
              </span>
            ) : null}
          </div>
          <p className="break-words text-xs font-medium text-muted-foreground sm:text-sm">
            {weekday}, {dateLabel} · {startTime} – {endTime} ({duration}) · {event.location}
          </p>
          {event.attendees ? (
            <p className="break-words text-xs text-muted-foreground">
              With: {event.attendees}
            </p>
          ) : null}
        </div>
      </div>

      {/* Actions */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
        {event.meetLink && event.meetLink.startsWith("https://") ? (
          <a
            href={event.meetLink}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-solid admin-btn-compact inline-flex items-center gap-1.5"
          >
            <span>Join</span>
            <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => downloadIcs(event)}
          className="btn btn-line admin-btn-compact inline-flex items-center gap-1.5"
        >
          <CalendarPlus aria-hidden="true" className="h-4 w-4" />
          <span>Add to calendar</span>
        </button>
      </div>
    </article>
  );
}
