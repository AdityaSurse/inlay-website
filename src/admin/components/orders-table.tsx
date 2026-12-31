import { useMemo, useState } from "react";
import { ArrowUpRight, IndianRupee, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatInr, formatIstDate } from "../lib/format";
import type { OrderPaymentRow } from "../lib/ui-types";
import {
  StatusChip,
  TablePaginationFooter,
  useTableController,
} from "./data-table";
import { KitEmptyPanel, KitErrorPanel, KitLoadingBlock } from "./state-panels";

type PaymentFilter = "All" | OrderPaymentRow["status"];

const STATUS_VARIANTS: Record<
  OrderPaymentRow["status"],
  "solid" | "muted" | "bold-outline"
> = {
  Paid: "solid",
  Pending: "muted",
  Overdue: "bold-outline",
};

export interface OrdersTableProps {
  payments: readonly OrderPaymentRow[];
  subtitle?: string;
  pageSize?: number;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpenPayment?: (payment: OrderPaymentRow) => void;
  onMarkPaid?: (payment: OrderPaymentRow) => void;
}

export function OrdersTable({
  payments,
  subtitle = "Recent invoices and milestone payments in INR.",
  pageSize = 6,
  loading = false,
  error = null,
  onRetry,
  onOpenPayment,
  onMarkPaid,
}: OrdersTableProps) {
  const [filter, setFilter] = useState<PaymentFilter>("All");

  const counts = useMemo(
    () => ({
      All: payments.length,
      Paid: payments.filter((p) => p.status === "Paid").length,
      Pending: payments.filter((p) => p.status === "Pending").length,
      Overdue: payments.filter((p) => p.status === "Overdue").length,
    }),
    [payments],
  );

  const totalCollected = useMemo(
    () =>
      payments
        .filter((p) => p.status === "Paid" && p.direction !== "expense")
        .reduce((sum, p) => sum + p.amount, 0),
    [payments],
  );

  const filterScoped = useMemo(
    () =>
      filter === "All"
        ? payments
        : payments.filter((p) => p.status === filter),
    [payments, filter],
  );

  const table = useTableController<
    OrderPaymentRow,
    "clientName" | "date" | "amount" | "status" | "reference"
  >({
    rows: filterScoped,
    initialPageSize: pageSize,
    initialSort: { key: "date", direction: "desc" },
    getSearchText: (p) =>
      `${p.clientName} ${p.projectName} ${p.reference} ${p.status}`,
    getSortValue: (p, key) => {
      if (key === "date") return Date.parse(p.date);
      return p[key];
    },
  });

  const filters: PaymentFilter[] = ["All", "Paid", "Pending", "Overdue"];

  return (
    <section className="admin-panel overflow-hidden" aria-label="Payments">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-border px-4 py-5 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="flex min-w-0 items-start gap-3">
          <div
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center border border-foreground bg-foreground text-background"
          >
            <IndianRupee className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold tracking-tight">Payments</h2>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        <div className="shrink-0 sm:text-right">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">
            Total collected
          </p>
          <p className="text-2xl font-extrabold tracking-tight tabular-nums text-foreground">
            {formatInr(totalCollected)}
          </p>
        </div>
      </div>

      {/* Search + filter chips */}
      <div className="flex flex-col gap-3 border-b border-border px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:w-72">
          <label htmlFor="orders-search" className="sr-only">
            Search payments
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id="orders-search"
            type="search"
            value={table.query}
            onChange={(e) => table.setQuery(e.target.value)}
            placeholder="Search client, project, invoice…"
            className="admin-search-input border border-foreground pl-9 pr-3"
          />
        </div>

        <div
          role="group"
          aria-label="Filter payments by status"
          className="flex flex-wrap gap-2"
        >
          {filters.map((item) => {
            const active = filter === item;
            return (
              <button
                key={item}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(item);
                  table.setPage(1);
                }}
                className={cn(
                  "inline-flex min-h-11 cursor-pointer items-center gap-2 border px-3 text-sm font-bold transition-colors",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-foreground hover:border-foreground",
                )}
              >
                <span>{item}</span>
                <span
                  className={cn(
                    "px-1.5 py-0.5 text-xs tabular-nums",
                    active
                      ? "bg-background text-foreground"
                      : "bg-muted text-foreground",
                  )}
                >
                  {counts[item]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="px-6 py-4">
          <KitLoadingBlock label="Loading payments" rows={4} />
        </div>
      ) : error ? (
        <div className="p-6">
          <KitErrorPanel message={error} onRetry={onRetry} />
        </div>
      ) : table.pagination.items.length === 0 ? (
        <div className="p-6">
          <KitEmptyPanel
            title="No payments found"
            description="No invoices match the current filter or search."
          />
        </div>
      ) : (
        <>
          {/* Desktop table (>= md) */}
          <div className="hidden md:block">
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">Payments and invoices</caption>
              <thead className="border-b border-foreground bg-muted">
                <tr>
                  <th scope="col" className="px-6 py-3 font-bold">
                    Client &amp; project
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Date
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-bold">
                    Amount
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Reference
                  </th>
                  <th scope="col" className="w-16 px-4 py-3 text-right">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {table.pagination.items.map((payment) => (
                  <tr
                    key={payment.id}
                    className="border-b border-border last:border-b-0 transition-colors hover:bg-muted/40"
                  >
                    <td className="max-w-[280px] px-6 py-3.5 align-middle">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-foreground bg-background text-xs font-extrabold"
                        >
                          {payment.clientInitials}
                        </span>
                        <div className="min-w-0">
                          <p className="break-words font-bold text-foreground">
                            {payment.clientName}
                          </p>
                          <p className="break-words text-xs text-muted-foreground">
                            {payment.projectName}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-middle text-muted-foreground tabular-nums">
                      {formatIstDate(payment.date)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-middle font-bold tabular-nums">
                      {formatInr(payment.amount)}
                    </td>
                    <td className="px-4 py-3.5 align-middle">
                      <StatusChip
                        label={payment.status}
                        variant={STATUS_VARIANTS[payment.status]}
                        dot
                      />
                    </td>
                    <td className="max-w-[180px] break-all px-4 py-3.5 align-middle font-mono text-xs text-muted-foreground">
                      {payment.reference}
                    </td>
                    <td className="px-4 py-2 text-right align-middle">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {onMarkPaid && payment.status !== "Paid" ? (
                          <button
                            type="button"
                            onClick={() => onMarkPaid(payment)}
                            className="inline-flex min-h-11 cursor-pointer items-center whitespace-nowrap border border-foreground bg-background px-2.5 text-xs font-bold hover:bg-foreground hover:text-background"
                          >
                            Mark paid
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onOpenPayment?.(payment)}
                          aria-label={`Open ${payment.reference}`}
                          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center border border-transparent text-foreground hover:border-foreground hover:bg-muted"
                        >
                          <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards (< md) */}
          <ul className="divide-y divide-border md:hidden" role="list">
            {table.pagination.items.map((payment) => (
              <li key={payment.id} className="flex flex-col gap-3 px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-foreground bg-background text-xs font-extrabold"
                    >
                      {payment.clientInitials}
                    </span>
                    <div className="min-w-0">
                      <p className="break-words font-bold text-foreground">
                        {payment.clientName}
                      </p>
                      <p className="break-words text-xs text-muted-foreground">
                        {payment.projectName}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenPayment?.(payment)}
                    aria-label={`Open ${payment.reference}`}
                    className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border border-border text-foreground hover:border-foreground"
                  >
                    <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-extrabold tabular-nums">
                    {formatInr(payment.amount)}
                  </span>
                  <StatusChip
                    label={payment.status}
                    variant={STATUS_VARIANTS[payment.status]}
                    dot
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="tabular-nums">{formatIstDate(payment.date)}</span>
                  <span className="break-all font-mono">{payment.reference}</span>
                </div>
                {onMarkPaid && payment.status !== "Paid" ? (
                  <button
                    type="button"
                    onClick={() => onMarkPaid(payment)}
                    className="btn btn-line admin-btn-compact w-full"
                  >
                    Mark as paid
                  </button>
                ) : null}
              </li>
            ))}
          </ul>

          <TablePaginationFooter
            pagination={table.pagination}
            onPageChange={table.setPage}
          />
        </>
      )}
    </section>
  );
}
