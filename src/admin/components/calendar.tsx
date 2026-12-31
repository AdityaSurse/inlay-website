import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  dateKeyToIstDisplay,
  findOverlappingEventIds,
  getIstDateKey,
  getMonthGridMondayFirst,
} from "../lib/format";
import type { MeetingEvent } from "../lib/ui-types";
import { EventCard } from "./event-card";
import { KitEmptyPanel, KitErrorPanel, KitLoadingBlock } from "./state-panels";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export interface AdminCalendarProps {
  events: readonly MeetingEvent[];
  todayKey?: string;
  initialSelectedDateKey?: string;
  loading?: boolean;
  error?: string | null;
  onAddMeeting?: (dateKey: string) => void;
  onOpenMeeting?: (event: MeetingEvent) => void;
  onRetry?: () => void;
}

export function AdminCalendar({
  events,
  todayKey,
  initialSelectedDateKey,
  loading = false,
  error = null,
  onAddMeeting,
  onOpenMeeting,
  onRetry,
}: AdminCalendarProps) {
  const effectiveToday = todayKey ?? getIstDateKey(new Date());
  const defaultSelected = initialSelectedDateKey ?? effectiveToday;
  const [initY, initM] = defaultSelected.split("-").map(Number);

  const [viewYear, setViewYear] = useState(initY || 2026);
  const [viewMonth, setViewMonth] = useState((initM || 12) - 1);
  const [selectedDateKey, setSelectedDateKey] = useState(defaultSelected);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, MeetingEvent[]>();
    for (const event of events) {
      const key = getIstDateKey(event.startAt);
      const list = map.get(key) ?? [];
      list.push(event);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
    }
    return map;
  }, [events]);

  const overlapIds = useMemo(() => findOverlappingEventIds(events), [events]);

  const cells = useMemo(
    () => getMonthGridMondayFirst(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const selectedMeetings = eventsByDay.get(selectedDateKey) ?? [];

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  if (loading) {
    return (
      <div className="admin-panel p-5">
        <KitLoadingBlock label="Loading calendar" rows={5} />
      </div>
    );
  }

  if (error) {
    return <KitErrorPanel message={error} onRetry={onRetry} />;
  }

  return (
    <section
      aria-label="Meetings calendar"
      className="admin-panel grid grid-cols-1 overflow-hidden lg:grid-cols-[minmax(300px,380px)_1fr]"
    >
      {/* Left: Month grid */}
      <div className="border-b border-border p-4 sm:p-5 lg:border-b-0 lg:border-r">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold tracking-tight">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="flex h-11 w-11 cursor-pointer items-center justify-center border border-border hover:border-foreground hover:bg-muted"
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="flex h-11 w-11 cursor-pointer items-center justify-center border border-border hover:border-foreground hover:bg-muted"
            >
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Weekdays Mon–Sun */}
        <div className="mb-2 grid grid-cols-7 text-center text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
          {WEEKDAYS.map((wd) => (
            <div key={wd} className="py-1">
              {wd}
            </div>
          ))}
        </div>

        {/* Day grid */}
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell) => {
            const isSelected = cell.dateKey === selectedDateKey;
            const isToday = cell.dateKey === effectiveToday;
            const isPast = cell.dateKey < effectiveToday;
            const hasMeetings = (eventsByDay.get(cell.dateKey)?.length ?? 0) > 0;

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => setSelectedDateKey(cell.dateKey)}
                aria-pressed={isSelected}
                aria-label={`${dateKeyToIstDisplay(cell.dateKey)}${isToday ? ", today" : ""}${hasMeetings ? ", has meetings" : ""}`}
                className={cn(
                  "relative flex h-11 cursor-pointer items-center justify-center border text-sm tabular-nums transition-colors",
                  isSelected
                    ? "border-foreground bg-foreground font-extrabold text-background"
                    : isToday
                      ? "border-foreground bg-background font-extrabold text-foreground"
                      : "border-transparent bg-background hover:border-foreground",
                  !isSelected && !cell.inCurrentMonth && "text-muted-foreground/50",
                  !isSelected && cell.inCurrentMonth && isPast && "text-muted-foreground",
                  !isSelected && cell.inCurrentMonth && !isPast && "font-semibold text-foreground",
                )}
              >
                <span>{cell.day}</span>
                {hasMeetings ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full",
                      isSelected ? "bg-background" : "bg-foreground",
                    )}
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Chosen day's meetings */}
      <div className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">
              Selected day (IST)
            </p>
            <h3 className="break-words text-xl font-extrabold tracking-tight">
              {dateKeyToIstDisplay(selectedDateKey)}
            </h3>
          </div>
          {selectedMeetings.length > 0 ? (
            <button
              type="button"
              onClick={() => onAddMeeting?.(selectedDateKey)}
              className="btn btn-line admin-btn-compact inline-flex items-center gap-1.5"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              <span>Add meeting</span>
            </button>
          ) : null}
        </div>

        {selectedMeetings.length === 0 ? (
          <KitEmptyPanel
            title="No meetings scheduled"
            description="Nothing is booked on this day yet."
            actionLabel="Add meeting"
            onAction={() => onAddMeeting?.(selectedDateKey)}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {selectedMeetings.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                overlapping={overlapIds.has(event.id)}
                onOpen={onOpenMeeting}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
