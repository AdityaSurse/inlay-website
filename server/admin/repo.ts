import { createHmac, randomUUID } from "node:crypto";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { SESSION_MAX_MS } from "./sessions.js";

export const ADMIN_DB_TIMEOUT_MS = 5_000;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_MAX_PER_EMAIL_IP = 5;
export const LOGIN_MAX_PER_IP = 20;

export interface AdminUserRecord {
  id: string;
  name: string;
  email: string;
  roleTitle: string;
  passwordHash: string;
  mustChangePassword: boolean;
  isActive: boolean;
  createdAt: Date;
  lastLoginAt: Date | null;
}

export interface AdminPublicUser {
  id: string;
  name: string;
  email: string;
  roleTitle: string;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

export interface AdminSessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
}

export interface ActiveSessionWithUser {
  session: AdminSessionRecord;
  user: AdminUserRecord;
}

export interface LoginRateLimitStatus {
  blocked: boolean;
  retryAfterSeconds: number;
}

export interface AdminAuthRepository {
  findUserByEmail(email: string): Promise<AdminUserRecord | null>;
  checkLoginRateLimit(
    emailHash: string,
    ipHash: string,
    nowMs: number,
  ): Promise<LoginRateLimitStatus>;
  recordLoginAttempt(
    emailHash: string,
    ipHash: string,
    succeeded: boolean,
    nowMs: number,
  ): Promise<void>;
  createSessionOnLogin(
    userId: string,
    tokenHash: string,
    nowMs: number,
  ): Promise<AdminSessionRecord>;
  findSessionByTokenHash(tokenHash: string): Promise<ActiveSessionWithUser | null>;
  touchSession(sessionId: string, nowMs: number): Promise<void>;
  deleteSessionById(sessionId: string): Promise<void>;
  updatePasswordAndRevokeOthers(
    userId: string,
    keepSessionId: string,
    newPasswordHash: string,
    nowMs: number,
  ): Promise<void>;
  recordActivity(
    userId: string | null,
    action: string,
    recordType: string,
    recordId: string | null,
  ): Promise<void>;
}

export function toPublicUser(user: AdminUserRecord): AdminPublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    roleTitle: user.roleTitle,
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
  };
}

export function hashLoginKey(value: string, salt: string): string {
  return createHmac("sha256", salt).update(value).digest("hex");
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function computeRetrySeconds(oldestMs: number, nowMs: number): number {
  const maxSeconds = Math.ceil(LOGIN_WINDOW_MS / 1000);
  const remainingMs = oldestMs + LOGIN_WINDOW_MS - nowMs;
  return Math.min(maxSeconds, Math.max(1, Math.ceil(remainingMs / 1000)));
}

interface RawUserRow {
  id: string;
  name: string;
  email: string;
  role_title: string;
  password_hash: string;
  must_change_password: boolean;
  is_active: boolean;
  created_at: Date | string;
  last_login_at: Date | string | null;
}

function mapUserRow(row: RawUserRow): AdminUserRecord {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    roleTitle: row.role_title,
    passwordHash: row.password_hash,
    mustChangePassword: row.must_change_password,
    isActive: row.is_active,
    createdAt: toDate(row.created_at),
    lastLoginAt: row.last_login_at ? toDate(row.last_login_at) : null,
  };
}

interface RawSessionJoinRow {
  session_id: string;
  session_user_id: string;
  session_token_hash: string;
  session_created_at: Date | string;
  session_last_seen_at: Date | string;
  session_expires_at: Date | string;
  user_id: string;
  user_name: string;
  user_email: string;
  user_role_title: string;
  user_password_hash: string;
  user_must_change_password: boolean;
  user_is_active: boolean;
  user_created_at: Date | string;
  user_last_login_at: Date | string | null;
}

export function createNeonAdminAuthRepository(
  databaseUrl: string,
  timeoutMs: number = ADMIN_DB_TIMEOUT_MS,
): AdminAuthRepository {
  async function runWithAbort<T>(
    fn: (sql: NeonQueryFunction<false, false>) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const sql = neon(databaseUrl, {
        fetchOptions: { signal: controller.signal },
      });
      return await fn(sql);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async findUserByEmail(email: string): Promise<AdminUserRecord | null> {
      const rows = (await runWithAbort((sql) =>
        sql.query(
          `SELECT id, name, email, role_title, password_hash, must_change_password, is_active, created_at, last_login_at
           FROM dashboard.users
           WHERE lower(email) = lower($1::text)
           LIMIT 1`,
          [email],
        ),
      )) as RawUserRow[];
      return rows[0] ? mapUserRow(rows[0]) : null;
    },

    async checkLoginRateLimit(
      emailHash: string,
      ipHash: string,
      nowMs: number,
    ): Promise<LoginRateLimitStatus> {
      const cutoffIso = new Date(nowMs - LOGIN_WINDOW_MS).toISOString();
      const rows = (await runWithAbort((sql) =>
        sql.query(
          `WITH failed AS (
             SELECT email_hash, ip_hash, created_at
             FROM dashboard.login_attempts
             WHERE succeeded = false
               AND created_at >= $3::timestamptz
               AND ip_hash = $2::text
           ),
           by_pair AS (
             SELECT count(*)::int AS cnt, min(created_at) AS oldest_at
             FROM failed
             WHERE email_hash = $1::text
           ),
           by_ip AS (
             SELECT count(*)::int AS cnt, min(created_at) AS oldest_at
             FROM failed
           )
           SELECT
             (SELECT cnt FROM by_pair) AS pair_count,
             (SELECT oldest_at FROM by_pair) AS pair_oldest,
             (SELECT cnt FROM by_ip) AS ip_count,
             (SELECT oldest_at FROM by_ip) AS ip_oldest`,
          [emailHash, ipHash, cutoffIso],
        ),
      )) as Array<{
        pair_count: number;
        pair_oldest: Date | string | null;
        ip_count: number;
        ip_oldest: Date | string | null;
      }>;

      const row = rows[0];
      if (!row) return { blocked: false, retryAfterSeconds: 0 };

      if (row.pair_count >= LOGIN_MAX_PER_EMAIL_IP && row.pair_oldest) {
        return {
          blocked: true,
          retryAfterSeconds: computeRetrySeconds(toDate(row.pair_oldest).getTime(), nowMs),
        };
      }

      if (row.ip_count >= LOGIN_MAX_PER_IP && row.ip_oldest) {
        return {
          blocked: true,
          retryAfterSeconds: computeRetrySeconds(toDate(row.ip_oldest).getTime(), nowMs),
        };
      }

      return { blocked: false, retryAfterSeconds: 0 };
    },

    async recordLoginAttempt(
      emailHash: string,
      ipHash: string,
      succeeded: boolean,
      nowMs: number,
    ): Promise<void> {
      const createdAtIso = new Date(nowMs).toISOString();
      await runWithAbort((sql) =>
        sql.query(
          `INSERT INTO dashboard.login_attempts (id, email_hash, ip_hash, succeeded, created_at)
           VALUES ($1::uuid, $2::text, $3::text, $4::boolean, $5::timestamptz)`,
          [randomUUID(), emailHash, ipHash, succeeded, createdAtIso],
        ),
      );
    },

    async createSessionOnLogin(
      userId: string,
      tokenHash: string,
      nowMs: number,
    ): Promise<AdminSessionRecord> {
      const id = randomUUID();
      const createdAtIso = new Date(nowMs).toISOString();
      const expiresAtIso = new Date(nowMs + SESSION_MAX_MS).toISOString();

      await runWithAbort((sql) =>
        sql.transaction((txn) => [
          txn.query("SET LOCAL statement_timeout = 5000"),
          txn.query(
            `INSERT INTO dashboard.sessions (id, user_id, token_hash, created_at, last_seen_at, expires_at)
             VALUES ($1::uuid, $2::uuid, $3::text, $4::timestamptz, $4::timestamptz, $5::timestamptz)`,
            [id, userId, tokenHash, createdAtIso, expiresAtIso],
          ),
          txn.query(
            `UPDATE dashboard.users SET last_login_at = $2::timestamptz WHERE id = $1::uuid`,
            [userId, createdAtIso],
          ),
        ]),
      );

      return {
        id,
        userId,
        tokenHash,
        createdAt: new Date(nowMs),
        lastSeenAt: new Date(nowMs),
        expiresAt: new Date(nowMs + SESSION_MAX_MS),
      };
    },

    async findSessionByTokenHash(
      tokenHash: string,
    ): Promise<ActiveSessionWithUser | null> {
      const rows = (await runWithAbort((sql) =>
        sql.query(
          `SELECT
             s.id AS session_id,
             s.user_id AS session_user_id,
             s.token_hash AS session_token_hash,
             s.created_at AS session_created_at,
             s.last_seen_at AS session_last_seen_at,
             s.expires_at AS session_expires_at,
             u.id AS user_id,
             u.name AS user_name,
             u.email AS user_email,
             u.role_title AS user_role_title,
             u.password_hash AS user_password_hash,
             u.must_change_password AS user_must_change_password,
             u.is_active AS user_is_active,
             u.created_at AS user_created_at,
             u.last_login_at AS user_last_login_at
           FROM dashboard.sessions s
           INNER JOIN dashboard.users u ON u.id = s.user_id
           WHERE s.token_hash = $1::text
           LIMIT 1`,
          [tokenHash],
        ),
      )) as RawSessionJoinRow[];

      const row = rows[0];
      if (!row) return null;

      return {
        session: {
          id: row.session_id,
          userId: row.session_user_id,
          tokenHash: row.session_token_hash,
          createdAt: toDate(row.session_created_at),
          lastSeenAt: toDate(row.session_last_seen_at),
          expiresAt: toDate(row.session_expires_at),
        },
        user: {
          id: row.user_id,
          name: row.user_name,
          email: row.user_email,
          roleTitle: row.user_role_title,
          passwordHash: row.user_password_hash,
          mustChangePassword: row.user_must_change_password,
          isActive: row.user_is_active,
          createdAt: toDate(row.user_created_at),
          lastLoginAt: row.user_last_login_at ? toDate(row.user_last_login_at) : null,
        },
      };
    },

    async touchSession(sessionId: string, nowMs: number): Promise<void> {
      const nowIso = new Date(nowMs).toISOString();
      await runWithAbort((sql) =>
        sql.query(
          `UPDATE dashboard.sessions SET last_seen_at = $2::timestamptz WHERE id = $1::uuid`,
          [sessionId, nowIso],
        ),
      );
    },

    async deleteSessionById(sessionId: string): Promise<void> {
      await runWithAbort((sql) =>
        sql.query(`DELETE FROM dashboard.sessions WHERE id = $1::uuid`, [sessionId]),
      );
    },

    async updatePasswordAndRevokeOthers(
      userId: string,
      keepSessionId: string,
      newPasswordHash: string,
      nowMs: number,
    ): Promise<void> {
      const nowIso = new Date(nowMs).toISOString();
      await runWithAbort((sql) =>
        sql.transaction((txn) => [
          txn.query("SET LOCAL statement_timeout = 5000"),
          txn.query(
            `UPDATE dashboard.users
             SET password_hash = $2::text, must_change_password = false
             WHERE id = $1::uuid`,
            [userId, newPasswordHash],
          ),
          txn.query(
            `DELETE FROM dashboard.sessions
             WHERE user_id = $1::uuid AND id <> $2::uuid`,
            [userId, keepSessionId],
          ),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, 'password_changed', 'user', $2::uuid, $3::timestamptz)`,
            [randomUUID(), userId, nowIso],
          ),
        ]),
      );
    },

    async recordActivity(
      userId: string | null,
      action: string,
      recordType: string,
      recordId: string | null,
    ): Promise<void> {
      await runWithAbort((sql) =>
        sql.query(
          `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id)
           VALUES ($1::uuid, $2::uuid, $3::text, $4::text, $5::uuid)`,
          [randomUUID(), userId, action, recordType, recordId],
        ),
      );
    },
  };
}
