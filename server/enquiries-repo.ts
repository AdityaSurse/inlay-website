import { createHash, createHmac, randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";

export const RATE_LIMIT_MAX = 5;
export const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
export const DAILY_NOTIFY_LIMIT = 80;
export const DB_TIMEOUT_MS = 5_000;

export type DeploymentEnvironment = "production" | "preview" | "development";
export type NotifyStatus = "pending" | "sent" | "failed" | "skipped";

export interface EnquiryInsertInput {
  name: string;
  email: string;
  message: string;
  environment: DeploymentEnvironment;
  ipHash: string;
}

export type SaveEnquiryResult =
  | {
      outcome: "saved";
      id: string;
      createdAt: Date;
      notifyStatus: "pending" | "skipped";
    }
  | { outcome: "duplicate" }
  | { outcome: "rate_limited"; retryAfterSeconds: number };

export interface EnquiryRepository {
  saveEnquiry(input: EnquiryInsertInput, nowMs: number): Promise<SaveEnquiryResult>;
  updateNotifyStatus(id: string, notifyStatus: Exclude<NotifyStatus, "pending">): Promise<void>;
}

interface SaveQueryRow {
  is_duplicate: boolean;
  is_inserted: boolean;
  inserted_id: string | null;
  inserted_created_at: Date | string | null;
  inserted_notify_status: "pending" | "skipped" | null;
  recent_count: number;
  window_oldest_at: Date | string | null;
}

const SAVE_ENQUIRY_SQL = `
  WITH recent_dup AS (
    SELECT id
    FROM enquiries
    WHERE lower(email) = lower($2::text)
      AND message = $3::text
      AND created_at >= $6::timestamptz
    LIMIT 1
  ),
  recent_by_ip AS (
    SELECT created_at
    FROM enquiries
    WHERE ip_hash = $5::text
      AND created_at >= $7::timestamptz
    ORDER BY created_at ASC
  ),
  rate_state AS (
    SELECT
      count(*)::int AS recent_count,
      (
        SELECT created_at
        FROM recent_by_ip
        OFFSET GREATEST((SELECT count(*) FROM recent_by_ip) - $8::int, 0)
        LIMIT 1
      ) AS window_oldest_at
    FROM recent_by_ip
  ),
  daily_notify AS (
    SELECT count(*)::int AS notify_count
    FROM enquiries
    WHERE created_at >= $10::timestamptz
      AND notify_status IN ('sent', 'pending')
  ),
  inserted AS (
    INSERT INTO enquiries (id, name, email, message, environment, ip_hash, notify_status)
    SELECT
      $9::uuid,
      $1::text,
      $2::text,
      $3::text,
      $4::text,
      $5::text,
      CASE
        WHEN (SELECT notify_count FROM daily_notify) >= $11::int THEN 'skipped'
        ELSE 'pending'
      END
    WHERE NOT EXISTS (SELECT 1 FROM recent_dup)
      AND (SELECT recent_count FROM rate_state) < $8::int
    RETURNING id, created_at, notify_status
  )
  SELECT
    EXISTS (SELECT 1 FROM recent_dup) AS is_duplicate,
    EXISTS (SELECT 1 FROM inserted) AS is_inserted,
    (SELECT id FROM inserted) AS inserted_id,
    (SELECT created_at FROM inserted) AS inserted_created_at,
    (SELECT notify_status FROM inserted) AS inserted_notify_status,
    (SELECT recent_count FROM rate_state) AS recent_count,
    (SELECT window_oldest_at FROM rate_state) AS window_oldest_at
`;

const UPDATE_NOTIFY_STATUS_SQL = `
  UPDATE enquiries
  SET notify_status = $2::text
  WHERE id = $1::uuid
`;

export function getUtcDayStartIso(nowMs: number): string {
  const date = new Date(nowMs);
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  ).toISOString();
}

export function extractClientIp(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for");
  if (vercelIp) {
    const first = vercelIp.split(",", 1)[0]?.trim();
    if (first) return first;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",", 1)[0]?.trim();
    if (first) return first;
  }

  return "unknown";
}

export function hashIp(ip: string, salt: string): string {
  return createHmac("sha256", salt).update(ip).digest("hex");
}

/**
 * Produces a collision-free, ASCII-hex advisory lock key without NUL bytes.
 * PostgreSQL text parameters reject U+0000 (SQLSTATE 22021).
 */
export function buildDedupeKey(email: string, message: string): string {
  return createHash("sha256")
    .update(email.toLowerCase())
    .update("\0")
    .update(message)
    .digest("hex");
}

export function getDeploymentEnvironment(
  vercelEnv: string | undefined,
): DeploymentEnvironment {
  if (vercelEnv === "production") return "production";
  if (vercelEnv === "preview") return "preview";
  return "development";
}

export function computeRetryAfterSeconds(
  oldestTimestampMs: number,
  nowMs: number,
  windowMs: number = RATE_LIMIT_WINDOW_MS,
): number {
  const maxSeconds = Math.ceil(windowMs / 1000);
  const remainingMs = oldestTimestampMs + windowMs - nowMs;
  return Math.min(maxSeconds, Math.max(1, Math.ceil(remainingMs / 1000)));
}

export function createNeonEnquiryRepository(
  databaseUrl: string,
  timeoutMs: number = DB_TIMEOUT_MS,
): EnquiryRepository {
  return {
    async saveEnquiry(
      input: EnquiryInsertInput,
      nowMs: number,
    ): Promise<SaveEnquiryResult> {
      const id = randomUUID();
      const duplicateCutoffIso = new Date(nowMs - DUPLICATE_WINDOW_MS).toISOString();
      const rateWindowCutoffIso = new Date(nowMs - RATE_LIMIT_WINDOW_MS).toISOString();
      const utcDayStartIso = getUtcDayStartIso(nowMs);
      const dedupeKey = buildDedupeKey(input.email, input.message);
      const dailyLockKey = `daily_notify:${utcDayStartIso.slice(0, 10)}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const sql = neon(databaseUrl, {
          fetchOptions: { signal: controller.signal },
        });

        const results = await sql.transaction((txn) => [
          txn.query("SET LOCAL statement_timeout = 5000"),
          txn.query(
            `SELECT
              pg_advisory_xact_lock(hashtextextended($1::text, 0)),
              pg_advisory_xact_lock(hashtextextended($2::text, 1)),
              pg_advisory_xact_lock(hashtextextended($3::text, 2))`,
            [input.ipHash, dedupeKey, dailyLockKey],
          ),
          txn.query(SAVE_ENQUIRY_SQL, [
            input.name,
            input.email,
            input.message,
            input.environment,
            input.ipHash,
            duplicateCutoffIso,
            rateWindowCutoffIso,
            RATE_LIMIT_MAX,
            id,
            utcDayStartIso,
            DAILY_NOTIFY_LIMIT,
          ]),
        ]);

        const rows = results[2] as SaveQueryRow[] | undefined;
        const row = rows?.[0];
        if (!row) {
          throw new Error("Missing transaction result");
        }

        if (row.is_duplicate) {
          return { outcome: "duplicate" };
        }

        if (row.is_inserted) {
          const createdAt =
            row.inserted_created_at instanceof Date
              ? row.inserted_created_at
              : row.inserted_created_at
                ? new Date(row.inserted_created_at)
                : new Date(nowMs);
          return {
            outcome: "saved",
            id: row.inserted_id ?? id,
            createdAt,
            notifyStatus: row.inserted_notify_status ?? "pending",
          };
        }

        const oldestMs =
          row.window_oldest_at instanceof Date
            ? row.window_oldest_at.getTime()
            : row.window_oldest_at
              ? Date.parse(String(row.window_oldest_at))
              : nowMs;

        return {
          outcome: "rate_limited",
          retryAfterSeconds: computeRetryAfterSeconds(
            Number.isFinite(oldestMs) ? oldestMs : nowMs,
            nowMs,
          ),
        };
      } finally {
        clearTimeout(timer);
      }
    },

    async updateNotifyStatus(
      id: string,
      notifyStatus: Exclude<NotifyStatus, "pending">,
    ): Promise<void> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const sql = neon(databaseUrl, {
          fetchOptions: { signal: controller.signal },
        });
        await sql.transaction((txn) => [
          txn.query("SET LOCAL statement_timeout = 5000"),
          txn.query(UPDATE_NOTIFY_STATUS_SQL, [id, notifyStatus]),
        ]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
