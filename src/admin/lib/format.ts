export const IST_TIME_ZONE = "Asia/Kolkata";

export function formatInr(amount: number): string {
  const negative = amount < 0;
  const formatted = Math.abs(Math.round(amount)).toLocaleString("en-IN");
  return `${negative ? "-" : ""}₹${formatted}`;
}

export function formatCompactInr(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs === 0) return "₹0";
  if (abs >= 100_000) {
    const lakhs = abs / 100_000;
    const label = lakhs % 1 === 0 ? lakhs.toFixed(0) : lakhs.toFixed(1).replace(/\.0$/, "");
    return `${sign}₹${label}L`;
  }
  if (abs >= 1_000) {
    const thousands = abs / 1_000;
    const label =
      thousands % 1 === 0 ? thousands.toFixed(0) : thousands.toFixed(1).replace(/\.0$/, "");
    return `${sign}₹${label}k`;
  }
  return `${sign}₹${Math.round(abs)}`;
}

function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

export function getIstParts(value: string | Date): {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  weekday: string;
  monthShort: string;
  hour24: number;
  minute: number;
} {
  const date = toDate(value);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "numeric",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }

  const monthNumParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIME_ZONE,
    month: "2-digit",
  }).formatToParts(date);
  const month = Number(monthNumParts.find((p) => p.type === "month")?.value ?? "1");
  const rawHour = Number(map.hour ?? "0");

  return {
    year: Number(map.year ?? "1970"),
    month,
    day: Number(map.day ?? "1"),
    weekday: map.weekday ?? "",
    monthShort: map.month ?? "Jan",
    hour24: rawHour === 24 ? 0 : rawHour,
    minute: Number(map.minute ?? "0"),
  };
}

/** Format as `31 Dec 2026` in Asia/Kolkata. */
export function formatIstDate(value: string | Date): string {
  const parts = getIstParts(value);
  return `${parts.day} ${parts.monthShort} ${parts.year}`;
}

export function formatIstMonthDay(value: string | Date): {
  month: string;
  day: string;
} {
  const parts = getIstParts(value);
  return {
    month: parts.monthShort.toUpperCase(),
    day: String(parts.day),
  };
}

export function formatIstWeekday(value: string | Date): string {
  return getIstParts(value).weekday;
}

export function formatIstTime(value: string | Date): string {
  const { hour24, minute } = getIstParts(value);
  const suffix = hour24 >= 12 ? "pm" : "am";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const paddedMin = String(minute).padStart(2, "0");
  return `${hour12}:${paddedMin} ${suffix}`;
}

/** Date key `YYYY-MM-DD` strictly in Asia/Kolkata timezone. */
export function getIstDateKey(value: string | Date): string {
  const { year, month, day } = getIstParts(value);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function dateKeyToIstDisplay(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utcAtNoon = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1, 6, 30, 0));
  return `${formatIstWeekday(utcAtNoon)}, ${formatIstDate(utcAtNoon)}`;
}

export function formatDuration(startIso: string, endIso: string): string {
  const startMs = Date.parse(startIso);
  const endMs = Date.parse(endIso);
  const diffMin = Math.max(0, Math.round((endMs - startMs) / 60_000));
  if (diffMin < 60) return `${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (mins === 0) return `${hours} hr`;
  return `${hours} hr ${mins} min`;
}

export interface CalendarGridCell {
  dateKey: string;
  day: number;
  inCurrentMonth: boolean;
}

/** Returns Monday-first cells filling complete weeks for a given year/monthIndex (0-11). */
export function getMonthGridMondayFirst(
  year: number,
  monthIndex: number,
): CalendarGridCell[] {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
  const daysInMonth = lastDay.getUTCDate();

  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstDay.getUTCDay() + 6) % 7;
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dayNum = i - startOffset + 1;
    const cellDate = new Date(Date.UTC(year, monthIndex, dayNum));
    const cellYear = cellDate.getUTCFullYear();
    const cellMonth = cellDate.getUTCMonth() + 1;
    const cellDay = cellDate.getUTCDate();
    cells.push({
      dateKey: `${String(cellYear).padStart(4, "0")}-${String(cellMonth).padStart(2, "0")}-${String(cellDay).padStart(2, "0")}`,
      day: cellDay,
      inCurrentMonth: cellDate.getUTCMonth() === monthIndex,
    });
  }
  return cells;
}

export interface TimedEvent {
  id: string;
  startAt: string;
  endAt: string;
}

/** Returns the set of event IDs that overlap with at least one other event. Back-to-back events do NOT overlap. */
export function findOverlappingEventIds(events: readonly TimedEvent[]): Set<string> {
  const overlaps = new Set<string>();
  const parsed = events
    .map((event) => ({
      id: event.id,
      start: Date.parse(event.startAt),
      end: Date.parse(event.endAt),
    }))
    .filter((item) => Number.isFinite(item.start) && Number.isFinite(item.end));

  for (let i = 0; i < parsed.length; i += 1) {
    for (let j = i + 1; j < parsed.length; j += 1) {
      const a = parsed[i];
      const b = parsed[j];
      if (a.start < b.end && b.start < a.end) {
        overlaps.add(a.id);
        overlaps.add(b.id);
      }
    }
  }
  return overlaps;
}

function escapeIcsText(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("\r\n", "\\n")
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\n")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");
}

function toIcsUtcStamp(iso: string): string {
  const date = new Date(iso);
  return date.toISOString().replaceAll(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export interface IcsEventInput {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  location: string;
  description?: string;
}

export function buildIcsContent(event: IcsEventInput): string {
  const nowStamp = toIcsUtcStamp(new Date().toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Inlay//Team Workspace//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(event.id)}@inlay.solutions`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${toIcsUtcStamp(event.startAt)}`,
    `DTEND:${toIcsUtcStamp(event.endAt)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `LOCATION:${escapeIcsText(event.location)}`,
  ];
  if (event.description) {
    lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  }
  lines.push("END:VEVENT", "END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

// --- Table sorting, filtering, and pagination helpers ---

export type SortDirection = "asc" | "desc";

export interface SortState<K extends string = string> {
  key: K;
  direction: SortDirection;
}

export function filterRows<T>(
  rows: readonly T[],
  query: string,
  getSearchText: (row: T) => string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((row) => getSearchText(row).toLowerCase().includes(q));
}

export function sortRows<T, K extends string>(
  rows: readonly T[],
  sort: SortState<K> | null,
  getSortValue: (row: T, key: K) => string | number | null | undefined,
): T[] {
  if (!sort) return [...rows];
  const factor = sort.direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const av = getSortValue(a, sort.key);
    const bv = getSortValue(b, sort.key);

    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;

    if (typeof av === "number" && typeof bv === "number") {
      return (av - bv) * factor;
    }
    return String(av).localeCompare(String(bv), "en-IN", { numeric: true }) * factor;
  });
}

export interface PaginationResult<T> {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number; // 1-based for display, 0 if empty
  endIndex: number; // 1-based inclusive for display, 0 if empty
  items: T[];
  summary: string;
}

export function paginateRows<T>(
  rows: readonly T[],
  requestedPage: number,
  pageSize: number,
): PaginationResult<T> {
  const safePageSize = Math.max(1, pageSize);
  const totalItems = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const page = Math.min(Math.max(1, requestedPage), totalPages);
  const sliceStart = (page - 1) * safePageSize;
  const items = rows.slice(sliceStart, sliceStart + safePageSize);
  const startIndex = totalItems === 0 ? 0 : sliceStart + 1;
  const endIndex = totalItems === 0 ? 0 : sliceStart + items.length;
  const summary =
    totalItems === 0
      ? "Showing 0 of 0"
      : `Showing ${startIndex} to ${endIndex} of ${totalItems}`;

  return {
    page,
    pageSize: safePageSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    items,
    summary,
  };
}

// --- Overview chart helpers ---

export interface MonthlyCashflow {
  month: string;
  income: number;
  expenses: number;
}

export interface ChartTotals {
  incomeTotal: number;
  expensesTotal: number;
  netTotal: number;
  maxValue: number;
  changePercent: number | null;
}

export function computeChangePercent(
  current: number,
  previous: number | null | undefined,
): number | null {
  if (previous == null || !Number.isFinite(previous) || previous <= 0) {
    return null;
  }
  return Math.round(((current - previous) / previous) * 100);
}

export function computeChartTotals(
  months: readonly MonthlyCashflow[],
  previousYearIncome?: number | null,
): ChartTotals {
  const incomeTotal = months.reduce((sum, item) => sum + item.income, 0);
  const expensesTotal = months.reduce((sum, item) => sum + item.expenses, 0);
  const maxValue = months.reduce(
    (max, item) => Math.max(max, item.income, item.expenses),
    0,
  );
  return {
    incomeTotal,
    expensesTotal,
    netTotal: incomeTotal - expensesTotal,
    maxValue,
    changePercent: computeChangePercent(incomeTotal, previousYearIncome),
  };
}
