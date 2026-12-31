import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Archive, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  adminApi,
  type MoneySummaryDto,
  type PaymentDto,
} from "../api";
import {
  ConflictResolver,
  type ConflictFieldRow,
} from "../components/conflict-resolver";
import { OrdersTable } from "../components/orders-table";
import { OverviewChart } from "../components/overview-chart";
import { RecordDrawer } from "../components/record-drawer";
import { StatsCards } from "../components/stats-cards";
import { useWorkspace } from "../context/workspace-context";
import { getIstParts } from "../lib/format";
import { getInitials } from "../lib/routes";
import type { OrderPaymentRow, StatCardDatum } from "../lib/ui-types";
import {
  PAYMENT_STATUS_LABELS,
  emptyToNull,
  getTodayIstKey,
  paymentBestDateIso,
  paymentDisplayStatus,
} from "../lib/workspace-helpers";

interface PaymentFormState {
  direction: PaymentDto["direction"];
  client_id: string;
  project_id: string;
  amount_inr: string;
  status: PaymentDto["status"];
  due_date: string;
  paid_date: string;
  category: string;
  reference: string;
  notes: string;
}

const EMPTY_FORM: PaymentFormState = {
  direction: "income",
  client_id: "",
  project_id: "",
  amount_inr: "",
  status: "pending",
  due_date: "",
  paid_date: "",
  category: "",
  reference: "",
  notes: "",
};

function toFormState(p: PaymentDto): PaymentFormState {
  return {
    direction: p.direction,
    client_id: p.client_id ?? "",
    project_id: p.project_id ?? "",
    amount_inr: String(p.amount_inr),
    status: p.status,
    due_date: p.due_date ?? "",
    paid_date: p.paid_date ?? "",
    category: p.category ?? "",
    reference: p.reference ?? "",
    notes: p.notes ?? "",
  };
}

function paymentConflictRows(
  draft: PaymentFormState,
  latest: PaymentDto,
): ConflictFieldRow[] {
  const pairs: Array<[string, string, string]> = [
    ["Direction", draft.direction, latest.direction],
    ["Amount", draft.amount_inr, String(latest.amount_inr)],
    ["Status", PAYMENT_STATUS_LABELS[draft.status], PAYMENT_STATUS_LABELS[latest.status]],
    ["Due date", draft.due_date, latest.due_date ?? ""],
    ["Paid date", draft.paid_date, latest.paid_date ?? ""],
    ["Category", draft.category, latest.category ?? ""],
    ["Reference", draft.reference, latest.reference ?? ""],
    ["Notes", draft.notes, latest.notes ?? ""],
  ];
  return pairs
    .filter(([, a, b]) => a.trim() !== b.trim())
    .map(([label, yours, latestVal]) => ({ label, yours, latest: latestVal }));
}

export default function MoneyScreen() {
  const {
    clients,
    projects,
    refreshTick,
    intent,
    clearIntent,
    bumpRefresh,
    onUnauthorized,
    archiveWithUndo,
    showBanner,
  } = useWorkspace();

  const currentIst = getIstParts(new Date());
  const [year, setYear] = useState(currentIst.year);
  const [payments, setPayments] = useState<PaymentDto[]>([]);
  const [summary, setSummary] = useState<MoneySummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create / edit / mark-paid drawers
  const [drawerMode, setDrawerMode] = useState<"closed" | "create" | "edit" | "mark_paid">("closed");
  const [selected, setSelected] = useState<PaymentDto | null>(null);
  const [form, setForm] = useState<PaymentFormState>(EMPTY_FORM);
  const [markPaidDate, setMarkPaidDate] = useState(() => getTodayIstKey());
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<PaymentDto | null>(null);

  const loadMoney = useCallback(async () => {
    setError(null);
    const [listRes, sumRes] = await Promise.all([
      adminApi.payments.list({
        pageSize: 50,
        sortBy: "created_at",
        sortDir: "desc",
      }),
      adminApi.money.summary(year),
    ]);
    if (
      (!listRes.ok && listRes.status === 401) ||
      (!sumRes.ok && sumRes.status === 401)
    ) {
      onUnauthorized();
      return;
    }
    if (!listRes.ok) {
      setError(listRes.message);
      setLoading(false);
      return;
    }
    setPayments(listRes.data.items);
    if (sumRes.ok) setSummary(sumRes.data);
    setLoading(false);
  }, [year, onUnauthorized]);

  useEffect(() => {
    void loadMoney();
  }, [loadMoney, refreshTick]);

  const openCreate = useCallback(() => {
    setSelected(null);
    setForm({ ...EMPTY_FORM, due_date: getTodayIstKey() });
    setConflict(null);
    setFormError(null);
    setDrawerMode("create");
  }, []);

  const openEdit = useCallback((p: PaymentDto) => {
    setSelected(p);
    setForm(toFormState(p));
    setConflict(null);
    setFormError(null);
    setDrawerMode("edit");
  }, []);

  const openMarkPaid = useCallback((p: PaymentDto) => {
    setSelected(p);
    setMarkPaidDate(getTodayIstKey());
    setConflict(null);
    setFormError(null);
    setDrawerMode("mark_paid");
  }, []);

  useEffect(() => {
    if (!intent || intent.route !== "money") return;
    if (intent.kind === "create") {
      openCreate();
      clearIntent();
      return;
    }
    if (intent.entityId) {
      const local = payments.find((p) => p.id === intent.entityId);
      if (local) {
        openEdit(local);
        clearIntent();
      } else if (!loading) {
        adminApi.payments.get(intent.entityId).then((res) => {
          if (res.ok) openEdit(res.data.item);
          clearIntent();
        });
      }
    } else {
      clearIntent();
    }
  }, [intent, payments, loading, openCreate, openEdit, clearIntent]);

  const clientMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of clients) map.set(c.id, c.business_name);
    return map;
  }, [clients]);

  const projectMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) map.set(p.id, p.name);
    return map;
  }, [projects]);

  const statCards = useMemo<StatCardDatum[]>(() => {
    const monthPrefix = `${currentIst.year}-${String(currentIst.month).padStart(2, "0")}`;
    // Strict rule: income received ONLY when status === 'paid' and paid_date present
    const receivedThisMonth = payments
      .filter(
        (p) =>
          p.direction === "income" &&
          p.status === "paid" &&
          p.paid_date &&
          p.paid_date.startsWith(monthPrefix),
      )
      .reduce((sum, p) => sum + p.amount_inr, 0);

    const pendingTotal = payments
      .filter((p) => p.direction === "income" && p.status === "pending")
      .reduce((sum, p) => sum + p.amount_inr, 0);

    const overdueTotal = payments
      .filter((p) => p.direction === "income" && p.is_overdue)
      .reduce((sum, p) => sum + p.amount_inr, 0);

    const expensesThisMonth = payments
      .filter(
        (p) =>
          p.direction === "expense" &&
          p.status !== "cancelled" &&
          (p.paid_date ?? p.due_date ?? "").startsWith(monthPrefix),
      )
      .reduce((sum, p) => sum + p.amount_inr, 0);

    return [
      {
        id: "received-month",
        label: "Received this month",
        value: receivedThisMonth,
        format: "currency",
        icon: "rupee",
        changePercent: null,
        chartKind: "bars",
        series: summary ? summary.months.map((m) => m.income) : [receivedThisMonth],
      },
      {
        id: "pending",
        label: "Pending",
        value: pendingTotal,
        format: "currency",
        icon: "rupee",
        changePercent: null,
        chartKind: "line",
        series: [Math.max(0, pendingTotal)],
      },
      {
        id: "overdue",
        label: "Overdue",
        value: overdueTotal,
        format: "currency",
        icon: "rupee",
        changePercent: null,
        chartKind: "bars",
        series: [Math.max(0, overdueTotal)],
      },
      {
        id: "expenses-month",
        label: "Expenses this month",
        value: expensesThisMonth,
        format: "currency",
        icon: "rupee",
        changePercent: null,
        chartKind: "line",
        series: summary ? summary.months.map((m) => m.expenses) : [expensesThisMonth],
      },
    ];
  }, [payments, summary, currentIst.year, currentIst.month]);

  const orderRows = useMemo<OrderPaymentRow[]>(() => {
    return payments
      .filter((p) => p.status !== "cancelled")
      .map((p) => {
        const isExpense = p.direction === "expense";
        const clientName = isExpense
          ? p.category || "Studio expense"
          : p.client_id
            ? clientMap.get(p.client_id) ?? "Client"
            : "Income";
        const projectName = isExpense
          ? `Expense${p.notes ? ` · ${p.notes.slice(0, 48)}` : ""}`
          : p.project_id
            ? projectMap.get(p.project_id) ?? "General"
            : p.category || "Payment";
        return {
          id: p.id,
          clientName,
          clientInitials: isExpense ? "EX" : getInitials(clientName),
          projectName,
          date: paymentBestDateIso(p),
          amount: p.amount_inr,
          status: paymentDisplayStatus(p),
          reference: p.reference || "—",
          direction: p.direction,
        };
      });
  }, [payments, clientMap, projectMap]);

  const chartMonths = useMemo(
    () =>
      summary?.months.map((m) => ({
        month: m.label,
        income: m.income,
        expenses: m.expenses,
      })) ?? [],
    [summary],
  );

  const submitForm = async (overrideUpdatedAt?: string) => {
    const amount = Number(form.amount_inr);
    if (!Number.isFinite(amount) || amount < 0) {
      setFormError("Enter a valid amount in rupees.");
      return;
    }
    if (form.status === "paid" && !form.paid_date) {
      setFormError("Paid date is required when status is Paid.");
      return;
    }

    setSaving(true);
    setFormError(null);

    const payload = {
      direction: form.direction,
      client_id: form.client_id || null,
      project_id: form.project_id || null,
      amount_inr: amount,
      status: form.status,
      due_date: form.due_date || null,
      paid_date: form.paid_date || null,
      category: emptyToNull(form.category),
      reference: emptyToNull(form.reference),
      notes: emptyToNull(form.notes),
    };

    if (drawerMode === "create") {
      const res = await adminApi.payments.create(payload);
      setSaving(false);
      if (!res.ok) {
        if (res.status === 401) return onUnauthorized();
        setFormError(res.message);
        return;
      }
      setDrawerMode("closed");
      bumpRefresh();
      await loadMoney();
      return;
    }

    if (!selected) {
      setSaving(false);
      return;
    }

    const res = await adminApi.payments.update(selected.id, {
      ...payload,
      updated_at: overrideUpdatedAt ?? selected.updated_at,
    });
    setSaving(false);

    if (!res.ok) {
      if (res.status === 401) return onUnauthorized();
      if (res.status === 409 && res.current) {
        setConflict(res.current);
        return;
      }
      setFormError(res.message);
      return;
    }

    setConflict(null);
    setDrawerMode("closed");
    bumpRefresh();
    await loadMoney();
  };

  const handleMarkPaidSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!markPaidDate) {
      setFormError("Please pick the paid date.");
      return;
    }
    setSaving(true);
    setFormError(null);
    const res = await adminApi.payments.update(selected.id, {
      updated_at: selected.updated_at,
      status: "paid",
      paid_date: markPaidDate,
    });
    setSaving(false);

    if (!res.ok) {
      if (res.status === 401) return onUnauthorized();
      setFormError(res.message);
      return;
    }

    setDrawerMode("closed");
    showBanner("Marked as paid.");
    bumpRefresh();
    await loadMoney();
  };

  const handleArchive = async (payment: PaymentDto) => {
    await archiveWithUndo(
      "payments",
      payment.id,
      payment.reference || "Payment",
      () => {
        if (selected?.id === payment.id) setDrawerMode("closed");
        void loadMoney();
      },
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <div className="flex flex-col gap-1 border-b border-border pb-4">
        <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
          Cash flow (no GST / full accounting)
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight">Money</h1>
        <p className="text-sm text-muted-foreground">
          Income counts only once marked paid with a paid date.
        </p>
      </div>

      {/* 4 Stats Cards */}
      <StatsCards
        title="This month"
        updatedLabel="Asia/Kolkata"
        showRangeSwitch={false}
        cards={statCards}
        loading={loading}
        error={error}
        onRetry={() => {
          setLoading(true);
          void loadMoney();
        }}
      />

      {/* Year selector + Overview Chart */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-end gap-2">
          <label
            htmlFor="money-year-select"
            className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground"
          >
            Year
          </label>
          <select
            id="money-year-select"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="field h-11 w-28 px-3 text-sm font-bold tabular-nums"
          >
            {[currentIst.year - 1, currentIst.year, currentIst.year + 1].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <OverviewChart
          title={`Cashflow overview (${year})`}
          months={chartMonths}
          previousYearIncome={summary?.previous_year_income ?? null}
          loading={loading}
          error={error}
          onRetry={() => {
            setLoading(true);
            void loadMoney();
          }}
        />
      </div>

      {/* Payments table */}
      <OrdersTable
        payments={orderRows}
        subtitle="Income invoices and studio expenses in INR."
        loading={loading}
        error={error}
        onRetry={() => {
          setLoading(true);
          void loadMoney();
        }}
        onOpenPayment={(row) => {
          const found = payments.find((p) => p.id === row.id);
          if (found) openEdit(found);
        }}
        onMarkPaid={(row) => {
          const found = payments.find((p) => p.id === row.id);
          if (found) openMarkPaid(found);
        }}
      />

      <RecordDrawer
        open={drawerMode !== "closed"}
        eyebrow={
          drawerMode === "create"
            ? "New entry"
            : drawerMode === "mark_paid"
              ? "Record payment"
              : "Edit entry"
        }
        title={
          drawerMode === "create"
            ? "Add income or expense"
            : drawerMode === "mark_paid"
              ? "Mark as paid"
              : selected?.reference || "Payment"
        }
        onClose={() => setDrawerMode("closed")}
        footer={
          drawerMode === "mark_paid" ? (
            <>
              <Button
                type="button"
                onClick={() => setDrawerMode("closed")}
                disabled={saving}
                className="btn-line admin-btn-compact"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="mark-paid-form"
                loading={saving}
                className="admin-btn-compact"
              >
                Confirm paid
              </Button>
            </>
          ) : (
            <>
              {drawerMode === "edit" && selected ? (
                <Button
                  type="button"
                  onClick={() => void handleArchive(selected)}
                  className="btn-line admin-btn-compact mr-auto inline-flex items-center gap-1.5"
                >
                  <Archive aria-hidden="true" className="h-4 w-4" />
                  <span>Archive</span>
                </Button>
              ) : null}
              {drawerMode === "edit" && selected && selected.status !== "paid" ? (
                <Button
                  type="button"
                  onClick={() => openMarkPaid(selected)}
                  className="btn-line admin-btn-compact inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                  <span>Mark as paid</span>
                </Button>
              ) : null}
              <Button
                type="button"
                onClick={() => setDrawerMode("closed")}
                disabled={saving}
                className="btn-line admin-btn-compact"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="payment-form"
                loading={saving}
                className="admin-btn-compact"
              >
                {drawerMode === "create" ? "Save entry" : "Save changes"}
              </Button>
            </>
          )
        }
      >
        {drawerMode === "mark_paid" && selected ? (
          <form
            id="mark-paid-form"
            onSubmit={(e) => void handleMarkPaidSubmit(e)}
            className="flex flex-col gap-4"
          >
            {formError ? (
              <p role="alert" className="border-2 border-foreground bg-muted p-3 text-sm font-semibold">
                {formError}
              </p>
            ) : null}
            <p className="text-sm text-muted-foreground">
              Enter the date this payment was actually received (or paid).
            </p>
            <Field>
              <FieldLabel htmlFor="mark-paid-date">Paid date *</FieldLabel>
              <Input
                id="mark-paid-date"
                type="date"
                required
                value={markPaidDate}
                onChange={(e) => setMarkPaidDate(e.target.value)}
              />
            </Field>
          </form>
        ) : (
          <form
            id="payment-form"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void submitForm();
            }}
            className="flex flex-col gap-4"
          >
            {conflict ? (
              <ConflictResolver
                fields={paymentConflictRows(form, conflict)}
                submitting={saving}
                onUseLatest={() => {
                  setSelected(conflict);
                  setForm(toFormState(conflict));
                  setConflict(null);
                }}
                onKeepMine={() => void submitForm(conflict.updated_at)}
              />
            ) : null}

            {formError ? (
              <p role="alert" className="border-2 border-foreground bg-muted p-3 text-sm font-semibold">
                {formError}
              </p>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="pay-direction">Type</FieldLabel>
                <select
                  id="pay-direction"
                  value={form.direction}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      direction: e.target.value as PaymentDto["direction"],
                    })
                  }
                  className="field h-13 px-3 text-base"
                >
                  <option value="income">Income</option>
                  <option value="expense">Expense</option>
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="pay-amount">Amount (INR) *</FieldLabel>
                <Input
                  id="pay-amount"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={form.amount_inr}
                  onChange={(e) => setForm({ ...form, amount_inr: e.target.value })}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="pay-status">Status</FieldLabel>
                <select
                  id="pay-status"
                  value={form.status}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      status: e.target.value as PaymentDto["status"],
                      paid_date:
                        e.target.value === "paid" && !form.paid_date
                          ? getTodayIstKey()
                          : form.paid_date,
                    })
                  }
                  className="field h-13 px-3 text-base"
                >
                  <option value="pending">Pending</option>
                  <option value="paid">Paid</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="pay-ref">Reference / invoice #</FieldLabel>
                <Input
                  id="pay-ref"
                  placeholder="INV-2026-001"
                  value={form.reference}
                  onChange={(e) => setForm({ ...form, reference: e.target.value })}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="pay-due">Due date</FieldLabel>
                <Input
                  id="pay-due"
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="pay-paid">Paid date</FieldLabel>
                <Input
                  id="pay-paid"
                  type="date"
                  value={form.paid_date}
                  onChange={(e) => setForm({ ...form, paid_date: e.target.value })}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="pay-client">Client</FieldLabel>
                <select
                  id="pay-client"
                  value={form.client_id}
                  onChange={(e) => setForm({ ...form, client_id: e.target.value })}
                  className="field h-13 px-3 text-base"
                >
                  <option value="">None</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.business_name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="pay-project">Project</FieldLabel>
                <select
                  id="pay-project"
                  value={form.project_id}
                  onChange={(e) => setForm({ ...form, project_id: e.target.value })}
                  className="field h-13 px-3 text-base"
                >
                  <option value="">None</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="pay-category">Category</FieldLabel>
              <Input
                id="pay-category"
                placeholder="Milestone, hosting, software…"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="pay-notes">Notes</FieldLabel>
              <Textarea
                id="pay-notes"
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </Field>
          </form>
        )}
      </RecordDrawer>
    </div>
  );
}
