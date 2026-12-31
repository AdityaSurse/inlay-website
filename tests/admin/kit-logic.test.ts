import { describe, expect, it } from "vitest";
import {
  buildIcsContent,
  computeChangePercent,
  computeChartTotals,
  dateKeyToIstDisplay,
  filterRows,
  findOverlappingEventIds,
  formatCompactInr,
  formatDuration,
  formatInr,
  formatIstDate,
  formatIstTime,
  getIstDateKey,
  getMonthGridMondayFirst,
  paginateRows,
  sortRows,
} from "../../src/admin/lib/format.js";

describe("admin formatting & money helpers", () => {
  it("formats Indian rupees with Indian commas", () => {
    expect(formatInr(0)).toBe("₹0");
    expect(formatInr(120000)).toBe("₹1,20,000");
    expect(formatInr(14850000)).toBe("₹1,48,50,000");
    expect(formatInr(-7250)).toBe("-₹7,250");
  });

  it("formats compact rupees for chart axis labels", () => {
    expect(formatCompactInr(0)).toBe("₹0");
    expect(formatCompactInr(20000)).toBe("₹20k");
    expect(formatCompactInr(12500)).toBe("₹12.5k");
    expect(formatCompactInr(100000)).toBe("₹1L");
    expect(formatCompactInr(150000)).toBe("₹1.5L");
  });
});

describe("date handling around midnight in Asia/Kolkata", () => {
  it("flips to the next calendar day at 18:30:00Z (00:00 IST)", () => {
    const beforeMidnightIst = "2026-12-30T18:29:59Z"; // 30 Dec 2026, 11:59 pm IST
    const atMidnightIst = "2026-12-30T18:30:00Z"; // 31 Dec 2026, 12:00 am IST

    expect(getIstDateKey(beforeMidnightIst)).toBe("2026-12-30");
    expect(formatIstDate(beforeMidnightIst)).toBe("30 Dec 2026");
    expect(formatIstTime(beforeMidnightIst)).toBe("11:59 pm");

    expect(getIstDateKey(atMidnightIst)).toBe("2026-12-31");
    expect(formatIstDate(atMidnightIst)).toBe("31 Dec 2026");
    expect(formatIstTime(atMidnightIst)).toBe("12:00 am");
  });

  it("handles year rollover at midnight IST (31 Dec -> 1 Jan)", () => {
    const newYearIst = "2026-12-31T18:45:00Z"; // 1 Jan 2027, 12:15 am IST
    expect(getIstDateKey(newYearIst)).toBe("2027-01-01");
    expect(formatIstDate(newYearIst)).toBe("1 Jan 2027");
    expect(formatIstTime(newYearIst)).toBe("12:15 am");
    expect(dateKeyToIstDisplay("2026-12-31")).toBe("Thursday, 31 Dec 2026");
  });

  it("builds a Monday-first calendar grid filling complete weeks", () => {
    // Dec 2026 starts on Tuesday (offset 1 from Monday) and has 31 days -> 35 cells
    const cells = getMonthGridMondayFirst(2026, 11);
    expect(cells.length % 7).toBe(0);
    expect(cells[0]).toEqual({
      dateKey: "2026-11-30",
      day: 30,
      inCurrentMonth: false,
    });
    expect(cells[1]).toEqual({
      dateKey: "2026-12-01",
      day: 1,
      inCurrentMonth: true,
    });
    const lastInMonth = cells.filter((c) => c.inCurrentMonth).at(-1);
    expect(lastInMonth?.dateKey).toBe("2026-12-31");
  });

  it("formats meeting duration cleanly", () => {
    expect(formatDuration("2026-12-31T04:30:00Z", "2026-12-31T05:15:00Z")).toBe("45 min");
    expect(formatDuration("2026-12-31T04:30:00Z", "2026-12-31T05:30:00Z")).toBe("1 hr");
    expect(formatDuration("2026-12-31T04:30:00Z", "2026-12-31T06:00:00Z")).toBe("1 hr 30 min");
  });
});

describe("table filtering, sorting, and pagination", () => {
  const sample = [
    { id: "1", name: "Meera", amount: 50000, rank: 2 as number | null },
    { id: "2", name: "Aarav", amount: 120000, rank: null as number | null },
    { id: "3", name: "Rohan", amount: 25000, rank: 1 as number | null },
  ];

  it("filters case-insensitively across search text", () => {
    const filtered = filterRows(sample, "MEE", (r) => `${r.name} ${r.amount}`);
    expect(filtered.map((r) => r.id)).toEqual(["1"]);
    expect(filterRows(sample, "   ", (r) => r.name)).toHaveLength(3);
  });

  it("sorts strings and numbers asc/desc and keeps nulls last", () => {
    expect(
      sortRows(sample, { key: "name", direction: "asc" }, (r, k) => r[k]).map((r) => r.name),
    ).toEqual(["Aarav", "Meera", "Rohan"]);
    expect(
      sortRows(sample, { key: "amount", direction: "desc" }, (r, k) => r[k]).map((r) => r.amount),
    ).toEqual([120000, 50000, 25000]);
    expect(
      sortRows(sample, { key: "rank", direction: "asc" }, (r, k) => r[k]).map((r) => r.id),
    ).toEqual(["3", "1", "2"]);
  });

  it("paginates rows, clamps out-of-range pages, and formats footer summary", () => {
    const items = Array.from({ length: 24 }, (_, i) => i + 1);

    const p1 = paginateRows(items, 1, 10);
    expect(p1.summary).toBe("Showing 1 to 10 of 24");
    expect(p1.totalPages).toBe(3);
    expect(p1.items).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    const p3 = paginateRows(items, 99, 10);
    expect(p3.page).toBe(3);
    expect(p3.summary).toBe("Showing 21 to 24 of 24");

    const empty = paginateRows([], 1, 10);
    expect(empty.summary).toBe("Showing 0 of 0");
    expect(empty.totalPages).toBe(1);
    expect(empty.items).toEqual([]);
  });
});

describe("overview chart totals", () => {
  const months = [
    { month: "Jan", income: 50000, expenses: 20000 },
    { month: "Feb", income: 70000, expenses: 30000 },
  ];

  it("sums income, expenses, net, and computes YoY change when prior data exists", () => {
    const totals = computeChartTotals(months, 100000);
    expect(totals.incomeTotal).toBe(120000);
    expect(totals.expensesTotal).toBe(50000);
    expect(totals.netTotal).toBe(70000);
    expect(totals.maxValue).toBe(70000);
    expect(totals.changePercent).toBe(20);
  });

  it("returns null changePercent when earlier data is missing or zero", () => {
    expect(computeChangePercent(120000, null)).toBeNull();
    expect(computeChangePercent(120000, undefined)).toBeNull();
    expect(computeChangePercent(120000, 0)).toBeNull();
    expect(computeChartTotals(months, 0).changePercent).toBeNull();
  });
});

describe("overlapping meetings & .ics export", () => {
  it("flags overlapping and nested meetings, but not back-to-back meetings", () => {
    const overlaps = findOverlappingEventIds([
      { id: "a", startAt: "2026-12-31T04:30:00Z", endAt: "2026-12-31T05:15:00Z" },
      { id: "b", startAt: "2026-12-31T05:00:00Z", endAt: "2026-12-31T06:00:00Z" },
      { id: "c", startAt: "2026-12-31T06:00:00Z", endAt: "2026-12-31T07:00:00Z" }, // touches b end
    ]);
    expect([...overlaps].sort()).toEqual(["a", "b"]);
  });

  it("escapes special characters and formats UTC stamps in .ics output", () => {
    const ics = buildIcsContent({
      id: "m1",
      title: "Kickoff, Phase 1; Scope",
      startAt: "2026-12-31T04:30:00Z",
      endAt: "2026-12-31T05:15:00Z",
      location: "Studio, Pune",
      description: "Line 1\nLine 2",
    });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTART:20261231T043000Z");
    expect(ics).toContain("DTEND:20261231T051500Z");
    expect(ics).toContain("SUMMARY:Kickoff\\, Phase 1\\; Scope");
    expect(ics).toContain("LOCATION:Studio\\, Pune");
    expect(ics).toContain("DESCRIPTION:Line 1\\nLine 2");
    expect(ics).toContain("END:VCALENDAR");
  });
});
