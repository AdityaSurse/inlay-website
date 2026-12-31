import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { DAILY_NOTIFY_LIMIT, getUtcDayStartIso } from "../enquiries-repo.js";
import { EMAIL_TIMEOUT_MS } from "../email.js";
import type { MeetingRecord } from "./data-repo.js";
import {
  buildMeetingEmail,
  createResendMeetingEmailSender,
  formatIstDayAndDate,
  formatIstTimeLabel,
  type MeetingEmailSender,
  type MeetingEmailType,
  type MeetingFieldChange,
} from "./meeting-email.js";

export type MeetingEmailStatus = "pending" | "sent" | "failed" | "skipped" | "dry_run";

export interface MeetingNotificationRecipient {
  id: string;
  name: string;
  email: string;
  is_active: boolean;
}

export interface MeetingNotificationResultItem {
  id: string;
  user_id: string;
  name: string;
  email_type: MeetingEmailType;
  status: MeetingEmailStatus;
}

export interface PlannedNotification {
  userId: string;
  type: MeetingEmailType;
  sequence: number;
  changes?: MeetingFieldChange[];
  idempotencyKey: string;
}

export interface MeetingNotificationRepo {
  getMeetingSequence(meetingId: string): Promise<number>;
  incrementMeetingSequence(meetingId: string): Promise<number>;
  getActiveUsersByIds(ids: string[]): Promise<MeetingNotificationRecipient[]>;
  getUserNameById(id: string): Promise<string | null>;
  getClientNameById(id: string): Promise<string | null>;
  getCombinedDailySendCount(nowMs: number): Promise<number>;
  claimEmailSlot(input: {
    meetingId: string;
    userId: string;
    emailType: MeetingEmailType;
    sequence: number;
    idempotencyKey: string;
    initialStatus: "pending" | "skipped" | "dry_run";
    nowMs: number;
  }): Promise<{ id: string } | null>;
  updateEmailStatus(id: string, status: Exclude<MeetingEmailStatus, "pending">, nowMs: number): Promise<void>;
  listFailedNotifications(
    meetingId: string,
    notificationIds?: string[],
  ): Promise<
    Array<{
      id: string;
      meeting_id: string;
      user_id: string;
      email_type: MeetingEmailType;
      sequence: number;
    }>
  >;
}

export function isMeetingAlreadyOver(endsAtIso: string, nowMs: number): boolean {
  const endMs = Date.parse(endsAtIso);
  return !Number.isFinite(endMs) || endMs <= nowMs;
}

function norm(val: string | null | undefined): string {
  return (val ?? "").trim();
}

/**
 * Checks ONLY material fields requested for meeting notifications:
 * title, date/time (starts_at / ends_at), place, and meet_link.
 * Notes and decisions deliberately return no changes.
 */
export function diffMeetingMaterialFields(
  before: MeetingRecord,
  after: MeetingRecord,
): MeetingFieldChange[] {
  const changes: MeetingFieldChange[] = [];

  if (norm(before.title) !== norm(after.title)) {
    changes.push({ label: "Title", before: before.title, after: after.title });
  }

  const startChanged = Date.parse(before.starts_at) !== Date.parse(after.starts_at);
  const endChanged = Date.parse(before.ends_at) !== Date.parse(after.ends_at);
  if (startChanged || endChanged) {
    const oldDate = formatIstDayAndDate(before.starts_at);
    const newDate = formatIstDayAndDate(after.starts_at);
    if (oldDate !== newDate) {
      changes.push({ label: "Date", before: oldDate, after: newDate });
    }
    const oldTime = `${formatIstTimeLabel(before.starts_at)} – ${formatIstTimeLabel(before.ends_at)} IST`;
    const newTime = `${formatIstTimeLabel(after.starts_at)} – ${formatIstTimeLabel(after.ends_at)} IST`;
    if (oldTime !== newTime) {
      changes.push({ label: "Time", before: oldTime, after: newTime });
    }
  }

  if (norm(before.place) !== norm(after.place)) {
    changes.push({
      label: "Place",
      before: before.place || "Online",
      after: after.place || "Online",
    });
  }

  if (norm(before.meet_link) !== norm(after.meet_link)) {
    changes.push({
      label: "Meet link",
      before: before.meet_link || "None",
      after: after.meet_link || "None",
    });
  }

  return changes;
}

export function buildCreateNotificationPlan(
  meeting: MeetingRecord,
  actorId: string,
  nowMs: number,
): PlannedNotification[] {
  if (isMeetingAlreadyOver(meeting.ends_at, nowMs)) return [];
  const unique = [...new Set(meeting.attendee_ids)].filter((uid) => uid !== actorId);
  return unique.map((userId) => ({
    userId,
    type: "invite",
    sequence: 0,
    idempotencyKey: `${meeting.id}:${userId}:invite:seq0`,
  }));
}

export function buildUpdateNotificationPlan(
  before: MeetingRecord,
  after: MeetingRecord,
  actorId: string,
  nextSequence: number,
  nowMs: number,
): { plan: PlannedNotification[]; shouldIncrementSequence: boolean } {
  if (isMeetingAlreadyOver(before.ends_at, nowMs) && isMeetingAlreadyOver(after.ends_at, nowMs)) {
    return { plan: [], shouldIncrementSequence: false };
  }

  const prevSet = new Set(before.attendee_ids);
  const nextSet = new Set(after.attendee_ids);
  const changes = diffMeetingMaterialFields(before, after);
  const hasMaterialChange = changes.length > 0;

  const added = [...nextSet].filter((id) => !prevSet.has(id) && id !== actorId);
  const removed = [...prevSet].filter((id) => !nextSet.has(id) && id !== actorId);
  const stayed = [...nextSet].filter((id) => prevSet.has(id) && id !== actorId);

  const seq = hasMaterialChange || removed.length > 0 ? nextSequence : nextSequence - 1;
  const plan: PlannedNotification[] = [];

  for (const userId of removed) {
    plan.push({
      userId,
      type: "cancel",
      sequence: Math.max(1, nextSequence),
      idempotencyKey: `${after.id}:${userId}:cancel:seq${Math.max(1, nextSequence)}`,
    });
  }

  for (const userId of added) {
    plan.push({
      userId,
      type: "invite",
      sequence: Math.max(0, seq),
      idempotencyKey: `${after.id}:${userId}:invite:seq${Math.max(0, seq)}`,
    });
  }

  if (hasMaterialChange) {
    for (const userId of stayed) {
      plan.push({
        userId,
        type: "update",
        sequence: Math.max(1, nextSequence),
        changes,
        idempotencyKey: `${after.id}:${userId}:update:seq${Math.max(1, nextSequence)}`,
      });
    }
  }

  return {
    plan,
    shouldIncrementSequence: hasMaterialChange || removed.length > 0,
  };
}

export function buildCancelNotificationPlan(
  meeting: MeetingRecord,
  actorId: string,
  nextSequence: number,
  nowMs: number,
): PlannedNotification[] {
  if (isMeetingAlreadyOver(meeting.ends_at, nowMs)) return [];
  const unique = [...new Set(meeting.attendee_ids)].filter((uid) => uid !== actorId);
  const seq = Math.max(1, nextSequence);
  return unique.map((userId) => ({
    userId,
    type: "cancel",
    sequence: seq,
    idempotencyKey: `${meeting.id}:${userId}:cancel:seq${seq}`,
  }));
}

export interface DispatchMeetingNotificationsInput {
  meeting: MeetingRecord;
  plan: PlannedNotification[];
  actorId: string;
  nowMs: number;
  repo: MeetingNotificationRepo;
  env: Record<string, string | undefined>;
  emailSender?: MeetingEmailSender;
  requestId?: string;
}

/**
 * Executes meeting notification emails AFTER the meeting is already saved in Postgres.
 * - Sends real emails ONLY when VERCEL_ENV === "production".
 * - On preview/local, logs only a metadata line (no addresses or meeting details) and records dry_run.
 * - Never throws on email failure — records status='failed' so the UI can show "Send again".
 * - Counts today's UTC sends together with public.enquiries against DAILY_NOTIFY_LIMIT (80).
 */
export async function dispatchMeetingNotifications(
  input: DispatchMeetingNotificationsInput,
): Promise<MeetingNotificationResultItem[]> {
  const { meeting, plan, actorId, nowMs, repo, env, requestId } = input;
  if (plan.length === 0) return [];

  const isProd = env.VERCEL_ENV === "production";
  const from = env.CONTACT_FROM_EMAIL?.trim() ?? "";
  const apiKey = env.RESEND_API_KEY?.trim() ?? "";
  const sender =
    input.emailSender ?? (apiKey ? createResendMeetingEmailSender(apiKey) : null);

  const userIds = [...new Set(plan.map((p) => p.userId))];
  const [recipients, arrangedByName, clientName] = await Promise.all([
    repo.getActiveUsersByIds(userIds),
    repo.getUserNameById(actorId),
    meeting.client_id ? repo.getClientNameById(meeting.client_id) : Promise.resolve(null),
  ]);

  const recipientMap = new Map(recipients.filter((u) => u.is_active).map((u) => [u.id, u]));
  const actorLabel = arrangedByName || "Inlay Team";
  const results: MeetingNotificationResultItem[] = [];

  // Preview / local: never send real emails and never log addresses or meeting details.
  if (!isProd) {
    for (const item of plan) {
      const user = recipientMap.get(item.userId);
      if (!user) continue;
      const claimed = await repo.claimEmailSlot({
        meetingId: meeting.id,
        userId: user.id,
        emailType: item.type,
        sequence: item.sequence,
        idempotencyKey: item.idempotencyKey,
        initialStatus: "dry_run",
        nowMs,
      });
      if (!claimed) continue;
      results.push({
        id: claimed.id,
        user_id: user.id,
        name: user.name,
        email_type: item.type,
        status: "dry_run",
      });
    }
    if (results.length > 0) {
      console.info(
        JSON.stringify({
          requestId,
          stage: "meeting_email",
          mode: "dry_run",
          meetingId: meeting.id,
          count: results.length,
        }),
      );
    }
    return results;
  }

  let dailyCount = await repo.getCombinedDailySendCount(nowMs);

  for (const item of plan) {
    const user = recipientMap.get(item.userId);
    if (!user) continue;

    if (dailyCount >= DAILY_NOTIFY_LIMIT) {
      const claimed = await repo.claimEmailSlot({
        meetingId: meeting.id,
        userId: user.id,
        emailType: item.type,
        sequence: item.sequence,
        idempotencyKey: item.idempotencyKey,
        initialStatus: "skipped",
        nowMs,
      });
      if (claimed) {
        results.push({
          id: claimed.id,
          user_id: user.id,
          name: user.name,
          email_type: item.type,
          status: "skipped",
        });
      }
      continue;
    }

    const claimed = await repo.claimEmailSlot({
      meetingId: meeting.id,
      userId: user.id,
      emailType: item.type,
      sequence: item.sequence,
      idempotencyKey: item.idempotencyKey,
      initialStatus: "pending",
      nowMs,
    });
    // Double-click / already sent or pending — never send twice.
    if (!claimed) continue;

    if (!sender || !from) {
      await repo.updateEmailStatus(claimed.id, "failed", nowMs);
      results.push({
        id: claimed.id,
        user_id: user.id,
        name: user.name,
        email_type: item.type,
        status: "failed",
      });
      console.error(
        JSON.stringify({
          requestId,
          stage: "meeting_email",
          meetingId: meeting.id,
          emailType: item.type,
          status: "failed",
          reason: !from ? "missing_CONTACT_FROM_EMAIL" : "missing_RESEND_API_KEY",
        }),
      );
      continue;
    }

    dailyCount += 1;
    try {
      const message = buildMeetingEmail(
        {
          meetingId: meeting.id,
          title: meeting.title,
          startsAtIso: meeting.starts_at,
          endsAtIso: meeting.ends_at,
          place: meeting.place,
          meetLink: meeting.meet_link,
          clientName,
          arrangedByName: actorLabel,
          recipientEmail: user.email,
          recipientName: user.name,
          type: item.type,
          sequence: item.sequence,
          changes: item.changes,
          idempotencyKey: item.idempotencyKey,
          from,
        },
        new Date(nowMs).toISOString(),
      );

      await sender.send(message, EMAIL_TIMEOUT_MS);
      await repo.updateEmailStatus(claimed.id, "sent", nowMs);
      results.push({
        id: claimed.id,
        user_id: user.id,
        name: user.name,
        email_type: item.type,
        status: "sent",
      });
    } catch (err) {
      dailyCount -= 1;
      await repo.updateEmailStatus(claimed.id, "failed", nowMs);
      results.push({
        id: claimed.id,
        user_id: user.id,
        name: user.name,
        email_type: item.type,
        status: "failed",
      });
      const errName =
        typeof err === "object" && err !== null && "name" in err
          ? String((err as { name: unknown }).name)
          : "Error";
      console.error(
        JSON.stringify({
          requestId,
          stage: "meeting_email",
          meetingId: meeting.id,
          emailType: item.type,
          status: "failed",
          errorName: errName,
        }),
      );
    }
  }

  return results;
}

const DEFAULT_TIMEOUT_MS = 5_000;

export function createNeonMeetingNotificationRepo(
  databaseUrl: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): MeetingNotificationRepo {
  async function run<T>(
    fn: (sql: ReturnType<typeof neon<false, false>>) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const sql = neon(databaseUrl, { fetchOptions: { signal: controller.signal } });
      return await fn(sql);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async getMeetingSequence(meetingId) {
      const rows = (await run((sql) =>
        sql.query(
          `SELECT sequence FROM dashboard.meetings WHERE id = $1::uuid LIMIT 1`,
          [meetingId],
        ),
      )) as Array<{ sequence: number }>;
      return Number(rows[0]?.sequence ?? 0);
    },

    async incrementMeetingSequence(meetingId) {
      const rows = (await run((sql) =>
        sql.query(
          `UPDATE dashboard.meetings
           SET sequence = sequence + 1
           WHERE id = $1::uuid
           RETURNING sequence`,
          [meetingId],
        ),
      )) as Array<{ sequence: number }>;
      return Number(rows[0]?.sequence ?? 1);
    },

    async getActiveUsersByIds(ids) {
      if (ids.length === 0) return [];
      const rows = (await run((sql) =>
        sql.query(
          `SELECT id, name, email, is_active
           FROM dashboard.users
           WHERE id = ANY($1::uuid[]) AND is_active = true`,
          [ids],
        ),
      )) as Array<Record<string, unknown>>;
      return rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        email: String(r.email),
        is_active: Boolean(r.is_active),
      }));
    },

    async getUserNameById(id) {
      const rows = (await run((sql) =>
        sql.query(`SELECT name FROM dashboard.users WHERE id = $1::uuid LIMIT 1`, [id]),
      )) as Array<{ name: string }>;
      return rows[0]?.name ?? null;
    },

    async getClientNameById(id) {
      const rows = (await run((sql) =>
        sql.query(
          `SELECT business_name FROM dashboard.clients WHERE id = $1::uuid LIMIT 1`,
          [id],
        ),
      )) as Array<{ business_name: string }>;
      return rows[0]?.business_name ?? null;
    },

    async getCombinedDailySendCount(nowMs) {
      const utcStart = getUtcDayStartIso(nowMs);
      const rows = (await run((sql) =>
        sql.query(
          `SELECT
             (SELECT count(*)::int FROM public.enquiries
              WHERE created_at >= $1::timestamptz AND notify_status IN ('sent', 'pending'))
             +
             (SELECT count(*)::int FROM dashboard.meeting_emails
              WHERE created_at >= $1::timestamptz AND status IN ('sent', 'pending'))
             AS total`,
          [utcStart],
        ),
      )) as Array<{ total: number }>;
      return Number(rows[0]?.total ?? 0);
    },

    async claimEmailSlot(input) {
      const id = randomUUID();
      const nowIso = new Date(input.nowMs).toISOString();
      const rows = (await run((sql) =>
        sql.query(
          `INSERT INTO dashboard.meeting_emails
             (id, meeting_id, user_id, email_type, sequence, idempotency_key, status, created_at, sent_at)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4::text, $5::int, $6::text, $7::text, $8::timestamptz,
                   CASE WHEN $7::text = 'sent' THEN $8::timestamptz ELSE NULL END)
           ON CONFLICT (idempotency_key) DO NOTHING
           RETURNING id`,
          [
            id,
            input.meetingId,
            input.userId,
            input.emailType,
            input.sequence,
            input.idempotencyKey,
            input.initialStatus,
            nowIso,
          ],
        ),
      )) as Array<{ id: string }>;
      return rows[0] ? { id: String(rows[0].id) } : null;
    },

    async updateEmailStatus(id, status, nowMs) {
      const nowIso = new Date(nowMs).toISOString();
      await run((sql) =>
        sql.query(
          `UPDATE dashboard.meeting_emails
           SET status = $2::text,
               sent_at = CASE WHEN $2::text = 'sent' THEN $3::timestamptz ELSE sent_at END
           WHERE id = $1::uuid`,
          [id, status, nowIso],
        ),
      );
    },

    async listFailedNotifications(meetingId, notificationIds) {
      const rows = (await run((sql) =>
        notificationIds && notificationIds.length > 0
          ? sql.query(
              `SELECT id, meeting_id, user_id, email_type, sequence
               FROM dashboard.meeting_emails
               WHERE meeting_id = $1::uuid AND status = 'failed' AND id = ANY($2::uuid[])`,
              [meetingId, notificationIds],
            )
          : sql.query(
              `SELECT id, meeting_id, user_id, email_type, sequence
               FROM dashboard.meeting_emails
               WHERE meeting_id = $1::uuid AND status = 'failed'`,
              [meetingId],
            ),
      )) as Array<Record<string, unknown>>;
      return rows.map((r) => ({
        id: String(r.id),
        meeting_id: String(r.meeting_id),
        user_id: String(r.user_id),
        email_type: r.email_type as MeetingEmailType,
        sequence: Number(r.sequence),
      }));
    },
  };
}
