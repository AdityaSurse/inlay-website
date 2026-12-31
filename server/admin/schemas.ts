import { z } from "zod";

export const CLIENT_STAGES = [
  "new",
  "contacted",
  "meeting",
  "quote_sent",
  "won",
  "lost",
] as const;

export const PROJECT_STATUSES = [
  "planned",
  "active",
  "waiting",
  "done",
  "cancelled",
] as const;

export const TASK_STATUSES = ["todo", "doing", "done"] as const;
export const TASK_PRIORITIES = ["low", "normal", "high"] as const;
export const PAYMENT_DIRECTIONS = ["income", "expense"] as const;
export const PAYMENT_STATUSES = ["pending", "paid", "cancelled"] as const;

export const MAX_PAGE_SIZE = 50;
export const DEFAULT_PAGE_SIZE = 20;

export const uuidSchema = z.uuid();

export const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format.")
  .refine((val) => {
    const [y, m, d] = val.split("-").map(Number);
    const dt = new Date(Date.UTC(y ?? 0, (m ?? 0) - 1, d ?? 0));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === (m ?? 0) - 1 &&
      dt.getUTCDate() === d
    );
  }, "Invalid calendar date.");

export const isoTimestampSchema = z
  .string()
  .refine((val) => Number.isFinite(Date.parse(val)), "Invalid timestamp.");

export const httpsUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === "https:" && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }, "Links must start with https://");

export const moneySchema = z
  .number()
  .finite()
  .min(0)
  .max(9_999_999_999.99)
  .refine(
    (val) => Math.abs(val * 100 - Math.round(val * 100)) < 1e-6,
    "Amount can have at most 2 decimal places.",
  );

const nullableText = (max: number) =>
  z.string().trim().max(max).nullable().optional();

const nullableDate = dateKeySchema.nullable().optional();
const nullableUuid = uuidSchema.nullable().optional();

// --- Clients ---

export const clientCreateSchema = z
  .object({
    business_name: z.string().trim().min(1).max(200),
    contact_person: nullableText(150),
    phone: nullableText(40),
    email: z
      .union([z.string().trim().max(254).pipe(z.email()), z.null()])
      .optional(),
    source: nullableText(100),
    stage: z.enum(CLIENT_STAGES).optional(),
    owner_id: nullableUuid,
    next_follow_up: nullableDate,
    notes: nullableText(5000),
    enquiry_id: nullableUuid,
  })
  .strict();

export const clientUpdateSchema = z
  .object({
    updated_at: isoTimestampSchema,
    business_name: z.string().trim().min(1).max(200).optional(),
    contact_person: nullableText(150),
    phone: nullableText(40),
    email: z
      .union([z.string().trim().max(254).pipe(z.email()), z.null()])
      .optional(),
    source: nullableText(100),
    stage: z.enum(CLIENT_STAGES).optional(),
    owner_id: nullableUuid,
    next_follow_up: nullableDate,
    notes: nullableText(5000),
  })
  .strict();

export const CLIENT_SORT_COLUMNS = [
  "business_name",
  "stage",
  "next_follow_up",
  "created_at",
  "updated_at",
] as const;

// --- Projects ---

export const projectCreateSchema = z
  .object({
    client_id: uuidSchema,
    name: z.string().trim().min(1).max(200),
    owner_id: nullableUuid,
    status: z.enum(PROJECT_STATUSES).optional(),
    start_date: nullableDate,
    deadline: nullableDate,
    price_inr: z.union([moneySchema, z.null()]).optional(),
    notes: nullableText(5000),
  })
  .strict();

export const projectUpdateSchema = z
  .object({
    updated_at: isoTimestampSchema,
    client_id: uuidSchema.optional(),
    name: z.string().trim().min(1).max(200).optional(),
    owner_id: nullableUuid,
    status: z.enum(PROJECT_STATUSES).optional(),
    start_date: nullableDate,
    deadline: nullableDate,
    price_inr: z.union([moneySchema, z.null()]).optional(),
    notes: nullableText(5000),
  })
  .strict();

export const PROJECT_SORT_COLUMNS = [
  "name",
  "status",
  "deadline",
  "price_inr",
  "created_at",
  "updated_at",
] as const;

// --- Tasks ---

export const taskCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(240),
    description: nullableText(3000),
    owner_id: nullableUuid,
    status: z.enum(TASK_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    due_date: nullableDate,
    client_id: nullableUuid,
    project_id: nullableUuid,
    position: z.number().int().min(0).max(1_000_000).optional(),
  })
  .strict();

export const taskUpdateSchema = z
  .object({
    updated_at: isoTimestampSchema,
    title: z.string().trim().min(1).max(240).optional(),
    description: nullableText(3000),
    owner_id: nullableUuid,
    status: z.enum(TASK_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    due_date: nullableDate,
    client_id: nullableUuid,
    project_id: nullableUuid,
    position: z.number().int().min(0).max(1_000_000).optional(),
  })
  .strict();

export const TASK_SORT_COLUMNS = [
  "position",
  "title",
  "status",
  "priority",
  "due_date",
  "created_at",
  "updated_at",
] as const;

// --- Meetings ---

export const meetingCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(240),
    starts_at: isoTimestampSchema,
    ends_at: isoTimestampSchema,
    place: nullableText(200),
    meet_link: z.union([httpsUrlSchema, z.null()]).optional(),
    client_id: nullableUuid,
    notes: nullableText(5000),
    decisions: nullableText(5000),
    attendee_ids: z.array(uuidSchema).max(20).optional(),
    notify_by_email: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) => Date.parse(data.ends_at) > Date.parse(data.starts_at),
    "Meeting must end after it starts.",
  );

export const meetingUpdateSchema = z
  .object({
    updated_at: isoTimestampSchema,
    title: z.string().trim().min(1).max(240).optional(),
    starts_at: isoTimestampSchema.optional(),
    ends_at: isoTimestampSchema.optional(),
    place: nullableText(200),
    meet_link: z.union([httpsUrlSchema, z.null()]).optional(),
    client_id: nullableUuid,
    notes: nullableText(5000),
    decisions: nullableText(5000),
    attendee_ids: z.array(uuidSchema).max(20).optional(),
    notify_by_email: z.boolean().optional(),
  })
  .strict();

export const MEETING_SORT_COLUMNS = [
  "starts_at",
  "title",
  "created_at",
  "updated_at",
] as const;

// --- Payments ---

export const paymentCreateSchema = z
  .object({
    direction: z.enum(PAYMENT_DIRECTIONS),
    client_id: nullableUuid,
    project_id: nullableUuid,
    amount_inr: moneySchema,
    status: z.enum(PAYMENT_STATUSES).optional(),
    due_date: nullableDate,
    paid_date: nullableDate,
    category: nullableText(100),
    reference: nullableText(120),
    notes: nullableText(3000),
  })
  .strict();

export const paymentUpdateSchema = z
  .object({
    updated_at: isoTimestampSchema,
    direction: z.enum(PAYMENT_DIRECTIONS).optional(),
    client_id: nullableUuid,
    project_id: nullableUuid,
    amount_inr: moneySchema.optional(),
    status: z.enum(PAYMENT_STATUSES).optional(),
    due_date: nullableDate,
    paid_date: nullableDate,
    category: nullableText(100),
    reference: nullableText(120),
    notes: nullableText(3000),
  })
  .strict();

export const PAYMENT_SORT_COLUMNS = [
  "due_date",
  "paid_date",
  "amount_inr",
  "status",
  "direction",
  "created_at",
  "updated_at",
] as const;

// --- Query parsers ---

export interface ParsedListParams<S extends string> {
  page: number;
  pageSize: number;
  search: string;
  includeArchived: boolean;
  sortBy: S;
  sortDir: "asc" | "desc";
}

export function parseListQuery<S extends string>(
  query: URLSearchParams,
  allowedSort: readonly S[],
  defaultSort: S,
  defaultDir: "asc" | "desc" = "desc",
): { ok: true; params: ParsedListParams<S> } | { ok: false; message: string } {
  const rawPage = query.get("page");
  const rawPageSize = query.get("pageSize");
  const rawSortBy = query.get("sortBy");
  const rawSortDir = query.get("sortDir");
  const rawArchived = query.get("archived");
  const search = (query.get("search") ?? query.get("q") ?? "").trim().slice(0, 120);

  let page = 1;
  if (rawPage !== null && rawPage !== "") {
    if (!/^\d+$/.test(rawPage) || Number(rawPage) < 1) {
      return { ok: false, message: "Invalid page parameter." };
    }
    page = Number(rawPage);
  }

  let pageSize = DEFAULT_PAGE_SIZE;
  if (rawPageSize !== null && rawPageSize !== "") {
    if (
      !/^\d+$/.test(rawPageSize) ||
      Number(rawPageSize) < 1 ||
      Number(rawPageSize) > MAX_PAGE_SIZE
    ) {
      return { ok: false, message: `pageSize must be between 1 and ${MAX_PAGE_SIZE}.` };
    }
    pageSize = Number(rawPageSize);
  }

  let sortBy: S = defaultSort;
  if (rawSortBy !== null && rawSortBy !== "") {
    if (!allowedSort.includes(rawSortBy as S)) {
      return { ok: false, message: "Invalid sort column." };
    }
    sortBy = rawSortBy as S;
  }

  let sortDir: "asc" | "desc" = defaultDir;
  if (rawSortDir !== null && rawSortDir !== "") {
    if (rawSortDir !== "asc" && rawSortDir !== "desc") {
      return { ok: false, message: "sortDir must be asc or desc." };
    }
    sortDir = rawSortDir;
  }

  const includeArchived = rawArchived === "true" || rawArchived === "1";

  return {
    ok: true,
    params: { page, pageSize, search, includeArchived, sortBy, sortDir },
  };
}
