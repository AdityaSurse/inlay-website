import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatIstDate, getIstDateKey } from "../lib/format";
import type { KanbanTask, TaskColumnId, TaskPriority } from "../lib/ui-types";
import { KitEmptyPanel, KitErrorPanel, KitLoadingBlock } from "./state-panels";

const COLUMNS: Array<{ id: TaskColumnId; label: string }> = [
  { id: "todo", label: "To do" },
  { id: "doing", label: "Doing" },
  { id: "done", label: "Done" },
];

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  High: 0,
  Medium: 1,
  Low: 2,
};

function isOverdue(task: KanbanTask, todayKey: string): boolean {
  return task.column !== "done" && task.dueDate < todayKey;
}

function formatDueDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return formatIstDate(new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1, 6, 30, 0)));
}

function ColumnHeaderMenu({
  label,
  onAdd,
  onSortDue,
  onSortPriority,
}: {
  label: string;
  onAdd: () => void;
  onSortDue: () => void;
  onSortPriority: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-label={`${label} column options`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-11 w-11 cursor-pointer items-center justify-center border border-transparent text-foreground hover:border-foreground hover:bg-background"
      >
        <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
      </button>
      {open ? (
        <div role="menu" className="admin-popover">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onAdd();
            }}
            className="flex min-h-11 w-full cursor-pointer items-center px-3 text-left text-sm font-semibold hover:bg-foreground hover:text-background"
          >
            Add task
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSortDue();
            }}
            className="flex min-h-11 w-full cursor-pointer items-center px-3 text-left text-sm font-semibold hover:bg-foreground hover:text-background"
          >
            Sort by due date
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSortPriority();
            }}
            className="flex min-h-11 w-full cursor-pointer items-center border-t border-border px-3 text-left text-sm font-semibold hover:bg-foreground hover:text-background"
          >
            Sort by priority
          </button>
        </div>
      ) : null}
    </div>
  );
}

function MoveToMenu({
  task,
  onMove,
}: {
  task: KanbanTask;
  onMove: (taskId: string, column: TaskColumnId) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex min-h-11 cursor-pointer items-center border border-border px-2.5 text-xs font-bold text-foreground hover:border-foreground hover:bg-muted"
      >
        Move to
      </button>
      {open ? (
        <div role="menu" aria-label={`Move ${task.title}`} className="admin-popover">
          {COLUMNS.map((col) => {
            const isCurrent = col.id === task.column;
            return (
              <button
                key={col.id}
                type="button"
                role="menuitem"
                disabled={isCurrent}
                onClick={() => {
                  setOpen(false);
                  onMove(task.id, col.id);
                }}
                className="flex min-h-11 w-full cursor-pointer items-center px-3 text-left text-sm font-semibold hover:bg-foreground hover:text-background disabled:cursor-not-allowed disabled:opacity-40"
              >
                {col.label}
                {isCurrent ? " (current)" : ""}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export interface KanbanBoardProps {
  tasks: readonly KanbanTask[];
  todayKey?: string;
  loading?: boolean;
  error?: string | null;
  onMoveTask: (taskId: string, targetColumn: TaskColumnId) => void;
  onAddTask: (column: TaskColumnId) => void;
  onOpenTask?: (task: KanbanTask) => void;
  onRetry?: () => void;
}

export function KanbanBoard({
  tasks,
  todayKey,
  loading = false,
  error = null,
  onMoveTask,
  onAddTask,
  onOpenTask,
  onRetry,
}: KanbanBoardProps) {
  const effectiveToday = todayKey ?? getIstDateKey(new Date());
  const [mobileTab, setMobileTab] = useState<TaskColumnId>("todo");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskColumnId | null>(null);
  const [sortByCol, setSortByCol] = useState<
    Partial<Record<TaskColumnId, "due" | "priority">>
  >({});

  const columnRefs = useRef<Partial<Record<TaskColumnId, HTMLElement | null>>>({});

  const handleTouchPointerUp = (
    e: ReactPointerEvent<HTMLElement>,
    taskId: string,
  ) => {
    if (e.pointerType !== "touch") return;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    for (const col of COLUMNS) {
      const el = columnRefs.current[col.id];
      if (el && hit && el.contains(hit)) {
        onMoveTask(taskId, col.id);
        break;
      }
    }
    setDraggingId(null);
    setDragOverCol(null);
  };

  const handleDragStart = (e: DragEvent<HTMLElement>, taskId: string) => {
    e.dataTransfer.setData("text/plain", taskId);
    e.dataTransfer.effectAllowed = "move";
    setDraggingId(taskId);
  };

  const handleDrop = (e: DragEvent<HTMLElement>, targetCol: TaskColumnId) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData("text/plain") || draggingId;
    if (taskId) onMoveTask(taskId, targetCol);
    setDraggingId(null);
    setDragOverCol(null);
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => (
          <div key={col.id} className="admin-panel p-4">
            <KitLoadingBlock label={`Loading ${col.label}`} rows={3} />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return <KitErrorPanel message={error} onRetry={onRetry} />;
  }

  const columnTasks = (colId: TaskColumnId) => {
    const list = tasks.filter((t) => t.column === colId);
    const mode = sortByCol[colId];
    if (mode === "due") {
      return [...list].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    }
    if (mode === "priority") {
      return [...list].sort(
        (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority],
      );
    }
    return list;
  };

  return (
    <section aria-label="Task board" className="flex flex-col gap-4">
      {/* Mobile column tabs (< md) */}
      <div
        role="tablist"
        aria-label="Task columns"
        className="grid grid-cols-3 border border-foreground md:hidden"
      >
        {COLUMNS.map((col) => {
          const count = tasks.filter((t) => t.column === col.id).length;
          const active = mobileTab === col.id;
          return (
            <button
              key={col.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMobileTab(col.id)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center justify-center gap-1.5 px-2 text-xs font-bold",
                active
                  ? "bg-foreground text-background"
                  : "bg-background text-foreground",
              )}
            >
              <span>{col.label}</span>
              <span className="tabular-nums">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Columns */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => {
          const items = columnTasks(col.id);
          const hiddenOnMobile = mobileTab !== col.id;
          return (
            <section
              key={col.id}
              ref={(el) => {
                columnRefs.current[col.id] = el;
              }}
              aria-label={`${col.label} column`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverCol(col.id);
              }}
              onDragLeave={() => setDragOverCol((curr) => (curr === col.id ? null : curr))}
              onDrop={(e) => handleDrop(e, col.id)}
              className={cn(
                "admin-panel flex min-w-0 flex-col bg-muted/40 p-3 sm:p-4",
                dragOverCol === col.id && "border-foreground bg-muted",
                hiddenOnMobile && "hidden md:flex",
              )}
            >
              {/* Column header */}
              <div className="mb-3 flex items-center justify-between gap-2 pl-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-2.5 w-2.5 shrink-0 rounded-full",
                      col.id === "todo" && "border-2 border-foreground bg-background",
                      col.id === "doing" && "bg-muted-foreground",
                      col.id === "done" && "bg-foreground",
                    )}
                  />
                  <h3 className="truncate text-sm font-extrabold uppercase tracking-[0.06em]">
                    {col.label}
                  </h3>
                  <span className="border border-border bg-background px-1.5 py-0.5 text-xs font-bold tabular-nums">
                    {items.length}
                  </span>
                </div>
                <ColumnHeaderMenu
                  label={col.label}
                  onAdd={() => onAddTask(col.id)}
                  onSortDue={() =>
                    setSortByCol((prev) => ({ ...prev, [col.id]: "due" }))
                  }
                  onSortPriority={() =>
                    setSortByCol((prev) => ({ ...prev, [col.id]: "priority" }))
                  }
                />
              </div>

              {/* Cards */}
              <div className="flex flex-1 flex-col gap-3">
                {items.length === 0 ? (
                  <KitEmptyPanel
                    title={`No tasks in ${col.label}`}
                    description="Move a card here or add a new task."
                  />
                ) : (
                  items.map((task) => {
                    const overdue = isOverdue(task, effectiveToday);
                    return (
                      <article
                        key={task.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, task.id)}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDragOverCol(null);
                        }}
                        onPointerDown={(e) => {
                          if (e.pointerType === "touch") setDraggingId(task.id);
                        }}
                        onPointerUp={(e) => handleTouchPointerUp(e, task.id)}
                        className={cn(
                          "admin-panel-sm flex min-w-0 cursor-grab flex-col gap-3 bg-background p-4 active:cursor-grabbing",
                          draggingId === task.id && "border-foreground opacity-70",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                            <span
                              className={cn(
                                "inline-flex items-center border px-2 py-0.5 text-[11px] font-bold",
                                task.priority === "High" &&
                                  "border-foreground bg-foreground text-background",
                                task.priority === "Medium" &&
                                  "border-border bg-muted text-foreground",
                                task.priority === "Low" &&
                                  "border-border bg-background text-foreground",
                              )}
                            >
                              {task.priority}
                            </span>
                            <span className="max-w-full break-words border border-border bg-background px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                              {task.clientOrProject}
                            </span>
                          </div>
                          <MoveToMenu task={task} onMove={onMoveTask} />
                        </div>

                        <div className="min-w-0 space-y-1">
                          {onOpenTask ? (
                            <button
                              type="button"
                              onClick={() => onOpenTask(task)}
                              className="w-full cursor-pointer break-words text-left text-sm font-bold leading-snug text-foreground hover:underline"
                            >
                              {task.title}
                            </button>
                          ) : (
                            <h4 className="break-words text-sm font-bold leading-snug text-foreground">
                              {task.title}
                            </h4>
                          )}
                          <p className="line-clamp-1 text-xs text-muted-foreground">
                            {task.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
                          <span
                            className={cn(
                              "tabular-nums",
                              overdue
                                ? "font-extrabold text-foreground"
                                : "font-medium text-muted-foreground",
                            )}
                          >
                            {overdue ? "Overdue · " : ""}
                            {formatDueDateKey(task.dueDate)}
                          </span>

                          <div className="flex shrink-0 items-center gap-1.5" title={task.ownerName}>
                            {task.ownerPhoto ? (
                              <img
                                src={task.ownerPhoto}
                                alt={task.ownerName}
                                className="h-6 w-6 rounded-full border border-foreground object-cover grayscale"
                              />
                            ) : (
                              <span
                                aria-label={task.ownerName}
                                className="flex h-6 w-6 items-center justify-center rounded-full border border-foreground bg-background text-[10px] font-extrabold"
                              >
                                {task.ownerInitials}
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                onClick={() => onAddTask(col.id)}
                className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 border border-dashed border-foreground/60 bg-background px-3 text-sm font-bold text-foreground hover:border-foreground hover:bg-muted"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                <span>Add task</span>
              </button>
            </section>
          );
        })}
      </div>
    </section>
  );
}
