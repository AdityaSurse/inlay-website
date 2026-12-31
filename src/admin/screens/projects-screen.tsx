import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Archive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  adminApi,
  type MeetingDto,
  type PaymentDto,
  type ProjectDto,
  type TaskDto,
} from "../api";
import {
  ConflictResolver,
  type ConflictFieldRow,
} from "../components/conflict-resolver";
import {
  DataTable,
  StatusChip,
  type DataTableColumn,
} from "../components/data-table";
import { RecordDrawer } from "../components/record-drawer";
import { useWorkspace } from "../context/workspace-context";
import { formatInr, formatIstDate } from "../lib/format";
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_VARIANT,
  emptyToNull,
  formatDateKey,
  paymentDisplayStatus,
} from "../lib/workspace-helpers";

const STATUS_ORDER: ProjectDto["status"][] = [
  "planned",
  "active",
  "waiting",
  "done",
  "cancelled",
];

interface ProjectFormState {
  client_id: string;
  name: string;
  owner_id: string;
  status: ProjectDto["status"];
  start_date: string;
  deadline: string;
  price_inr: string;
  notes: string;
}

const EMPTY_FORM: ProjectFormState = {
  client_id: "",
  name: "",
  owner_id: "",
  status: "planned",
  start_date: "",
  deadline: "",
  price_inr: "",
  notes: "",
};

function toFormState(p: ProjectDto): ProjectFormState {
  return {
    client_id: p.client_id,
    name: p.name,
    owner_id: p.owner_id ?? "",
    status: p.status,
    start_date: p.start_date ?? "",
    deadline: p.deadline ?? "",
    price_inr: p.price_inr != null ? String(p.price_inr) : "",
    notes: p.notes ?? "",
  };
}

function projectConflictRows(
  draft: ProjectFormState,
  latest: ProjectDto,
): ConflictFieldRow[] {
  const pairs: Array<[string, string, string]> = [
    ["Name", draft.name, latest.name],
    ["Status", PROJECT_STATUS_LABELS[draft.status], PROJECT_STATUS_LABELS[latest.status]],
    ["Start date", draft.start_date, latest.start_date ?? ""],
    ["Deadline", draft.deadline, latest.deadline ?? ""],
    ["Price", draft.price_inr, latest.price_inr != null ? String(latest.price_inr) : ""],
    ["Notes", draft.notes, latest.notes ?? ""],
  ];
  return pairs
    .filter(([, a, b]) => a.trim() !== b.trim())
    .map(([label, yours, latestVal]) => ({ label, yours, latest: latestVal }));
}

export default function ProjectsScreen() {
  const {
    currentUser,
    teamUsers,
    clients,
    refreshTick,
    intent,
    clearIntent,
    navigateWithIntent,
    refreshLookups,
    bumpRefresh,
    onUnauthorized,
    archiveWithUndo,
  } = useWorkspace();

  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [allIncomePayments, setAllIncomePayments] = useState<PaymentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [drawerMode, setDrawerMode] = useState<"closed" | "detail" | "create" | "edit">("closed");
  const [selected, setSelected] = useState<ProjectDto | null>(null);
  const [relatedTasks, setRelatedTasks] = useState<TaskDto[]>([]);
  const [relatedMeetings, setRelatedMeetings] = useState<MeetingDto[]>([]);
  const [relatedPayments, setRelatedPayments] = useState<PaymentDto[]>([]);
  const [loadingRelated, setLoadingRelated] = useState(false);

  const [form, setForm] = useState<ProjectFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<ProjectDto | null>(null);

  const loadProjects = useCallback(async () => {
    setError(null);
    const [projRes, payRes] = await Promise.all([
      adminApi.projects.list({
        pageSize: 50,
        sortBy: "updated_at",
        sortDir: "desc",
      }),
      adminApi.payments.list({
        direction: "income",
        status: "paid",
        pageSize: 50,
      }),
    ]);
    if (
      (!projRes.ok && projRes.status === 401) ||
      (!payRes.ok && payRes.status === 401)
    ) {
      onUnauthorized();
      return;
    }
    if (!projRes.ok) {
      setError(projRes.message);
      setLoading(false);
      return;
    }
    setProjects(projRes.data.items);
    if (payRes.ok) setAllIncomePayments(payRes.data.items);
    setLoading(false);
  }, [onUnauthorized]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects, refreshTick]);

  const loadRelated = useCallback(
    async (project: ProjectDto) => {
      setLoadingRelated(true);
      const [taskRes, meetRes, payRes] = await Promise.all([
        adminApi.tasks.list({ project_id: project.id, pageSize: 50 }),
        adminApi.meetings.list({ client_id: project.client_id, pageSize: 50 }),
        adminApi.payments.list({ project_id: project.id, pageSize: 50 }),
      ]);
      if (
        (!taskRes.ok && taskRes.status === 401) ||
        (!meetRes.ok && meetRes.status === 401) ||
        (!payRes.ok && payRes.status === 401)
      ) {
        onUnauthorized();
        return;
      }
      setRelatedTasks(taskRes.ok ? taskRes.data.items : []);
      setRelatedMeetings(meetRes.ok ? meetRes.data.items : []);
      setRelatedPayments(payRes.ok ? payRes.data.items : []);
      setLoadingRelated(false);
    },
    [onUnauthorized],
  );

  const openDetail = useCallback(
    (project: ProjectDto) => {
      setSelected(project);
      setConflict(null);
      setFormError(null);
      setDrawerMode("detail");
      void loadRelated(project);
    },
    [loadRelated],
  );

  const openCreate = useCallback(
    (clientId?: string) => {
      setSelected(null);
      setForm({
        ...EMPTY_FORM,
        owner_id: currentUser.id,
        client_id: clientId ?? clients[0]?.id ?? "",
      });
      setConflict(null);
      setFormError(null);
      setDrawerMode("create");
    },
    [currentUser.id, clients],
  );

  const openEdit = useCallback((project: ProjectDto) => {
    setSelected(project);
    setForm(toFormState(project));
    setConflict(null);
    setFormError(null);
    setDrawerMode("edit");
  }, []);

  useEffect(() => {
    if (!intent || intent.route !== "projects") return;
    if (intent.kind === "create") {
      openCreate(intent.prefill?.clientId);
      clearIntent();
      return;
    }
    if (intent.entityId) {
      const local = projects.find((p) => p.id === intent.entityId);
      if (local) {
        openDetail(local);
        clearIntent();
      } else if (!loading) {
        adminApi.projects.get(intent.entityId).then((res) => {
          if (res.ok) openDetail(res.data.item);
          clearIntent();
        });
      }
    } else {
      clearIntent();
    }
  }, [intent, projects, loading, openCreate, openDetail, clearIntent]);

  const userMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of teamUsers) map.set(u.id, u.name);
    return map;
  }, [teamUsers]);

  const clientMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of clients) map.set(c.id, c.business_name);
    return map;
  }, [clients]);

  // Only count income with status === 'paid' and paid_date present
  const receivedByProject = useMemo(() => {
    const map = new Map<string, number>();
    for (const pay of allIncomePayments) {
      if (pay.project_id && pay.status === "paid" && pay.paid_date) {
        map.set(pay.project_id, (map.get(pay.project_id) ?? 0) + pay.amount_inr);
      }
    }
    return map;
  }, [allIncomePayments]);

  const columns = useMemo<
    DataTableColumn<
      ProjectDto,
      "name" | "client" | "owner" | "status" | "deadline" | "price_inr" | "received"
    >[]
  >(
    () => [
      {
        key: "name",
        label: "Project",
        sortable: true,
        mobilePrimary: true,
        getSortValue: (row) => row.name,
        render: (row) => (
          <button
            type="button"
            onClick={() => openDetail(row)}
            className="cursor-pointer break-words text-left font-bold text-foreground hover:underline"
          >
            {row.name}
          </button>
        ),
      },
      {
        key: "client",
        label: "Client",
        getSortValue: (row) => clientMap.get(row.client_id) ?? "",
        render: (row) => clientMap.get(row.client_id) ?? "—",
      },
      {
        key: "owner",
        label: "Owner",
        render: (row) => (row.owner_id ? userMap.get(row.owner_id) ?? "—" : "—"),
      },
      {
        key: "status",
        label: "Status",
        sortable: true,
        getSortValue: (row) => row.status,
        render: (row) => (
          <StatusChip
            label={PROJECT_STATUS_LABELS[row.status]}
            variant={PROJECT_STATUS_VARIANT[row.status]}
            dot
          />
        ),
      },
      {
        key: "deadline",
        label: "Deadline",
        sortable: true,
        getSortValue: (row) => row.deadline ?? "9999-99-99",
        render: (row) => (
          <span className="tabular-nums">{formatDateKey(row.deadline)}</span>
        ),
      },
      {
        key: "price_inr",
        label: "Price",
        align: "right",
        sortable: true,
        getSortValue: (row) => row.price_inr ?? 0,
        render: (row) =>
          row.price_inr != null ? formatInr(row.price_inr) : "—",
      },
      {
        key: "received",
        label: "Received",
        align: "right",
        sortable: true,
        getSortValue: (row) => receivedByProject.get(row.id) ?? 0,
        render: (row) => formatInr(receivedByProject.get(row.id) ?? 0),
      },
    ],
    [clientMap, openDetail, receivedByProject, userMap],
  );

  const submitForm = async (overrideUpdatedAt?: string) => {
    if (!form.name.trim()) {
      setFormError("Project name is required.");
      return;
    }
    if (!form.client_id) {
      setFormError("Select a client first.");
      return;
    }
    const parsedPrice =
      form.price_inr.trim() === "" ? null : Number(form.price_inr);
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      setFormError("Enter a valid price in rupees.");
      return;
    }

    setSaving(true);
    setFormError(null);

    const payload = {
      client_id: form.client_id,
      name: form.name.trim(),
      owner_id: form.owner_id || null,
      status: form.status,
      start_date: form.start_date || null,
      deadline: form.deadline || null,
      price_inr: parsedPrice,
      notes: emptyToNull(form.notes),
    };

    if (drawerMode === "create") {
      const res = await adminApi.projects.create(payload);
      setSaving(false);
      if (!res.ok) {
        if (res.status === 401) return onUnauthorized();
        setFormError(res.message);
        return;
      }
      const created = res.data.item;
      setProjects((prev) => [created, ...prev]);
      await refreshLookups();
      bumpRefresh();
      openDetail(created);
      return;
    }

    if (!selected) {
      setSaving(false);
      return;
    }

    const res = await adminApi.projects.update(selected.id, {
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

    const updated = res.data.item;
    setConflict(null);
    setSelected(updated);
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    await refreshLookups();
    bumpRefresh();
    setDrawerMode("detail");
    void loadRelated(updated);
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitForm();
  };

  const handleArchive = async (project: ProjectDto) => {
    await archiveWithUndo("projects", project.id, project.name, () => {
      if (selected?.id === project.id) setDrawerMode("closed");
      void loadProjects();
    });
  };

  const selectedReceived = useMemo(
    () =>
      relatedPayments
        .filter((p) => p.direction === "income" && p.status === "paid" && p.paid_date)
        .reduce((sum, p) => sum + p.amount_inr, 0),
    [relatedPayments],
  );
  const selectedBalance =
    selected?.price_inr != null
      ? Math.max(0, selected.price_inr - selectedReceived)
      : null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1 border-b border-border pb-4">
        <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
          Delivery
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight">Projects</h1>
        <p className="text-sm text-muted-foreground">
          Deadlines, agreed prices, received payments, and remaining balances.
        </p>
      </div>

      <DataTable
        caption="Projects"
        rows={projects}
        columns={columns}
        getRowId={(r) => r.id}
        getRowLabel={(r) => r.name}
        getSearchText={(r) =>
          `${r.name} ${clientMap.get(r.client_id) ?? ""} ${PROJECT_STATUS_LABELS[r.status]}`
        }
        searchPlaceholder="Filter projects…"
        loading={loading}
        error={error}
        emptyTitle="No projects yet"
        emptyDescription="Create a project to start tracking tasks, deadlines, and payments."
        onRetry={() => {
          setLoading(true);
          void loadProjects();
        }}
        onRowAction={(action, row) => {
          if (action === "open") openDetail(row);
          if (action === "edit") openEdit(row);
          if (action === "archive") void handleArchive(row);
        }}
      />

      <RecordDrawer
        open={drawerMode !== "closed"}
        eyebrow={
          drawerMode === "create"
            ? "New project"
            : drawerMode === "edit"
              ? "Edit project"
              : selected
                ? PROJECT_STATUS_LABELS[selected.status]
                : "Project"
        }
        title={
          drawerMode === "create"
            ? "Add project"
            : selected?.name || "Project"
        }
        subtitle={
          drawerMode === "detail" && selected
            ? clientMap.get(selected.client_id)
            : undefined
        }
        onClose={() => setDrawerMode("closed")}
        footer={
          drawerMode === "detail" && selected ? (
            <>
              <Button
                type="button"
                onClick={() => void handleArchive(selected)}
                className="btn-line admin-btn-compact mr-auto inline-flex items-center gap-1.5"
              >
                <Archive aria-hidden="true" className="h-4 w-4" />
                <span>Archive</span>
              </Button>
              <Button
                type="button"
                onClick={() => openEdit(selected)}
                className="admin-btn-compact"
              >
                Edit project
              </Button>
            </>
          ) : drawerMode === "create" || drawerMode === "edit" ? (
            <>
              <Button
                type="button"
                onClick={() =>
                  selected ? setDrawerMode("detail") : setDrawerMode("closed")
                }
                disabled={saving}
                className="btn-line admin-btn-compact"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="project-form"
                loading={saving}
                className="admin-btn-compact"
              >
                {drawerMode === "create" ? "Create project" : "Save changes"}
              </Button>
            </>
          ) : null
        }
      >
        {drawerMode === "detail" && selected ? (
          <div className="flex flex-col gap-6">
            {/* Money summary */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="border border-border p-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Price
                </p>
                <p className="text-lg font-extrabold tabular-nums">
                  {selected.price_inr != null ? formatInr(selected.price_inr) : "—"}
                </p>
              </div>
              <div className="border border-border p-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Received
                </p>
                <p className="text-lg font-extrabold tabular-nums">
                  {formatInr(selectedReceived)}
                </p>
              </div>
              <div className="border-2 border-foreground bg-muted p-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Still to be paid
                </p>
                <p className="text-lg font-extrabold tabular-nums">
                  {selectedBalance != null ? formatInr(selectedBalance) : "—"}
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-1 gap-3 border-y border-border py-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Owner
                </dt>
                <dd className="font-semibold">
                  {selected.owner_id ? userMap.get(selected.owner_id) ?? "—" : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Deadline
                </dt>
                <dd className="font-semibold tabular-nums">
                  {formatDateKey(selected.deadline)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Start date
                </dt>
                <dd className="font-semibold tabular-nums">
                  {formatDateKey(selected.start_date)}
                </dd>
              </div>
            </dl>

            <div className="space-y-1.5">
              <h3 className="text-xs font-extrabold uppercase tracking-[0.08em] text-muted-foreground">
                Notes
              </h3>
              <p className="whitespace-pre-wrap break-words text-sm">
                {selected.notes || "No notes added yet."}
              </p>
            </div>

            {loadingRelated ? (
              <p className="text-sm text-muted-foreground">Loading linked records…</p>
            ) : (
              <div className="flex flex-col gap-5">
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold">
                      Tasks ({relatedTasks.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        navigateWithIntent({
                          route: "tasks",
                          kind: "create",
                          prefill: {
                            clientId: selected.client_id,
                            projectId: selected.id,
                          },
                        })
                      }
                      className="min-h-11 cursor-pointer text-xs font-bold underline"
                    >
                      + Add task
                    </button>
                  </div>
                  {relatedTasks.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No tasks yet.</p>
                  ) : (
                    <ul className="divide-y divide-border border border-border">
                      {relatedTasks.map((t) => (
                        <li key={t.id}>
                          <button
                            type="button"
                            onClick={() =>
                              navigateWithIntent({
                                route: "tasks",
                                kind: "open",
                                entityId: t.id,
                              })
                            }
                            className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                          >
                            <span className="truncate font-semibold">{t.title}</span>
                            <span className="shrink-0 text-xs uppercase text-muted-foreground">
                              {t.status}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-extrabold">
                    Meetings ({relatedMeetings.length})
                  </h3>
                  {relatedMeetings.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No meetings linked.</p>
                  ) : (
                    <ul className="divide-y divide-border border border-border">
                      {relatedMeetings.map((m) => (
                        <li key={m.id}>
                          <button
                            type="button"
                            onClick={() =>
                              navigateWithIntent({
                                route: "meetings",
                                kind: "open",
                                entityId: m.id,
                              })
                            }
                            className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                          >
                            <span className="truncate font-semibold">{m.title}</span>
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                              {formatIstDate(m.starts_at)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-extrabold">
                    Payments ({relatedPayments.length})
                  </h3>
                  {relatedPayments.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No payments yet.</p>
                  ) : (
                    <ul className="divide-y divide-border border border-border">
                      {relatedPayments.map((pay) => (
                        <li key={pay.id}>
                          <button
                            type="button"
                            onClick={() =>
                              navigateWithIntent({
                                route: "money",
                                kind: "open",
                                entityId: pay.id,
                              })
                            }
                            className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                          >
                            <span className="truncate font-semibold tabular-nums">
                              {formatInr(pay.amount_inr)}
                            </span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {paymentDisplayStatus(pay)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}
          </div>
        ) : (
          <form id="project-form" onSubmit={handleFormSubmit} className="flex flex-col gap-4">
            {conflict ? (
              <ConflictResolver
                fields={projectConflictRows(form, conflict)}
                submitting={saving}
                onUseLatest={() => {
                  setSelected(conflict);
                  setForm(toFormState(conflict));
                  setConflict(null);
                  setProjects((prev) =>
                    prev.map((p) => (p.id === conflict.id ? conflict : p)),
                  );
                }}
                onKeepMine={() => void submitForm(conflict.updated_at)}
              />
            ) : null}

            {formError ? (
              <p role="alert" className="border-2 border-foreground bg-muted p-3 text-sm font-semibold">
                {formError}
              </p>
            ) : null}

            <Field>
              <FieldLabel htmlFor="proj-client">Client *</FieldLabel>
              <select
                id="proj-client"
                required
                value={form.client_id}
                onChange={(e) => setForm({ ...form, client_id: e.target.value })}
                className="field h-13 px-3 text-base"
              >
                <option value="">Select a client…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.business_name}
                  </option>
                ))}
              </select>
            </Field>

            <Field>
              <FieldLabel htmlFor="proj-name">Project name *</FieldLabel>
              <Input
                id="proj-name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="proj-status">Status</FieldLabel>
                <select
                  id="proj-status"
                  value={form.status}
                  onChange={(e) =>
                    setForm({ ...form, status: e.target.value as ProjectDto["status"] })
                  }
                  className="field h-13 px-3 text-base"
                >
                  {STATUS_ORDER.map((st) => (
                    <option key={st} value={st}>
                      {PROJECT_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="proj-owner">Owner</FieldLabel>
                <select
                  id="proj-owner"
                  value={form.owner_id}
                  onChange={(e) => setForm({ ...form, owner_id: e.target.value })}
                  className="field h-13 px-3 text-base"
                >
                  <option value="">Unassigned</option>
                  {teamUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="proj-start">Start date</FieldLabel>
                <Input
                  id="proj-start"
                  type="date"
                  value={form.start_date}
                  onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="proj-deadline">Deadline</FieldLabel>
                <Input
                  id="proj-deadline"
                  type="date"
                  value={form.deadline}
                  onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="proj-price">Price (INR)</FieldLabel>
              <Input
                id="proj-price"
                type="number"
                min="0"
                step="0.01"
                value={form.price_inr}
                onChange={(e) => setForm({ ...form, price_inr: e.target.value })}
                placeholder="e.g. 120000"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="proj-notes">Notes</FieldLabel>
              <Textarea
                id="proj-notes"
                rows={4}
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
