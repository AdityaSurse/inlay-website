import { z } from "zod";
import {
  type AdminDataRepository,
  type MeetingRecord,
  type MutationResult,
  type ResourceName,
} from "./data-repo.js";
import type { MeetingEmailSender } from "./meeting-email.js";
import {
  buildCancelNotificationPlan,
  buildCreateNotificationPlan,
  buildUpdateNotificationPlan,
  dispatchMeetingNotifications,
  type MeetingNotificationRepo,
  type MeetingNotificationResultItem,
} from "./meeting-notifications.js";
import {
  CLIENT_SORT_COLUMNS,
  CLIENT_STAGES,
  MEETING_SORT_COLUMNS,
  PAYMENT_DIRECTIONS,
  PAYMENT_SORT_COLUMNS,
  PAYMENT_STATUSES,
  PROJECT_SORT_COLUMNS,
  PROJECT_STATUSES,
  TASK_PRIORITIES,
  TASK_SORT_COLUMNS,
  TASK_STATUSES,
  clientCreateSchema,
  clientUpdateSchema,
  isoTimestampSchema,
  meetingCreateSchema,
  meetingUpdateSchema,
  parseListQuery,
  paymentCreateSchema,
  paymentUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
  taskCreateSchema,
  taskUpdateSchema,
  uuidSchema,
} from "./schemas.js";
import { getIstCurrentMonthRange } from "./time.js";

const RESOURCE_NAMES = new Set<ResourceName>([
  "clients",
  "projects",
  "tasks",
  "meetings",
  "payments",
]);

export interface DataRouteInput {
  method: string;
  path: string;
  query: URLSearchParams;
  actorId: string;
  nowMs: number;
  requestId?: string;
  env?: Record<string, string | undefined>;
  dataRepo: AdminDataRepository;
  meetingNotifyRepo?: MeetingNotificationRepo;
  meetingEmailSender?: MeetingEmailSender;
  readJson: () => Promise<{ ok: true; data: unknown } | { ok: false; response: Response }>;
  json: (
    status: number,
    body: Record<string, unknown>,
    extraHeaders?: Record<string, string>,
  ) => Response;
}

const retryNotificationsSchema = z
  .object({
    notification_ids: z.array(uuidSchema).max(20).optional(),
  })
  .strict();

function badRequest(json: DataRouteInput["json"], message: string): Response {
  return json(400, { ok: false, error: "validation_error", message });
}

function firstZodIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request data.";
  if (issue.code === "unrecognized_keys") {
    return `Unknown field(s): ${issue.keys.join(", ")}.`;
  }
  const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
  return `${path}${issue.message}`;
}

function mapMutationResult<T>(
  json: DataRouteInput["json"],
  result: MutationResult<T>,
  status: number = 200,
): Response {
  if (result.outcome === "not_found") {
    return json(404, { ok: false, error: "not_found", message: "Record not found." });
  }
  if (result.outcome === "bad_request") {
    return badRequest(json, result.message);
  }
  if (result.outcome === "conflict") {
    return json(409, {
      ok: false,
      error: "conflict",
      message: "Someone else updated this record. Review the latest version before saving.",
      current: result.current,
    });
  }
  return json(status, { ok: true, item: result.record });
}

function parseOptionalEnum<T extends string>(
  raw: string | null,
  allowed: readonly T[],
  label: string,
): { ok: true; value?: T } | { ok: false; message: string } {
  if (raw === null || raw === "") return { ok: true, value: undefined };
  if (!allowed.includes(raw as T)) {
    return { ok: false, message: `Invalid ${label} filter.` };
  }
  return { ok: true, value: raw as T };
}

function parseOptionalUuid(
  raw: string | null,
  label: string,
): { ok: true; value?: string } | { ok: false; message: string } {
  if (raw === null || raw === "") return { ok: true, value: undefined };
  const parsed = uuidSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, message: `Invalid ${label} filter.` };
  }
  return { ok: true, value: parsed.data };
}

/**
 * Handles all Phase 6 dashboard data routes. Returns null if path does not match.
 * Always called AFTER the Phase 5 session + must_change_password gate.
 */
export async function dispatchAdminDataRoute(
  input: DataRouteInput,
): Promise<Response | null> {
  const {
    method,
    path,
    query,
    actorId,
    nowMs,
    requestId,
    env,
    dataRepo,
    meetingNotifyRepo,
    meetingEmailSender,
    readJson,
    json,
  } = input;

  // 1. GET /api/admin/users (names, roles, photo keys only)
  if (path === "/users") {
    if (method !== "GET") {
      return json(
        405,
        { ok: false, error: "method_not_allowed", message: "Method not allowed." },
        { Allow: "GET" },
      );
    }
    const items = await dataRepo.listTeamUsers();
    return json(200, { ok: true, items });
  }

  // 2. GET /api/admin/home
  if (path === "/home") {
    if (method !== "GET") {
      return json(
        405,
        { ok: false, error: "method_not_allowed", message: "Method not allowed." },
        { Allow: "GET" },
      );
    }
    const summary = await dataRepo.getHomeSummary(nowMs);
    return json(200, { ok: true, ...summary });
  }

  // 3. GET /api/admin/money/summary?year=2026
  if (path === "/money/summary") {
    if (method !== "GET") {
      return json(
        405,
        { ok: false, error: "method_not_allowed", message: "Method not allowed." },
        { Allow: "GET" },
      );
    }
    const rawYear = query.get("year");
    let year = getIstCurrentMonthRange(nowMs).year;
    if (rawYear !== null && rawYear !== "") {
      if (!/^\d{4}$/.test(rawYear) || Number(rawYear) < 2000 || Number(rawYear) > 2100) {
        return badRequest(json, "year must be a 4-digit year between 2000 and 2100.");
      }
      year = Number(rawYear);
    }
    const summary = await dataRepo.getMoneySummary(year);
    return json(200, { ok: true, ...summary });
  }

  // 4. GET /api/admin/search?q=...
  if (path === "/search") {
    if (method !== "GET") {
      return json(
        405,
        { ok: false, error: "method_not_allowed", message: "Method not allowed." },
        { Allow: "GET" },
      );
    }
    const q = (query.get("q") ?? "").trim().slice(0, 120);
    const results = await dataRepo.search(q);
    return json(200, { ok: true, query: q, results });
  }

  // 5. Resource routes: /:resource, /:resource/:id, /:resource/:id/archive, /:resource/:id/restore
  const segments = path.split("/").filter(Boolean);
  const resourceRaw = segments[0] as ResourceName | undefined;
  if (!resourceRaw || !RESOURCE_NAMES.has(resourceRaw)) {
    return null;
  }
  const resource: ResourceName = resourceRaw;

  // Collection: /:resource
  if (segments.length === 1) {
    if (method === "GET") {
      if (resource === "clients") {
        const list = parseListQuery(query, CLIENT_SORT_COLUMNS, "updated_at", "desc");
        if (!list.ok) return badRequest(json, list.message);
        const stage = parseOptionalEnum(query.get("stage"), CLIENT_STAGES, "stage");
        if (!stage.ok) return badRequest(json, stage.message);
        const owner = parseOptionalUuid(query.get("owner_id"), "owner_id");
        if (!owner.ok) return badRequest(json, owner.message);
        const result = await dataRepo.listClients(list.params, {
          stage: stage.value,
          owner_id: owner.value,
        });
        return json(200, { ok: true, ...result });
      }
      if (resource === "projects") {
        const list = parseListQuery(query, PROJECT_SORT_COLUMNS, "updated_at", "desc");
        if (!list.ok) return badRequest(json, list.message);
        const status = parseOptionalEnum(query.get("status"), PROJECT_STATUSES, "status");
        if (!status.ok) return badRequest(json, status.message);
        const client = parseOptionalUuid(query.get("client_id"), "client_id");
        if (!client.ok) return badRequest(json, client.message);
        const owner = parseOptionalUuid(query.get("owner_id"), "owner_id");
        if (!owner.ok) return badRequest(json, owner.message);
        const result = await dataRepo.listProjects(list.params, {
          status: status.value,
          client_id: client.value,
          owner_id: owner.value,
        });
        return json(200, { ok: true, ...result });
      }
      if (resource === "tasks") {
        const list = parseListQuery(query, TASK_SORT_COLUMNS, "position", "asc");
        if (!list.ok) return badRequest(json, list.message);
        const status = parseOptionalEnum(query.get("status"), TASK_STATUSES, "status");
        if (!status.ok) return badRequest(json, status.message);
        const priority = parseOptionalEnum(query.get("priority"), TASK_PRIORITIES, "priority");
        if (!priority.ok) return badRequest(json, priority.message);
        const owner = parseOptionalUuid(query.get("owner_id"), "owner_id");
        if (!owner.ok) return badRequest(json, owner.message);
        const project = parseOptionalUuid(query.get("project_id"), "project_id");
        if (!project.ok) return badRequest(json, project.message);
        const client = parseOptionalUuid(query.get("client_id"), "client_id");
        if (!client.ok) return badRequest(json, client.message);
        const result = await dataRepo.listTasks(
          list.params,
          {
            status: status.value,
            priority: priority.value,
            owner_id: owner.value,
            project_id: project.value,
            client_id: client.value,
          },
          nowMs,
        );
        return json(200, { ok: true, ...result });
      }
      if (resource === "meetings") {
        const list = parseListQuery(query, MEETING_SORT_COLUMNS, "starts_at", "asc");
        if (!list.ok) return badRequest(json, list.message);
        const client = parseOptionalUuid(query.get("client_id"), "client_id");
        if (!client.ok) return badRequest(json, client.message);
        const fromRaw = query.get("from");
        const toRaw = query.get("to");
        if (fromRaw && !isoTimestampSchema.safeParse(fromRaw).success) {
          return badRequest(json, "Invalid from timestamp.");
        }
        if (toRaw && !isoTimestampSchema.safeParse(toRaw).success) {
          return badRequest(json, "Invalid to timestamp.");
        }
        const result = await dataRepo.listMeetings(list.params, {
          client_id: client.value,
          from: fromRaw || undefined,
          to: toRaw || undefined,
        });
        return json(200, { ok: true, ...result });
      }
      // payments
      const list = parseListQuery(query, PAYMENT_SORT_COLUMNS, "created_at", "desc");
      if (!list.ok) return badRequest(json, list.message);
      const direction = parseOptionalEnum(query.get("direction"), PAYMENT_DIRECTIONS, "direction");
      if (!direction.ok) return badRequest(json, direction.message);
      const status = parseOptionalEnum(query.get("status"), PAYMENT_STATUSES, "status");
      if (!status.ok) return badRequest(json, status.message);
      const client = parseOptionalUuid(query.get("client_id"), "client_id");
      if (!client.ok) return badRequest(json, client.message);
      const project = parseOptionalUuid(query.get("project_id"), "project_id");
      if (!project.ok) return badRequest(json, project.message);
      const overdueParam = query.get("overdue");
      const overdue = overdueParam === "true" || overdueParam === "1";
      const result = await dataRepo.listPayments(
        list.params,
        {
          direction: direction.value,
          status: status.value,
          overdue,
          client_id: client.value,
          project_id: project.value,
        },
        nowMs,
      );
      return json(200, { ok: true, ...result });
    }

    if (method === "POST") {
      const parsedBody = await readJson();
      if (!parsedBody.ok) return parsedBody.response;

      if (resource === "clients") {
        const v = clientCreateSchema.safeParse(parsedBody.data);
        if (!v.success) return badRequest(json, firstZodIssue(v.error));
        const item = await dataRepo.createClient(v.data, actorId, nowMs);
        return json(201, { ok: true, item });
      }
      if (resource === "projects") {
        const v = projectCreateSchema.safeParse(parsedBody.data);
        if (!v.success) return badRequest(json, firstZodIssue(v.error));
        const item = await dataRepo.createProject(v.data, actorId, nowMs);
        return json(201, { ok: true, item });
      }
      if (resource === "tasks") {
        const v = taskCreateSchema.safeParse(parsedBody.data);
        if (!v.success) return badRequest(json, firstZodIssue(v.error));
        const item = await dataRepo.createTask(v.data, actorId, nowMs);
        return json(201, { ok: true, item });
      }
      if (resource === "meetings") {
        const v = meetingCreateSchema.safeParse(parsedBody.data);
        if (!v.success) return badRequest(json, firstZodIssue(v.error));
        const { notify_by_email, ...meetingData } = v.data;
        const item = await dataRepo.createMeeting(meetingData, actorId, nowMs);
        let notifications: MeetingNotificationResultItem[] = [];
        if (notify_by_email !== false && meetingNotifyRepo && env) {
          const plan = buildCreateNotificationPlan(item, actorId, nowMs);
          notifications = await dispatchMeetingNotifications({
            meeting: item,
            plan,
            actorId,
            nowMs,
            repo: meetingNotifyRepo,
            env,
            emailSender: meetingEmailSender,
            requestId,
          });
        }
        return json(201, { ok: true, item, notifications });
      }
      const v = paymentCreateSchema.safeParse(parsedBody.data);
      if (!v.success) return badRequest(json, firstZodIssue(v.error));
      const item = await dataRepo.createPayment(v.data, actorId, nowMs);
      return json(201, { ok: true, item });
    }

    return json(
      405,
      { ok: false, error: "method_not_allowed", message: "Method not allowed." },
      { Allow: "GET, POST" },
    );
  }

  // Validate ID segment
  const idRaw = segments[1]!;
  const idCheck = uuidSchema.safeParse(idRaw);
  if (!idCheck.success) {
    return badRequest(json, "Invalid record ID.");
  }
  const id = idCheck.data;

  // Item: /:resource/:id
  if (segments.length === 2) {
    if (method === "GET") {
      const item =
        resource === "clients"
          ? await dataRepo.getClient(id)
          : resource === "projects"
            ? await dataRepo.getProject(id)
            : resource === "tasks"
              ? await dataRepo.getTask(id, nowMs)
              : resource === "meetings"
                ? await dataRepo.getMeeting(id)
                : await dataRepo.getPayment(id, nowMs);
      if (!item) {
        return json(404, { ok: false, error: "not_found", message: "Record not found." });
      }
      return json(200, { ok: true, item });
    }

    if (method === "PATCH") {
      const parsedBody = await readJson();
      if (!parsedBody.ok) return parsedBody.response;

      if (resource === "clients") {
        const v = clientUpdateSchema.safeParse(parsedBody.data);
        if (!v.success) return badRequest(json, firstZodIssue(v.error));
        const { updated_at, ...patch } = v.data;
        return mapMutationResult(
          json,
          await dataRepo.updateClient(id, updated_at, patch, actorId, nowMs),
        );
      }
      if (resource === "projects") {
        const v = projectUpdateSchema.safeParse(parsedBody.data);
        if (!v.success) return badRequest(json, firstZodIssue(v.error));
        const { updated_at, ...patch } = v.data;
        return mapMutationResult(
          json,
          await dataRepo.updateProject(id, updated_at, patch, actorId, nowMs),
        );
      }
      if (resource === "tasks") {
        const v = taskUpdateSchema.safeParse(parsedBody.data);
        if (!v.success) return badRequest(json, firstZodIssue(v.error));
        const { updated_at, ...patch } = v.data;
        return mapMutationResult(
          json,
          await dataRepo.updateTask(id, updated_at, patch, actorId, nowMs),
        );
      }
      if (resource === "meetings") {
        const v = meetingUpdateSchema.safeParse(parsedBody.data);
        if (!v.success) return badRequest(json, firstZodIssue(v.error));
        const { updated_at, notify_by_email, ...patch } = v.data;
        const before =
          notify_by_email !== false && meetingNotifyRepo
            ? await dataRepo.getMeeting(id)
            : null;
        const result = await dataRepo.updateMeeting(id, updated_at, patch, actorId, nowMs);
        if (result.outcome !== "ok") {
          return mapMutationResult(json, result);
        }
        let notifications: MeetingNotificationResultItem[] = [];
        if (notify_by_email !== false && before && meetingNotifyRepo && env) {
          const currentSeq = await meetingNotifyRepo.getMeetingSequence(id);
          const { plan, shouldIncrementSequence } = buildUpdateNotificationPlan(
            before,
            result.record,
            actorId,
            currentSeq + 1,
            nowMs,
          );
          if (plan.length > 0) {
            if (shouldIncrementSequence) {
              const newSeq = await meetingNotifyRepo.incrementMeetingSequence(id);
              for (const p of plan) {
                if (p.type !== "invite" || p.sequence > currentSeq) {
                  p.sequence = newSeq;
                  p.idempotencyKey = `${id}:${p.userId}:${p.type}:seq${newSeq}`;
                }
              }
            }
            notifications = await dispatchMeetingNotifications({
              meeting: result.record,
              plan,
              actorId,
              nowMs,
              repo: meetingNotifyRepo,
              env,
              emailSender: meetingEmailSender,
              requestId,
            });
          }
        }
        return json(200, { ok: true, item: result.record, notifications });
      }
      const v = paymentUpdateSchema.safeParse(parsedBody.data);
      if (!v.success) return badRequest(json, firstZodIssue(v.error));
      const { updated_at, ...patch } = v.data;
      return mapMutationResult(
        json,
        await dataRepo.updatePayment(id, updated_at, patch, actorId, nowMs),
      );
    }

    return json(
      405,
      { ok: false, error: "method_not_allowed", message: "Method not allowed." },
      { Allow: "GET, PATCH" },
    );
  }

  // Action: /:resource/:id/archive or /:resource/:id/restore
  if (segments.length === 3 && (segments[2] === "archive" || segments[2] === "restore")) {
    if (method !== "POST") {
      return json(
        405,
        { ok: false, error: "method_not_allowed", message: "Method not allowed." },
        { Allow: "POST" },
      );
    }
    const archive = segments[2] === "archive";
    const beforeMeeting =
      archive && resource === "meetings" && meetingNotifyRepo
        ? await dataRepo.getMeeting(id)
        : null;
    const result = await dataRepo.setArchived(resource, id, archive, actorId, nowMs);
    if (result.outcome !== "ok") {
      return mapMutationResult(json, result);
    }
    if (archive && resource === "meetings" && beforeMeeting && meetingNotifyRepo && env) {
      const nextSeq = await meetingNotifyRepo.incrementMeetingSequence(id);
      const plan = buildCancelNotificationPlan(beforeMeeting, actorId, nextSeq, nowMs);
      const notifications = await dispatchMeetingNotifications({
        meeting: beforeMeeting,
        plan,
        actorId,
        nowMs,
        repo: meetingNotifyRepo,
        env,
        emailSender: meetingEmailSender,
        requestId,
      });
      return json(200, { ok: true, item: result.record, notifications });
    }
    return json(200, { ok: true, item: result.record });
  }

  // Action: POST /meetings/:id/notifications/retry
  if (
    resource === "meetings" &&
    segments.length === 4 &&
    segments[2] === "notifications" &&
    segments[3] === "retry"
  ) {
    if (method !== "POST") {
      return json(
        405,
        { ok: false, error: "method_not_allowed", message: "Method not allowed." },
        { Allow: "POST" },
      );
    }
    if (!meetingNotifyRepo || !env) {
      return json(500, {
        ok: false,
        error: "internal_error",
        message: "Email notifications are not configured.",
      });
    }
    const parsedBody = await readJson();
    if (!parsedBody.ok) return parsedBody.response;
    const v = retryNotificationsSchema.safeParse(parsedBody.data);
    if (!v.success) return badRequest(json, firstZodIssue(v.error));

    const meeting: MeetingRecord | null = await dataRepo.getMeeting(id);
    if (!meeting) {
      return json(404, { ok: false, error: "not_found", message: "Meeting not found." });
    }

    const failedRows = await meetingNotifyRepo.listFailedNotifications(
      id,
      v.data.notification_ids,
    );
    if (failedRows.length === 0) {
      return json(200, { ok: true, notifications: [] });
    }

    const retryBatch = nowMs;
    const plan = failedRows.map((row) => ({
      userId: row.user_id,
      type: row.email_type,
      sequence: row.sequence,
      idempotencyKey: `${meeting.id}:${row.user_id}:${row.email_type}:seq${row.sequence}:retry:${retryBatch}:${row.id}`,
    }));

    const notifications = await dispatchMeetingNotifications({
      meeting,
      plan,
      actorId,
      nowMs,
      repo: meetingNotifyRepo,
      env,
      emailSender: meetingEmailSender,
      requestId,
    });
    return json(200, { ok: true, notifications });
  }

  return null;
}
