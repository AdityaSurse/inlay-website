export const IST_TIME_ZONE = "Asia/Kolkata";

/** Returns `YYYY-MM-DD` strictly in Asia/Kolkata (+05:30). */
export function getIstDateKey(value: Date | number | string): string {
  const date = value instanceof Date ? value : new Date(value);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

export function getIstTodayKey(nowMs: number): string {
  return getIstDateKey(nowMs);
}

/** Shifts a `YYYY-MM-DD` key by whole calendar days safely using UTC noon math. */
export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + deltaDays, 12));
  const year = String(dt.getUTCFullYear()).padStart(4, "0");
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Monday–Sunday week range containing `nowMs`, in Asia/Kolkata. */
export function getIstWeekRange(nowMs: number): {
  startKey: string;
  endKey: string;
} {
  const todayKey = getIstTodayKey(nowMs);
  const [y, m, d] = todayKey.split("-").map(Number);
  const utcDay = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
  const offsetFromMonday = (utcDay + 6) % 7;
  const startKey = addDaysToDateKey(todayKey, -offsetFromMonday);
  const endKey = addDaysToDateKey(startKey, 6);
  return { startKey, endKey };
}

export function isTaskOverdue(
  dueDate: string | null,
  status: string,
  todayKey: string,
): boolean {
  return dueDate !== null && status !== "done" && dueDate < todayKey;
}

export function isPaymentOverdue(
  dueDate: string | null,
  status: string,
  todayKey: string,
): boolean {
  return dueDate !== null && status === "pending" && dueDate < todayKey;
}

export function getIstCurrentMonthRange(nowMs: number): {
  year: number;
  month: number;
  startKey: string;
  endKey: string;
} {
  const todayKey = getIstTodayKey(nowMs);
  const [y, m] = todayKey.split("-").map(Number);
  const year = y ?? 2026;
  const month = m ?? 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return {
    year,
    month,
    startKey: `${year}-${mm}-01`,
    endKey: `${year}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}
