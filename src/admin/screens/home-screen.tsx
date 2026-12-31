import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  adminApi,
  type ClientDto,
  type HomeSummaryDto,
  type PaymentDto,
  type TaskDto,
} from "../api";
import { EventCard } from "../components/event-card";
import {
  KitEmptyPanel,
  KitErrorPanel,
  KitLoadingBlock,
} from "../components/state-panels";
import { StatsCards } from "../components/stats-cards";
import { useWorkspace } from "../context/workspace-context";
import {
  dateKeyToIstDisplay,
  findOverlappingEventIds,
  formatInr,
  getIstDateKey,
} from "../lib/format";
import type { MeetingEvent, StatCardDatum } from "../lib/ui-types";
import {
  CLIENT_STAGE_LABELS,
  firstName,
  formatDateKey,
} from "../lib/workspace-helpers";

export default function HomeScreen() {
  const {
    currentUser,
    teamUsers,
    clients,
    refreshTick,
    onUnauthorized,
    navigateWithIntent,
    bumpRefresh,
    showBanner,
  } = useWorkspace();

  const [home, setHome] = useState<HomeSummaryDto | null>(null);
  const [myWeekTasks, setMyWeekTasks] = useState<TaskDto[]>([]);
  const [overduePayments, setOverduePayments] = useState<PaymentDto[]>([]);
  const [followUps, setFollowUps] = useState<ClientDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadHome = useCallback(async () => {
    setError(null);
    const [homeRes, tasksRes, overdueRes, clientsRes] = await Promise.all([
      adminApi.home.get(),
      adminApi.tasks.list({
        owner_id: currentUser.id,
        pageSize: 50,
        sortBy: "due_date",
        sortDir: "asc",
      }),
      adminApi.payments.list({
        overdue: true,
        direction: "income",
        pageSize: 20,
        sortBy: "due_date",
        sortDir: "asc",
      }),
      adminApi.clients.list({
        pageSize: 50,
        sortBy: "next_follow_up",
        sortDir: "asc",
      }),
    ]);

    if (
      (!homeRes.ok && homeRes.status === 401) ||
      (!tasksRes.ok && tasksRes.status === 401) ||
      (!overdueRes.ok && overdueRes.status === 401) ||
      (!clientsRes.ok && clientsRes.status === 401)
    ) {
      onUnauthorized();
      return;
    }

    if (!homeRes.ok) {
      setError(homeRes.message);
      setLoading(false);
      return;
    }

    setHome(homeRes.data);
    if (tasksRes.ok) setMyWeekTasks(tasksRes.data.items);
    if (overdueRes.ok) setOverduePayments(overdueRes.data.items);
    if (clientsRes.ok) {
      const todayKey = homeRes.data.today_key;
      setFollowUps(
        clientsRes.data.items.filter(
          (c) =>
            c.stage !== "won" &&
            c.stage !== "lost" &&
            c.next_follow_up !== null &&
            c.next_follow_up <= todayKey,
        ),
      );
    }
    setLoading(false);
  }, [currentUser.id, onUnauthorized]);

  useEffect(() => {
    void loadHome();
  }, [loadHome, refreshTick]);

  const userNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of teamUsers) map.set(u.id, firstName(u.name));
    return map;
  }, [teamUsers]);

  const clientNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of clients) map.set(c.id, c.business_name);
    return map;
  }, [clients]);

  const todayKey = home?.today_key ?? getIstDateKey(new Date());
  const weekStart = home?.week_start_key ?? todayKey;
  const weekEnd = home?.week_end_key ?? todayKey;

  const myTasksDueThisWeek = useMemo(
    () =>
      myWeekTasks.filter(
        (t) =>
          t.status !== "done" &&
          t.due_date !== null &&
          t.due_date >= weekStart &&
          t.due_date <= weekEnd,
      ),
    [myWeekTasks, weekStart, weekEnd],
  );

  const myTasksToday = useMemo(
    () =>
      myWeekTasks
        .filter((t) => t.due_date !== null && t.due_date <= todayKey)
        .sort((a, b) => {
          if (a.status === "done" && b.status !== "done") return 1;
          if (a.status !== "done" && b.status === "done") return -1;
          return (a.due_date ?? "").localeCompare(b.due_date ?? "");
        }),
    [myWeekTasks, todayKey],
  );

  const todaysMeetings = useMemo<MeetingEvent[]>(() => {
    if (!home) return [];
    return home.upcoming_meetings
      .filter((m) => getIstDateKey(m.starts_at) === todayKey)
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
      .map((m) => {
        const attendees = m.attendee_ids
          .map((id) => userNameMap.get(id))
          .filter(Boolean)
          .join(", ");
        const clientName = m.client_id ? clientNameMap.get(m.client_id) : undefined;
        return {
          id: m.id,
          title: m.title,
          startAt: m.starts_at,
          endAt: m.ends_at,
          location: m.place || (clientName ? `${clientName}` : "Online"),
          meetLink: m.meet_link ?? undefined,
          attendees: attendees || undefined,
        };
      });
  }, [home, todayKey, userNameMap, clientNameMap]);

  const overlapIds = useMemo(
    () => findOverlappingEventIds(todaysMeetings),
    [todaysMeetings],
  );

  const statCards = useMemo<StatCardDatum[]>(() => {
    if (!home) return [];
    return [
      {
        id: "open-leads",
        label: "Open leads",
        value: home.stats.open_leads,
        format: "number",
        icon: "users",
        changePercent: null,
        chartKind: "bars",
        series: [Math.max(1, home.stats.open_leads)],
      },
      {
        id: "active-projects",
        label: "Active projects",
        value: home.stats.active_projects,
        format: "number",
        icon: "projects",
        changePercent: null,
        chartKind: "line",
        series: [Math.max(0, home.stats.active_projects)],
      },
      {
        id: "my-week-tasks",
        label: "My tasks due this week",
        value: myTasksDueThisWeek.length,
        format: "number",
        icon: "tasks",
        changePercent: null,
        chartKind: "bars",
        series: [Math.max(0, myTasksDueThisWeek.length)],
      },
      {
        id: "payments-pending",
        label: "Payments pending",
        value: home.stats.pending_payments_inr,
        format: "currency",
        icon: "rupee",
        changePercent: null,
        chartKind: "line",
        series: [Math.max(0, home.stats.pending_payments_inr)],
      },
    ];
  }, [home, myTasksDueThisWeek.length]);

  const handleToggleTask = async (task: TaskDto) => {
    const nextStatus: TaskDto["status"] = task.status === "done" ? "todo" : "done";
    const previous = myWeekTasks;
    setTogglingId(task.id);
    setMyWeekTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)),
    );

    const res = await adminApi.tasks.update(task.id, {
      updated_at: task.updated_at,
      status: nextStatus,
    });
    setTogglingId(null);

    if (!res.ok) {
      setMyWeekTasks(previous);
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      showBanner(`Could not update task: ${res.message}`);
      return;
    }

    setMyWeekTasks((prev) =>
      prev.map((t) => (t.id === task.id ? res.data.item : t)),
    );
    bumpRefresh();
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      {/* Greeting */}
      <div className="flex flex-col gap-1 border-b border-border pb-5">
        <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
          {dateKeyToIstDisplay(todayKey)} · Asia/Kolkata
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          Hello, {firstName(currentUser.name)}.
        </h1>
        <p className="text-sm text-muted-foreground sm:text-base">
          Here is everything that needs your attention today.
        </p>
      </div>

      {/* 4 Stats Cards */}
      <StatsCards
        title="Studio snapshot"
        updatedLabel={`Updated for ${formatDateKey(todayKey)}`}
        showRangeSwitch={false}
        cards={statCards}
        loading={loading}
        error={error}
        onRetry={() => {
          setLoading(true);
          void loadHome();
        }}
      />

      {/* Primary today grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* My tasks for today */}
        <section aria-label="My tasks for today" className="admin-panel flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold tracking-tight">
                My tasks for today
              </h2>
              <p className="text-xs text-muted-foreground">
                Due today or overdue ({myTasksToday.filter((t) => t.status !== "done").length} open)
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateWithIntent({ route: "tasks", kind: "open" })}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-xs font-extrabold uppercase tracking-[0.06em] hover:underline"
            >
              <span>All tasks</span>
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>

          {loading ? (
            <KitLoadingBlock label="Loading today's tasks" rows={3} />
          ) : error ? (
            <KitErrorPanel message={error} onRetry={() => void loadHome()} />
          ) : myTasksToday.length === 0 ? (
            <KitEmptyPanel
              title="All clear for today"
              description="No tasks assigned to you are due today or overdue."
              actionLabel="Add task"
              onAction={() =>
                navigateWithIntent({
                  route: "tasks",
                  kind: "create",
                  prefill: { dateKey: todayKey },
                })
              }
            />
          ) : (
            <ul className="divide-y divide-border" role="list">
              {myTasksToday.map((task) => {
                const done = task.status === "done";
                const overdue = !done && task.is_overdue;
                return (
                  <li
                    key={task.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={done}
                        disabled={togglingId === task.id}
                        aria-label={`Mark "${task.title}" as ${done ? "not done" : "done"}`}
                        onClick={() => void handleToggleTask(task)}
                        className={cn(
                          "mt-0.5 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border-2 border-foreground transition-colors",
                          done
                            ? "bg-foreground text-background"
                            : "bg-background text-foreground hover:bg-muted",
                        )}
                      >
                        {done ? <Check aria-hidden="true" className="h-4 w-4" /> : null}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          navigateWithIntent({
                            route: "tasks",
                            kind: "open",
                            entityId: task.id,
                          })
                        }
                        className="min-w-0 cursor-pointer text-left"
                      >
                        <p
                          className={cn(
                            "break-words text-sm font-bold",
                            done && "line-through opacity-55",
                          )}
                        >
                          {task.title}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {overdue ? (
                            <span className="font-extrabold text-foreground">
                              Overdue ·{" "}
                            </span>
                          ) : null}
                          Due {formatDateKey(task.due_date)}
                        </p>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Follow-ups due or overdue */}
        <section
          aria-label="Follow-ups due or overdue"
          className="admin-panel flex flex-col gap-4 p-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold tracking-tight">
                Follow-ups due
              </h2>
              <p className="text-xs text-muted-foreground">
                Leads and clients due today or overdue
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateWithIntent({ route: "clients", kind: "open" })}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-xs font-extrabold uppercase tracking-[0.06em] hover:underline"
            >
              <span>Clients</span>
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>

          {loading ? (
            <KitLoadingBlock label="Loading follow-ups" rows={3} />
          ) : error ? (
            <KitErrorPanel message={error} onRetry={() => void loadHome()} />
          ) : followUps.length === 0 ? (
            <KitEmptyPanel
              title="No follow-ups due"
              description="Every open lead is scheduled for a future date."
            />
          ) : (
            <ul className="divide-y divide-border" role="list">
              {followUps.map((client) => {
                const overdue =
                  client.next_follow_up !== null && client.next_follow_up < todayKey;
                return (
                  <li key={client.id} className="py-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        navigateWithIntent({
                          route: "clients",
                          kind: "open",
                          entityId: client.id,
                        })
                      }
                      className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 py-1 text-left hover:bg-muted/50"
                    >
                      <div className="min-w-0">
                        <p className="break-words text-sm font-bold text-foreground">
                          {client.business_name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {CLIENT_STAGE_LABELS[client.stage]}
                          {client.contact_person ? ` · ${client.contact_person}` : ""}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 whitespace-nowrap border px-2 py-0.5 text-xs tabular-nums",
                          overdue
                            ? "border-foreground bg-foreground font-extrabold text-background"
                            : "border-border bg-muted font-bold text-foreground",
                        )}
                      >
                        {overdue ? "Overdue · " : "Today · "}
                        {formatDateKey(client.next_follow_up)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Today's meetings */}
      <section aria-label="Today's meetings" className="admin-panel flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight">
              Today&apos;s meetings
            </h2>
            <p className="text-xs text-muted-foreground">
              {todaysMeetings.length} scheduled for {formatDateKey(todayKey)} (IST)
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateWithIntent({ route: "meetings", kind: "open" })}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-xs font-extrabold uppercase tracking-[0.06em] hover:underline"
          >
            <span>Calendar</span>
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>

        {loading ? (
          <KitLoadingBlock label="Loading today's meetings" rows={2} />
        ) : error ? (
          <KitErrorPanel message={error} onRetry={() => void loadHome()} />
        ) : todaysMeetings.length === 0 ? (
          <KitEmptyPanel
            title="No meetings today"
            description="Your calendar is free today."
            actionLabel="Schedule meeting"
            onAction={() =>
              navigateWithIntent({
                route: "meetings",
                kind: "create",
                prefill: { dateKey: todayKey },
              })
            }
          />
        ) : (
          <div className="flex flex-col gap-3">
            {todaysMeetings.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                overlapping={overlapIds.has(event.id)}
                onOpen={() =>
                  navigateWithIntent({
                    route: "meetings",
                    kind: "open",
                    entityId: event.id,
                  })
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* Payments overdue */}
      <section aria-label="Payments overdue" className="admin-panel flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight">
              Payments overdue
            </h2>
            <p className="text-xs text-muted-foreground">
              {overduePayments.length} pending invoice
              {overduePayments.length === 1 ? "" : "s"} past due date
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateWithIntent({ route: "money", kind: "open" })}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-xs font-extrabold uppercase tracking-[0.06em] hover:underline"
          >
            <span>Money</span>
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>

        {loading ? (
          <KitLoadingBlock label="Loading overdue payments" rows={2} />
        ) : error ? (
          <KitErrorPanel message={error} onRetry={() => void loadHome()} />
        ) : overduePayments.length === 0 ? (
          <KitEmptyPanel
            title="No overdue payments"
            description="All client invoices are paid or not yet due."
          />
        ) : (
          <ul className="divide-y divide-border" role="list">
            {overduePayments.map((payment) => {
              const clientName = payment.client_id
                ? clientNameMap.get(payment.client_id)
                : null;
              return (
                <li key={payment.id} className="py-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      navigateWithIntent({
                        route: "money",
                        kind: "open",
                        entityId: payment.id,
                      })
                    }
                    className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 py-1 text-left hover:bg-muted/50"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold text-foreground">
                        {clientName ?? payment.reference ?? "Invoice"}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        <span className="font-extrabold text-foreground">Overdue</span> · Due{" "}
                        {formatDateKey(payment.due_date)}
                        {payment.reference ? ` · ${payment.reference}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-extrabold tabular-nums">
                      {formatInr(payment.amount_inr)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
