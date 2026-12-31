import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AdminDataRepository,
  type ClientRecord,
  type HomeSummary,
  type ListResult,
  type MeetingRecord,
  type MoneySummary,
  type MutationResult,
  type PaymentRecord,
  type ProjectRecord,
  type ResourceName,
  type SearchResults,
  type TaskRecord,
  type TeamUserOption,
} from "../../server/admin/data-repo.js";
import type {
  ActiveSessionWithUser,
  AdminAuthRepository,
  AdminSessionRecord,
  AdminUserRecord,
  LoginRateLimitStatus,
} from "../../server/admin/repo.js";
import { handleAdminRequest } from "../../server/admin/router.js";
import {
  SECURE_SESSION_COOKIE,
  SESSION_MAX_MS,
  hashSessionToken,
} from "../../server/admin/sessions.js";
import {
  getIstCurrentMonthRange,
  getIstTodayKey,
  getIstWeekRange,
  isPaymentOverdue,
  isTaskOverdue,
} from "../../server/admin/time.js";

const ORIGIN = "https://www.inlay.solutions";
const TEST_TOKEN = "test-session-token-phase-6";
const TEST_ENV: Record<string, string | undefined> = {
  DATABASE_URL: "postgresql://fake:fake@localhost/fake_db",
  IP_HASH_SALT: "test-salt-phase-6",
  VERCEL_ENV: "production",
};
const COOKIE = `${SECURE_SESSION_COOKIE}=${TEST_TOKEN}`;

class FakeAuthRepo implements AdminAuthRepository {
  active: ActiveSessionWithUser;
  constructor(user: AdminUserRecord, nowMs: number) {
    const session: AdminSessionRecord = {
      id: randomUUID(),
      userId: user.id,
      tokenHash: hashSessionToken(TEST_TOKEN),
      createdAt: new Date(nowMs),
      lastSeenAt: new Date(nowMs),
      expiresAt: new Date(nowMs + SESSION_MAX_MS),
    };
    this.active = { session, user };
  }
  async findUserByEmail() { return null; }
  async checkLoginRateLimit(): Promise<LoginRateLimitStatus> {
    return { blocked: false, retryAfterSeconds: 0 };
  }
  async recordLoginAttempt() {}
  async createSessionOnLogin() { return this.active.session; }
  async findSessionByTokenHash(hash: string) {
    return hash === this.active.session.tokenHash ? this.active : null;
  }
  async touchSession() {}
  async deleteSessionById() {}
  async updatePasswordAndRevokeOthers() {}
  async recordActivity() {}
}

class FakeDataRepo implements AdminDataRepository {
  readonly users: Array<TeamUserOption & { email: string; password_hash: string }> = [];
  readonly clients = new Map<string, ClientRecord>();
  readonly projects = new Map<string, ProjectRecord>();
  readonly tasks = new Map<string, TaskRecord>();
  readonly meetings = new Map<string, MeetingRecord>();
  readonly payments = new Map<string, PaymentRecord>();
  readonly activity: Array<{ user_id: string; action: string; record_type: string; record_id: string }> = [];

  private logActivity(userId: string, action: string, recordType: string, recordId: string) {
    this.activity.push({ user_id: userId, action, record_type: recordType, record_id: recordId });
  }

  private paginate<T>(items: T[], page: number, pageSize: number): ListResult<T> {
    const start = (page - 1) * pageSize;
    return {
      items: items.slice(start, start + pageSize),
      total: items.length,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
    };
  }

  async listTeamUsers(): Promise<TeamUserOption[]> {
    return this.users.map(({ id, name, role_title, photo_key }) => ({
      id,
      name,
      role_title,
      photo_key,
    }));
  }

  async listClients(params: any, filters: any) {
    let items = [...this.clients.values()];
    if (!params.includeArchived) items = items.filter((c) => c.archived_at === null);
    if (filters.stage) items = items.filter((c) => c.stage === filters.stage);
    if (filters.owner_id) items = items.filter((c) => c.owner_id === filters.owner_id);
    if (params.search) {
      const q = params.search.toLowerCase();
      items = items.filter((c) => c.business_name.toLowerCase().includes(q));
    }
    return this.paginate(items, params.page, params.pageSize);
  }
  async getClient(id: string) { return this.clients.get(id) ?? null; }
  async createClient(input: Record<string, unknown>, actorId: string, nowMs: number) {
    const nowIso = new Date(nowMs).toISOString();
    const rec: ClientRecord = {
      id: randomUUID(),
      business_name: String(input.business_name),
      contact_person: (input.contact_person as string | null) ?? null,
      phone: (input.phone as string | null) ?? null,
      email: (input.email as string | null) ?? null,
      source: (input.source as string | null) ?? null,
      stage: (input.stage as ClientRecord["stage"]) ?? "new",
      owner_id: (input.owner_id as string | null) ?? null,
      next_follow_up: (input.next_follow_up as string | null) ?? null,
      notes: (input.notes as string | null) ?? null,
      enquiry_id: (input.enquiry_id as string | null) ?? null,
      created_at: nowIso,
      updated_at: nowIso,
      archived_at: null,
    };
    this.clients.set(rec.id, rec);
    this.logActivity(actorId, "created", "client", rec.id);
    return rec;
  }
  async updateClient(id: string, expected: string, patch: Record<string, unknown>, actorId: string, nowMs: number): Promise<MutationResult<ClientRecord>> {
    const cur = this.clients.get(id);
    if (!cur) return { outcome: "not_found" };
    if (Date.parse(cur.updated_at) !== Date.parse(expected)) return { outcome: "conflict", current: cur };
    const next: ClientRecord = { ...cur, ...patch, updated_at: new Date(nowMs).toISOString() } as ClientRecord;
    this.clients.set(id, next);
    this.logActivity(actorId, "updated", "client", id);
    return { outcome: "ok", record: next };
  }

  async listProjects(params: any, filters: any) {
    let items = [...this.projects.values()];
    if (!params.includeArchived) items = items.filter((p) => p.archived_at === null);
    if (filters.status) items = items.filter((p) => p.status === filters.status);
    return this.paginate(items, params.page, params.pageSize);
  }
  async getProject(id: string) { return this.projects.get(id) ?? null; }
  async createProject(input: Record<string, unknown>, actorId: string, nowMs: number) {
    const nowIso = new Date(nowMs).toISOString();
    const rec: ProjectRecord = {
      id: randomUUID(),
      client_id: String(input.client_id),
      name: String(input.name),
      owner_id: (input.owner_id as string | null) ?? null,
      status: (input.status as ProjectRecord["status"]) ?? "planned",
      start_date: (input.start_date as string | null) ?? null,
      deadline: (input.deadline as string | null) ?? null,
      price_inr: (input.price_inr as number | null) ?? null,
      notes: (input.notes as string | null) ?? null,
      created_at: nowIso,
      updated_at: nowIso,
      archived_at: null,
    };
    this.projects.set(rec.id, rec);
    this.logActivity(actorId, "created", "project", rec.id);
    return rec;
  }
  async updateProject(id: string, expected: string, patch: Record<string, unknown>, actorId: string, nowMs: number): Promise<MutationResult<ProjectRecord>> {
    const cur = this.projects.get(id);
    if (!cur) return { outcome: "not_found" };
    if (Date.parse(cur.updated_at) !== Date.parse(expected)) return { outcome: "conflict", current: cur };
    const next: ProjectRecord = { ...cur, ...patch, updated_at: new Date(nowMs).toISOString() } as ProjectRecord;
    this.projects.set(id, next);
    this.logActivity(actorId, "updated", "project", id);
    return { outcome: "ok", record: next };
  }

  async listTasks(params: any, filters: any, nowMs: number) {
    const todayKey = getIstTodayKey(nowMs);
    let items = [...this.tasks.values()].map((t) => ({
      ...t,
      is_overdue: isTaskOverdue(t.due_date, t.status, todayKey),
    }));
    if (!params.includeArchived) items = items.filter((t) => t.archived_at === null);
    if (filters.status) items = items.filter((t) => t.status === filters.status);
    return this.paginate(items, params.page, params.pageSize);
  }
  async getTask(id: string, nowMs: number) {
    const t = this.tasks.get(id);
    if (!t) return null;
    return { ...t, is_overdue: isTaskOverdue(t.due_date, t.status, getIstTodayKey(nowMs)) };
  }
  async createTask(input: Record<string, unknown>, actorId: string, nowMs: number) {
    const nowIso = new Date(nowMs).toISOString();
    const status = (input.status as TaskRecord["status"]) ?? "todo";
    const dueDate = (input.due_date as string | null) ?? null;
    const rec: TaskRecord = {
      id: randomUUID(),
      title: String(input.title),
      description: (input.description as string | null) ?? null,
      owner_id: (input.owner_id as string | null) ?? null,
      status,
      priority: (input.priority as TaskRecord["priority"]) ?? "normal",
      due_date: dueDate,
      client_id: (input.client_id as string | null) ?? null,
      project_id: (input.project_id as string | null) ?? null,
      position: Number(input.position ?? 0),
      created_at: nowIso,
      updated_at: nowIso,
      completed_at: status === "done" ? nowIso : null,
      archived_at: null,
      is_overdue: isTaskOverdue(dueDate, status, getIstTodayKey(nowMs)),
    };
    this.tasks.set(rec.id, rec);
    this.logActivity(actorId, "created", "task", rec.id);
    return rec;
  }
  async updateTask(id: string, expected: string, patch: Record<string, unknown>, actorId: string, nowMs: number): Promise<MutationResult<TaskRecord>> {
    const cur = this.tasks.get(id);
    if (!cur) return { outcome: "not_found" };
    if (Date.parse(cur.updated_at) !== Date.parse(expected)) return { outcome: "conflict", current: cur };
    const nowIso = new Date(nowMs).toISOString();
    const nextStatus = (patch.status as TaskRecord["status"]) ?? cur.status;
    let completedAt = cur.completed_at;
    if (nextStatus === "done" && cur.status !== "done") completedAt = nowIso;
    else if (nextStatus !== "done" && cur.status === "done") completedAt = null;
    const nextDue = ("due_date" in patch ? (patch.due_date as string | null) : cur.due_date) ?? null;
    const next: TaskRecord = {
      ...cur,
      ...patch,
      status: nextStatus,
      due_date: nextDue,
      completed_at: completedAt,
      updated_at: nowIso,
      is_overdue: isTaskOverdue(nextDue, nextStatus, getIstTodayKey(nowMs)),
    } as TaskRecord;
    this.tasks.set(id, next);
    this.logActivity(actorId, "updated", "task", id);
    return { outcome: "ok", record: next };
  }

  async listMeetings(params: any) {
    let items = [...this.meetings.values()];
    if (!params.includeArchived) items = items.filter((m) => m.archived_at === null);
    return this.paginate(items, params.page, params.pageSize);
  }
  async getMeeting(id: string) { return this.meetings.get(id) ?? null; }
  async createMeeting(input: Record<string, unknown>, actorId: string, nowMs: number) {
    const nowIso = new Date(nowMs).toISOString();
    const rec: MeetingRecord = {
      id: randomUUID(),
      title: String(input.title),
      starts_at: String(input.starts_at),
      ends_at: String(input.ends_at),
      place: (input.place as string | null) ?? null,
      meet_link: (input.meet_link as string | null) ?? null,
      client_id: (input.client_id as string | null) ?? null,
      notes: (input.notes as string | null) ?? null,
      decisions: (input.decisions as string | null) ?? null,
      created_by: actorId,
      attendee_ids: (input.attendee_ids as string[]) ?? [],
      created_at: nowIso,
      updated_at: nowIso,
      archived_at: null,
    };
    this.meetings.set(rec.id, rec);
    this.logActivity(actorId, "created", "meeting", rec.id);
    return rec;
  }
  async updateMeeting(id: string, expected: string, patch: Record<string, unknown>, actorId: string, nowMs: number): Promise<MutationResult<MeetingRecord>> {
    const cur = this.meetings.get(id);
    if (!cur) return { outcome: "not_found" };
    if (Date.parse(cur.updated_at) !== Date.parse(expected)) return { outcome: "conflict", current: cur };
    const nextStarts = (patch.starts_at as string) ?? cur.starts_at;
    const nextEnds = (patch.ends_at as string) ?? cur.ends_at;
    if (Date.parse(nextEnds) <= Date.parse(nextStarts)) {
      return { outcome: "bad_request", message: "Meeting must end after it starts." };
    }
    const next: MeetingRecord = { ...cur, ...patch, starts_at: nextStarts, ends_at: nextEnds, updated_at: new Date(nowMs).toISOString() } as MeetingRecord;
    this.meetings.set(id, next);
    this.logActivity(actorId, "updated", "meeting", id);
    return { outcome: "ok", record: next };
  }

  async listPayments(params: any, filters: any, nowMs: number) {
    const todayKey = getIstTodayKey(nowMs);
    let items = [...this.payments.values()].map((p) => ({
      ...p,
      is_overdue: isPaymentOverdue(p.due_date, p.status, todayKey),
    }));
    if (!params.includeArchived) items = items.filter((p) => p.archived_at === null);
    if (filters.overdue) items = items.filter((p) => p.is_overdue);
    return this.paginate(items, params.page, params.pageSize);
  }
  async getPayment(id: string, nowMs: number) {
    const p = this.payments.get(id);
    if (!p) return null;
    return { ...p, is_overdue: isPaymentOverdue(p.due_date, p.status, getIstTodayKey(nowMs)) };
  }
  async createPayment(input: Record<string, unknown>, actorId: string, nowMs: number) {
    const nowIso = new Date(nowMs).toISOString();
    const todayKey = getIstTodayKey(nowMs);
    const status = (input.status as PaymentRecord["status"]) ?? "pending";
    const dueDate = (input.due_date as string | null) ?? null;
    const paidDate = status === "paid" ? ((input.paid_date as string | null) ?? todayKey) : ((input.paid_date as string | null) ?? null);
    const rec: PaymentRecord = {
      id: randomUUID(),
      direction: input.direction as PaymentRecord["direction"],
      client_id: (input.client_id as string | null) ?? null,
      project_id: (input.project_id as string | null) ?? null,
      amount_inr: Number(input.amount_inr),
      status,
      due_date: dueDate,
      paid_date: paidDate,
      category: (input.category as string | null) ?? null,
      reference: (input.reference as string | null) ?? null,
      notes: (input.notes as string | null) ?? null,
      created_by: actorId,
      created_at: nowIso,
      updated_at: nowIso,
      archived_at: null,
      is_overdue: isPaymentOverdue(dueDate, status, todayKey),
    };
    this.payments.set(rec.id, rec);
    this.logActivity(actorId, "created", "payment", rec.id);
    return rec;
  }
  async updatePayment(id: string, expected: string, patch: Record<string, unknown>, actorId: string, nowMs: number): Promise<MutationResult<PaymentRecord>> {
    const cur = this.payments.get(id);
    if (!cur) return { outcome: "not_found" };
    if (Date.parse(cur.updated_at) !== Date.parse(expected)) return { outcome: "conflict", current: cur };
    const next: PaymentRecord = { ...cur, ...patch, updated_at: new Date(nowMs).toISOString() } as PaymentRecord;
    next.is_overdue = isPaymentOverdue(next.due_date, next.status, getIstTodayKey(nowMs));
    this.payments.set(id, next);
    this.logActivity(actorId, "updated", "payment", id);
    return { outcome: "ok", record: next };
  }

  async setArchived(resource: ResourceName, id: string, archive: boolean, actorId: string, nowMs: number): Promise<MutationResult<Record<string, unknown>>> {
    const map = this[resource] as Map<string, any>;
    const cur = map.get(id);
    if (!cur) return { outcome: "not_found" };
    const nowIso = new Date(nowMs).toISOString();
    const next = { ...cur, archived_at: archive ? nowIso : null, updated_at: nowIso };
    map.set(id, next);
    this.logActivity(actorId, archive ? "archived" : "restored", resource.slice(0, -1), id);
    return { outcome: "ok", record: next };
  }

  async getHomeSummary(nowMs: number): Promise<HomeSummary> {
    const todayKey = getIstTodayKey(nowMs);
    const week = getIstWeekRange(nowMs);
    const month = getIstCurrentMonthRange(nowMs);
    const activeClients = [...this.clients.values()].filter((c) => !c.archived_at);
    const activeProjects = [...this.projects.values()].filter((p) => !p.archived_at);
    const openTasks = [...this.tasks.values()].filter((t) => !t.archived_at && t.status !== "done");
    const activePayments = [...this.payments.values()].filter((p) => !p.archived_at);

    return {
      today_key: todayKey,
      week_start_key: week.startKey,
      week_end_key: week.endKey,
      stats: {
        open_leads: activeClients.filter((c) => c.stage !== "won" && c.stage !== "lost").length,
        active_projects: activeProjects.filter((p) => ["planned", "active", "waiting"].includes(p.status)).length,
        open_tasks: openTasks.length,
        overdue_tasks: openTasks.filter((t) => isTaskOverdue(t.due_date, t.status, todayKey)).length,
        collected_this_month_inr: activePayments
          .filter((p) => p.direction === "income" && p.status === "paid" && p.paid_date && p.paid_date >= month.startKey && p.paid_date <= month.endKey)
          .reduce((s, p) => s + p.amount_inr, 0),
        pending_payments_inr: activePayments
          .filter((p) => p.direction === "income" && p.status === "pending")
          .reduce((s, p) => s + p.amount_inr, 0),
        overdue_payments_count: activePayments.filter((p) => p.direction === "income" && isPaymentOverdue(p.due_date, p.status, todayKey)).length,
      },
      recent_clients: activeClients.slice(0, 5),
      due_tasks: openTasks.slice(0, 6),
      upcoming_meetings: [...this.meetings.values()].filter((m) => !m.archived_at).slice(0, 5),
      recent_payments: activePayments.slice(0, 5),
      recent_activity: this.activity.slice(-10).reverse().map((a) => ({
        id: randomUUID(),
        user_id: a.user_id,
        user_name: "Aditya Surse",
        action: a.action,
        record_type: a.record_type,
        record_id: a.record_id,
        created_at: new Date(nowMs).toISOString(),
      })),
    };
  }

  async getMoneySummary(year: number): Promise<MoneySummary> {
    const labels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const months = labels.map((label, i) => ({ month: i + 1, label, income: 0, expenses: 0 }));
    let prevIncome = 0;

    for (const p of this.payments.values()) {
      if (p.archived_at || p.status !== "paid" || !p.paid_date) continue;
      const py = Number(p.paid_date.slice(0, 4));
      const pm = Number(p.paid_date.slice(5, 7));
      if (py === year) {
        if (p.direction === "income") months[pm - 1]!.income += p.amount_inr;
        else months[pm - 1]!.expenses += p.amount_inr;
      } else if (py === year - 1 && p.direction === "income") {
        prevIncome += p.amount_inr;
      }
    }

    const incomeTotal = months.reduce((s, m) => s + m.income, 0);
    const expensesTotal = months.reduce((s, m) => s + m.expenses, 0);
    return {
      year,
      months,
      income_total: incomeTotal,
      expenses_total: expensesTotal,
      net_total: incomeTotal - expensesTotal,
      previous_year_income: prevIncome > 0 ? prevIncome : null,
    };
  }

  async search(q: string): Promise<SearchResults> {
    const term = q.toLowerCase();
    if (!term) return { clients: [], projects: [], tasks: [], meetings: [] };
    return {
      clients: [...this.clients.values()].filter((c) => !c.archived_at && c.business_name.toLowerCase().includes(term)).map((c) => ({ id: c.id, title: c.business_name, subtitle: c.stage })),
      projects: [...this.projects.values()].filter((p) => !p.archived_at && p.name.toLowerCase().includes(term)).map((p) => ({ id: p.id, title: p.name, subtitle: p.status })),
      tasks: [...this.tasks.values()].filter((t) => !t.archived_at && t.title.toLowerCase().includes(term)).map((t) => ({ id: t.id, title: t.title, subtitle: t.status })),
      meetings: [...this.meetings.values()].filter((m) => !m.archived_at && m.title.toLowerCase().includes(term)).map((m) => ({ id: m.id, title: m.title, subtitle: m.place ?? "Meeting" })),
    };
  }
}

async function jsonOf(res: Response): Promise<Record<string, any>> {
  return (await res.json()) as Record<string, any>;
}

describe("admin data API (Phase 6)", () => {
  let founder: AdminUserRecord;
  let authRepo: FakeAuthRepo;
  let dataRepo: FakeDataRepo;
  let currentNow: number;
  let infoSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    currentNow = Date.parse("2026-12-30T19:00:00.000Z"); // 31 Dec 2026 00:30 IST
    founder = {
      id: randomUUID(),
      name: "Aditya Surse",
      email: "aditya@inlay.solutions",
      roleTitle: "CEO & CTO",
      passwordHash: "unused",
      mustChangePassword: false,
      isActive: true,
      createdAt: new Date(currentNow),
      lastLoginAt: new Date(currentNow),
    };
    authRepo = new FakeAuthRepo(founder, currentNow);
    dataRepo = new FakeDataRepo();
    dataRepo.users.push({
      id: founder.id,
      name: founder.name,
      role_title: founder.roleTitle,
      photo_key: "aditya",
      email: founder.email,
      password_hash: "secret-scrypt-hash",
    });
  });

  function call(
    method: string,
    path: string,
    opts: { body?: unknown; auth?: boolean; origin?: string } = {},
  ) {
    const headers: Record<string, string> = {};
    if (opts.auth !== false) headers.Cookie = COOKIE;
    if (method !== "GET" && method !== "HEAD") {
      headers.Origin = opts.origin ?? ORIGIN;
      headers["Content-Type"] = "application/json";
    }
    return handleAdminRequest(
      new Request(`${ORIGIN}${path}`, {
        method,
        headers,
        body: method === "GET" || method === "HEAD" ? undefined : JSON.stringify(opts.body ?? {}),
      }),
      { repo: authRepo, dataRepo, env: TEST_ENV, now: () => currentNow },
    );
  }

  it("blocks every Phase 6 route with 401 when not logged in", async () => {
    const id = randomUUID();
    const routes: Array<[string, string]> = [
      ["GET", "/api/admin/users"],
      ["GET", "/api/admin/home"],
      ["GET", "/api/admin/money/summary?year=2026"],
      ["GET", "/api/admin/search?q=kiran"],
      ["GET", "/api/admin/clients"],
      ["POST", "/api/admin/clients"],
      ["GET", `/api/admin/clients/${id}`],
      ["PATCH", `/api/admin/clients/${id}`],
      ["POST", `/api/admin/clients/${id}/archive`],
      ["POST", `/api/admin/projects`],
      ["POST", `/api/admin/tasks`],
      ["POST", `/api/admin/meetings`],
      ["POST", `/api/admin/payments`],
    ];
    for (const [m, p] of routes) {
      const r = await call(m, p, { auth: false });
      expect(r.status).toBe(401);
    }
  });

  it("returns only name, role_title and photo_key from /api/admin/users", async () => {
    const r = await call("GET", "/api/admin/users");
    expect(r.status).toBe(200);
    const body = await jsonOf(r);
    expect(body.items).toHaveLength(1);
    expect(Object.keys(body.items[0]).sort()).toEqual(["id", "name", "photo_key", "role_title"]);
    expect(JSON.stringify(body)).not.toContain(founder.email);
    expect(JSON.stringify(body)).not.toContain("secret-scrypt-hash");
  });

  it("handles full CRUD, conflict (409), archive/restore, activity rows, and refuses DELETE / unknown fields", async () => {
    // Reject unknown field
    const bad = await call("POST", "/api/admin/clients", {
      body: { business_name: "Kiran Stores", hacked_field: true },
    });
    expect(bad.status).toBe(400);

    // Create
    const createdRes = await call("POST", "/api/admin/clients", {
      body: { business_name: "Kiran Stores", stage: "new", phone: "+919999999999", notes: "Confidential note" },
    });
    expect(createdRes.status).toBe(201);
    const created = (await jsonOf(createdRes)).item;

    // Ensure logs do not leak client name, phone, or notes
    const allLogs = infoSpy.mock.calls.map((c: unknown[]) => String(c[0])).join("\n");
    expect(allLogs).not.toContain("Kiran Stores");
    expect(allLogs).not.toContain("+919999999999");
    expect(allLogs).not.toContain("Confidential note");

    // Get & not found
    expect((await call("GET", `/api/admin/clients/${created.id}`)).status).toBe(200);
    expect((await call("GET", `/api/admin/clients/${randomUUID()}`)).status).toBe(404);

    // Update succeeds
    const staleTimestamp = created.updated_at;
    currentNow += 5000;
    const updRes = await call("PATCH", `/api/admin/clients/${created.id}`, {
      body: { updated_at: staleTimestamp, stage: "contacted" },
    });
    expect(updRes.status).toBe(200);
    const updated = (await jsonOf(updRes)).item;
    expect(updated.stage).toBe("contacted");

    // Stale update returns 409 conflict with newer version
    const conflictRes = await call("PATCH", `/api/admin/clients/${created.id}`, {
      body: { updated_at: staleTimestamp, stage: "lost" },
    });
    expect(conflictRes.status).toBe(409);
    const conflictBody = await jsonOf(conflictRes);
    expect(conflictBody.error).toBe("conflict");
    expect(conflictBody.current.stage).toBe("contacted");

    // DELETE method refused (nothing ever deleted for good)
    expect((await call("DELETE", `/api/admin/clients/${created.id}`)).status).toBe(405);

    // Archive via Vercel-rewritten multi-segment URL
    const archRes = await call("POST", `/api/admin?__path=clients/${created.id}/archive`);
    expect(archRes.status).toBe(200);
    expect((await jsonOf(await call("GET", "/api/admin/clients"))).total).toBe(0);
    expect((await jsonOf(await call("GET", "/api/admin/clients?archived=true"))).total).toBe(1);

    // Restore
    const restRes = await call("POST", `/api/admin/clients/${created.id}/restore`);
    expect(restRes.status).toBe(200);
    expect((await jsonOf(await call("GET", "/api/admin/clients"))).total).toBe(1);

    // Activity recorded for every create, update, archive, restore
    expect(dataRepo.activity.map((a) => a.action)).toEqual([
      "created",
      "updated",
      "archived",
      "restored",
    ]);

    // Bad query params rejected
    expect((await call("GET", "/api/admin/clients?pageSize=51")).status).toBe(400);
    expect((await call("GET", "/api/admin/clients?sortBy=password_hash")).status).toBe(400);
  });

  it("creates projects, moves tasks (position + completed_at), validates meetings (https:// & end > start), and searches", async () => {
    const client = (await jsonOf(
      await call("POST", "/api/admin/clients", { body: { business_name: "Om Dairy" } }),
    )).item;

    const projRes = await call("POST", "/api/admin/projects", {
      body: { client_id: client.id, name: "Ledger Automation", price_inr: 85000.5, status: "active" },
    });
    expect(projRes.status).toBe(201);
    const project = (await jsonOf(projRes)).item;

    // Task: move to done fills completed_at and saves position together
    const taskRes = await call("POST", "/api/admin/tasks", {
      body: { title: "Build parser", project_id: project.id, client_id: client.id, position: 0, due_date: "2026-12-30" },
    });
    const task = (await jsonOf(taskRes)).item;
    expect(task.is_overdue).toBe(true); // 30 Dec < 31 Dec IST!
    expect(task.completed_at).toBeNull();

    currentNow += 1000;
    const doneRes = await call("PATCH", `/api/admin/tasks/${task.id}`, {
      body: { updated_at: task.updated_at, status: "done", position: 3 },
    });
    const doneTask = (await jsonOf(doneRes)).item;
    expect(doneTask.status).toBe("done");
    expect(doneTask.position).toBe(3);
    expect(doneTask.completed_at).toBeTruthy();
    expect(doneTask.is_overdue).toBe(false);

    // Move back to doing clears completed_at
    currentNow += 1000;
    const reopenRes = await call("PATCH", `/api/admin/tasks/${task.id}`, {
      body: { updated_at: doneTask.updated_at, status: "doing", position: 1 },
    });
    const reopened = (await jsonOf(reopenRes)).item;
    expect(reopened.completed_at).toBeNull();
    expect(reopened.position).toBe(1);

    // Meeting validation: reject http:// link and end <= start
    expect(
      (await call("POST", "/api/admin/meetings", {
        body: {
          title: "Bad link",
          starts_at: "2026-12-31T05:00:00Z",
          ends_at: "2026-12-31T06:00:00Z",
          meet_link: "http://meet.google.com/abc",
        },
      })).status,
    ).toBe(400);

    expect(
      (await call("POST", "/api/admin/meetings", {
        body: {
          title: "Backwards",
          starts_at: "2026-12-31T06:00:00Z",
          ends_at: "2026-12-31T05:00:00Z",
        },
      })).status,
    ).toBe(400);

    const meetingRes = await call("POST", "/api/admin/meetings", {
      body: {
        title: "Dairy Kickoff",
        starts_at: "2026-12-31T05:00:00Z",
        ends_at: "2026-12-31T06:00:00Z",
        meet_link: "https://meet.google.com/inlay-dairy",
        client_id: client.id,
        attendee_ids: [founder.id],
      },
    });
    expect(meetingRes.status).toBe(201);

    // Search across all 4 types
    const s = await jsonOf(await call("GET", "/api/admin/search?q=dairy"));
    expect(s.results.clients).toHaveLength(1);
    expect(s.results.meetings).toHaveLength(1);
  });

  it("counts ONLY paid payments with paid_date in money/summary and computes IST midnight overdue correctly", async () => {
    // 2026-12-30T19:00:00Z === 31 Dec 2026, 12:30 am IST
    await call("POST", "/api/admin/payments", {
      body: { direction: "income", amount_inr: 120000, status: "paid", paid_date: "2026-12-15" },
    });
    // Pending must NOT be counted in totals!
    await call("POST", "/api/admin/payments", {
      body: { direction: "income", amount_inr: 99999, status: "pending", due_date: "2026-12-30" },
    });
    // Cancelled must NOT be counted!
    await call("POST", "/api/admin/payments", {
      body: { direction: "income", amount_inr: 50000, status: "cancelled" },
    });
    // Expense paid
    await call("POST", "/api/admin/payments", {
      body: { direction: "expense", amount_inr: 25000, status: "paid", paid_date: "2026-12-20" },
    });
    // Prior year paid income
    await call("POST", "/api/admin/payments", {
      body: { direction: "income", amount_inr: 80000, status: "paid", paid_date: "2025-11-10" },
    });
    // Negative money rejected
    expect(
      (await call("POST", "/api/admin/payments", {
        body: { direction: "income", amount_inr: -500, status: "pending" },
      })).status,
    ).toBe(400);

    const summary = await jsonOf(await call("GET", "/api/admin?__path=money/summary&year=2026"));
    expect(summary.income_total).toBe(120000);
    expect(summary.expenses_total).toBe(25000);
    expect(summary.net_total).toBe(95000);
    expect(summary.previous_year_income).toBe(80000);
    expect(summary.months[11]).toEqual({ month: 12, label: "Dec", income: 120000, expenses: 25000 });

    // Home summary reflects exact IST midnight date (31 Dec 2026)
    const home = await jsonOf(await call("GET", "/api/admin/home"));
    expect(home.today_key).toBe("2026-12-31");
    expect(home.stats.collected_this_month_inr).toBe(120000);
    expect(home.stats.pending_payments_inr).toBe(99999);
    expect(home.stats.overdue_payments_count).toBe(1); // due 2026-12-30 < 2026-12-31 IST!
  });
});
