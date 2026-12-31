export type TimeRange = "7d" | "30d" | "90d";

export interface StatCardDatum {
  id: string;
  label: string;
  value: number;
  format: "number" | "currency";
  icon: "users" | "projects" | "tasks" | "rupee";
  changePercent: number | null; // null shows "No earlier data"
  chartKind: "line" | "bars";
  series: number[];
}

export interface OrderPaymentRow {
  id: string;
  clientName: string;
  clientInitials: string;
  projectName: string;
  date: string; // ISO string or YYYY-MM-DD display base
  amount: number;
  status: "Paid" | "Pending" | "Overdue";
  reference: string;
  direction?: "income" | "expense";
  archived?: boolean;
}

/** Backwards-compatible alias for existing Phase 3 kit screen / tests. */
export type SampleOrderPayment = OrderPaymentRow;

export type TaskColumnId = "todo" | "doing" | "done";
export type TaskPriority = "High" | "Medium" | "Low";

export interface KanbanTask {
  id: string;
  column: TaskColumnId;
  priority: TaskPriority;
  clientOrProject: string;
  title: string;
  description: string;
  dueDate: string; // YYYY-MM-DD in IST
  ownerName: string;
  ownerInitials: string;
  ownerPhoto?: string;
}

export interface MeetingEvent {
  id: string;
  title: string;
  startAt: string; // ISO string
  endAt: string; // ISO string
  location: string;
  meetLink?: string;
  description?: string;
  attendees?: string;
}
