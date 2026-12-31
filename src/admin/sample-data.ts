import aditya from "@/assets/aditya.jpg";
import shravan from "@/assets/shravan.jpg";
import amey from "@/assets/amey.jpg";
import aarav from "@/assets/aarav.jpg";
import type { MonthlyCashflow } from "./lib/format";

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

export const SAMPLE_STATS_BY_RANGE: Record<TimeRange, StatCardDatum[]> = {
  "7d": [
    {
      id: "enquiries",
      label: "New enquiries",
      value: 14,
      format: "number",
      icon: "users",
      changePercent: 17,
      chartKind: "bars",
      series: [1, 2, 1, 3, 2, 3, 2],
    },
    {
      id: "projects",
      label: "Active projects",
      value: 6,
      format: "number",
      icon: "projects",
      changePercent: 20,
      chartKind: "line",
      series: [4, 4, 5, 5, 5, 6, 6],
    },
    {
      id: "tasks",
      label: "Open tasks",
      value: 23,
      format: "number",
      icon: "tasks",
      changePercent: -8,
      chartKind: "bars",
      series: [5, 4, 4, 3, 3, 2, 2],
    },
    {
      id: "collected",
      label: "Collected",
      value: 120000,
      format: "currency",
      icon: "rupee",
      changePercent: null,
      chartKind: "line",
      series: [0, 25000, 25000, 60000, 60000, 95000, 120000],
    },
  ],
  "30d": [
    {
      id: "enquiries",
      label: "New enquiries",
      value: 48,
      format: "number",
      icon: "users",
      changePercent: 26,
      chartKind: "bars",
      series: [6, 9, 7, 8, 10, 8],
    },
    {
      id: "projects",
      label: "Active projects",
      value: 7,
      format: "number",
      icon: "projects",
      changePercent: 16,
      chartKind: "line",
      series: [5, 5, 6, 6, 7, 7],
    },
    {
      id: "tasks",
      label: "Open tasks",
      value: 19,
      format: "number",
      icon: "tasks",
      changePercent: -14,
      chartKind: "bars",
      series: [26, 25, 22, 21, 20, 19],
    },
    {
      id: "collected",
      label: "Collected",
      value: 485000,
      format: "currency",
      icon: "rupee",
      changePercent: 32,
      chartKind: "line",
      series: [75000, 140000, 210000, 305000, 390000, 485000],
    },
  ],
  "90d": [
    {
      id: "enquiries",
      label: "New enquiries",
      value: 132,
      format: "number",
      icon: "users",
      changePercent: 41,
      chartKind: "bars",
      series: [12, 16, 14, 18, 21, 17, 19, 15],
    },
    {
      id: "projects",
      label: "Active projects",
      value: 9,
      format: "number",
      icon: "projects",
      changePercent: 50,
      chartKind: "line",
      series: [4, 5, 5, 6, 7, 8, 8, 9],
    },
    {
      id: "tasks",
      label: "Open tasks",
      value: 31,
      format: "number",
      icon: "tasks",
      changePercent: -5,
      chartKind: "bars",
      series: [28, 32, 30, 34, 31, 29, 33, 31],
    },
    {
      id: "collected",
      label: "Collected",
      value: 1245000,
      format: "currency",
      icon: "rupee",
      changePercent: null,
      chartKind: "line",
      series: [120000, 280000, 440000, 590000, 760000, 910000, 1085000, 1245000],
    },
  ],
};

export interface SampleClientRow {
  id: string;
  name: string;
  company: string;
  email: string;
  status: "Lead" | "Active" | "Paused" | "Won";
  value: number;
  updatedAt: string;
}

export const SAMPLE_CLIENTS: SampleClientRow[] = [
  { id: "c1", name: "Rohan Deshmukh", company: "Kiran Stores", email: "rohan@kiranstores.in", status: "Active", value: 120000, updatedAt: "2026-12-30T10:30:00Z" },
  { id: "c2", name: "Meera Joshi", company: "Om Dairy", email: "meera@omdairy.in", status: "Won", value: 85000, updatedAt: "2026-12-28T07:00:00Z" },
  { id: "c3", name: "Vikram Kulkarni", company: "Sai Agencies", email: "vikram@saiagencies.in", status: "Lead", value: 65000, updatedAt: "2026-12-27T14:20:00Z" },
  { id: "c4", name: "Neha Patil", company: "Deccan Logistics", email: "neha@deccanlogistics.in", status: "Active", value: 240000, updatedAt: "2026-12-25T09:15:00Z" },
  { id: "c5", name: "Suresh Nair", company: "Malabar Fresh", email: "suresh@malabarfresh.in", status: "Paused", value: 45000, updatedAt: "2026-12-22T11:45:00Z" },
  { id: "c6", name: "Ananya Rao", company: "Metro Diagnostics", email: "ananya@metrodiag.in", status: "Active", value: 185000, updatedAt: "2026-12-20T06:30:00Z" },
  { id: "c7", name: "Kunal Shah", company: "Westend Builders", email: "kunal@westend.in", status: "Won", value: 310000, updatedAt: "2026-12-18T12:10:00Z" },
  { id: "c8", name: "Priya Menon", company: "Aster Textiles", email: "priya@astertextiles.in", status: "Lead", value: 95000, updatedAt: "2026-12-15T10:00:00Z" },
  { id: "c9", name: "Devendra Singh", company: "Apex Hardware", email: "dev@apexhardware.in", status: "Active", value: 78000, updatedAt: "2026-12-14T08:00:00Z" },
  { id: "c10", name: "Tanvi Gokhale", company: "Poona Bakery", email: "tanvi@poonabakery.in", status: "Won", value: 52000, updatedAt: "2026-12-12T15:30:00Z" },
  { id: "c11", name: "Harshvardhan More", company: "Sahyadri Foods", email: "harsh@sahyadrifoods.in", status: "Lead", value: 110000, updatedAt: "2026-12-10T09:00:00Z" },
  { id: "c12", name: "Isha Verma", company: "Clearview Optics", email: "isha@clearview.in", status: "Active", value: 145000, updatedAt: "2026-12-08T13:15:00Z" },
];

export interface SampleOrderPayment {
  id: string;
  reference: string;
  clientName: string;
  clientInitials: string;
  projectName: string;
  date: string;
  amount: number;
  status: "Paid" | "Pending" | "Overdue";
}

export const SAMPLE_PAYMENTS: SampleOrderPayment[] = [
  { id: "p1", reference: "INV-2026-014", clientName: "Kiran Stores", clientInitials: "KS", projectName: "Payment Reminder Bot", date: "2026-12-30T09:00:00Z", amount: 120000, status: "Paid" },
  { id: "p2", reference: "INV-2026-013", clientName: "Deccan Logistics", clientInitials: "DL", projectName: "Dispatch Sheet Automation", date: "2026-12-27T11:30:00Z", amount: 85000, status: "Pending" },
  { id: "p3", reference: "INV-2026-012", clientName: "Om Dairy", clientInitials: "OD", projectName: "Daily Order Ledger", date: "2026-12-18T08:00:00Z", amount: 42500, status: "Overdue" },
  { id: "p4", reference: "INV-2026-011", clientName: "Westend Builders", clientInitials: "WB", projectName: "Site Report Portal", date: "2026-12-15T10:15:00Z", amount: 155000, status: "Paid" },
  { id: "p5", reference: "INV-2026-010", clientName: "Metro Diagnostics", clientInitials: "MD", projectName: "Appointment Desk", date: "2026-12-11T14:00:00Z", amount: 95000, status: "Paid" },
  { id: "p6", reference: "INV-2026-009", clientName: "Sai Agencies", clientInitials: "SA", projectName: "Bill Scanner Pipeline", date: "2026-12-09T09:45:00Z", amount: 32900, status: "Overdue" },
  { id: "p7", reference: "INV-2026-008", clientName: "Poona Bakery", clientInitials: "PB", projectName: "Wholesale Reorder Form", date: "2026-12-04T07:30:00Z", amount: 52000, status: "Paid" },
  { id: "p8", reference: "INV-2026-007", clientName: "Aster Textiles", clientInitials: "AT", projectName: "Sample Inventory App", date: "2026-11-29T16:00:00Z", amount: 64000, status: "Pending" },
  { id: "p9", reference: "INV-2026-006", clientName: "Clearview Optics", clientInitials: "CO", projectName: "Customer Follow-ups", date: "2026-11-22T10:00:00Z", amount: 72500, status: "Paid" },
  { id: "p10", reference: "INV-2026-005", clientName: "Apex Hardware", clientInitials: "AH", projectName: "Quotation Builder", date: "2026-11-19T12:00:00Z", amount: 78000, status: "Paid" },
  { id: "p11", reference: "INV-2026-004", clientName: "Sahyadri Foods", clientInitials: "SF", projectName: "Cold Chain Alerts", date: "2026-11-12T06:00:00Z", amount: 48000, status: "Pending" },
  { id: "p12", reference: "INV-2026-003", clientName: "Malabar Fresh", clientInitials: "MF", projectName: "Vendor Tally Helper", date: "2026-11-05T13:30:00Z", amount: 29500, status: "Overdue" },
];

export const SAMPLE_CASHFLOW: MonthlyCashflow[] = [
  { month: "Jan", income: 48000, expenses: 21000 },
  { month: "Feb", income: 62000, expenses: 24500 },
  { month: "Mar", income: 55000, expenses: 28000 },
  { month: "Apr", income: 79000, expenses: 31000 },
  { month: "May", income: 94000, expenses: 35000 },
  { month: "Jun", income: 88000, expenses: 32500 },
  { month: "Jul", income: 112000, expenses: 41000 },
  { month: "Aug", income: 104000, expenses: 38000 },
  { month: "Sep", income: 128000, expenses: 44000 },
  { month: "Oct", income: 145000, expenses: 49500 },
  { month: "Nov", income: 136000, expenses: 46000 },
  { month: "Dec", income: 172000, expenses: 54000 },
];

export type TaskColumnId = "todo" | "doing" | "done";
export type TaskPriority = "High" | "Medium" | "Low";

export interface KanbanTask {
  id: string;
  column: TaskColumnId;
  priority: TaskPriority;
  clientOrProject: string;
  title: string;
  description: string;
  dueDate: string; // YYYY-MM-DD (IST)
  ownerName: string;
  ownerInitials: string;
  ownerPhoto?: string;
}

export const SAMPLE_TASKS: KanbanTask[] = [
  {
    id: "t1",
    column: "todo",
    priority: "High",
    clientOrProject: "Kiran Stores",
    title: "Confirm WhatsApp reminder wording",
    description: "Share friendly, firm, and final drafts for sign-off.",
    dueDate: "2026-12-28",
    ownerName: "Shravan Khedkar",
    ownerInitials: "SK",
    ownerPhoto: shravan,
  },
  {
    id: "t2",
    column: "todo",
    priority: "Medium",
    clientOrProject: "Om Dairy",
    title: "Map morning delivery CSV columns",
    description: "Match vendor names against existing tally sheets.",
    dueDate: "2027-01-03",
    ownerName: "Aarav Patil",
    ownerInitials: "AP",
    ownerPhoto: aarav,
  },
  {
    id: "t3",
    column: "doing",
    priority: "High",
    clientOrProject: "Deccan Logistics",
    title: "Wire Neon webhook sync",
    description: "Store dispatch status updates with idempotency keys.",
    dueDate: "2026-12-31",
    ownerName: "Aditya Surse",
    ownerInitials: "AS",
    ownerPhoto: aditya,
  },
  {
    id: "t4",
    column: "doing",
    priority: "Medium",
    clientOrProject: "Metro Diagnostics",
    title: "Design reception tablet flow",
    description: "Keep check-in under three taps on small screens.",
    dueDate: "2027-01-04",
    ownerName: "Amey Chatane",
    ownerInitials: "AC",
    ownerPhoto: amey,
  },
  {
    id: "t5",
    column: "done",
    priority: "Low",
    clientOrProject: "Poona Bakery",
    title: "Send handover guide PDF",
    description: "Walked store manager through daily backup step.",
    dueDate: "2026-12-22",
    ownerName: "Shravan Khedkar",
    ownerInitials: "SK",
    ownerPhoto: shravan,
  },
  {
    id: "t6",
    column: "done",
    priority: "Medium",
    clientOrProject: "Westend Builders",
    title: "Verify live invoice export",
    description: "Confirmed Indian rupee commas and due-date totals.",
    dueDate: "2026-12-24",
    ownerName: "Aditya Surse",
    ownerInitials: "AS",
    ownerPhoto: aditya,
  },
];

export interface MeetingEvent {
  id: string;
  title: string;
  startAt: string; // ISO UTC
  endAt: string; // ISO UTC
  location: string;
  meetLink?: string;
  description?: string;
  attendees?: string;
}

export const SAMPLE_MEETINGS: MeetingEvent[] = [
  {
    id: "m1",
    title: "Kiran Stores kickoff call",
    startAt: "2026-12-31T04:30:00Z", // 10:00 am IST
    endAt: "2026-12-31T05:15:00Z", // 10:45 am IST
    location: "Google Meet",
    meetLink: "https://meet.google.com/inlay-kickoff",
    description: "Review scope and reminder tones.",
    attendees: "Aditya, Shravan",
  },
  {
    id: "m2",
    title: "Metro Diagnostics design check",
    startAt: "2026-12-31T05:00:00Z", // 10:30 am IST (overlaps m1!)
    endAt: "2026-12-31T06:00:00Z", // 11:30 am IST
    location: "Google Meet",
    meetLink: "https://meet.google.com/inlay-metro",
    description: "Walk through tablet reception wireframes.",
    attendees: "Amey, Aarav",
  },
  {
    id: "m3",
    title: "Weekly co-founder sync",
    startAt: "2026-12-31T12:30:00Z", // 6:00 pm IST
    endAt: "2026-12-31T13:30:00Z", // 7:00 pm IST
    location: "Pune studio",
    description: "Pipeline review and January milestones.",
    attendees: "All 4 co-founders",
  },
  {
    id: "m4",
    title: "Deccan Logistics sprint demo",
    startAt: "2026-12-28T06:00:00Z", // 11:30 am IST (past day)
    endAt: "2026-12-28T06:45:00Z",
    location: "Google Meet",
    meetLink: "https://meet.google.com/inlay-deccan",
    attendees: "Aditya, Aarav",
  },
  {
    id: "m5",
    title: "New year roadmap review",
    startAt: "2027-01-02T05:30:00Z", // 11:00 am IST
    endAt: "2027-01-02T06:30:00Z",
    location: "Pune studio",
    attendees: "All 4 co-founders",
  },
  {
    id: "m6",
    title: "Midnight IST handoff check",
    startAt: "2026-12-30T19:00:00Z", // 31 Dec 2026 12:30 am IST!
    endAt: "2026-12-30T19:30:00Z", // 31 Dec 2026 1:00 am IST!
    location: "Remote call",
    attendees: "Aditya",
  },
];

// --- Long-text edge case samples for /admin#kit ---

export const LONG_TEXT_CLIENTS: SampleClientRow[] = [
  {
    id: "lt1",
    name: "Dr. Subramanium Venkataraman-Chatterjee",
    company: "Sri Mahalaxmi Cooperative Industrial Supply & Cold Storage Services Pvt. Ltd.",
    email: "operations.accounts.billing@srimahalaxmicooperativeindustrial.co.in",
    status: "Active",
    value: 14850000,
    updatedAt: "2026-12-31T08:00:00Z",
  },
  {
    id: "lt2",
    name: "Priyadarshini Rajagopalan",
    company: "Maharashtra Regional Agricultural Produce Distribution Network",
    email: "priyadarshini.rajagopalan@mrapdn-pune.org.in",
    status: "Lead",
    value: 925000,
    updatedAt: "2026-12-30T18:30:00Z",
  },
];

export const LONG_TEXT_PAYMENTS: SampleOrderPayment[] = [
  {
    id: "lp1",
    reference: "INV-2026-LONG-REFERENCE-000142",
    clientName: "Sri Mahalaxmi Cooperative Industrial Supply & Cold Storage Services Pvt. Ltd.",
    clientInitials: "SM",
    projectName: "Multi-warehouse Automated Dispatch Reconciliation & Payment Reminder System",
    date: "2026-12-31T06:00:00Z",
    amount: 14850000,
    status: "Overdue",
  },
];

export const LONG_TEXT_TASKS: KanbanTask[] = [
  {
    id: "lkt1",
    column: "todo",
    priority: "High",
    clientOrProject: "Sri Mahalaxmi Cooperative Industrial Supply",
    title: "Verify automated GST-exempt invoice summary PDF layout across mobile Safari, Android Chrome, and narrow email clients",
    description: "Ensure long vendor names, multi-line street addresses, and large Indian-formatted rupee totals never clip or push columns sideways on phones.",
    dueDate: "2026-12-01",
    ownerName: "Aditya Surse",
    ownerInitials: "AS",
    ownerPhoto: aditya,
  },
];

export const LONG_TEXT_MEETINGS: MeetingEvent[] = [
  {
    id: "lm1",
    title: "Quarterly Architecture, Security Review, Rollout Readiness, and Stakeholder Alignment Meeting",
    startAt: "2026-12-31T04:30:00Z",
    endAt: "2026-12-31T06:00:00Z",
    location: "Conference Room B, Floor 4, Baner Innovation Hub, Pune / Google Meet",
    meetLink: "https://meet.google.com/inlay-quarterly-review",
    description: "Extended title and location stress test.",
  },
  {
    id: "lm2",
    title: "Overlapping Escalation Check-in for High-Priority Production Migration Milestone",
    startAt: "2026-12-31T05:30:00Z",
    endAt: "2026-12-31T06:30:00Z",
    location: "Google Meet",
    meetLink: "https://meet.google.com/inlay-escalation",
  },
];
