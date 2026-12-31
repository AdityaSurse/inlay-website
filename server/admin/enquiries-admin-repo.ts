import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import type { ClientRecord } from "./data-repo.js";

export interface MatchingClientSummary {
  id: string;
  business_name: string;
  contact_person: string | null;
  email: string | null;
  stage: ClientRecord["stage"];
  updated_at: string;
}

export interface AdminEnquiryRecord {
  id: string;
  created_at: string;
  name: string;
  email: string;
  message: string;
  status: "new" | "contacted" | "won" | "lost" | "spam";
  matching_client: MatchingClientSummary | null;
}

export interface ConvertEnquiryInput {
  business_name: string;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  owner_id?: string | null;
  next_follow_up?: string | null;
  notes?: string | null;
}

export type ConvertEnquiryResult =
  | { outcome: "converted"; client: ClientRecord; enquiry_id: string }
  | { outcome: "not_found" }
  | { outcome: "already_converted"; client: ClientRecord | null }
  | { outcome: "already_handled"; status: string };

export type AppendNoteResult =
  | { outcome: "appended"; client: ClientRecord; enquiry_id: string }
  | { outcome: "not_found"; which: "enquiry" | "client" }
  | { outcome: "already_handled"; status: string };

export type UpdateEnquiryStatusResult =
  | { outcome: "updated"; id: string; status: "spam" | "contacted" }
  | { outcome: "not_found" };

export interface AdminEnquiriesRepository {
  listNewProductionEnquiries(): Promise<{
    items: AdminEnquiryRecord[];
    count: number;
  }>;
  convertEnquiryToClient(
    enquiryId: string,
    input: ConvertEnquiryInput,
    actorId: string,
    nowMs: number,
  ): Promise<ConvertEnquiryResult>;
  appendEnquiryMessageToClient(
    enquiryId: string,
    clientId: string,
    actorId: string,
    nowMs: number,
  ): Promise<AppendNoteResult>;
  updateProductionEnquiryStatus(
    enquiryId: string,
    status: "spam" | "contacted",
    actorId: string,
    nowMs: number,
  ): Promise<UpdateEnquiryStatusResult>;
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  return new Date().toISOString();
}

function toNullableDateKey(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string") return value.slice(0, 10);
  return null;
}

function mapClientRow(row: Record<string, unknown>): ClientRecord {
  return {
    id: String(row.id),
    business_name: String(row.business_name),
    contact_person: row.contact_person == null ? null : String(row.contact_person),
    phone: row.phone == null ? null : String(row.phone),
    email: row.email == null ? null : String(row.email),
    source: row.source == null ? null : String(row.source),
    stage: row.stage as ClientRecord["stage"],
    owner_id: row.owner_id == null ? null : String(row.owner_id),
    next_follow_up: toNullableDateKey(row.next_follow_up),
    notes: row.notes == null ? null : String(row.notes),
    enquiry_id: row.enquiry_id == null ? null : String(row.enquiry_id),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
    archived_at: row.archived_at == null ? null : toIso(row.archived_at),
  };
}

function formatIstStampForNote(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

const DEFAULT_TIMEOUT_MS = 5_000;

export function createNeonAdminEnquiriesRepository(
  databaseUrl: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): AdminEnquiriesRepository {
  async function withTimeout<T>(
    run: (sql: ReturnType<typeof neon<false, false>>) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const sql = neon(databaseUrl, { fetchOptions: { signal: controller.signal } });
      return await run(sql);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async listNewProductionEnquiries() {
      return withTimeout(async (sql) => {
        const countRows = (await sql.query(
          `SELECT count(*)::int AS total
           FROM public.enquiries
           WHERE environment = 'production'
             AND status = 'new'`,
        )) as Array<{ total: number }>;

        const rows = (await sql.query(
          `SELECT
             e.id,
             e.created_at,
             e.name,
             e.email,
             e.message,
             e.status,
             c.id AS match_id,
             c.business_name AS match_business_name,
             c.contact_person AS match_contact_person,
             c.email AS match_email,
             c.stage AS match_stage,
             c.updated_at AS match_updated_at
           FROM public.enquiries e
           LEFT JOIN LATERAL (
             SELECT id, business_name, contact_person, email, stage, updated_at
             FROM dashboard.clients
             WHERE archived_at IS NULL
               AND email IS NOT NULL
               AND lower(email) = lower(e.email)
             ORDER BY updated_at DESC
             LIMIT 1
           ) c ON true
           WHERE e.environment = 'production'
             AND e.status = 'new'
           ORDER BY e.created_at DESC
           LIMIT 50`,
        )) as Array<Record<string, unknown>>;

        const items: AdminEnquiryRecord[] = rows.map((row) => ({
          id: String(row.id),
          created_at: toIso(row.created_at),
          name: String(row.name),
          email: String(row.email),
          message: String(row.message),
          status: row.status as AdminEnquiryRecord["status"],
          matching_client: row.match_id
            ? {
                id: String(row.match_id),
                business_name: String(row.match_business_name),
                contact_person:
                  row.match_contact_person == null
                    ? null
                    : String(row.match_contact_person),
                email: row.match_email == null ? null : String(row.match_email),
                stage: row.match_stage as ClientRecord["stage"],
                updated_at: toIso(row.match_updated_at),
              }
            : null,
        }));

        return {
          items,
          count: Number(countRows[0]?.total ?? items.length),
        };
      });
    },

    async convertEnquiryToClient(enquiryId, input, actorId, nowMs) {
      return withTimeout(async (sql) => {
        const nowIso = new Date(nowMs).toISOString();
        const clientId = randomUUID();
        const activityId = randomUUID();

        // Single atomic CTE transaction with advisory lock on enquiryId + UNIQUE(enquiry_id).
        const results = await sql.transaction((txn) => [
          txn.query("SET LOCAL statement_timeout = 5000"),
          txn.query(
            "SELECT pg_advisory_xact_lock(hashtextextended($1::text, 9))",
            [enquiryId],
          ),
          txn.query(
            `WITH enq AS (
               SELECT id, name, email, message, status
               FROM public.enquiries
               WHERE id = $1::uuid
                 AND environment = 'production'
               FOR UPDATE
             ),
             existing_client AS (
               SELECT *
               FROM dashboard.clients
               WHERE enquiry_id = $1::uuid
               LIMIT 1
             ),
             inserted_client AS (
               INSERT INTO dashboard.clients (
                 id, business_name, contact_person, phone, email, source, stage,
                 owner_id, next_follow_up, notes, enquiry_id, created_at, updated_at
               )
               SELECT
                 $2::uuid,
                 $3::text,
                 $4::text,
                 $5::text,
                 $6::text,
                 'Website',
                 'new',
                 $7::uuid,
                 $8::date,
                 $9::text,
                 e.id,
                 $10::timestamptz,
                 $10::timestamptz
               FROM enq e
               WHERE e.status = 'new'
                 AND NOT EXISTS (SELECT 1 FROM existing_client)
               ON CONFLICT (enquiry_id) DO NOTHING
               RETURNING *
             ),
             updated_enq AS (
               UPDATE public.enquiries
               SET status = 'contacted'
               WHERE id = $1::uuid
                 AND environment = 'production'
                 AND EXISTS (SELECT 1 FROM inserted_client)
               RETURNING id
             ),
             logged AS (
               INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
               SELECT $11::uuid, $12::uuid, 'convert', 'enquiry', $1::uuid, $10::timestamptz
               WHERE EXISTS (SELECT 1 FROM inserted_client)
               RETURNING id
             )
             SELECT
               EXISTS (SELECT 1 FROM enq) AS enq_exists,
               (SELECT status FROM enq LIMIT 1) AS enq_status,
               EXISTS (SELECT 1 FROM existing_client) AS had_client,
               EXISTS (SELECT 1 FROM inserted_client) AS did_insert,
               (SELECT row_to_json(existing_client) FROM existing_client LIMIT 1) AS existing_row,
               (SELECT row_to_json(inserted_client) FROM inserted_client LIMIT 1) AS inserted_row`,
            [
              enquiryId,
              clientId,
              input.business_name,
              input.contact_person ?? null,
              input.phone ?? null,
              input.email ?? null,
              input.owner_id ?? null,
              input.next_follow_up ?? null,
              input.notes ?? null,
              nowIso,
              activityId,
              actorId,
            ],
          ),
        ]);

        const row = (results[2] as Array<Record<string, unknown>> | undefined)?.[0];
        if (!row || !row.enq_exists) {
          return { outcome: "not_found" };
        }
        if (row.did_insert && row.inserted_row) {
          return {
            outcome: "converted",
            client: mapClientRow(row.inserted_row as Record<string, unknown>),
            enquiry_id: enquiryId,
          };
        }
        if (row.had_client) {
          return {
            outcome: "already_converted",
            client: row.existing_row
              ? mapClientRow(row.existing_row as Record<string, unknown>)
              : null,
          };
        }
        return {
          outcome: "already_handled",
          status: String(row.enq_status ?? "unknown"),
        };
      });
    },

    async appendEnquiryMessageToClient(enquiryId, clientId, actorId, nowMs) {
      return withTimeout(async (sql) => {
        const nowIso = new Date(nowMs).toISOString();
        const activityId = randomUUID();

        const preRows = (await sql.query(
          `SELECT id, created_at, message, status
           FROM public.enquiries
           WHERE id = $1::uuid
             AND environment = 'production'`,
          [enquiryId],
        )) as Array<Record<string, unknown>>;
        const enq = preRows[0];
        if (!enq) return { outcome: "not_found", which: "enquiry" };
        if (enq.status !== "new") {
          return { outcome: "already_handled", status: String(enq.status) };
        }

        const stamp = formatIstStampForNote(toIso(enq.created_at));
        const noteAddition = `\n\n---\nWebsite enquiry (${stamp}):\n${String(enq.message)}`;

        const results = await sql.transaction((txn) => [
          txn.query("SET LOCAL statement_timeout = 5000"),
          txn.query(
            "SELECT pg_advisory_xact_lock(hashtextextended($1::text, 9))",
            [enquiryId],
          ),
          txn.query(
            `WITH updated_client AS (
               UPDATE dashboard.clients
               SET notes = CASE
                     WHEN notes IS NULL OR btrim(notes) = '' THEN ltrim($2::text)
                     ELSE notes || $2::text
                   END,
                   updated_at = $3::timestamptz
               WHERE id = $1::uuid
                 AND archived_at IS NULL
                 AND EXISTS (
                   SELECT 1 FROM public.enquiries
                   WHERE id = $4::uuid
                     AND environment = 'production'
                     AND status = 'new'
                 )
               RETURNING *
             ),
             updated_enq AS (
               UPDATE public.enquiries
               SET status = 'contacted'
               WHERE id = $4::uuid
                 AND environment = 'production'
                 AND EXISTS (SELECT 1 FROM updated_client)
               RETURNING id
             ),
             logged AS (
               INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
               SELECT $5::uuid, $6::uuid, 'append_enquiry', 'client', $1::uuid, $3::timestamptz
               WHERE EXISTS (SELECT 1 FROM updated_client)
               RETURNING id
             )
             SELECT row_to_json(updated_client) AS client_row
             FROM updated_client`,
            [clientId, noteAddition, nowIso, enquiryId, activityId, actorId],
          ),
        ]);

        const row = (results[2] as Array<Record<string, unknown>> | undefined)?.[0];
        if (!row?.client_row) {
          return { outcome: "not_found", which: "client" };
        }
        return {
          outcome: "appended",
          client: mapClientRow(row.client_row as Record<string, unknown>),
          enquiry_id: enquiryId,
        };
      });
    },

    async updateProductionEnquiryStatus(enquiryId, status, actorId, nowMs) {
      return withTimeout(async (sql) => {
        const nowIso = new Date(nowMs).toISOString();
        const activityId = randomUUID();

        const results = await sql.transaction((txn) => [
          txn.query("SET LOCAL statement_timeout = 5000"),
          txn.query(
            `WITH updated_enq AS (
               UPDATE public.enquiries
               SET status = $2::text
               WHERE id = $1::uuid
                 AND environment = 'production'
               RETURNING id, status
             ),
             logged AS (
               INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
               SELECT $3::uuid, $4::uuid, $5::text, 'enquiry', $1::uuid, $6::timestamptz
               WHERE EXISTS (SELECT 1 FROM updated_enq)
               RETURNING id
             )
             SELECT id, status FROM updated_enq`,
            [
              enquiryId,
              status,
              activityId,
              actorId,
              status === "spam" ? "mark_spam" : "mark_handled",
              nowIso,
            ],
          ),
        ]);

        const row = (results[1] as Array<Record<string, unknown>> | undefined)?.[0];
        if (!row) return { outcome: "not_found" };
        return {
          outcome: "updated",
          id: String(row.id),
          status: row.status as "spam" | "contacted",
        };
      });
    },
  };
}
