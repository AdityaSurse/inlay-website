import { useId, useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import {
  computeChartTotals,
  formatCompactInr,
  formatInr,
  type MonthlyCashflow,
} from "../lib/format";
import { KitEmptyPanel, KitErrorPanel, KitLoadingBlock } from "./state-panels";

function niceCeiling(value: number): number {
  if (value <= 0) return 20_000;
  const step = value > 500_000 ? 100_000 : value > 100_000 ? 50_000 : 20_000;
  return Math.ceil(value / step) * step;
}

export interface OverviewChartProps {
  title: string;
  subtitle?: string;
  months: readonly MonthlyCashflow[];
  previousYearIncome?: number | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function OverviewChart({
  title,
  subtitle = "Monthly income and expenses (side by side).",
  months,
  previousYearIncome = null,
  loading = false,
  error = null,
  onRetry,
}: OverviewChartProps) {
  const patternId = useId().replaceAll(":", "");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const totals = useMemo(
    () => computeChartTotals(months, previousYearIncome),
    [months, previousYearIncome],
  );

  const yMax = niceCeiling(totals.maxValue);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));

  const svgWidth = 760;
  const svgHeight = 250;
  const padLeft = 64;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 34;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const groupW = months.length > 0 ? plotW / months.length : plotW;
  const barW = Math.max(6, Math.min(18, groupW * 0.3));
  const barGap = 3;

  const activeMonth = activeIndex !== null ? months[activeIndex] ?? null : null;

  return (
    <section className="admin-panel p-4 sm:p-6" aria-label={title}>
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h2 className="break-words text-xl font-extrabold tracking-tight">
            {title}
          </h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
          <div className="flex flex-wrap items-baseline gap-3 pt-1">
            <p className="text-3xl font-extrabold tracking-tight tabular-nums">
              {formatInr(totals.incomeTotal)}
            </p>
            {totals.changePercent !== null ? (
              <p className="inline-flex items-center gap-1 text-xs font-bold text-foreground">
                {totals.changePercent >= 0 ? (
                  <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
                ) : (
                  <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                <span className="tabular-nums">
                  {totals.changePercent >= 0 ? "+" : ""}
                  {totals.changePercent}% vs last year
                </span>
              </p>
            ) : (
              <span className="text-xs font-semibold text-muted-foreground">
                No prior year data
              </span>
            )}
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="h-3 w-3 bg-foreground" />
            <span>Income</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className="admin-stripe-bg h-3 w-3 border border-foreground/40"
            />
            <span>Expenses</span>
          </span>
        </div>
      </div>

      {loading ? (
        <KitLoadingBlock label={`Loading ${title}`} rows={5} />
      ) : error ? (
        <div className="pt-4">
          <KitErrorPanel message={error} onRetry={onRetry} />
        </div>
      ) : months.length === 0 ? (
        <div className="pt-4">
          <KitEmptyPanel
            title="No chart data yet"
            description="Monthly income and expenses bars appear once payments are recorded."
          />
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          {/* Accessible tooltip bar (never overflows on small phones) */}
          <div
            aria-live="polite"
            className="flex min-h-11 flex-wrap items-center justify-between gap-2 border border-border bg-muted px-3 py-2 text-xs sm:text-sm"
          >
            {activeMonth ? (
              <>
                <span className="font-extrabold">{activeMonth.month}</span>
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold tabular-nums">
                  <span>Income: {formatInr(activeMonth.income)}</span>
                  <span>Expenses: {formatInr(activeMonth.expenses)}</span>
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">
                Hover, tap, or focus a month to inspect exact income and expenses.
              </span>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="block h-auto w-full"
              role="img"
              aria-label={`${title}: total income ${formatInr(totals.incomeTotal)}, total expenses ${formatInr(totals.expensesTotal)}`}
              onMouseLeave={() => setActiveIndex(null)}
            >
              <defs>
                <pattern
                  id={patternId}
                  width="6"
                  height="6"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <rect width="6" height="6" fill="#d4d4d4" />
                  <line x1="0" y1="0" x2="0" y2="6" stroke="#525252" strokeWidth="2" />
                </pattern>
              </defs>

              {/* Dashed horizontal gridlines + Y labels */}
              {ticks.map((tick) => {
                const y = padTop + plotH - (tick / yMax) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      x2={svgWidth - padRight}
                      y1={y}
                      y2={y}
                      stroke={tick === 0 ? "#000" : "#c4c4c4"}
                      strokeWidth={tick === 0 ? 1 : 1}
                      strokeDasharray={tick === 0 ? undefined : "4 4"}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="13"
                      fontWeight="600"
                      fill="#525252"
                      className="tabular-nums"
                    >
                      {formatCompactInr(tick)}
                    </text>
                  </g>
                );
              })}

              {/* Grouped side-by-side bars */}
              {months.map((item, idx) => {
                const groupX = padLeft + idx * groupW;
                const center = groupX + groupW / 2;
                const incomeH = (item.income / yMax) * plotH;
                const expensesH = (item.expenses / yMax) * plotH;
                const isActive = activeIndex === idx;

                return (
                  <g
                    key={item.month}
                    role="button"
                    tabIndex={0}
                    aria-label={`${item.month}: income ${formatInr(item.income)}, expenses ${formatInr(item.expenses)}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onFocus={() => setActiveIndex(idx)}
                    onBlur={() => setActiveIndex(null)}
                    onClick={() => setActiveIndex(idx)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActiveIndex(idx);
                      }
                    }}
                    style={{ cursor: "pointer", outline: "none" }}
                  >
                    <rect
                      x={groupX + 2}
                      y={padTop}
                      width={groupW - 4}
                      height={plotH + padBottom - 8}
                      fill={isActive ? "#ededed" : "transparent"}
                    />
                    <rect
                      x={center - barGap / 2 - barW}
                      y={padTop + plotH - incomeH}
                      width={barW}
                      height={Math.max(1, incomeH)}
                      fill="#000"
                    />
                    <rect
                      x={center + barGap / 2}
                      y={padTop + plotH - expensesH}
                      width={barW}
                      height={Math.max(1, expensesH)}
                      fill={`url(#${patternId})`}
                      stroke="#525252"
                      strokeWidth="0.75"
                    />
                    <text
                      x={center}
                      y={svgHeight - 10}
                      textAnchor="middle"
                      fontSize="13"
                      fontWeight={isActive ? "800" : "600"}
                      fill={isActive ? "#000" : "#525252"}
                    >
                      {item.month}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Screen-reader table */}
          <table className="sr-only">
            <caption>{title} monthly data</caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">Income</th>
                <th scope="col">Expenses</th>
              </tr>
            </thead>
            <tbody>
              {months.map((item) => (
                <tr key={item.month}>
                  <td>{item.month}</td>
                  <td>{formatInr(item.income)}</td>
                  <td>{formatInr(item.expenses)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
