import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Archive, CheckSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  adminApi,
  type MeetingDto,
  type MeetingNotificationItem,
} from "../api";
import { AdminCalendar } from "../components/calendar";
import {
  ConflictResolver,
  type ConflictFieldRow,
} from "../components/conflict-resolver";
import { EventCard } from "../components/event-card";
import { RecordDrawer } from "../components/record-drawer";
import { KitEmptyPanel } from "../components/state-panels";
import { useWorkspace } from "../context/workspace-context";
import {
  findOverlappingEventIds,
  formatDuration,
  formatIstDate,
  formatIstTime,
} from "../lib/format";
import type { MeetingEvent } from "../lib/ui-types";
import {
  combineIstDateAndTimeToIso,
  emptyToNull,
  firstName,
  getTodayIstKey,
  splitIsoToIstDateAndTime,
} from "../lib/workspace-helpers";

interface MeetingFormState {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  attendee_ids: string[];
  client_id: string;
  place: string;
  meet_link: string;
  notes: string;
  decisions: string;
  notify_by_email: boolean;
}

function defaultForm(dateKey?: string, defaultAttendeeIds: string[] = []): MeetingFormState {
  return {
    title: "",
    date: dateKey ?? getTodayIstKey(),
    startTime: "11:00",
    endTime: "11:30",
    attendee_ids: [...defaultAttendeeIds],
    client_id: "",
    place: "",
    meet_link: "",
    notes: "",
    decisions: "",
    notify_by_email: true,
  };
}

function toFormState(m: MeetingDto): MeetingFormState {
  const start = splitIsoToIstDateAndTime(m.starts_at);
  const end = splitIsoToIstDateAndTime(m.ends_at);
  return {
    title: m.title,
    date: start.date,
    startTime: start.time,
    endTime: end.time,
    attendee_ids: [...m.attendee_ids],
    client_id: m.client_id ?? "",
    place: m.place ?? "",
    meet_link: m.meet_link ?? "",
    notes: m.notes ?? "",
    decisions: m.decisions ?? "",
    notify_by_email: true,
  };
}

function meetingConflictRows(
  draft: MeetingFormState,
  latest: MeetingDto,
): ConflictFieldRow[] {
  const lStart = splitIsoToIstDateAndTime(latest.starts_at);
  const lEnd = splitIsoToIstDateAndTime(latest.ends_at);
  const pairs: Array<[string, string, string]> = [
    ["Title", draft.title, latest.title],
    ["Date", draft.date, lStart.date],
    ["Time", `${draft.startTime}–${draft.endTime}`, `${lStart.time}–${lEnd.time}`],
    ["Place", draft.place, latest.place ?? ""],
    ["Meet link", draft.meet_link, latest.meet_link ?? ""],
    ["Notes", draft.notes, latest.notes ?? ""],
    ["Decisions", draft.decisions, latest.decisions ?? ""],
  ];
  return pairs
    .filter(([, a, b]) => a.trim() !== b.trim())
    .map(([label, yours, latestVal]) => ({ label, yours, latest: latestVal }));
}

export default function MeetingsScreen() {
  const {
    currentUser,
    teamUsers,
    clients,
    refreshTick,
    intent,
    clearIntent,
    navigateWithIntent,
    bumpRefresh,
    onUnauthorized,
    archiveWithUndo,
    showBanner,
  } = useWorkspace();

  const [meetings, setMeetings] = useState<MeetingDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [drawerMode, setDrawerMode] = useState<"closed" | "detail" | "create" | "edit">("closed");
  const [selected, setSelected] = useState<MeetingDto | null>(null);
  const [form, setForm] = useState<MeetingFormState>(() =>
    defaultForm(undefined, teamUsers.map((u) => u.id)),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<MeetingDto | null>(null);
  const [decisionsDraft, setDecisionsDraft] = useState("");
  const [savingDecisions, setSavingDecisions] = useState(false);
  const [notifySummary, setNotifySummary] = useState<{
    meetingId: string;
    items: MeetingNotificationItem[];
  } | null>(null);
  const [retryingNotify, setRetryingNotify] = useState(false);

  const loadMeetings = useCallback(async () => {
    setError(null);
    const res = await adminApi.meetings.list({
      pageSize: 50,
      sortBy: "starts_at",
      sortDir: "asc",
    });
    if (!res.ok) {
      if (res.status === 401) return onUnauthorized();
      setError(res.message);
      setLoading(false);
      return;
    }
    setMeetings(res.data.items);
    setLoading(false);
  }, [onUnauthorized]);

  useEffect(() => {
    void loadMeetings();
  }, [loadMeetings, refreshTick]);

  const openDetail = useCallback((meeting: MeetingDto) => {
    setSelected(meeting);
    setDecisionsDraft(meeting.decisions ?? "");
    setConflict(null);
    setFormError(null);
    setDrawerMode("detail");
  }, []);

  const openCreate = useCallback(
    (dateKey?: string) => {
      setSelected(null);
      setForm(defaultForm(dateKey, teamUsers.map((u) => u.id)));
      setConflict(null);
      setFormError(null);
      setDrawerMode("create");
    },
    [teamUsers],
  );

  const openEdit = useCallback((meeting: MeetingDto) => {
    setSelected(meeting);
    setForm(toFormState(meeting));
    setConflict(null);
    setFormError(null);
    setDrawerMode("edit");
  }, []);

  useEffect(() => {
    if (!intent || intent.route !== "meetings") return;
    if (intent.kind === "create") {
      openCreate(intent.prefill?.dateKey);
      clearIntent();
      return;
    }
    if (intent.entityId) {
      const local = meetings.find((m) => m.id === intent.entityId);
      if (local) {
        openDetail(local);
        clearIntent();
      } else if (!loading) {
        adminApi.meetings.get(intent.entityId).then((res) => {
          if (res.ok) openDetail(res.data.item);
          clearIntent();
        });
      }
    } else {
      clearIntent();
    }
  }, [intent, meetings, loading, openCreate, openDetail, clearIntent]);

  const userNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of teamUsers) map.set(u.id, u.name);
    return map;
  }, [teamUsers]);

  const clientMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of clients) map.set(c.id, c.business_name);
    return map;
  }, [clients]);

  const toEvent = useCallback(
    (m: MeetingDto): MeetingEvent => {
      const attendees = m.attendee_ids
        .map((id) => userNameMap.get(id))
        .filter((n): n is string => Boolean(n))
        .map(firstName)
        .join(", ");
      const clientName = m.client_id ? clientMap.get(m.client_id) : undefined;
      return {
        id: m.id,
        title: m.title,
        startAt: m.starts_at,
        endAt: m.ends_at,
        location: m.place || clientName || "Online",
        meetLink: m.meet_link ?? undefined,
        attendees: attendees || undefined,
      };
    },
    [userNameMap, clientMap],
  );

  const calendarEvents = useMemo(
    () => meetings.map(toEvent),
    [meetings, toEvent],
  );

  const overlapIds = useMemo(
    () => findOverlappingEventIds(calendarEvents),
    [calendarEvents],
  );

  const nowMs = Date.now();
  const upcoming = useMemo(
    () =>
      meetings
        .filter((m) => Date.parse(m.ends_at) >= nowMs)
        .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)),
    [meetings, nowMs],
  );
  const past = useMemo(
    () =>
      meetings
        .filter((m) => Date.parse(m.ends_at) < nowMs)
        .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at)),
    [meetings, nowMs],
  );

  const submitForm = async (overrideUpdatedAt?: string) => {
    if (!form.title.trim()) {
      setFormError("Meeting title is required.");
      return;
    }
    if (!form.date || !form.startTime || !form.endTime) {
      setFormError("Date, start time, and end time are required.");
      return;
    }
    const startsIso = combineIstDateAndTimeToIso(form.date, form.startTime);
    const endsIso = combineIstDateAndTimeToIso(form.date, form.endTime);
    if (Date.parse(endsIso) <= Date.parse(startsIso)) {
      setFormError("End time must be after start time.");
      return;
    }
    const trimmedLink = form.meet_link.trim();
    if (trimmedLink && !trimmedLink.startsWith("https://")) {
      setFormError("Meet link must start with https://");
      return;
    }

    setSaving(true);
    setFormError(null);

    const payload = {
      title: form.title.trim(),
      starts_at: startsIso,
      ends_at: endsIso,
      place: emptyToNull(form.place),
      meet_link: trimmedLink || null,
      client_id: form.client_id || null,
      notes: emptyToNull(form.notes),
      decisions: emptyToNull(form.decisions),
      attendee_ids: form.attendee_ids,
      notify_by_email: form.notify_by_email,
    };

    if (drawerMode === "create") {
      const res = await adminApi.meetings.create(payload);
      setSaving(false);
      if (!res.ok) {
        if (res.status === 401) return onUnauthorized();
        setFormError(res.message);
        return;
      }
      setMeetings((prev) => [...prev, res.data.item]);
      if (res.data.notifications && res.data.notifications.length > 0) {
        setNotifySummary({
          meetingId: res.data.item.id,
          items: res.data.notifications,
        });
      } else {
        setNotifySummary(null);
      }
      bumpRefresh();
      openDetail(res.data.item);
      return;
    }

    if (!selected) {
      setSaving(false);
      return;
    }

    const res = await adminApi.meetings.update(selected.id, {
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
    setMeetings((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    if (res.data.notifications && res.data.notifications.length > 0) {
      setNotifySummary({
        meetingId: updated.id,
        items: res.data.notifications,
      });
    }
    bumpRefresh();
    openDetail(updated);
  };

  const handleRetryNotifications = async () => {
    if (!notifySummary) return;
    const failedIds = notifySummary.items
      .filter((n) => n.status === "failed")
      .map((n) => n.id);
    if (failedIds.length === 0) return;

    setRetryingNotify(true);
    const res = await adminApi.meetings.retryNotifications(
      notifySummary.meetingId,
      failedIds,
    );
    setRetryingNotify(false);
    if (!res.ok) {
      if (res.status === 401) return onUnauthorized();
      showBanner(`Could not resend emails: ${res.message}`);
      return;
    }
    setNotifySummary({
      meetingId: notifySummary.meetingId,
      items: res.data.notifications,
    });
  };

  const handleSaveDecisions = async () => {
    if (!selected) return;
    setSavingDecisions(true);
    setFormError(null);
    const res = await adminApi.meetings.update(selected.id, {
      updated_at: selected.updated_at,
      decisions: emptyToNull(decisionsDraft),
    });
    setSavingDecisions(false);

    if (!res.ok) {
      if (res.status === 401) return onUnauthorized();
      if (res.status === 409 && res.current) {
        setSelected(res.current);
        setDecisionsDraft(res.current.decisions ?? "");
        setFormError("Someone else updated this meeting. Please review and save again.");
        return;
      }
      setFormError(res.message);
      return;
    }

    const updated = res.data.item;
    setSelected(updated);
    setMeetings((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    bumpRefresh();
    showBanner("Decisions saved.");
  };

  const handleTurnDecisionIntoTask = (decisionLine?: string) => {
    if (!selected) return;
    const raw = (decisionLine ?? decisionsDraft).trim();
    const firstLine = raw.split(/\r?\n/)[0]?.replace(/^[-*•\d.)\s]+/, "").trim() ?? "";
    navigateWithIntent({
      route: "tasks",
      kind: "create",
      prefill: {
        clientId: selected.client_id ?? undefined,
        title: firstLine || `Follow up: ${selected.title}`,
        description: `From meeting "${selected.title}" (${formatIstDate(selected.starts_at)}).`,
      },
    });
  };

  const handleArchive = async (meeting: MeetingDto) => {
    await archiveWithUndo("meetings", meeting.id, meeting.title, () => {
      if (selected?.id === meeting.id) setDrawerMode("closed");
      void loadMeetings();
    });
  };

  const toggleAttendee = (id: string) => {
    setForm((prev) => ({
      ...prev,
      attendee_ids: prev.attendee_ids.includes(id)
        ? prev.attendee_ids.filter((x) => x !== id)
        : [...prev.attendee_ids, id],
    }));
  };

  const decisionLines = decisionsDraft
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <div className="flex flex-col gap-1 border-b border-border pb-4">
        <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
          Schedule (IST)
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight">Meetings</h1>
        <p className="text-sm text-muted-foreground">
          Calendar, notes, meeting links, and decisions that turn straight into tasks.
        </p>
      </div>

      {/* Email notification status banner */}
      {notifySummary && notifySummary.items.length > 0 ? (
        <div
          role="status"
          className="flex flex-col gap-3 border-2 border-foreground bg-muted px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-1">
            <p className="font-extrabold">
              {notifySummary.items.some((i) => i.status === "failed")
                ? "Some meeting emails could not be sent."
                : notifySummary.items.every((i) => i.status === "dry_run")
                  ? "Preview / local mode — logged who would be emailed:"
                  : "Meeting email notifications:"}
            </p>
            <ul className="flex flex-wrap gap-2 text-xs font-semibold">
              {notifySummary.items.map((item) => (
                <li
                  key={item.id}
                  className={cn(
                    "border px-2 py-0.5",
                    item.status === "failed"
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-foreground",
                  )}
                >
                  {item.name} · {item.email_type} ·{" "}
                  {item.status === "dry_run" ? "logged (not sent)" : item.status}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {notifySummary.items.some((i) => i.status === "failed") ? (
              <Button
                type="button"
                loading={retryingNotify}
                onClick={() => void handleRetryNotifications()}
                className="admin-btn-compact"
              >
                Send again
              </Button>
            ) : null}
            <button
              type="button"
              onClick={() => setNotifySummary(null)}
              className="min-h-11 cursor-pointer px-2 text-xs font-extrabold underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {/* Calendar on top */}
      <AdminCalendar
        events={calendarEvents}
        todayKey={getTodayIstKey()}
        loading={loading}
        error={error}
        onAddMeeting={(dateKey) => openCreate(dateKey)}
        onOpenMeeting={(event) => {
          const found = meetings.find((m) => m.id === event.id);
          if (found) openDetail(found);
        }}
        onRetry={() => {
          setLoading(true);
          void loadMeetings();
        }}
      />

      {/* Upcoming */}
      <section aria-label="Upcoming meetings" className="flex flex-col gap-3">
        <h2 className="text-xl font-extrabold tracking-tight">
          Upcoming ({upcoming.length})
        </h2>
        {upcoming.length === 0 ? (
          <KitEmptyPanel
            title="No upcoming meetings"
            description="Schedule a call or internal sync using the button above."
          />
        ) : (
          <div className="flex flex-col gap-3">
            {upcoming.map((m) => (
              <EventCard
                key={m.id}
                event={toEvent(m)}
                overlapping={overlapIds.has(m.id)}
                onOpen={() => openDetail(m)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Past */}
      <section aria-label="Past meetings" className="flex flex-col gap-3">
        <h2 className="text-xl font-extrabold tracking-tight">
          Past ({past.length})
        </h2>
        {past.length === 0 ? (
          <KitEmptyPanel
            title="No past meetings"
            description="Completed meetings and their decisions will appear here."
          />
        ) : (
          <div className="flex flex-col gap-3">
            {past.map((m) => (
              <EventCard
                key={m.id}
                event={toEvent(m)}
                overlapping={overlapIds.has(m.id)}
                onOpen={() => openDetail(m)}
              />
            ))}
          </div>
        )}
      </section>

      <RecordDrawer
        open={drawerMode !== "closed"}
        eyebrow={
          drawerMode === "create"
            ? "New meeting"
            : drawerMode === "edit"
              ? "Edit meeting"
              : "Meeting details"
        }
        title={drawerMode === "create" ? "Schedule meeting" : selected?.title || "Meeting"}
        subtitle={
          drawerMode === "detail" && selected
            ? `${formatIstDate(selected.starts_at)} · ${formatIstTime(selected.starts_at)} – ${formatIstTime(selected.ends_at)} (${formatDuration(selected.starts_at, selected.ends_at)})`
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
                Edit meeting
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
                form="meeting-form"
                loading={saving}
                className="admin-btn-compact"
              >
                {drawerMode === "create" ? "Create meeting" : "Save changes"}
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

            <dl className="grid grid-cols-1 gap-3 border-b border-border pb-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Place
                </dt>
                <dd className="font-semibold">{selected.place || "Online"}</dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Client
                </dt>
                <dd className="font-semibold">
                  {selected.client_id ? clientMap.get(selected.client_id) ?? "—" : "—"}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  People
                </dt>
                <dd className="font-semibold">
                  {selected.attendee_ids.length > 0
                    ? selected.attendee_ids
                        .map((id) => userNameMap.get(id))
                        .filter(Boolean)
                        .join(", ")
                    : "—"}
                </dd>
              </div>
              {selected.meet_link && selected.meet_link.startsWith("https://") ? (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                    Meet link
                  </dt>
                  <dd className="break-all">
                    <a
                      href={selected.meet_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold underline"
                    >
                      {selected.meet_link}
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>

            <div className="space-y-1.5">
              <h3 className="text-xs font-extrabold uppercase tracking-[0.08em] text-muted-foreground">
                Notes
              </h3>
              <p className="whitespace-pre-wrap break-words text-sm">
                {selected.notes || "No notes yet."}
              </p>
            </div>

            {/* Decisions box + Turn into task */}
            <div className="flex flex-col gap-3 border-2 border-foreground bg-muted/40 p-4">
              <Field>
                <FieldLabel htmlFor="meeting-decisions-box">Decisions</FieldLabel>
                <Textarea
                  id="meeting-decisions-box"
                  rows={4}
                  value={decisionsDraft}
                  onChange={(e) => setDecisionsDraft(e.target.value)}
                  placeholder="Write each decision on its own line…"
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  loading={savingDecisions}
                  onClick={() => void handleSaveDecisions()}
                  className="admin-btn-compact"
                >
                  Save decisions
                </Button>
                <Button
                  type="button"
                  onClick={() => handleTurnDecisionIntoTask()}
                  className="btn-line admin-btn-compact inline-flex items-center gap-1.5"
                >
                  <CheckSquare aria-hidden="true" className="h-4 w-4" />
                  <span>Turn into task</span>
                </Button>
              </div>
              {decisionLines.length > 1 ? (
                <div className="space-y-1.5 border-t border-border pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                    Quick task from a line
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {decisionLines.map((line, idx) => (
                      <li key={idx} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium">{line}</span>
                        <button
                          type="button"
                          onClick={() => handleTurnDecisionIntoTask(line)}
                          className="min-h-11 shrink-0 cursor-pointer border border-foreground bg-background px-2.5 font-bold hover:bg-foreground hover:text-background"
                        >
                          Make task
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <form
            id="meeting-form"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void submitForm();
            }}
            className="flex flex-col gap-4"
          >
            {conflict ? (
              <ConflictResolver
                fields={meetingConflictRows(form, conflict)}
                submitting={saving}
                onUseLatest={() => {
                  setSelected(conflict);
                  setForm(toFormState(conflict));
                  setConflict(null);
                  setMeetings((prev) =>
                    prev.map((m) => (m.id === conflict.id ? conflict : m)),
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
              <FieldLabel htmlFor="meet-title">Title *</FieldLabel>
              <Input
                id="meet-title"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="meet-date">Date (IST) *</FieldLabel>
                <Input
                  id="meet-date"
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="meet-start">Start *</FieldLabel>
                <Input
                  id="meet-start"
                  type="time"
                  required
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="meet-end">End *</FieldLabel>
                <Input
                  id="meet-end"
                  type="time"
                  required
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                />
              </Field>
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="text-base font-semibold">People</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {teamUsers.map((u) => {
                  const checked = form.attendee_ids.includes(u.id);
                  return (
                    <label
                      key={u.id}
                      className="flex min-h-11 cursor-pointer items-center gap-2.5 border border-border px-3 text-sm font-semibold hover:border-foreground"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAttendee(u.id)}
                        className="h-4 w-4 accent-black"
                      />
                      <span className="truncate">{u.name}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="meet-client">Client</FieldLabel>
                <select
                  id="meet-client"
                  value={form.client_id}
                  onChange={(e) => setForm({ ...form, client_id: e.target.value })}
                  className="field h-13 px-3 text-base"
                >
                  <option value="">Internal / none</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.business_name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="meet-place">Place</FieldLabel>
                <Input
                  id="meet-place"
                  placeholder="Google Meet, studio, café…"
                  value={form.place}
                  onChange={(e) => setForm({ ...form, place: e.target.value })}
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="meet-link">Meet link (https://)</FieldLabel>
              <Input
                id="meet-link"
                type="url"
                placeholder="https://meet.google.com/…"
                value={form.meet_link}
                onChange={(e) => setForm({ ...form, meet_link: e.target.value })}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="meet-notes">Notes</FieldLabel>
              <Textarea
                id="meet-notes"
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="meet-decisions">Decisions</FieldLabel>
              <Textarea
                id="meet-decisions"
                rows={3}
                value={form.decisions}
                onChange={(e) => setForm({ ...form, decisions: e.target.value })}
              />
            </Field>

            <div className="flex items-center justify-between gap-4 border border-border px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground">Notify by email</p>
                <p className="text-xs text-muted-foreground">
                  Send calendar invites or updates to other selected co-founders (production only).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.notify_by_email}
                onClick={() =>
                  setForm({ ...form, notify_by_email: !form.notify_by_email })
                }
                className={cn(
                  "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 border-2 px-3 text-xs font-extrabold uppercase tracking-[0.06em] transition-colors",
                  form.notify_by_email
                    ? "border-foreground bg-foreground text-background"
                    : "border-foreground bg-background text-foreground",
                )}
              >
                {form.notify_by_email ? "On" : "Off"}
              </button>
            </div>
          </form>
        )}
      </RecordDrawer>
    </div>
  );
}
