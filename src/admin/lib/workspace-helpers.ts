import type { ClientDto, ProjectDto, TaskDto, PaymentDto } from "../api";
import { getIstParts, formatIstDate } from "./format";

export const CLIENT_STAGE_LABELS: Record<ClientDto["stage"], string> = {
  new: "New",
  contacted: "Contacted",
  meeting: "Meeting",
  quote_sent: "Quote sent",
  won: "Won",
  lost: "Lost",
};

export const CLIENT_STAGE_ORDER: ClientDto["stage"][] = [
  "new",
  "contacted",
  "meeting",
  "quote_sent",
  "won",
  "lost",
];

export const CLIENT_STAGE_VARIANT: Record<
  ClientDto["stage"],
  "solid" | "muted" | "outline" | "bold-outline"
> = {
  new: "muted",
  contacted: "outline",
  meeting: "bold-outline",
  quote_sent: "bold-outline",
  won: "solid",
  lost: "outline",
};

export const PROJECT_STATUS_LABELS: Record<ProjectDto["status"], string> = {
  planned: "Planned",
  active: "Active",
  waiting: "Waiting",
  done: "Done",
  cancelled: "Cancelled",
};

export const PROJECT_STATUS_VARIANT: Record<
  ProjectDto["status"],
  "solid" | "muted" | "outline" | "bold-outline"
> = {
  planned: "outline",
  active: "bold-outline",
  waiting: "muted",
  done: "solid",
  cancelled: "outline",
};

export const TASK_PRIORITY_LABELS: Record<TaskDto["priority"], string> = {
  low: "Low",
  normal: "Medium",
  high: "High",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentDto["status"], string> = {
  pending: "Pending",
  paid: "Paid",
  cancelled: "Cancelled",
};

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName;
}

export function formatDateKey(dateKey: string | null | undefined): string {
  if (!dateKey) return "—";
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  return formatIstDate(new Date(Date.UTC(y, m - 1, d, 6, 30, 0)));
}

export function getTodayIstKey(): string {
  const { year, month, day } = getIstParts(new Date());
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function splitIsoToIstDateAndTime(iso: string): { date: string; time: string } {
  const p = getIstParts(iso);
  return {
    date: `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`,
    time: `${String(p.hour24).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`,
  };
}

/** Combine IST YYYY-MM-DD and HH:MM into an ISO UTC timestamp string. */
export function combineIstDateAndTimeToIso(dateKey: string, time: string): string {
  const cleanTime = /^\d{2}:\d{2}$/.test(time) ? time : "10:00";
  return new Date(`${dateKey}T${cleanTime}:00+05:30`).toISOString();
}

export function buildTelHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^+\d]/g, "");
  return cleaned ? `tel:${cleaned}` : null;
}

export function buildWhatsAppHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10) digits = `91${digits}`;
  return `https://wa.me/${digits}`;
}

export function buildMailtoHref(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  return trimmed ? `mailto:${encodeURIComponent(trimmed)}` : null;
}

export function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function paymentDisplayStatus(
  payment: PaymentDto,
): "Paid" | "Pending" | "Overdue" {
  if (payment.status === "paid") return "Paid";
  if (payment.is_overdue) return "Overdue";
  return "Pending";
}

export function paymentBestDateIso(payment: PaymentDto): string {
  const key = payment.paid_date ?? payment.due_date;
  if (key) {
    return `${key}T06:30:00.000Z`;
  }
  return payment.created_at;
}
