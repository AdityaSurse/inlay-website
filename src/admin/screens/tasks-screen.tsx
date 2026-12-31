import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Archive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { adminApi, type TaskDto } from "../api";
import {
  ConflictResolver,
  type ConflictFieldRow,
} from "../components/conflict-resolver";
import { KanbanBoard } from "../components/kanban-board";
import { RecordDrawer } from "../components/record-drawer";
import { useWorkspace } from "../context/workspace-context";
import { getTeamPhoto } from "../lib/photo";
import { getInitials } from "../lib/routes";
import type { KanbanTask, TaskColumnId, TaskPriority } from "../lib/ui-types";
import {
  TASK_PRIORITY_LABELS,
  emptyToNull,
  getTodayIstKey,
} from "../lib/workspace-helpers";

interface TaskFormState {
  title: string;
  description: string;
  owner_id: string;
  status: TaskDto["status"];
  priority: TaskDto["priority"];
  due_date: string;
  client_id: string;
  project_id: string;
}

const EMPTY_FORM: TaskFormState = {
  title: "",
  description: "",
  owner_id: "",
  status: "todo",
  priority: "normal",
  due_date: "",
  client_id: "",
  project_id: "",
};

function toFormState(t: TaskDto): TaskFormState {
  return {
    title: t.title,
    description: t.description ?? "",
    owner_id: t.owner_id ?? "",
    status: t.status,
    priority: t.priority,
    due_date: t.due_date ?? "",
    client_id: t.client_id ?? "",
    project_id: t.project_id ?? "",
  };
}

function taskConflictRows(draft: TaskFormState, latest: TaskDto): ConflictFieldRow[] {
  const pairs: Array<[string, string, string]> = [
    ["Title", draft.title, latest.title],
    ["Description", draft.description, latest.description ?? ""],
    ["Status", draft.status, latest.status],
    ["Priority", draft.priority, latest.priority],
    ["Due date", draft.due_date, latest.due_date ?? ""],
  ];
  return pairs
    .filter(([, a, b]) => a.trim() !== b.trim())
    .map(([label, yours, latestVal]) => ({ label, yours, latest: latestVal }));
}

function mapPriorityToUi(p: TaskDto["priority"]): TaskPriority {
  if (p === "high") return "High";
  if (p === "low") return "Low";
  return "Medium";
}

export default function TasksScreen() {
  const {
    currentUser,
    teamUsers,
    clients,
    projects,
    refreshTick,
    intent,
    clearIntent,
    bumpRefresh,
    onUnauthorized,
    archiveWithUndo,
  } = useWorkspace();

  const [tasks, setTasks] = useState<TaskDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);

  // Filters
  const [onlyMine, setOnlyMine] = useState(false);
  const [personFilter, setPersonFilter] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");

  // Drawer form
  const [drawerMode, setDrawerMode] = useState<"closed" | "create" | "edit">("closed");
  const [selected, setSelected] = useState<TaskDto | null>(null);
  const [form, setForm] = useState<TaskFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<TaskDto | null>(null);

  const loadTasks = useCallback(async () => {
    setError(null);
    const res = await adminApi.tasks.list({
      pageSize: 50,
      sortBy: "position",
      sortDir: "asc",
    });
    if (!res.ok) {
      if (res.status === 401) return onUnauthorized();
      setError(res.message);
      setLoading(false);
      return;
    }
    setTasks(res.data.items);
    setLoading(false);
  }, [onUnauthorized]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks, refreshTick]);

  const openCreate = useCallback(
    (prefill?: {
      column?: TaskColumnId;
      clientId?: string;
      projectId?: string;
      title?: string;
      description?: string;
      dateKey?: string;
    }) => {
      setSelected(null);
      setForm({
        ...EMPTY_FORM,
        owner_id: currentUser.id,
        status: prefill?.column ?? "todo",
        client_id: prefill?.clientId ?? "",
        project_id: prefill?.projectId ?? "",
        title: prefill?.title ?? "",
        description: prefill?.description ?? "",
        due_date: prefill?.dateKey ?? "",
      });
      setConflict(null);
      setFormError(null);
      setDrawerMode("create");
    },
    [currentUser.id],
  );

  const openEdit = useCallback((task: TaskDto) => {
    setSelected(task);
    setForm(toFormState(task));
    setConflict(null);
    setFormError(null);
    setDrawerMode("edit");
  }, []);

  useEffect(() => {
    if (!intent || intent.route !== "tasks") return;
    if (intent.kind === "create") {
      openCreate(intent.prefill);
      clearIntent();
      return;
    }
    if (intent.entityId) {
      const local = tasks.find((t) => t.id === intent.entityId);
      if (local) {
        openEdit(local);
        clearIntent();
      } else if (!loading) {
        adminApi.tasks.get(intent.entityId).then((res) => {
          if (res.ok) openEdit(res.data.item);
          clearIntent();
        });
      }
    } else {
      clearIntent();
    }
  }, [intent, tasks, loading, openCreate, openEdit, clearIntent]);

  const userMap = useMemo(() => {
    const map = new Map<string, (typeof teamUsers)[number]>();
    for (const u of teamUsers) map.set(u.id, u);
    return map;
  }, [teamUsers]);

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

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (onlyMine && t.owner_id !== currentUser.id) return false;
      if (!onlyMine && personFilter && t.owner_id !== personFilter) return false;
      if (clientFilter && t.client_id !== clientFilter) return false;
      if (projectFilter && t.project_id !== projectFilter) return false;
      return true;
    });
  }, [tasks, onlyMine, currentUser.id, personFilter, clientFilter, projectFilter]);

  const boardTasks = useMemo<KanbanTask[]>(() => {
    return filteredTasks.map((t) => {
      const owner = t.owner_id ? userMap.get(t.owner_id) : undefined;
      const label =
        (t.project_id ? projectMap.get(t.project_id) : undefined) ??
        (t.client_id ? clientMap.get(t.client_id) : undefined) ??
        "Studio";
      return {
        id: t.id,
        column: t.status,
        priority: mapPriorityToUi(t.priority),
        clientOrProject: label,
        title: t.title,
        description: t.description ?? "",
        dueDate: t.due_date ?? "9999-12-31",
        ownerName: owner?.name ?? "Unassigned",
        ownerInitials: owner ? getInitials(owner.name) : "?",
        ownerPhoto: getTeamPhoto(owner?.photo_key),
      };
    });
  }, [filteredTasks, userMap, projectMap, clientMap]);

  // Optimistic move; revert and explain on failure
  const handleMoveTask = async (taskId: string, targetColumn: TaskColumnId) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || target.status === targetColumn) return;

    setMoveError(null);
    const snapshot = tasks;
    const nextPos =
      tasks.filter((t) => t.status === targetColumn).reduce((max, t) => Math.max(max, t.position), -1) + 1;

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, status: targetColumn, position: nextPos } : t,
      ),
    );

    const res = await adminApi.tasks.update(taskId, {
      updated_at: target.updated_at,
      status: targetColumn,
      position: nextPos,
    });

    if (!res.ok) {
      // Revert immediately so UI matches server truth
      setTasks(snapshot);
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (res.status === 409 && res.current) {
        const latest = res.current;
        setTasks((prev) => prev.map((t) => (t.id === latest.id ? latest : t)));
        setMoveError(
          `Moved "${target.title}" back because someone else updated it first.`,
        );
        return;
      }
      setMoveError(`Could not move "${target.title}": ${res.message}`);
      return;
    }

    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? res.data.item : t)),
    );
    bumpRefresh();
  };

  const submitForm = async (overrideUpdatedAt?: string) => {
    if (!form.title.trim()) {
      setFormError("Task title is required.");
      return;
    }
    setSaving(true);
    setFormError(null);

    const payload = {
      title: form.title.trim(),
      description: emptyToNull(form.description),
      owner_id: form.owner_id || null,
      status: form.status,
      priority: form.priority,
      due_date: form.due_date || null,
      client_id: form.client_id || null,
      project_id: form.project_id || null,
    };

    if (drawerMode === "create") {
      const nextPos = tasks.filter((t) => t.status === form.status).length;
      const res = await adminApi.tasks.create({ ...payload, position: nextPos });
      setSaving(false);
      if (!res.ok) {
        if (res.status === 401) return onUnauthorized();
        setFormError(res.message);
        return;
      }
      setTasks((prev) => [...prev, res.data.item]);
      bumpRefresh();
      setDrawerMode("closed");
      return;
    }

    if (!selected) {
      setSaving(false);
      return;
    }

    const res = await adminApi.tasks.update(selected.id, {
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
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    bumpRefresh();
    setDrawerMode("closed");
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitForm();
  };

  const handleArchive = async (task: TaskDto) => {
    await archiveWithUndo("tasks", task.id, task.title, () => {
      if (selected?.id === task.id) setDrawerMode("closed");
      void loadTasks();
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1 border-b border-border pb-4">
        <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
          Work board
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight">Tasks</h1>
        <p className="text-sm text-muted-foreground">
          Drag cards or use &ldquo;Move to&rdquo; with the keyboard. Moves save immediately.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={onlyMine}
          onClick={() => setOnlyMine((p) => !p)}
          className={cn(
            "inline-flex min-h-11 cursor-pointer items-center gap-2 border-2 px-3.5 text-sm font-bold transition-colors",
            onlyMine
              ? "border-foreground bg-foreground text-background"
              : "border-foreground bg-background text-foreground hover:bg-muted",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "h-2.5 w-2.5 rounded-full",
              onlyMine ? "bg-background" : "border border-foreground",
            )}
          />
          <span>My tasks</span>
        </button>

        <div className="flex min-w-[160px] flex-1 flex-col gap-1 sm:max-w-[200px]">
          <label
            htmlFor="task-filter-person"
            className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground"
          >
            Person
          </label>
          <select
            id="task-filter-person"
            disabled={onlyMine}
            value={onlyMine ? currentUser.id : personFilter}
            onChange={(e) => setPersonFilter(e.target.value)}
            className="field h-11 px-2.5 text-sm disabled:opacity-50"
          >
            <option value="">Everyone</option>
            {teamUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex min-w-[160px] flex-1 flex-col gap-1 sm:max-w-[220px]">
          <label
            htmlFor="task-filter-client"
            className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground"
          >
            Client
          </label>
          <select
            id="task-filter-client"
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className="field h-11 px-2.5 text-sm"
          >
            <option value="">All clients</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.business_name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex min-w-[160px] flex-1 flex-col gap-1 sm:max-w-[220px]">
          <label
            htmlFor="task-filter-project"
            className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground"
          >
            Project
          </label>
          <select
            id="task-filter-project"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="field h-11 px-2.5 text-sm"
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {moveError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-2 border-foreground bg-muted px-4 py-3 text-sm font-semibold"
        >
          <span>{moveError}</span>
          <button
            type="button"
            onClick={() => setMoveError(null)}
            className="min-h-11 cursor-pointer px-2 text-xs font-extrabold underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <KanbanBoard
        tasks={boardTasks}
        todayKey={getTodayIstKey()}
        loading={loading}
        error={error}
        onMoveTask={(id, col) => void handleMoveTask(id, col)}
        onAddTask={(col) => openCreate({ column: col })}
        onOpenTask={(card) => {
          const found = tasks.find((t) => t.id === card.id);
          if (found) openEdit(found);
        }}
        onRetry={() => {
          setLoading(true);
          void loadTasks();
        }}
      />

      <RecordDrawer
        open={drawerMode !== "closed"}
        eyebrow={drawerMode === "create" ? "New task" : "Edit task"}
        title={drawerMode === "create" ? "Add task" : selected?.title || "Task"}
        onClose={() => setDrawerMode("closed")}
        footer={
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
              form="task-form"
              loading={saving}
              className="admin-btn-compact"
            >
              {drawerMode === "create" ? "Create task" : "Save task"}
            </Button>
          </>
        }
      >
        <form id="task-form" onSubmit={handleFormSubmit} className="flex flex-col gap-4">
          {conflict ? (
            <ConflictResolver
              fields={taskConflictRows(form, conflict)}
              submitting={saving}
              onUseLatest={() => {
                setSelected(conflict);
                setForm(toFormState(conflict));
                setConflict(null);
                setTasks((prev) =>
                  prev.map((t) => (t.id === conflict.id ? conflict : t)),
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
            <FieldLabel htmlFor="task-title">Title *</FieldLabel>
            <Input
              id="task-title"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="task-desc">Description</FieldLabel>
            <Textarea
              id="task-desc"
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="task-status">Column</FieldLabel>
              <select
                id="task-status"
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as TaskDto["status"] })
                }
                className="field h-13 px-3 text-base"
              >
                <option value="todo">To do</option>
                <option value="doing">Doing</option>
                <option value="done">Done</option>
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor="task-priority">Priority</FieldLabel>
              <select
                id="task-priority"
                value={form.priority}
                onChange={(e) =>
                  setForm({ ...form, priority: e.target.value as TaskDto["priority"] })
                }
                className="field h-13 px-3 text-base"
              >
                {(["low", "normal", "high"] as const).map((p) => (
                  <option key={p} value={p}>
                    {TASK_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="task-owner">Owner</FieldLabel>
              <select
                id="task-owner"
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
            <Field>
              <FieldLabel htmlFor="task-due">Due date</FieldLabel>
              <Input
                id="task-due"
                type="date"
                value={form.due_date}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="task-client">Client</FieldLabel>
              <select
                id="task-client"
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
              <FieldLabel htmlFor="task-project">Project</FieldLabel>
              <select
                id="task-project"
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
        </form>
      </RecordDrawer>
    </div>
  );
}
