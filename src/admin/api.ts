export interface TeamUserOption {
  id: string;
  name: string;
  role_title: string;
  photo_key: string;
}

export interface ClientDto {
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

export interface ProjectDto {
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

export interface TaskDto {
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

export interface MeetingNotificationItem {
  id: string;
  user_id: string;
  name: string;
  email_type: "invite" | "update" | "cancel";
  status: "pending" | "sent" | "failed" | "skipped" | "dry_run";
}

export interface MeetingDto {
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

export interface PaymentDto {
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

export interface ActivityDto {
  id: string;
  user_id: string | null;
  user_name: string | null;
  action: string;
  record_type: string;
  record_id: string | null;
  created_at: string;
}

export interface ListPayload<T> {
  ok: true;
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface MoneySummaryDto {
  ok: true;
  year: number;
  months: Array<{ month: number; label: string; income: number; expenses: number }>;
  income_total: number;
  expenses_total: number;
  net_total: number;
  previous_year_income: number | null;
}

export interface HomeSummaryDto {
  ok: true;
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
  recent_clients: ClientDto[];
  due_tasks: TaskDto[];
  upcoming_meetings: MeetingDto[];
  recent_payments: PaymentDto[];
  recent_activity: ActivityDto[];
}

export interface AdminEnquiryDto {
  id: string;
  created_at: string;
  name: string;
  email: string;
  message: string;
  status: "new" | "contacted" | "won" | "lost" | "spam";
  matching_client: {
    id: string;
    business_name: string;
    contact_person: string | null;
    email: string | null;
    stage: ClientDto["stage"];
    updated_at: string;
  } | null;
}

export interface SearchDto {
  ok: true;
  query: string;
  results: {
    clients: Array<{ id: string; title: string; subtitle: string }>;
    projects: Array<{ id: string; title: string; subtitle: string }>;
    tasks: Array<{ id: string; title: string; subtitle: string }>;
    meetings: Array<{ id: string; title: string; subtitle: string }>;
  };
}

export type ApiErrorResult<C = unknown> = {
  ok: false;
  status: number;
  error: string;
  message: string;
  current?: C;
};

export type ApiResult<T, C = unknown> =
  | { ok: true; data: T }
  | ApiErrorResult<C>;

const OFFLINE_MESSAGE =
  "You appear to be offline. Check your internet connection and try again.";

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "") continue;
    qs.set(k, String(v));
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
}

async function apiFetch<T, C = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<ApiResult<T, C>> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return {
      ok: false,
      status: 0,
      error: "offline",
      message: OFFLINE_MESSAGE,
    };
  }

  try {
    const response = await fetch(url, {
      credentials: "same-origin",
      ...init,
      headers: {
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });

    let body: Record<string, unknown> | null = null;
    try {
      body = (await response.json()) as Record<string, unknown>;
    } catch {
      body = null;
    }

    if (!response.ok || body?.ok === false) {
      return {
        ok: false,
        status: response.status,
        error:
          typeof body?.error === "string" ? body.error : `http_${response.status}`,
        message:
          typeof body?.message === "string"
            ? body.message
            : "Something went wrong. Please try again.",
        ...(body?.current !== undefined ? { current: body.current as C } : {}),
      };
    }

    return { ok: true, data: body as T };
  } catch {
    return {
      ok: false,
      status: 0,
      error: "offline",
      message: OFFLINE_MESSAGE,
    };
  }
}

export interface ListQueryOptions {
  page?: number;
  pageSize?: number;
  search?: string;
  archived?: boolean;
  sortBy?: string;
  sortDir?: "asc" | "desc";
  [key: string]: string | number | boolean | undefined;
}

function makeResourceApi<TDto>(resource: string) {
  const base = `/api/admin/${resource}`;
  return {
    list: (params: ListQueryOptions = {}) =>
      apiFetch<ListPayload<TDto>>(`${base}${buildQuery(params)}`, { method: "GET" }),
    get: (id: string) =>
      apiFetch<{ ok: true; item: TDto }>(`${base}/${id}`, { method: "GET" }),
    create: (payload: Record<string, unknown>) =>
      apiFetch<{ ok: true; item: TDto }>(base, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: Record<string, unknown> & { updated_at: string }) =>
      apiFetch<{ ok: true; item: TDto }, TDto>(`${base}/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    archive: (id: string) =>
      apiFetch<{ ok: true; item: TDto }>(`${base}/${id}/archive`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    restore: (id: string) =>
      apiFetch<{ ok: true; item: TDto }>(`${base}/${id}/restore`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
  };
}

export const adminApi = {
  users: {
    list: () =>
      apiFetch<{ ok: true; items: TeamUserOption[] }>("/api/admin/users", {
        method: "GET",
      }),
  },
  home: {
    get: () => apiFetch<HomeSummaryDto>("/api/admin/home", { method: "GET" }),
  },
  money: {
    summary: (year?: number) =>
      apiFetch<MoneySummaryDto>(
        `/api/admin/money/summary${buildQuery({ year })}`,
        { method: "GET" },
      ),
  },
  search: (q: string) =>
    apiFetch<SearchDto>(`/api/admin/search${buildQuery({ q })}`, {
      method: "GET",
    }),
  enquiries: {
    list: () =>
      apiFetch<{ ok: true; items: AdminEnquiryDto[]; count: number }>(
        "/api/admin/enquiries",
        { method: "GET" },
      ),
    convert: (
      id: string,
      payload: {
        business_name: string;
        contact_person?: string | null;
        phone?: string | null;
        email?: string | null;
        owner_id?: string | null;
        next_follow_up?: string | null;
        notes?: string | null;
      },
    ) =>
      apiFetch<{ ok: true; item: ClientDto }, ClientDto | null>(
        `/api/admin/enquiries/${id}/convert`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      ),
    appendNote: (id: string, clientId: string) =>
      apiFetch<{ ok: true; item: ClientDto }>(
        `/api/admin/enquiries/${id}/append-note`,
        {
          method: "POST",
          body: JSON.stringify({ client_id: clientId }),
        },
      ),
    markSpam: (id: string) =>
      apiFetch<{ ok: true; id: string; status: "spam" }>(
        `/api/admin/enquiries/${id}/spam`,
        { method: "POST", body: JSON.stringify({}) },
      ),
    markHandled: (id: string) =>
      apiFetch<{ ok: true; id: string; status: "contacted" }>(
        `/api/admin/enquiries/${id}/handled`,
        { method: "POST", body: JSON.stringify({}) },
      ),
  },
  clients: makeResourceApi<ClientDto>("clients"),
  projects: makeResourceApi<ProjectDto>("projects"),
  tasks: makeResourceApi<TaskDto>("tasks"),
  meetings: {
    ...makeResourceApi<MeetingDto>("meetings"),
    create: (payload: Record<string, unknown>) =>
      apiFetch<{ ok: true; item: MeetingDto; notifications?: MeetingNotificationItem[] }>(
        "/api/admin/meetings",
        { method: "POST", body: JSON.stringify(payload) },
      ),
    update: (id: string, payload: Record<string, unknown> & { updated_at: string }) =>
      apiFetch<
        { ok: true; item: MeetingDto; notifications?: MeetingNotificationItem[] },
        MeetingDto
      >(`/api/admin/meetings/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    archive: (id: string) =>
      apiFetch<{ ok: true; item: MeetingDto; notifications?: MeetingNotificationItem[] }>(
        `/api/admin/meetings/${id}/archive`,
        { method: "POST", body: JSON.stringify({}) },
      ),
    retryNotifications: (id: string, notificationIds?: string[]) =>
      apiFetch<{ ok: true; notifications: MeetingNotificationItem[] }>(
        `/api/admin/meetings/${id}/notifications/retry`,
        {
          method: "POST",
          body: JSON.stringify(
            notificationIds ? { notification_ids: notificationIds } : {},
          ),
        },
      ),
  },
  payments: makeResourceApi<PaymentDto>("payments"),
};
