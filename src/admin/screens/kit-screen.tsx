import { useState } from "react";
import { Mark } from "@/components/site/mark";
import { cn } from "@/lib/utils";
import { AdminCalendar } from "../components/calendar";
import {
  DataTable,
  StatusChip,
  type DataTableColumn,
} from "../components/data-table";
import { EventCard } from "../components/event-card";
import { KanbanBoard } from "../components/kanban-board";
import { OrdersTable } from "../components/orders-table";
import { OverviewChart } from "../components/overview-chart";
import { StatsCards } from "../components/stats-cards";
import { formatInr, formatIstDate } from "../lib/format";
import {
  LONG_TEXT_CLIENTS,
  LONG_TEXT_MEETINGS,
  LONG_TEXT_PAYMENTS,
  LONG_TEXT_TASKS,
  SAMPLE_CASHFLOW,
  SAMPLE_CLIENTS,
  SAMPLE_MEETINGS,
  SAMPLE_PAYMENTS,
  SAMPLE_STATS_BY_RANGE,
  SAMPLE_TASKS,
  type KanbanTask,
  type SampleClientRow,
  type TaskColumnId,
  type TimeRange,
} from "../sample-data";

type KitVariant = "default" | "loading" | "empty" | "error" | "long";

const VARIANT_OPTIONS: Array<{ id: KitVariant; label: string }> = [
  { id: "default", label: "Default" },
  { id: "loading", label: "Loading" },
  { id: "empty", label: "Empty" },
  { id: "error", label: "Error" },
  { id: "long", label: "Long text" },
];

const CLIENT_STATUS_VARIANT: Record<
  SampleClientRow["status"],
  "solid" | "muted" | "outline" | "bold-outline"
> = {
  Won: "solid",
  Active: "bold-outline",
  Lead: "muted",
  Paused: "outline",
};

const CLIENT_COLUMNS: DataTableColumn<
  SampleClientRow,
  "name" | "company" | "status" | "value" | "updatedAt"
>[] = [
  {
    key: "name",
    label: "Client",
    sortable: true,
    mobilePrimary: true,
    getSortValue: (row) => row.name,
    render: (row) => (
      <div className="min-w-0">
        <p className="break-words font-bold text-foreground">{row.name}</p>
        <p className="break-words text-xs text-muted-foreground">{row.email}</p>
      </div>
    ),
  },
  {
    key: "company",
    label: "Company",
    sortable: true,
    getSortValue: (row) => row.company,
    render: (row) => <span className="break-words">{row.company}</span>,
  },
  {
    key: "status",
    label: "Status",
    sortable: true,
    getSortValue: (row) => row.status,
    render: (row) => (
      <StatusChip
        label={row.status}
        variant={CLIENT_STATUS_VARIANT[row.status]}
        dot
      />
    ),
  },
  {
    key: "value",
    label: "Value",
    align: "right",
    sortable: true,
    getSortValue: (row) => row.value,
    render: (row) => <span className="font-bold">{formatInr(row.value)}</span>,
  },
  {
    key: "updatedAt",
    label: "Updated",
    sortable: true,
    getSortValue: (row) => Date.parse(row.updatedAt),
    render: (row) => (
      <span className="whitespace-nowrap text-muted-foreground tabular-nums">
        {formatIstDate(row.updatedAt)}
      </span>
    ),
  },
];

export function KitScreen() {
  const [variant, setVariant] = useState<KitVariant>("default");
  const [range, setRange] = useState<TimeRange>("30d");
  const [tasks, setTasks] = useState<KanbanTask[]>(SAMPLE_TASKS);
  const [longTasks, setLongTasks] = useState<KanbanTask[]>(LONG_TEXT_TASKS);
  const [notice, setNotice] = useState<string>("");

  const notify = (msg: string) => setNotice(msg);

  const handleMove = (
    setter: typeof setTasks,
    taskId: string,
    targetColumn: TaskColumnId,
  ) => {
    setter((prev) =>
      prev.map((task) =>
        task.id === taskId ? { ...task, column: targetColumn } : task,
      ),
    );
    notify(`Moved task ${taskId} to ${targetColumn}`);
  };

  const isLoading = variant === "loading";
  const isEmpty = variant === "empty";
  const isError = variant === "error";
  const isLong = variant === "long";
  const errorMessage = isError ? "Could not reach the server. Sample error panel shown." : null;

  return (
    <div className="on-white admin-root min-h-svh w-full bg-background text-foreground">
      <header className="on-black sticky top-0 z-50 border-b border-border bg-background px-4 py-3 text-foreground sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Mark className="h-7 w-7 shrink-0" />
              <div className="leading-tight">
                <p className="text-sm font-extrabold tracking-tight">
                  Inlay Admin · Component Kit
                </p>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Local dev only · SAMPLE DATA
                </p>
              </div>
            </div>
            <a
              href="#home"
              className="inline-flex min-h-11 items-center border border-white px-3 text-xs font-bold hover:bg-white hover:text-black"
            >
              Back to /admin
            </a>
          </div>

          <div
            role="group"
            aria-label="Component state variant"
            className="flex flex-wrap border border-white"
          >
            {VARIANT_OPTIONS.map((opt) => {
              const active = variant === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setVariant(opt.id)}
                  className={cn(
                    "min-h-11 flex-1 cursor-pointer whitespace-nowrap px-3 text-xs font-bold sm:flex-none",
                    active
                      ? "bg-white text-black"
                      : "bg-black text-white hover:bg-muted",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-12 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {notice ? (
          <div
            role="status"
            className="flex items-center justify-between gap-3 border border-foreground bg-muted px-4 py-2.5 text-sm font-semibold"
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              className="min-h-11 cursor-pointer px-2 text-xs font-extrabold underline"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {/* 1. Stats Cards */}
        <div id="kit-stats" className="space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
            01 · Stats Cards
          </p>
          <StatsCards
            title={
              isLong
                ? "Quarterly Studio Operations & Pipeline Performance Summary"
                : "Overview"
            }
            updatedLabel="Updated 31 Dec 2026, 7:30 pm IST · SAMPLE DATA"
            range={range}
            onRangeChange={setRange}
            cards={isEmpty ? [] : SAMPLE_STATS_BY_RANGE[range]}
            loading={isLoading}
            error={errorMessage}
            onRetry={() => setVariant("default")}
          />
        </div>

        {/* 2. Data Table */}
        <div id="kit-table" className="space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
            02 · Data Table (Clients)
          </p>
          <DataTable
            caption="Clients sample table"
            rows={isEmpty ? [] : isLong ? LONG_TEXT_CLIENTS : SAMPLE_CLIENTS}
            columns={CLIENT_COLUMNS}
            getRowId={(r) => r.id}
            getRowLabel={(r) => r.name}
            getSearchText={(r) => `${r.name} ${r.company} ${r.email} ${r.status}`}
            searchPlaceholder="Search clients…"
            initialPageSize={5}
            loading={isLoading}
            error={errorMessage}
            onRetry={() => setVariant("default")}
            onRowAction={(action, row) => notify(`${action}: ${row.name}`)}
          />
        </div>

        {/* 3. Orders Table (Payments) */}
        <div id="kit-orders" className="space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
            03 · Orders Table (Payments)
          </p>
          <OrdersTable
            payments={isEmpty ? [] : isLong ? LONG_TEXT_PAYMENTS : SAMPLE_PAYMENTS}
            pageSize={6}
            loading={isLoading}
            error={errorMessage}
            onRetry={() => setVariant("default")}
            onOpenPayment={(p) => notify(`Open payment ${p.reference}`)}
          />
        </div>

        {/* 4. Overview Chart */}
        <div id="kit-chart" className="space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
            04 · Overview Chart (Jan–Dec)
          </p>
          <OverviewChart
            title={
              isLong
                ? "Annual Cashflow: Collected Client Income vs Operating Expenses (Jan–Dec 2026)"
                : "Cashflow 2026"
            }
            months={isEmpty ? [] : SAMPLE_CASHFLOW}
            previousYearIncome={isLong ? null : 980_000}
            loading={isLoading}
            error={errorMessage}
            onRetry={() => setVariant("default")}
          />
        </div>

        {/* 5. Kanban Board */}
        <div id="kit-kanban" className="space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
            05 · Kanban Board
          </p>
          <KanbanBoard
            tasks={isEmpty ? [] : isLong ? longTasks : tasks}
            todayKey="2026-12-31"
            loading={isLoading}
            error={errorMessage}
            onMoveTask={(id, col) =>
              handleMove(isLong ? setLongTasks : setTasks, id, col)
            }
            onAddTask={(col) => notify(`Add task clicked in ${col}`)}
            onRetry={() => setVariant("default")}
          />
        </div>

        {/* 6. Calendar */}
        <div id="kit-calendar" className="space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
            06 · Calendar (Monday-first, IST)
          </p>
          <AdminCalendar
            events={isEmpty ? [] : isLong ? LONG_TEXT_MEETINGS : SAMPLE_MEETINGS}
            todayKey="2026-12-31"
            initialSelectedDateKey="2026-12-31"
            loading={isLoading}
            error={errorMessage}
            onAddMeeting={(dateKey) => notify(`Add meeting clicked for ${dateKey}`)}
            onRetry={() => setVariant("default")}
          />
        </div>

        {/* 7. Event Card standalone showcase */}
        <div id="kit-event" className="space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
            07 · Event Card
          </p>
          {isLoading ? (
            <EventCard loading />
          ) : isError ? (
            <EventCard error={errorMessage} onRetry={() => setVariant("default")} />
          ) : isEmpty ? (
            <EventCard />
          ) : isLong ? (
            <EventCard event={LONG_TEXT_MEETINGS[0]} overlapping />
          ) : (
            <div className="flex flex-col gap-3">
              <EventCard event={SAMPLE_MEETINGS[0]} overlapping />
              <EventCard event={SAMPLE_MEETINGS[2]} />
            </div>
          )}
          {isEmpty ? (
            <p className="border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No meeting selected (Event Card empty state).
            </p>
          ) : null}
        </div>
      </main>
    </div>
  );
}
