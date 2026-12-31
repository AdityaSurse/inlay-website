import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  FolderKanban,
  IndianRupee,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatInr } from "../lib/format";
import type { StatCardDatum, TimeRange } from "../lib/ui-types";
import { KitEmptyPanel, KitErrorPanel, KitLoadingBlock } from "./state-panels";

const STAT_ICONS: Record<StatCardDatum["icon"], LucideIcon> = {
  users: Users,
  projects: FolderKanban,
  tasks: CheckSquare,
  rupee: IndianRupee,
};

const RANGE_OPTIONS: Array<{ id: TimeRange; label: string }> = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
];

function useCountUp(target: number, disabled: boolean): number {
  const [display, setDisplay] = useState(() => (disabled ? target : 0));

  useEffect(() => {
    if (disabled) {
      setDisplay(target);
      return;
    }
    const reduce =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setDisplay(target);
      return;
    }

    let raf = 0;
    const duration = 360;
    const start = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - progress) ** 3;
      setDisplay(Math.round(target * eased));
      if (progress < 1) {
        raf = requestAnimationFrame(step);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, disabled]);

  return display;
}

function MiniSparkline({
  kind,
  series,
}: {
  kind: "line" | "bars";
  series: number[];
}) {
  if (series.length === 0) return null;
  const max = Math.max(...series, 1);
  const min = Math.min(...series, 0);
  const span = Math.max(max - min, 1);
  const width = 120;
  const height = 28;

  if (kind === "bars") {
    const gap = 3;
    const barW = (width - gap * (series.length - 1)) / series.length;
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-7 w-full overflow-visible"
        aria-hidden="true"
        preserveAspectRatio="none"
      >
        {series.map((v, idx) => {
          const normalized = Math.max(0.12, (v - min) / span);
          const barH = normalized * (height - 2);
          const isLast = idx === series.length - 1;
          return (
            <rect
              key={idx}
              x={idx * (barW + gap)}
              y={height - barH}
              width={barW}
              height={barH}
              fill={isLast ? "#000" : "#b4b4b4"}
            />
          );
        })}
      </svg>
    );
  }

  const points = series.map((v, idx) => {
    const x = series.length === 1 ? width / 2 : (idx / (series.length - 1)) * width;
    const y = height - 3 - ((v - min) / span) * (height - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-7 w-full overflow-visible"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <polyline
        fill="none"
        stroke="#000"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points.join(" ")}
      />
    </svg>
  );
}

function SingleStatCard({ datum }: { datum: StatCardDatum }) {
  const Icon = STAT_ICONS[datum.icon];
  const animated = useCountUp(datum.value, false);
  const formatted =
    datum.format === "currency"
      ? formatInr(animated)
      : animated.toLocaleString("en-IN");

  return (
    <article className="admin-panel flex min-w-0 flex-col justify-between gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words text-sm font-semibold text-muted-foreground">
          {datum.label}
        </p>
        <div
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center border border-foreground bg-background text-foreground"
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>

      <div className="space-y-2">
        <p className="break-words text-3xl font-extrabold tracking-tight tabular-nums text-foreground">
          {formatted}
        </p>
        {datum.changePercent === null ? (
          <p className="text-xs font-semibold text-muted-foreground">
            No earlier data
          </p>
        ) : (
          <p className="flex flex-wrap items-center gap-1 text-xs font-semibold text-foreground">
            {datum.changePercent >= 0 ? (
              <ArrowUp aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ArrowDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="tabular-nums">
              {datum.changePercent >= 0 ? "+" : ""}
              {datum.changePercent}%
            </span>
            <span className="text-muted-foreground">vs previous period</span>
          </p>
        )}
      </div>

      {datum.series.length > 1 ? (
        <div className="border-t border-border/60 pt-3">
          <MiniSparkline kind={datum.chartKind} series={datum.series} />
        </div>
      ) : null}
    </article>
  );
}

export interface StatsCardsProps {
  title: string;
  updatedLabel: string;
  range?: TimeRange;
  onRangeChange?: (range: TimeRange) => void;
  showRangeSwitch?: boolean;
  cards: StatCardDatum[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function StatsCards({
  title,
  updatedLabel,
  range = "30d",
  onRangeChange,
  showRangeSwitch = true,
  cards,
  loading = false,
  error = null,
  onRetry,
}: StatsCardsProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="break-words text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
            {title}
          </h2>
          <p className="text-xs font-medium text-muted-foreground">{updatedLabel}</p>
        </div>

        {showRangeSwitch && onRangeChange ? (
          <div
            role="group"
            aria-label="Date range"
            className="inline-flex w-full shrink-0 border border-foreground sm:w-auto"
          >
            {RANGE_OPTIONS.map((opt) => {
              const active = opt.id === range;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onRangeChange(opt.id)}
                  className={cn(
                    "min-h-11 flex-1 cursor-pointer whitespace-nowrap px-3.5 text-sm font-bold transition-colors sm:flex-none",
                    active
                      ? "bg-foreground text-background"
                      : "bg-background text-foreground hover:bg-muted",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="admin-panel p-5">
              <KitLoadingBlock label="Loading stat card" rows={3} />
            </div>
          ))}
        </div>
      ) : error ? (
        <KitErrorPanel message={error} onRetry={onRetry} />
      ) : cards.length === 0 ? (
        <KitEmptyPanel
          title="No stats yet"
          description="Key numbers will appear once enquiries, projects, tasks, or payments are recorded."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => (
            <SingleStatCard key={`${range}-${card.id}`} datum={card} />
          ))}
        </div>
      )}
    </section>
  );
}
