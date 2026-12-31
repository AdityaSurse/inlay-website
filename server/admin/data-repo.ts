import { randomUUID } from "node:crypto";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { ParsedListParams } from "./schemas.js";
import {
  getIstCurrentMonthRange,
  getIstTodayKey,
  getIstWeekRange,
  isPaymentOverdue,
  isTaskOverdue,
} from "./time.js";

export type ResourceName =
  | "clients"
  | "projects"
  | "tasks"
  | "meetings"
  | "payments";

export interface TeamUserOption {
  id: string;
  name: string;
  role_title: string;
  photo_key: string;
}

export interface ClientRecord {
  id: string;
  business_name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  source: string | null;
  stage: "new" | "contacted" | "meeting" | "quote_sent" | "won" | "lost";
  owner_id: string | null;
  next_follow_up: string | null;
  notes: string | null;
  enquiry_id: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface ProjectRecord {
  id: string;
  client_id: string;
  name: string;
  owner_id: string | null;
  status: "planned" | "active" | "waiting" | "done" | "cancelled";
  start_date: string | null;
  deadline: string | null;
  price_inr: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface TaskRecord {
  id: string;
  title: string;
  description: string | null;
  owner_id: string | null;
  status: "todo" | "doing" | "done";
  priority: "low" | "normal" | "high";
  due_date: string | null;
  client_id: string | null;
  project_id: string | null;
  position: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  archived_at: string | null;
  is_overdue: boolean;
}

export interface MeetingRecord {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  place: string | null;
  meet_link: string | null;
  client_id: string | null;
  notes: string | null;
  decisions: string | null;
  created_by: string | null;
  attendee_ids: string[];
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface PaymentRecord {
  id: string;
  direction: "income" | "expense";
  client_id: string | null;
  project_id: string | null;
  amount_inr: number;
  status: "pending" | "paid" | "cancelled";
  due_date: string | null;
  paid_date: string | null;
  category: string | null;
  reference: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  is_overdue: boolean;
}

export interface ActivityEntry {
  id: string;
  user_id: string | null;
  user_name: string | null;
  action: string;
  record_type: string;
  record_id: string | null;
  created_at: string;
}

export interface ListResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export type MutationResult<T> =
  | { outcome: "ok"; record: T }
  | { outcome: "not_found" }
  | { outcome: "conflict"; current: T }
  | { outcome: "bad_request"; message: string };

export interface MonthTotal {
  month: number; // 1-12
  label: string; // Jan..Dec
  income: number;
  expenses: number;
}

export interface MoneySummary {
  year: number;
  months: MonthTotal[];
  income_total: number;
  expenses_total: number;
  net_total: number;
  previous_year_income: number | null;
}

export interface HomeSummary {
  today_key: string;
  week_start_key: string;
  week_end_key: string;
  stats: {
    open_leads: number;
    active_projects: number;
    open_tasks: number;
    overdue_tasks: number;
    collected_this_month_inr: number;
    pending_payments_inr: number;
    overdue_payments_count: number;
  };
  recent_clients: ClientRecord[];
  due_tasks: TaskRecord[];
  upcoming_meetings: MeetingRecord[];
  recent_payments: PaymentRecord[];
  recent_activity: ActivityEntry[];
}

export interface SearchResults {
  clients: Array<{ id: string; title: string; subtitle: string }>;
  projects: Array<{ id: string; title: string; subtitle: string }>;
  tasks: Array<{ id: string; title: string; subtitle: string }>;
  meetings: Array<{ id: string; title: string; subtitle: string }>;
}

export interface AdminDataRepository {
  listTeamUsers(): Promise<TeamUserOption[]>;

  listClients(
    params: ParsedListParams<string>,
    filters: { stage?: string; owner_id?: string },
  ): Promise<ListResult<ClientRecord>>;
  getClient(id: string): Promise<ClientRecord | null>;
  createClient(
    input: Record<string, unknown>,
    actorId: string,
    nowMs: number,
  ): Promise<ClientRecord>;
  updateClient(
    id: string,
    expectedUpdatedAt: string,
    patch: Record<string, unknown>,
    actorId: string,
    nowMs: number,
  ): Promise<MutationResult<ClientRecord>>;

  listProjects(
    params: ParsedListParams<string>,
    filters: { status?: string; client_id?: string; owner_id?: string },
  ): Promise<ListResult<ProjectRecord>>;
  getProject(id: string): Promise<ProjectRecord | null>;
  createProject(
    input: Record<string, unknown>,
    actorId: string,
    nowMs: number,
  ): Promise<ProjectRecord>;
  updateProject(
    id: string,
    expectedUpdatedAt: string,
    patch: Record<string, unknown>,
    actorId: string,
    nowMs: number,
  ): Promise<MutationResult<ProjectRecord>>;

  listTasks(
    params: ParsedListParams<string>,
    filters: {
      status?: string;
      priority?: string;
      owner_id?: string;
      project_id?: string;
      client_id?: string;
    },
    nowMs: number,
  ): Promise<ListResult<TaskRecord>>;
  getTask(id: string, nowMs: number): Promise<TaskRecord | null>;
  createTask(
    input: Record<string, unknown>,
    actorId: string,
    nowMs: number,
  ): Promise<TaskRecord>;
  updateTask(
    id: string,
    expectedUpdatedAt: string,
    patch: Record<string, unknown>,
    actorId: string,
    nowMs: number,
  ): Promise<MutationResult<TaskRecord>>;

  listMeetings(
    params: ParsedListParams<string>,
    filters: { client_id?: string; from?: string; to?: string },
  ): Promise<ListResult<MeetingRecord>>;
  getMeeting(id: string): Promise<MeetingRecord | null>;
  createMeeting(
    input: Record<string, unknown>,
    actorId: string,
    nowMs: number,
  ): Promise<MeetingRecord>;
  updateMeeting(
    id: string,
    expectedUpdatedAt: string,
    patch: Record<string, unknown>,
    actorId: string,
    nowMs: number,
  ): Promise<MutationResult<MeetingRecord>>;

  listPayments(
    params: ParsedListParams<string>,
    filters: {
      direction?: string;
      status?: string;
      overdue?: boolean;
      client_id?: string;
      project_id?: string;
    },
    nowMs: number,
  ): Promise<ListResult<PaymentRecord>>;
  getPayment(id: string, nowMs: number): Promise<PaymentRecord | null>;
  createPayment(
    input: Record<string, unknown>,
    actorId: string,
    nowMs: number,
  ): Promise<PaymentRecord>;
  updatePayment(
    id: string,
    expectedUpdatedAt: string,
    patch: Record<string, unknown>,
    actorId: string,
    nowMs: number,
  ): Promise<MutationResult<PaymentRecord>>;

  setArchived(
    resource: ResourceName,
    id: string,
    archive: boolean,
    actorId: string,
    nowMs: number,
  ): Promise<MutationResult<Record<string, unknown>>>;

  getHomeSummary(nowMs: number): Promise<HomeSummary>;
  getMoneySummary(year: number): Promise<MoneySummary>;
  search(query: string): Promise<SearchResults>;
}

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function derivePhotoKey(name: string): string {
  return name.trim().split(/\s+/, 1)[0]?.toLowerCase() ?? "team";
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function dateStr(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function num(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mapClient(row: Record<string, unknown>): ClientRecord {
  return {
    id: String(row.id),
    business_name: String(row.business_name),
    contact_person: (row.contact_person as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    source: (row.source as string | null) ?? null,
    stage: row.stage as ClientRecord["stage"],
    owner_id: (row.owner_id as string | null) ?? null,
    next_follow_up: dateStr(row.next_follow_up as Date | string | null),
    notes: (row.notes as string | null) ?? null,
    enquiry_id: (row.enquiry_id as string | null) ?? null,
    created_at: iso(row.created_at as Date | string)!,
    updated_at: iso(row.updated_at as Date | string)!,
    archived_at: iso(row.archived_at as Date | string | null),
  };
}

function mapProject(row: Record<string, unknown>): ProjectRecord {
  return {
    id: String(row.id),
    client_id: String(row.client_id),
    name: String(row.name),
    owner_id: (row.owner_id as string | null) ?? null,
    status: row.status as ProjectRecord["status"],
    start_date: dateStr(row.start_date as Date | string | null),
    deadline: dateStr(row.deadline as Date | string | null),
    price_inr: num(row.price_inr as string | number | null),
    notes: (row.notes as string | null) ?? null,
    created_at: iso(row.created_at as Date | string)!,
    updated_at: iso(row.updated_at as Date | string)!,
    archived_at: iso(row.archived_at as Date | string | null),
  };
}

function mapTask(row: Record<string, unknown>, todayKey: string): TaskRecord {
  const dueDate = dateStr(row.due_date as Date | string | null);
  const status = row.status as TaskRecord["status"];
  return {
    id: String(row.id),
    title: String(row.title),
    description: (row.description as string | null) ?? null,
    owner_id: (row.owner_id as string | null) ?? null,
    status,
    priority: row.priority as TaskRecord["priority"],
    due_date: dueDate,
    client_id: (row.client_id as string | null) ?? null,
    project_id: (row.project_id as string | null) ?? null,
    position: Number(row.position ?? 0),
    created_at: iso(row.created_at as Date | string)!,
    updated_at: iso(row.updated_at as Date | string)!,
    completed_at: iso(row.completed_at as Date | string | null),
    archived_at: iso(row.archived_at as Date | string | null),
    is_overdue: isTaskOverdue(dueDate, status, todayKey),
  };
}

function mapMeeting(
  row: Record<string, unknown>,
  attendeeIds: string[] = [],
): MeetingRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    starts_at: iso(row.starts_at as Date | string)!,
    ends_at: iso(row.ends_at as Date | string)!,
    place: (row.place as string | null) ?? null,
    meet_link: (row.meet_link as string | null) ?? null,
    client_id: (row.client_id as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    decisions: (row.decisions as string | null) ?? null,
    created_by: (row.created_by as string | null) ?? null,
    attendee_ids: attendeeIds,
    created_at: iso(row.created_at as Date | string)!,
    updated_at: iso(row.updated_at as Date | string)!,
    archived_at: iso(row.archived_at as Date | string | null),
  };
}

function mapPayment(row: Record<string, unknown>, todayKey: string): PaymentRecord {
  const dueDate = dateStr(row.due_date as Date | string | null);
  const status = row.status as PaymentRecord["status"];
  return {
    id: String(row.id),
    direction: row.direction as PaymentRecord["direction"],
    client_id: (row.client_id as string | null) ?? null,
    project_id: (row.project_id as string | null) ?? null,
    amount_inr: num(row.amount_inr as string | number) ?? 0,
    status,
    due_date: dueDate,
    paid_date: dateStr(row.paid_date as Date | string | null),
    category: (row.category as string | null) ?? null,
    reference: (row.reference as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    created_by: (row.created_by as string | null) ?? null,
    created_at: iso(row.created_at as Date | string)!,
    updated_at: iso(row.updated_at as Date | string)!,
    archived_at: iso(row.archived_at as Date | string | null),
    is_overdue: isPaymentOverdue(dueDate, status, todayKey),
  };
}

const SORT_SQL_MAP: Record<ResourceName, Record<string, string>> = {
  clients: {
    business_name: "business_name",
    stage: "stage",
    next_follow_up: "next_follow_up",
    created_at: "created_at",
    updated_at: "updated_at",
  },
  projects: {
    name: "name",
    status: "status",
    deadline: "deadline",
    price_inr: "price_inr",
    created_at: "created_at",
    updated_at: "updated_at",
  },
  tasks: {
    position: "position",
    title: "title",
    status: "status",
    priority: "priority",
    due_date: "due_date",
    created_at: "created_at",
    updated_at: "updated_at",
  },
  meetings: {
    starts_at: "starts_at",
    title: "title",
    created_at: "created_at",
    updated_at: "updated_at",
  },
  payments: {
    due_date: "due_date",
    paid_date: "paid_date",
    amount_inr: "amount_inr",
    status: "status",
    direction: "direction",
    created_at: "created_at",
    updated_at: "updated_at",
  },
};

function resolveOrderBy(
  resource: ResourceName,
  sortBy: string,
  sortDir: "asc" | "desc",
): string {
  const column = SORT_SQL_MAP[resource][sortBy] ?? "created_at";
  const dir = sortDir === "asc" ? "ASC" : "DESC";
  return `${column} ${dir} NULLS LAST, id ASC`;
}

function makeListResult<T>(
  items: T[],
  total: number,
  params: ParsedListParams<string>,
): ListResult<T> {
  return {
    items,
    total,
    page: params.page,
    pageSize: params.pageSize,
    totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
  };
}

export function createNeonAdminDataRepository(
  databaseUrl: string,
  timeoutMs: number = 5_000,
): AdminDataRepository {
  async function run<T>(fn: (sql: NeonQueryFunction<false, false>) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const sql = neon(databaseUrl, { fetchOptions: { signal: controller.signal } });
      return await fn(sql);
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadAttendeesMap(
    sql: NeonQueryFunction<false, false>,
    meetingIds: string[],
  ): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (meetingIds.length === 0) return map;
    const rows = (await sql.query(
      `SELECT meeting_id, user_id FROM dashboard.meeting_people WHERE meeting_id = ANY($1::uuid[])`,
      [meetingIds],
    )) as Array<{ meeting_id: string; user_id: string }>;
    for (const row of rows) {
      const list = map.get(row.meeting_id) ?? [];
      list.push(row.user_id);
      map.set(row.meeting_id, list);
    }
    return map;
  }

  return {
    async listTeamUsers(): Promise<TeamUserOption[]> {
      const rows = (await run((sql) =>
        sql.query(
          `SELECT id, name, role_title
           FROM dashboard.users
           WHERE is_active = true
           ORDER BY created_at ASC`,
        ),
      )) as Array<{ id: string; name: string; role_title: string }>;
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        role_title: row.role_title,
        photo_key: derivePhotoKey(row.name),
      }));
    },

    // --- CLIENTS ---
    async listClients(params, filters) {
      const where: string[] = [];
      const values: unknown[] = [];
      if (!params.includeArchived) where.push("archived_at IS NULL");
      if (filters.stage) {
        values.push(filters.stage);
        where.push(`stage = $${values.length}::text`);
      }
      if (filters.owner_id) {
        values.push(filters.owner_id);
        where.push(`owner_id = $${values.length}::uuid`);
      }
      if (params.search) {
        values.push(`%${params.search}%`);
        const p = values.length;
        where.push(`(business_name ILIKE $${p} OR contact_person ILIKE $${p} OR email ILIKE $${p})`);
      }
      const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
      const orderSql = resolveOrderBy("clients", params.sortBy, params.sortDir);
      const offset = (params.page - 1) * params.pageSize;

      const [countRows, itemRows] = await run((sql) =>
        Promise.all([
          sql.query(`SELECT count(*)::int AS total FROM dashboard.clients ${whereSql}`, values),
          sql.query(
            `SELECT * FROM dashboard.clients ${whereSql} ORDER BY ${orderSql} LIMIT $${values.length + 1}::int OFFSET $${values.length + 2}::int`,
            [...values, params.pageSize, offset],
          ),
        ]),
      );
      const total = Number((countRows as Array<{ total: number }>)[0]?.total ?? 0);
      return makeListResult(
        (itemRows as Array<Record<string, unknown>>).map(mapClient),
        total,
        params,
      );
    },

    async getClient(id) {
      const rows = (await run((sql) =>
        sql.query(`SELECT * FROM dashboard.clients WHERE id = $1::uuid LIMIT 1`, [id]),
      )) as Array<Record<string, unknown>>;
      return rows[0] ? mapClient(rows[0]) : null;
    },

    async createClient(input, actorId, nowMs) {
      const id = randomUUID();
      const nowIso = new Date(nowMs).toISOString();
      const results = await run((sql) =>
        sql.transaction((txn) => [
          txn.query(
            `INSERT INTO dashboard.clients
               (id, business_name, contact_person, phone, email, source, stage, owner_id, next_follow_up, notes, enquiry_id, created_at, updated_at)
             VALUES ($1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text, $7::text, $8::uuid, $9::date, $10::text, $11::uuid, $12::timestamptz, $12::timestamptz)
             RETURNING *`,
            [
              id,
              input.business_name,
              input.contact_person ?? null,
              input.phone ?? null,
              input.email ?? null,
              input.source ?? null,
              input.stage ?? "new",
              input.owner_id ?? null,
              input.next_follow_up ?? null,
              input.notes ?? null,
              input.enquiry_id ?? null,
              nowIso,
            ],
          ),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, 'created', 'client', $3::uuid, $4::timestamptz)`,
            [randomUUID(), actorId, id, nowIso],
          ),
        ]),
      );
      return mapClient((results[0] as Array<Record<string, unknown>>)[0]!);
    },

    async updateClient(id, expectedUpdatedAt, patch, actorId, nowMs) {
      const existing = await this.getClient(id);
      if (!existing) return { outcome: "not_found" };
      if (Date.parse(existing.updated_at) !== Date.parse(expectedUpdatedAt)) {
        return { outcome: "conflict", current: existing };
      }
      const nowIso = new Date(nowMs).toISOString();
      const merged = { ...existing, ...patch };
      const results = await run((sql) =>
        sql.transaction((txn) => [
          txn.query(
            `UPDATE dashboard.clients
             SET business_name = $3::text, contact_person = $4::text, phone = $5::text,
                 email = $6::text, source = $7::text, stage = $8::text, owner_id = $9::uuid,
                 next_follow_up = $10::date, notes = $11::text, updated_at = $12::timestamptz
             WHERE id = $1::uuid AND updated_at = $2::timestamptz
             RETURNING *`,
            [
              id,
              existing.updated_at,
              merged.business_name,
              merged.contact_person ?? null,
              merged.phone ?? null,
              merged.email ?? null,
              merged.source ?? null,
              merged.stage,
              merged.owner_id ?? null,
              merged.next_follow_up ?? null,
              merged.notes ?? null,
              nowIso,
            ],
          ),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, 'updated', 'client', $3::uuid, $4::timestamptz)`,
            [randomUUID(), actorId, id, nowIso],
          ),
        ]),
      );
      const updated = (results[0] as Array<Record<string, unknown>>)[0];
      if (!updated) {
        const latest = await this.getClient(id);
        return latest ? { outcome: "conflict", current: latest } : { outcome: "not_found" };
      }
      return { outcome: "ok", record: mapClient(updated) };
    },

    // --- PROJECTS ---
    async listProjects(params, filters) {
      const where: string[] = [];
      const values: unknown[] = [];
      if (!params.includeArchived) where.push("archived_at IS NULL");
      if (filters.status) {
        values.push(filters.status);
        where.push(`status = $${values.length}::text`);
      }
      if (filters.client_id) {
        values.push(filters.client_id);
        where.push(`client_id = $${values.length}::uuid`);
      }
      if (filters.owner_id) {
        values.push(filters.owner_id);
        where.push(`owner_id = $${values.length}::uuid`);
      }
      if (params.search) {
        values.push(`%${params.search}%`);
        where.push(`name ILIKE $${values.length}`);
      }
      const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
      const orderSql = resolveOrderBy("projects", params.sortBy, params.sortDir);
      const offset = (params.page - 1) * params.pageSize;

      const [countRows, itemRows] = await run((sql) =>
        Promise.all([
          sql.query(`SELECT count(*)::int AS total FROM dashboard.projects ${whereSql}`, values),
          sql.query(
            `SELECT * FROM dashboard.projects ${whereSql} ORDER BY ${orderSql} LIMIT $${values.length + 1}::int OFFSET $${values.length + 2}::int`,
            [...values, params.pageSize, offset],
          ),
        ]),
      );
      const total = Number((countRows as Array<{ total: number }>)[0]?.total ?? 0);
      return makeListResult(
        (itemRows as Array<Record<string, unknown>>).map(mapProject),
        total,
        params,
      );
    },

    async getProject(id) {
      const rows = (await run((sql) =>
        sql.query(`SELECT * FROM dashboard.projects WHERE id = $1::uuid LIMIT 1`, [id]),
      )) as Array<Record<string, unknown>>;
      return rows[0] ? mapProject(rows[0]) : null;
    },

    async createProject(input, actorId, nowMs) {
      const id = randomUUID();
      const nowIso = new Date(nowMs).toISOString();
      const results = await run((sql) =>
        sql.transaction((txn) => [
          txn.query(
            `INSERT INTO dashboard.projects
               (id, client_id, name, owner_id, status, start_date, deadline, price_inr, notes, created_at, updated_at)
             VALUES ($1::uuid, $2::uuid, $3::text, $4::uuid, $5::text, $6::date, $7::date, $8::numeric, $9::text, $10::timestamptz, $10::timestamptz)
             RETURNING *`,
            [
              id,
              input.client_id,
              input.name,
              input.owner_id ?? null,
              input.status ?? "planned",
              input.start_date ?? null,
              input.deadline ?? null,
              input.price_inr ?? null,
              input.notes ?? null,
              nowIso,
            ],
          ),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, 'created', 'project', $3::uuid, $4::timestamptz)`,
            [randomUUID(), actorId, id, nowIso],
          ),
        ]),
      );
      return mapProject((results[0] as Array<Record<string, unknown>>)[0]!);
    },

    async updateProject(id, expectedUpdatedAt, patch, actorId, nowMs) {
      const existing = await this.getProject(id);
      if (!existing) return { outcome: "not_found" };
      if (Date.parse(existing.updated_at) !== Date.parse(expectedUpdatedAt)) {
        return { outcome: "conflict", current: existing };
      }
      const nowIso = new Date(nowMs).toISOString();
      const merged = { ...existing, ...patch };
      const results = await run((sql) =>
        sql.transaction((txn) => [
          txn.query(
            `UPDATE dashboard.projects
             SET client_id = $3::uuid, name = $4::text, owner_id = $5::uuid,
                 status = $6::text, start_date = $7::date, deadline = $8::date,
                 price_inr = $9::numeric, notes = $10::text, updated_at = $11::timestamptz
             WHERE id = $1::uuid AND updated_at = $2::timestamptz
             RETURNING *`,
            [
              id,
              existing.updated_at,
              merged.client_id,
              merged.name,
              merged.owner_id ?? null,
              merged.status,
              merged.start_date ?? null,
              merged.deadline ?? null,
              merged.price_inr ?? null,
              merged.notes ?? null,
              nowIso,
            ],
          ),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, 'updated', 'project', $3::uuid, $4::timestamptz)`,
            [randomUUID(), actorId, id, nowIso],
          ),
        ]),
      );
      const updated = (results[0] as Array<Record<string, unknown>>)[0];
      if (!updated) {
        const latest = await this.getProject(id);
        return latest ? { outcome: "conflict", current: latest } : { outcome: "not_found" };
      }
      return { outcome: "ok", record: mapProject(updated) };
    },

    // --- TASKS ---
    async listTasks(params, filters, nowMs) {
      const todayKey = getIstTodayKey(nowMs);
      const where: string[] = [];
      const values: unknown[] = [];
      if (!params.includeArchived) where.push("archived_at IS NULL");
      if (filters.status) {
        values.push(filters.status);
        where.push(`status = $${values.length}::text`);
      }
      if (filters.priority) {
        values.push(filters.priority);
        where.push(`priority = $${values.length}::text`);
      }
      if (filters.owner_id) {
        values.push(filters.owner_id);
        where.push(`owner_id = $${values.length}::uuid`);
      }
      if (filters.project_id) {
        values.push(filters.project_id);
        where.push(`project_id = $${values.length}::uuid`);
      }
      if (filters.client_id) {
        values.push(filters.client_id);
        where.push(`client_id = $${values.length}::uuid`);
      }
      if (params.search) {
        values.push(`%${params.search}%`);
        const p = values.length;
        where.push(`(title ILIKE $${p} OR description ILIKE $${p})`);
      }
      const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
      const orderSql = resolveOrderBy("tasks", params.sortBy, params.sortDir);
      const offset = (params.page - 1) * params.pageSize;

      const [countRows, itemRows] = await run((sql) =>
        Promise.all([
          sql.query(`SELECT count(*)::int AS total FROM dashboard.tasks ${whereSql}`, values),
          sql.query(
            `SELECT * FROM dashboard.tasks ${whereSql} ORDER BY ${orderSql} LIMIT $${values.length + 1}::int OFFSET $${values.length + 2}::int`,
            [...values, params.pageSize, offset],
          ),
        ]),
      );
      const total = Number((countRows as Array<{ total: number }>)[0]?.total ?? 0);
      return makeListResult(
        (itemRows as Array<Record<string, unknown>>).map((row) => mapTask(row, todayKey)),
        total,
        params,
      );
    },

    async getTask(id, nowMs) {
      const todayKey = getIstTodayKey(nowMs);
      const rows = (await run((sql) =>
        sql.query(`SELECT * FROM dashboard.tasks WHERE id = $1::uuid LIMIT 1`, [id]),
      )) as Array<Record<string, unknown>>;
      return rows[0] ? mapTask(rows[0], todayKey) : null;
    },

    async createTask(input, actorId, nowMs) {
      const id = randomUUID();
      const nowIso = new Date(nowMs).toISOString();
      const status = (input.status as TaskRecord["status"] | undefined) ?? "todo";
      const completedAt = status === "done" ? nowIso : null;
      const todayKey = getIstTodayKey(nowMs);

      const results = await run((sql) =>
        sql.transaction((txn) => [
          txn.query(
            `INSERT INTO dashboard.tasks
               (id, title, description, owner_id, status, priority, due_date, client_id, project_id, position, created_at, updated_at, completed_at)
             VALUES ($1::uuid, $2::text, $3::text, $4::uuid, $5::text, $6::text, $7::date, $8::uuid, $9::uuid, $10::int, $11::timestamptz, $11::timestamptz, $12::timestamptz)
             RETURNING *`,
            [
              id,
              input.title,
              input.description ?? null,
              input.owner_id ?? null,
              status,
              input.priority ?? "normal",
              input.due_date ?? null,
              input.client_id ?? null,
              input.project_id ?? null,
              input.position ?? 0,
              nowIso,
              completedAt,
            ],
          ),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, 'created', 'task', $3::uuid, $4::timestamptz)`,
            [randomUUID(), actorId, id, nowIso],
          ),
        ]),
      );
      return mapTask((results[0] as Array<Record<string, unknown>>)[0]!, todayKey);
    },

    async updateTask(id, expectedUpdatedAt, patch, actorId, nowMs) {
      const todayKey = getIstTodayKey(nowMs);
      const existing = await this.getTask(id, nowMs);
      if (!existing) return { outcome: "not_found" };
      if (Date.parse(existing.updated_at) !== Date.parse(expectedUpdatedAt)) {
        return { outcome: "conflict", current: existing };
      }
      const nowIso = new Date(nowMs).toISOString();
      const merged = { ...existing, ...patch };
      const nextStatus = merged.status;
      let completedAt = existing.completed_at;
      if (nextStatus === "done" && existing.status !== "done") {
        completedAt = nowIso;
      } else if (nextStatus !== "done" && existing.status === "done") {
        completedAt = null;
      }

      const results = await run((sql) =>
        sql.transaction((txn) => [
          txn.query(
            `UPDATE dashboard.tasks
             SET title = $3::text, description = $4::text, owner_id = $5::uuid,
                 status = $6::text, priority = $7::text, due_date = $8::date,
                 client_id = $9::uuid, project_id = $10::uuid, position = $11::int,
                 completed_at = $12::timestamptz, updated_at = $13::timestamptz
             WHERE id = $1::uuid AND updated_at = $2::timestamptz
             RETURNING *`,
            [
              id,
              existing.updated_at,
              merged.title,
              merged.description ?? null,
              merged.owner_id ?? null,
              nextStatus,
              merged.priority,
              merged.due_date ?? null,
              merged.client_id ?? null,
              merged.project_id ?? null,
              merged.position,
              completedAt,
              nowIso,
            ],
          ),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, 'updated', 'task', $3::uuid, $4::timestamptz)`,
            [randomUUID(), actorId, id, nowIso],
          ),
        ]),
      );
      const updated = (results[0] as Array<Record<string, unknown>>)[0];
      if (!updated) {
        const latest = await this.getTask(id, nowMs);
        return latest ? { outcome: "conflict", current: latest } : { outcome: "not_found" };
      }
      return { outcome: "ok", record: mapTask(updated, todayKey) };
    },

    // --- MEETINGS ---
    async listMeetings(params, filters) {
      const where: string[] = [];
      const values: unknown[] = [];
      if (!params.includeArchived) where.push("archived_at IS NULL");
      if (filters.client_id) {
        values.push(filters.client_id);
        where.push(`client_id = $${values.length}::uuid`);
      }
      if (filters.from) {
        values.push(filters.from);
        where.push(`ends_at >= $${values.length}::timestamptz`);
      }
      if (filters.to) {
        values.push(filters.to);
        where.push(`starts_at <= $${values.length}::timestamptz`);
      }
      if (params.search) {
        values.push(`%${params.search}%`);
        const p = values.length;
        where.push(`(title ILIKE $${p} OR place ILIKE $${p})`);
      }
      const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
      const orderSql = resolveOrderBy("meetings", params.sortBy, params.sortDir);
      const offset = (params.page - 1) * params.pageSize;

      const { total, rows, attendeeMap } = await run(async (sql) => {
        const [cRows, iRows] = await Promise.all([
          sql.query(`SELECT count(*)::int AS total FROM dashboard.meetings ${whereSql}`, values),
          sql.query(
            `SELECT * FROM dashboard.meetings ${whereSql} ORDER BY ${orderSql} LIMIT $${values.length + 1}::int OFFSET $${values.length + 2}::int`,
            [...values, params.pageSize, offset],
          ),
        ]);
        const list = iRows as Array<Record<string, unknown>>;
        const map = await loadAttendeesMap(
          sql,
          list.map((r) => String(r.id)),
        );
        return {
          total: Number((cRows as Array<{ total: number }>)[0]?.total ?? 0),
          rows: list,
          attendeeMap: map,
        };
      });

      return makeListResult(
        rows.map((r) => mapMeeting(r, attendeeMap.get(String(r.id)) ?? [])),
        total,
        params,
      );
    },

    async getMeeting(id) {
      return run(async (sql) => {
        const rows = (await sql.query(
          `SELECT * FROM dashboard.meetings WHERE id = $1::uuid LIMIT 1`,
          [id],
        )) as Array<Record<string, unknown>>;
        if (!rows[0]) return null;
        const map = await loadAttendeesMap(sql, [id]);
        return mapMeeting(rows[0], map.get(id) ?? []);
      });
    },

    async createMeeting(input, actorId, nowMs) {
      const id = randomUUID();
      const nowIso = new Date(nowMs).toISOString();
      const attendeeIds = Array.isArray(input.attendee_ids)
        ? [...new Set(input.attendee_ids as string[])]
        : [];

      const results = await run((sql) =>
        sql.transaction((txn) => [
          txn.query(
            `INSERT INTO dashboard.meetings
               (id, title, starts_at, ends_at, place, meet_link, client_id, notes, decisions, created_by, created_at, updated_at)
             VALUES ($1::uuid, $2::text, $3::timestamptz, $4::timestamptz, $5::text, $6::text, $7::uuid, $8::text, $9::text, $10::uuid, $11::timestamptz, $11::timestamptz)
             RETURNING *`,
            [
              id,
              input.title,
              input.starts_at,
              input.ends_at,
              input.place ?? null,
              input.meet_link ?? null,
              input.client_id ?? null,
              input.notes ?? null,
              input.decisions ?? null,
              actorId,
              nowIso,
            ],
          ),
          ...attendeeIds.map((uid) =>
            txn.query(
              `INSERT INTO dashboard.meeting_people (meeting_id, user_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`,
              [id, uid],
            ),
          ),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, 'created', 'meeting', $3::uuid, $4::timestamptz)`,
            [randomUUID(), actorId, id, nowIso],
          ),
        ]),
      );
      return mapMeeting((results[0] as Array<Record<string, unknown>>)[0]!, attendeeIds);
    },

    async updateMeeting(id, expectedUpdatedAt, patch, actorId, nowMs) {
      const existing = await this.getMeeting(id);
      if (!existing) return { outcome: "not_found" };
      if (Date.parse(existing.updated_at) !== Date.parse(expectedUpdatedAt)) {
        return { outcome: "conflict", current: existing };
      }
      const nextStarts = (patch.starts_at as string | undefined) ?? existing.starts_at;
      const nextEnds = (patch.ends_at as string | undefined) ?? existing.ends_at;
      if (Date.parse(nextEnds) <= Date.parse(nextStarts)) {
        return { outcome: "bad_request", message: "Meeting must end after it starts." };
      }

      const nowIso = new Date(nowMs).toISOString();
      const hasAttendeePatch = Array.isArray(patch.attendee_ids);
      const nextAttendees = hasAttendeePatch
        ? [...new Set(patch.attendee_ids as string[])]
        : existing.attendee_ids;
      const merged = { ...existing, ...patch, starts_at: nextStarts, ends_at: nextEnds };

      const results = await run((sql) =>
        sql.transaction((txn) => [
          txn.query(
            `UPDATE dashboard.meetings
             SET title = $3::text, starts_at = $4::timestamptz, ends_at = $5::timestamptz,
                 place = $6::text, meet_link = $7::text, client_id = $8::uuid,
                 notes = $9::text, decisions = $10::text, updated_at = $11::timestamptz
             WHERE id = $1::uuid AND updated_at = $2::timestamptz
             RETURNING *`,
            [
              id,
              existing.updated_at,
              merged.title,
              nextStarts,
              nextEnds,
              merged.place ?? null,
              merged.meet_link ?? null,
              merged.client_id ?? null,
              merged.notes ?? null,
              merged.decisions ?? null,
              nowIso,
            ],
          ),
          ...(hasAttendeePatch
            ? [
                txn.query(
                  `DELETE FROM dashboard.meeting_people WHERE meeting_id = $1::uuid`,
                  [id],
                ),
                ...nextAttendees.map((uid) =>
                  txn.query(
                    `INSERT INTO dashboard.meeting_people (meeting_id, user_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`,
                    [id, uid],
                  ),
                ),
              ]
            : []),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, 'updated', 'meeting', $3::uuid, $4::timestamptz)`,
            [randomUUID(), actorId, id, nowIso],
          ),
        ]),
      );
      const updated = (results[0] as Array<Record<string, unknown>>)[0];
      if (!updated) {
        const latest = await this.getMeeting(id);
        return latest ? { outcome: "conflict", current: latest } : { outcome: "not_found" };
      }
      return { outcome: "ok", record: mapMeeting(updated, nextAttendees) };
    },

    // --- PAYMENTS ---
    async listPayments(params, filters, nowMs) {
      const todayKey = getIstTodayKey(nowMs);
      const where: string[] = [];
      const values: unknown[] = [];
      if (!params.includeArchived) where.push("archived_at IS NULL");
      if (filters.direction) {
        values.push(filters.direction);
        where.push(`direction = $${values.length}::text`);
      }
      if (filters.status) {
        values.push(filters.status);
        where.push(`status = $${values.length}::text`);
      }
      if (filters.overdue) {
        values.push(todayKey);
        where.push(`status = 'pending' AND due_date IS NOT NULL AND due_date < $${values.length}::date`);
      }
      if (filters.client_id) {
        values.push(filters.client_id);
        where.push(`client_id = $${values.length}::uuid`);
      }
      if (filters.project_id) {
        values.push(filters.project_id);
        where.push(`project_id = $${values.length}::uuid`);
      }
      if (params.search) {
        values.push(`%${params.search}%`);
        const p = values.length;
        where.push(`(reference ILIKE $${p} OR category ILIKE $${p} OR notes ILIKE $${p})`);
      }
      const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
      const orderSql = resolveOrderBy("payments", params.sortBy, params.sortDir);
      const offset = (params.page - 1) * params.pageSize;

      const [countRows, itemRows] = await run((sql) =>
        Promise.all([
          sql.query(`SELECT count(*)::int AS total FROM dashboard.payments ${whereSql}`, values),
          sql.query(
            `SELECT * FROM dashboard.payments ${whereSql} ORDER BY ${orderSql} LIMIT $${values.length + 1}::int OFFSET $${values.length + 2}::int`,
            [...values, params.pageSize, offset],
          ),
        ]),
      );
      const total = Number((countRows as Array<{ total: number }>)[0]?.total ?? 0);
      return makeListResult(
        (itemRows as Array<Record<string, unknown>>).map((row) => mapPayment(row, todayKey)),
        total,
        params,
      );
    },

    async getPayment(id, nowMs) {
      const todayKey = getIstTodayKey(nowMs);
      const rows = (await run((sql) =>
        sql.query(`SELECT * FROM dashboard.payments WHERE id = $1::uuid LIMIT 1`, [id]),
      )) as Array<Record<string, unknown>>;
      return rows[0] ? mapPayment(rows[0], todayKey) : null;
    },

    async createPayment(input, actorId, nowMs) {
      const id = randomUUID();
      const nowIso = new Date(nowMs).toISOString();
      const todayKey = getIstTodayKey(nowMs);
      const status = (input.status as PaymentRecord["status"] | undefined) ?? "pending";
      const paidDate =
        status === "paid"
          ? ((input.paid_date as string | null | undefined) ?? todayKey)
          : ((input.paid_date as string | null | undefined) ?? null);

      const results = await run((sql) =>
        sql.transaction((txn) => [
          txn.query(
            `INSERT INTO dashboard.payments
               (id, direction, client_id, project_id, amount_inr, status, due_date, paid_date, category, reference, notes, created_by, created_at, updated_at)
             VALUES ($1::uuid, $2::text, $3::uuid, $4::uuid, $5::numeric, $6::text, $7::date, $8::date, $9::text, $10::text, $11::text, $12::uuid, $13::timestamptz, $13::timestamptz)
             RETURNING *`,
            [
              id,
              input.direction,
              input.client_id ?? null,
              input.project_id ?? null,
              input.amount_inr,
              status,
              input.due_date ?? null,
              paidDate,
              input.category ?? null,
              input.reference ?? null,
              input.notes ?? null,
              actorId,
              nowIso,
            ],
          ),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, 'created', 'payment', $3::uuid, $4::timestamptz)`,
            [randomUUID(), actorId, id, nowIso],
          ),
        ]),
      );
      return mapPayment((results[0] as Array<Record<string, unknown>>)[0]!, todayKey);
    },

    async updatePayment(id, expectedUpdatedAt, patch, actorId, nowMs) {
      const todayKey = getIstTodayKey(nowMs);
      const existing = await this.getPayment(id, nowMs);
      if (!existing) return { outcome: "not_found" };
      if (Date.parse(existing.updated_at) !== Date.parse(expectedUpdatedAt)) {
        return { outcome: "conflict", current: existing };
      }
      const nowIso = new Date(nowMs).toISOString();
      const merged = { ...existing, ...patch };
      const results = await run((sql) =>
        sql.transaction((txn) => [
          txn.query(
            `UPDATE dashboard.payments
             SET direction = $3::text, client_id = $4::uuid, project_id = $5::uuid,
                 amount_inr = $6::numeric, status = $7::text, due_date = $8::date,
                 paid_date = $9::date, category = $10::text, reference = $11::text,
                 notes = $12::text, updated_at = $13::timestamptz
             WHERE id = $1::uuid AND updated_at = $2::timestamptz
             RETURNING *`,
            [
              id,
              existing.updated_at,
              merged.direction,
              merged.client_id ?? null,
              merged.project_id ?? null,
              merged.amount_inr,
              merged.status,
              merged.due_date ?? null,
              merged.paid_date ?? null,
              merged.category ?? null,
              merged.reference ?? null,
              merged.notes ?? null,
              nowIso,
            ],
          ),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, 'updated', 'payment', $3::uuid, $4::timestamptz)`,
            [randomUUID(), actorId, id, nowIso],
          ),
        ]),
      );
      const updated = (results[0] as Array<Record<string, unknown>>)[0];
      if (!updated) {
        const latest = await this.getPayment(id, nowMs);
        return latest ? { outcome: "conflict", current: latest } : { outcome: "not_found" };
      }
      return { outcome: "ok", record: mapPayment(updated, todayKey) };
    },

    // --- ARCHIVE / RESTORE ---
    async setArchived(resource, id, archive, actorId, nowMs) {
      const tableMap: Record<ResourceName, string> = {
        clients: "dashboard.clients",
        projects: "dashboard.projects",
        tasks: "dashboard.tasks",
        meetings: "dashboard.meetings",
        payments: "dashboard.payments",
      };
      const recordType = resource.slice(0, -1);
      const table = tableMap[resource];
      const nowIso = new Date(nowMs).toISOString();
      const archivedVal = archive ? nowIso : null;
      const action = archive ? "archived" : "restored";

      const results = await run((sql) =>
        sql.transaction((txn) => [
          txn.query(
            `UPDATE ${table} SET archived_at = $2::timestamptz, updated_at = $3::timestamptz WHERE id = $1::uuid RETURNING *`,
            [id, archivedVal, nowIso],
          ),
          txn.query(
            `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id, created_at)
             VALUES ($1::uuid, $2::uuid, $3::text, $4::text, $5::uuid, $6::timestamptz)`,
            [randomUUID(), actorId, action, recordType, id, nowIso],
          ),
        ]),
      );
      const updated = (results[0] as Array<Record<string, unknown>>)[0];
      if (!updated) return { outcome: "not_found" };
      return { outcome: "ok", record: updated };
    },

    // --- HOME ---
    async getHomeSummary(nowMs) {
      const todayKey = getIstTodayKey(nowMs);
      const week = getIstWeekRange(nowMs);
      const month = getIstCurrentMonthRange(nowMs);
      const nowIso = new Date(nowMs).toISOString();

      return run(async (sql) => {
        const [
          statsRows,
          recentClientRows,
          dueTaskRows,
          upcomingMeetingRows,
          recentPaymentRows,
          activityRows,
        ] = await Promise.all([
          sql.query(
            `SELECT
               (SELECT count(*)::int FROM dashboard.clients WHERE archived_at IS NULL AND stage NOT IN ('won', 'lost')) AS open_leads,
               (SELECT count(*)::int FROM dashboard.projects WHERE archived_at IS NULL AND status IN ('planned', 'active', 'waiting')) AS active_projects,
               (SELECT count(*)::int FROM dashboard.tasks WHERE archived_at IS NULL AND status <> 'done') AS open_tasks,
               (SELECT count(*)::int FROM dashboard.tasks WHERE archived_at IS NULL AND status <> 'done' AND due_date IS NOT NULL AND due_date < $1::date) AS overdue_tasks,
               COALESCE((SELECT sum(amount_inr)::numeric FROM dashboard.payments WHERE archived_at IS NULL AND direction = 'income' AND status = 'paid' AND paid_date IS NOT NULL AND paid_date BETWEEN $2::date AND $3::date), 0) AS collected_this_month_inr,
               COALESCE((SELECT sum(amount_inr)::numeric FROM dashboard.payments WHERE archived_at IS NULL AND direction = 'income' AND status = 'pending'), 0) AS pending_payments_inr,
               (SELECT count(*)::int FROM dashboard.payments WHERE archived_at IS NULL AND direction = 'income' AND status = 'pending' AND due_date IS NOT NULL AND due_date < $1::date) AS overdue_payments_count`,
            [todayKey, month.startKey, month.endKey],
          ),
          sql.query(
            `SELECT * FROM dashboard.clients WHERE archived_at IS NULL ORDER BY created_at DESC LIMIT 5`,
          ),
          sql.query(
            `SELECT * FROM dashboard.tasks WHERE archived_at IS NULL AND status <> 'done' ORDER BY due_date ASC NULLS LAST, position ASC LIMIT 6`,
          ),
          sql.query(
            `SELECT * FROM dashboard.meetings WHERE archived_at IS NULL AND ends_at >= $1::timestamptz ORDER BY starts_at ASC LIMIT 5`,
            [nowIso],
          ),
          sql.query(
            `SELECT * FROM dashboard.payments WHERE archived_at IS NULL ORDER BY created_at DESC LIMIT 5`,
          ),
          sql.query(
            `SELECT a.id, a.user_id, u.name AS user_name, a.action, a.record_type, a.record_id, a.created_at
             FROM dashboard.activity a
             LEFT JOIN dashboard.users u ON u.id = a.user_id
             ORDER BY a.created_at DESC
             LIMIT 10`,
          ),
        ]);

        const mList = upcomingMeetingRows as Array<Record<string, unknown>>;
        const attendees = await loadAttendeesMap(
          sql,
          mList.map((r) => String(r.id)),
        );
        const s = (statsRows as Array<Record<string, unknown>>)[0] ?? {};

        return {
          today_key: todayKey,
          week_start_key: week.startKey,
          week_end_key: week.endKey,
          stats: {
            open_leads: Number(s.open_leads ?? 0),
            active_projects: Number(s.active_projects ?? 0),
            open_tasks: Number(s.open_tasks ?? 0),
            overdue_tasks: Number(s.overdue_tasks ?? 0),
            collected_this_month_inr: Number(s.collected_this_month_inr ?? 0),
            pending_payments_inr: Number(s.pending_payments_inr ?? 0),
            overdue_payments_count: Number(s.overdue_payments_count ?? 0),
          },
          recent_clients: (recentClientRows as Array<Record<string, unknown>>).map(mapClient),
          due_tasks: (dueTaskRows as Array<Record<string, unknown>>).map((r) =>
            mapTask(r, todayKey),
          ),
          upcoming_meetings: mList.map((r) =>
            mapMeeting(r, attendees.get(String(r.id)) ?? []),
          ),
          recent_payments: (recentPaymentRows as Array<Record<string, unknown>>).map((r) =>
            mapPayment(r, todayKey),
          ),
          recent_activity: (activityRows as Array<Record<string, unknown>>).map((r) => ({
            id: String(r.id),
            user_id: (r.user_id as string | null) ?? null,
            user_name: (r.user_name as string | null) ?? null,
            action: String(r.action),
            record_type: String(r.record_type),
            record_id: (r.record_id as string | null) ?? null,
            created_at: iso(r.created_at as Date | string)!,
          })),
        };
      });
    },

    // --- MONEY SUMMARY (strict: paid + paid_date only!) ---
    async getMoneySummary(year) {
      const [currentRows, prevRows] = await run((sql) =>
        Promise.all([
          sql.query(
            `SELECT
               EXTRACT(MONTH FROM paid_date)::int AS month,
               direction,
               sum(amount_inr)::numeric AS total
             FROM dashboard.payments
             WHERE archived_at IS NULL
               AND status = 'paid'
               AND paid_date IS NOT NULL
               AND EXTRACT(YEAR FROM paid_date)::int = $1::int
             GROUP BY month, direction`,
            [year],
          ),
          sql.query(
            `SELECT COALESCE(sum(amount_inr)::numeric, 0) AS total
             FROM dashboard.payments
             WHERE archived_at IS NULL
               AND direction = 'income'
               AND status = 'paid'
               AND paid_date IS NOT NULL
               AND EXTRACT(YEAR FROM paid_date)::int = $1::int`,
            [year - 1],
          ),
        ]),
      );

      const months: MonthTotal[] = MONTH_LABELS.map((label, i) => ({
        month: i + 1,
        label,
        income: 0,
        expenses: 0,
      }));
      for (const row of currentRows as Array<{
        month: number;
        direction: string;
        total: string | number;
      }>) {
        const entry = months[row.month - 1];
        if (!entry) continue;
        if (row.direction === "income") entry.income += Number(row.total);
        else if (row.direction === "expense") entry.expenses += Number(row.total);
      }

      const incomeTotal = months.reduce((s, m) => s + m.income, 0);
      const expensesTotal = months.reduce((s, m) => s + m.expenses, 0);
      const prevIncome = Number((prevRows as Array<{ total: string | number }>)[0]?.total ?? 0);

      return {
        year,
        months,
        income_total: incomeTotal,
        expenses_total: expensesTotal,
        net_total: incomeTotal - expensesTotal,
        previous_year_income: prevIncome > 0 ? prevIncome : null,
      };
    },

    // --- SEARCH ---
    async search(query) {
      const q = query.trim();
      if (!q) return { clients: [], projects: [], tasks: [], meetings: [] };
      const pattern = `%${q}%`;

      const [cRows, pRows, tRows, mRows] = await run((sql) =>
        Promise.all([
          sql.query(
            `SELECT id, business_name, stage FROM dashboard.clients
             WHERE archived_at IS NULL AND (business_name ILIKE $1 OR contact_person ILIKE $1 OR email ILIKE $1)
             ORDER BY updated_at DESC LIMIT 5`,
            [pattern],
          ),
          sql.query(
            `SELECT id, name, status FROM dashboard.projects
             WHERE archived_at IS NULL AND name ILIKE $1
             ORDER BY updated_at DESC LIMIT 5`,
            [pattern],
          ),
          sql.query(
            `SELECT id, title, status FROM dashboard.tasks
             WHERE archived_at IS NULL AND (title ILIKE $1 OR description ILIKE $1)
             ORDER BY updated_at DESC LIMIT 5`,
            [pattern],
          ),
          sql.query(
            `SELECT id, title, place FROM dashboard.meetings
             WHERE archived_at IS NULL AND (title ILIKE $1 OR place ILIKE $1)
             ORDER BY starts_at DESC LIMIT 5`,
            [pattern],
          ),
        ]),
      );

      return {
        clients: (cRows as Array<{ id: string; business_name: string; stage: string }>).map(
          (r) => ({ id: r.id, title: r.business_name, subtitle: r.stage }),
        ),
        projects: (pRows as Array<{ id: string; name: string; status: string }>).map(
          (r) => ({ id: r.id, title: r.name, subtitle: r.status }),
        ),
        tasks: (tRows as Array<{ id: string; title: string; status: string }>).map(
          (r) => ({ id: r.id, title: r.title, subtitle: r.status }),
        ),
        meetings: (mRows as Array<{ id: string; title: string; place: string | null }>).map(
          (r) => ({ id: r.id, title: r.title, subtitle: r.place ?? "Meeting" }),
        ),
      };
    },
  };
}
