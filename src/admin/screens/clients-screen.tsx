import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Archive, Mail, MessageCircle, Phone, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  adminApi,
  type ClientDto,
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
  CLIENT_STAGE_LABELS,
  CLIENT_STAGE_ORDER,
  CLIENT_STAGE_VARIANT,
  PROJECT_STATUS_LABELS,
  buildMailtoHref,
  buildTelHref,
  buildWhatsAppHref,
  emptyToNull,
  formatDateKey,
  paymentDisplayStatus,
} from "../lib/workspace-helpers";

type StageFilter = "all" | ClientDto["stage"];

interface ClientFormState {
  business_name: string;
  contact_person: string;
  phone: string;
  email: string;
  source: string;
  stage: ClientDto["stage"];
  owner_id: string;
  next_follow_up: string;
  notes: string;
}

const EMPTY_CLIENT_FORM: ClientFormState = {
  business_name: "",
  contact_person: "",
  phone: "",
  email: "",
  source: "",
  stage: "new",
  owner_id: "",
  next_follow_up: "",
  notes: "",
};

function toFormState(c: ClientDto): ClientFormState {
  return {
    business_name: c.business_name,
    contact_person: c.contact_person ?? "",
    phone: c.phone ?? "",
    email: c.email ?? "",
    source: c.source ?? "",
    stage: c.stage,
    owner_id: c.owner_id ?? "",
    next_follow_up: c.next_follow_up ?? "",
    notes: c.notes ?? "",
  };
}

function clientConflictRows(
  draft: ClientFormState,
  latest: ClientDto,
): ConflictFieldRow[] {
  const pairs: Array<[string, string, string]> = [
    ["Business", draft.business_name, latest.business_name],
    ["Contact", draft.contact_person, latest.contact_person ?? ""],
    ["Phone", draft.phone, latest.phone ?? ""],
    ["Email", draft.email, latest.email ?? ""],
    ["Source", draft.source, latest.source ?? ""],
    ["Stage", CLIENT_STAGE_LABELS[draft.stage], CLIENT_STAGE_LABELS[latest.stage]],
    ["Next follow-up", draft.next_follow_up, latest.next_follow_up ?? ""],
    ["Notes", draft.notes, latest.notes ?? ""],
  ];
  return pairs
    .filter(([, a, b]) => a.trim() !== b.trim())
    .map(([label, yours, latestVal]) => ({ label, yours, latest: latestVal }));
}

export default function ClientsScreen() {
  const {
    currentUser,
    teamUsers,
    refreshTick,
    intent,
    clearIntent,
    navigateWithIntent,
    refreshLookups,
    bumpRefresh,
    onUnauthorized,
    archiveWithUndo,
    showBanner,
  } = useWorkspace();

  const [clients, setClients] = useState<ClientDto[]>([]);
  const [stageFilter, setStageFilter] = useState<StageFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Detail / Edit drawer
  const [drawerMode, setDrawerMode] = useState<"closed" | "detail" | "create" | "edit">("closed");
  const [selected, setSelected] = useState<ClientDto | null>(null);
  const [relatedProjects, setRelatedProjects] = useState<ProjectDto[]>([]);
  const [relatedTasks, setRelatedTasks] = useState<TaskDto[]>([]);
  const [relatedMeetings, setRelatedMeetings] = useState<MeetingDto[]>([]);
  const [relatedPayments, setRelatedPayments] = useState<PaymentDto[]>([]);
  const [loadingRelated, setLoadingRelated] = useState(false);

  // Form state (never cleared on failed save)
  const [form, setForm] = useState<ClientFormState>(EMPTY_CLIENT_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<ClientDto | null>(null);
  const [wonPromptClient, setWonPromptClient] = useState<ClientDto | null>(null);

  const loadClients = useCallback(async () => {
    setError(null);
    const res = await adminApi.clients.list({
      pageSize: 50,
      sortBy: "updated_at",
      sortDir: "desc",
    });
    if (!res.ok) {
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      setError(res.message);
      setLoading(false);
      return;
    }
    setClients(res.data.items);
    setLoading(false);
  }, [onUnauthorized]);

  useEffect(() => {
    void loadClients();
  }, [loadClients, refreshTick]);

  const loadRelated = useCallback(
    async (clientId: string) => {
      setLoadingRelated(true);
      const [projRes, taskRes, meetRes, payRes] = await Promise.all([
        adminApi.projects.list({ client_id: clientId, pageSize: 50 }),
        adminApi.tasks.list({ client_id: clientId, pageSize: 50 }),
        adminApi.meetings.list({ client_id: clientId, pageSize: 50 }),
        adminApi.payments.list({ client_id: clientId, pageSize: 50 }),
      ]);
      if (
        (!projRes.ok && projRes.status === 401) ||
        (!taskRes.ok && taskRes.status === 401) ||
        (!meetRes.ok && meetRes.status === 401) ||
        (!payRes.ok && payRes.status === 401)
      ) {
        onUnauthorized();
        return;
      }
      setRelatedProjects(projRes.ok ? projRes.data.items : []);
      setRelatedTasks(taskRes.ok ? taskRes.data.items : []);
      setRelatedMeetings(meetRes.ok ? meetRes.data.items : []);
      setRelatedPayments(payRes.ok ? payRes.data.items : []);
      setLoadingRelated(false);
    },
    [onUnauthorized],
  );

  const openDetail = useCallback(
    (client: ClientDto) => {
      setSelected(client);
      setConflict(null);
      setFormError(null);
      setWonPromptClient(null);
      setDrawerMode("detail");
      void loadRelated(client.id);
    },
    [loadRelated],
  );

  const openCreate = useCallback(() => {
    setSelected(null);
    setForm({ ...EMPTY_CLIENT_FORM, owner_id: currentUser.id });
    setConflict(null);
    setFormError(null);
    setDrawerMode("create");
  }, [currentUser.id]);

  const openEdit = useCallback((client: ClientDto) => {
    setSelected(client);
    setForm(toFormState(client));
    setConflict(null);
    setFormError(null);
    setDrawerMode("edit");
  }, []);

  // Handle cross-screen intents (primary action, global search, Home links)
  useEffect(() => {
    if (!intent || intent.route !== "clients") return;
    if (intent.kind === "create") {
      openCreate();
      clearIntent();
      return;
    }
    if (intent.entityId) {
      const local = clients.find((c) => c.id === intent.entityId);
      if (local) {
        openDetail(local);
        clearIntent();
      } else if (!loading) {
        adminApi.clients.get(intent.entityId).then((res) => {
          if (res.ok) openDetail(res.data.item);
          clearIntent();
        });
      }
    } else {
      clearIntent();
    }
  }, [intent, clients, loading, openCreate, openDetail, clearIntent]);

  const userMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of teamUsers) map.set(u.id, u.name);
    return map;
  }, [teamUsers]);

  const stageCounts = useMemo(() => {
    const counts: Record<StageFilter, number> = {
      all: clients.length,
      new: 0,
      contacted: 0,
      meeting: 0,
      quote_sent: 0,
      won: 0,
      lost: 0,
    };
    for (const c of clients) counts[c.stage] += 1;
    return counts;
  }, [clients]);

  const filteredClients = useMemo(
    () =>
      stageFilter === "all"
        ? clients
        : clients.filter((c) => c.stage === stageFilter),
    [clients, stageFilter],
  );

  const columns = useMemo<
    DataTableColumn<
      ClientDto,
      "business_name" | "contact_person" | "stage" | "owner" | "next_follow_up"
    >[]
  >(
    () => [
      {
        key: "business_name",
        label: "Business",
        sortable: true,
        mobilePrimary: true,
        getSortValue: (row) => row.business_name,
        render: (row) => (
          <button
            type="button"
            onClick={() => openDetail(row)}
            className="cursor-pointer break-words text-left font-bold text-foreground hover:underline"
          >
            {row.business_name}
          </button>
        ),
      },
      {
        key: "contact_person",
        label: "Contact",
        getSortValue: (row) => row.contact_person ?? "",
        render: (row) => row.contact_person || "—",
      },
      {
        key: "stage",
        label: "Stage",
        sortable: true,
        getSortValue: (row) => row.stage,
        render: (row) => (
          <StatusChip
            label={CLIENT_STAGE_LABELS[row.stage]}
            variant={CLIENT_STAGE_VARIANT[row.stage]}
            dot
          />
        ),
      },
      {
        key: "owner",
        label: "Owner",
        render: (row) => (row.owner_id ? userMap.get(row.owner_id) ?? "—" : "—"),
      },
      {
        key: "next_follow_up",
        label: "Next follow-up",
        sortable: true,
        getSortValue: (row) => row.next_follow_up ?? "9999-99-99",
        render: (row) => (
          <span className="tabular-nums">{formatDateKey(row.next_follow_up)}</span>
        ),
      },
    ],
    [openDetail, userMap],
  );

  const handleStageQuickChange = async (client: ClientDto, stage: ClientDto["stage"]) => {
    if (client.stage === stage) return;
    setFormError(null);
    setSaving(true);
    const res = await adminApi.clients.update(client.id, {
      updated_at: client.updated_at,
      stage,
    });
    setSaving(false);

    if (!res.ok) {
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (res.status === 409 && res.current) {
        setSelected(res.current);
        setForm(toFormState({ ...res.current, stage }));
        setConflict(res.current);
        setFormError(res.message);
        return;
      }
      setFormError(res.message);
      return;
    }

    const updated = res.data.item;
    setSelected(updated);
    setClients((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    await refreshLookups();
    bumpRefresh();
    if (stage === "won") {
      setWonPromptClient(updated);
    } else {
      setWonPromptClient(null);
      showBanner(`Stage updated to ${CLIENT_STAGE_LABELS[stage]}.`);
    }
  };

  const submitForm = async (overrideUpdatedAt?: string) => {
    if (!form.business_name.trim()) {
      setFormError("Business name is required.");
      return;
    }
    setSaving(true);
    setFormError(null);

    const payload = {
      business_name: form.business_name.trim(),
      contact_person: emptyToNull(form.contact_person),
      phone: emptyToNull(form.phone),
      email: emptyToNull(form.email),
      source: emptyToNull(form.source),
      stage: form.stage,
      owner_id: form.owner_id || null,
      next_follow_up: form.next_follow_up || null,
      notes: emptyToNull(form.notes),
    };

    if (drawerMode === "create") {
      const res = await adminApi.clients.create(payload);
      setSaving(false);
      if (!res.ok) {
        if (res.status === 401) return onUnauthorized();
        setFormError(res.message);
        return;
      }
      const created = res.data.item;
      setClients((prev) => [created, ...prev]);
      await refreshLookups();
      bumpRefresh();
      openDetail(created);
      if (created.stage === "won") setWonPromptClient(created);
      return;
    }

    if (!selected) {
      setSaving(false);
      return;
    }

    const res = await adminApi.clients.update(selected.id, {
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
    setClients((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    await refreshLookups();
    bumpRefresh();
    setDrawerMode("detail");
    void loadRelated(updated.id);
    if (updated.stage === "won" && selected.stage !== "won") {
      setWonPromptClient(updated);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitForm();
  };

  const handleArchive = async (client: ClientDto) => {
    await archiveWithUndo("clients", client.id, client.business_name, () => {
      if (selected?.id === client.id) setDrawerMode("closed");
      void loadClients();
    });
  };

  const telHref = selected ? buildTelHref(selected.phone) : null;
  const waHref = selected ? buildWhatsAppHref(selected.phone) : null;
  const mailHref = selected ? buildMailtoHref(selected.email) : null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1 border-b border-border pb-4">
        <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
          Pipeline &amp; directory
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight">Clients</h1>
        <p className="text-sm text-muted-foreground">
          Track leads, follow-ups, notes, and won clients in one place.
        </p>
      </div>

      {/* Stage filter chips with counts */}
      <div
        role="group"
        aria-label="Filter clients by stage"
        className="flex flex-wrap gap-2"
      >
        {(["all", ...CLIENT_STAGE_ORDER] as StageFilter[]).map((stage) => {
          const active = stageFilter === stage;
          const label = stage === "all" ? "All" : CLIENT_STAGE_LABELS[stage];
          return (
            <button
              key={stage}
              type="button"
              aria-pressed={active}
              onClick={() => setStageFilter(stage)}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center gap-2 border px-3 text-sm font-bold transition-colors",
                active
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-background text-foreground hover:border-foreground",
              )}
            >
              <span>{label}</span>
              <span
                className={cn(
                  "px-1.5 py-0.5 text-xs tabular-nums",
                  active
                    ? "bg-background text-foreground"
                    : "bg-muted text-foreground",
                )}
              >
                {stageCounts[stage]}
              </span>
            </button>
          );
        })}
      </div>

      <DataTable
        caption="Clients"
        rows={filteredClients}
        columns={columns}
        getRowId={(r) => r.id}
        getRowLabel={(r) => r.business_name}
        getSearchText={(r) =>
          `${r.business_name} ${r.contact_person ?? ""} ${r.email ?? ""} ${r.phone ?? ""} ${CLIENT_STAGE_LABELS[r.stage]}`
        }
        searchPlaceholder="Filter clients…"
        loading={loading}
        error={error}
        emptyTitle="No clients here yet"
        emptyDescription="Add your first lead or clear the stage filter."
        onRetry={() => {
          setLoading(true);
          void loadClients();
        }}
        onRowAction={(action, row) => {
          if (action === "open") openDetail(row);
          if (action === "edit") openEdit(row);
          if (action === "archive") void handleArchive(row);
        }}
      />

      {/* Detail / Create / Edit Side Panel */}
      <RecordDrawer
        open={drawerMode !== "closed"}
        eyebrow={
          drawerMode === "create"
            ? "New client"
            : drawerMode === "edit"
              ? "Edit client"
              : selected
                ? CLIENT_STAGE_LABELS[selected.stage]
                : "Client"
        }
        title={
          drawerMode === "create"
            ? "Add client"
            : drawerMode === "edit"
              ? selected?.business_name || "Edit client"
              : selected?.business_name || "Client"
        }
        subtitle={
          drawerMode === "detail" && selected?.contact_person
            ? selected.contact_person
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
                Edit details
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
                form="client-form"
                loading={saving}
                className="admin-btn-compact"
              >
                {drawerMode === "create" ? "Create client" : "Save changes"}
              </Button>
            </>
          ) : null
        }
      >
        {drawerMode === "detail" && selected ? (
          <div className="flex flex-col gap-6">
            {formError ? (
              <p role="alert" className="border-2 border-foreground bg-muted p-3 text-sm font-semibold">
                {formError}
              </p>
            ) : null}

            {/* Won -> offer to create project */}
            {wonPromptClient ? (
              <div className="flex flex-col gap-3 border-2 border-foreground bg-muted p-4">
                <p className="text-sm font-extrabold">
                  {wonPromptClient.business_name} is now Won. Start a project for them?
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    onClick={() =>
                      navigateWithIntent({
                        route: "projects",
                        kind: "create",
                        prefill: { clientId: wonPromptClient.id },
                      })
                    }
                    className="admin-btn-compact inline-flex items-center gap-1.5"
                  >
                    <Plus aria-hidden="true" className="h-4 w-4" />
                    <span>Create project</span>
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setWonPromptClient(null)}
                    className="btn-line admin-btn-compact"
                  >
                    Not now
                  </Button>
                </div>
              </div>
            ) : null}

            {/* Contact action buttons (open native apps only) */}
            <div className="flex flex-wrap gap-2">
              {telHref ? (
                <a
                  href={telHref}
                  className="btn btn-line admin-btn-compact inline-flex items-center gap-1.5"
                >
                  <Phone aria-hidden="true" className="h-4 w-4" />
                  <span>Call</span>
                </a>
              ) : null}
              {waHref ? (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-line admin-btn-compact inline-flex items-center gap-1.5"
                >
                  <MessageCircle aria-hidden="true" className="h-4 w-4" />
                  <span>WhatsApp</span>
                </a>
              ) : null}
              {mailHref ? (
                <a
                  href={mailHref}
                  className="btn btn-line admin-btn-compact inline-flex items-center gap-1.5"
                >
                  <Mail aria-hidden="true" className="h-4 w-4" />
                  <span>Email</span>
                </a>
              ) : null}
            </div>

            {/* One-tap stage selector */}
            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-[0.08em] text-muted-foreground">
                Stage (one tap)
              </p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Change stage">
                {CLIENT_STAGE_ORDER.map((stage) => {
                  const active = selected.stage === stage;
                  return (
                    <button
                      key={stage}
                      type="button"
                      disabled={saving}
                      aria-pressed={active}
                      onClick={() => void handleStageQuickChange(selected, stage)}
                      className={cn(
                        "min-h-11 cursor-pointer border px-3 text-xs font-bold transition-colors",
                        active
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-background text-foreground hover:border-foreground",
                      )}
                    >
                      {CLIENT_STAGE_LABELS[stage]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Details */}
            <dl className="grid grid-cols-1 gap-3 border-y border-border py-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Phone
                </dt>
                <dd className="break-words font-semibold">{selected.phone || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Email
                </dt>
                <dd className="break-words font-semibold">{selected.email || "—"}</dd>
              </div>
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
                  Next follow-up
                </dt>
                <dd className="font-semibold tabular-nums">
                  {formatDateKey(selected.next_follow_up)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Source
                </dt>
                <dd className="font-semibold">{selected.source || "—"}</dd>
              </div>
            </dl>

            {/* Notes */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-extrabold uppercase tracking-[0.08em] text-muted-foreground">
                Notes
              </h3>
              <p className="whitespace-pre-wrap break-words text-sm text-foreground">
                {selected.notes || "No notes added yet."}
              </p>
            </div>

            {/* Related records */}
            {loadingRelated ? (
              <p className="text-sm text-muted-foreground">Loading linked records…</p>
            ) : (
              <div className="flex flex-col gap-5">
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold">
                      Projects ({relatedProjects.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        navigateWithIntent({
                          route: "projects",
                          kind: "create",
                          prefill: { clientId: selected.id },
                        })
                      }
                      className="min-h-11 cursor-pointer text-xs font-bold underline"
                    >
                      + New project
                    </button>
                  </div>
                  {relatedProjects.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No projects yet.</p>
                  ) : (
                    <ul className="divide-y divide-border border border-border">
                      {relatedProjects.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            onClick={() =>
                              navigateWithIntent({
                                route: "projects",
                                kind: "open",
                                entityId: p.id,
                              })
                            }
                            className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                          >
                            <span className="truncate font-bold">{p.name}</span>
                            <span className="shrink-0 text-xs font-semibold text-muted-foreground">
                              {PROJECT_STATUS_LABELS[p.status]}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-extrabold">
                    Tasks ({relatedTasks.length})
                  </h3>
                  {relatedTasks.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No tasks linked.</p>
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
                    <p className="text-xs text-muted-foreground">No payments linked.</p>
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
          <form id="client-form" onSubmit={handleFormSubmit} className="flex flex-col gap-4">
            {conflict ? (
              <ConflictResolver
                fields={clientConflictRows(form, conflict)}
                submitting={saving}
                onUseLatest={() => {
                  setSelected(conflict);
                  setForm(toFormState(conflict));
                  setConflict(null);
                  setClients((prev) =>
                    prev.map((c) => (c.id === conflict.id ? conflict : c)),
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
              <FieldLabel htmlFor="client-business">Business name *</FieldLabel>
              <Input
                id="client-business"
                required
                value={form.business_name}
                onChange={(e) => setForm({ ...form, business_name: e.target.value })}
              />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="client-contact">Contact person</FieldLabel>
                <Input
                  id="client-contact"
                  value={form.contact_person}
                  onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="client-phone">Phone</FieldLabel>
                <Input
                  id="client-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="client-email">Email</FieldLabel>
                <Input
                  id="client-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="client-source">Source</FieldLabel>
                <Input
                  id="client-source"
                  placeholder="Website, referral…"
                  value={form.source}
                  onChange={(e) => setForm({ ...form, source: e.target.value })}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="client-stage">Stage</FieldLabel>
                <select
                  id="client-stage"
                  value={form.stage}
                  onChange={(e) =>
                    setForm({ ...form, stage: e.target.value as ClientDto["stage"] })
                  }
                  className="field h-13 px-3 text-base"
                >
                  {CLIENT_STAGE_ORDER.map((st) => (
                    <option key={st} value={st}>
                      {CLIENT_STAGE_LABELS[st]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="client-owner">Owner</FieldLabel>
                <select
                  id="client-owner"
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

            <Field>
              <FieldLabel htmlFor="client-followup">Next follow-up</FieldLabel>
              <Input
                id="client-followup"
                type="date"
                value={form.next_follow_up}
                onChange={(e) => setForm({ ...form, next_follow_up: e.target.value })}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="client-notes">Notes</FieldLabel>
              <Textarea
                id="client-notes"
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
