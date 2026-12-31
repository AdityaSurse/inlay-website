import {
  EMAIL_TIMEOUT_MS,
  RESEND_EMAILS_URL,
  ResendApiError,
  escapeHtml,
} from "../email.js";

export type MeetingEmailType = "invite" | "update" | "cancel";

export interface MeetingFieldChange {
  label: string;
  before: string;
  after: string;
}

export interface MeetingEmailData {
  meetingId: string;
  title: string;
  startsAtIso: string;
  endsAtIso: string;
  place: string | null;
  meetLink: string | null;
  clientName: string | null;
  arrangedByName: string;
  recipientEmail: string;
  recipientName: string;
  type: MeetingEmailType;
  sequence: number;
  changes?: MeetingFieldChange[];
  idempotencyKey: string;
  from: string;
}

export interface MeetingEmailAttachment {
  filename: string;
  contentBase64: string;
  contentType: string;
}

export interface BuiltMeetingEmail {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  idempotencyKey: string;
  attachment: MeetingEmailAttachment;
}

export interface MeetingEmailSender {
  send(message: BuiltMeetingEmail, timeoutMs: number): Promise<void>;
}

const IST = "Asia/Kolkata";
const DASHBOARD_MEETINGS_URL = "https://www.inlay.solutions/admin#meetings";

export function formatIstShortDate(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST,
    day: "numeric",
    month: "short",
  }).format(date);
}

export function formatIstDayAndDate(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST,
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatIstTimeLabel(iso: string): string {
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const rawH = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const hour24 = rawH === 24 ? 0 : rawH;
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  const suffix = hour24 >= 12 ? "pm" : "am";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minute} ${suffix}`;
}

function stripLineBreaks(value: string): string {
  return value.replaceAll(/[\r\n]+/g, " ").trim();
}

function escapeIcsText(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("\r\n", "\\n")
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\n")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");
}

function toIcsUtcStamp(iso: string): string {
  return new Date(iso)
    .toISOString()
    .replaceAll(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function safeHttps(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && parsed.hostname ? trimmed : null;
  } catch {
    return null;
  }
}

export function buildMeetingSubject(
  type: MeetingEmailType,
  title: string,
  startsAtIso: string,
): string {
  const cleanTitle = stripLineBreaks(title);
  const datePart = formatIstShortDate(startsAtIso);
  const timePart = formatIstTimeLabel(startsAtIso);
  const prefix =
    type === "cancel"
      ? "Cancelled"
      : type === "update"
        ? "Updated"
        : "Meeting";
  return `${prefix}: ${cleanTitle}, ${datePart}, ${timePart}`;
}

/**
 * Generates an RFC 5545 calendar invite (.ics) with:
 * - Fixed UID per meeting
 * - Rising SEQUENCE number
 * - METHOD:REQUEST or METHOD:CANCEL
 * - 30-minute VALARM reminder (for non-cancelled invites)
 * - No private notes or decisions
 */
export function buildMeetingIcs(
  data: Pick<
    MeetingEmailData,
    | "meetingId"
    | "title"
    | "startsAtIso"
    | "endsAtIso"
    | "place"
    | "meetLink"
    | "clientName"
    | "arrangedByName"
    | "recipientEmail"
    | "recipientName"
    | "type"
    | "sequence"
  >,
  nowIso: string = new Date().toISOString(),
): string {
  const method = data.type === "cancel" ? "CANCEL" : "REQUEST";
  const status = data.type === "cancel" ? "CANCELLED" : "CONFIRMED";
  const validMeetLink = safeHttps(data.meetLink);
  const location = data.place || validMeetLink || "Online";

  const descParts = [`Arranged by: ${data.arrangedByName}`];
  if (data.clientName) descParts.push(`Client: ${data.clientName}`);
  if (validMeetLink) descParts.push(`Join: ${validMeetLink}`);
  descParts.push(`Dashboard: ${DASHBOARD_MEETINGS_URL}`);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Inlay//Team Workspace//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(data.meetingId)}@inlay.solutions`,
    `DTSTAMP:${toIcsUtcStamp(nowIso)}`,
    `SEQUENCE:${Math.max(0, Math.floor(data.sequence))}`,
    `STATUS:${status}`,
    `DTSTART:${toIcsUtcStamp(data.startsAtIso)}`,
    `DTEND:${toIcsUtcStamp(data.endsAtIso)}`,
    `SUMMARY:${escapeIcsText(data.title)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`,
    `ATTENDEE;CN=${escapeIcsText(data.recipientName)}:mailto:${data.recipientEmail}`,
  ];

  if (data.type !== "cancel") {
    lines.push(
      "BEGIN:VALARM",
      "TRIGGER:-PT30M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(data.title)}`,
      "END:VALARM",
    );
  }

  lines.push("END:VEVENT", "END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export function buildMeetingEmail(
  data: MeetingEmailData,
  nowIso?: string,
): BuiltMeetingEmail {
  const subject = buildMeetingSubject(data.type, data.title, data.startsAtIso);
  const dayDate = formatIstDayAndDate(data.startsAtIso);
  const startLabel = formatIstTimeLabel(data.startsAtIso);
  const endLabel = formatIstTimeLabel(data.endsAtIso);
  const placeLabel = data.place || "Online";
  const validMeetLink = safeHttps(data.meetLink);
  const method = data.type === "cancel" ? "CANCEL" : "REQUEST";

  const heading =
    data.type === "cancel"
      ? "Meeting cancelled"
      : data.type === "update"
        ? "Meeting updated"
        : "New meeting";

  const actionLine =
    data.type === "cancel"
      ? `${data.arrangedByName} cancelled or removed you from this meeting.`
      : data.type === "update"
        ? `${data.arrangedByName} updated this meeting.`
        : `${data.arrangedByName} invited you to this meeting.`;

  // Plain-text version (no private notes!)
  const textLines = [
    `INLAY — ${heading}`,
    "",
    actionLine,
    "",
    `Title: ${data.title}`,
    `Date: ${dayDate}`,
    `Time: ${startLabel} – ${endLabel} IST`,
    `Place: ${placeLabel}`,
  ];
  if (data.clientName) textLines.push(`Client: ${data.clientName}`);
  textLines.push(`Arranged by: ${data.arrangedByName}`);

  if (data.type === "update" && data.changes && data.changes.length > 0) {
    textLines.push("", "What changed:");
    for (const ch of data.changes) {
      textLines.push(`- ${ch.label}: ${ch.before} -> ${ch.after}`);
    }
  }

  if (data.type !== "cancel" && validMeetLink) {
    textLines.push("", `Join meeting: ${validMeetLink}`);
  }
  textLines.push(`Open dashboard: ${DASHBOARD_MEETINGS_URL}`);

  // Simple black & white HTML version — every dynamic value escaped, NO private notes.
  const changesHtml =
    data.type === "update" && data.changes && data.changes.length > 0
      ? [
          `<div style="margin-top:20px;border:1px solid #000;padding:12px 16px;">`,
          `<p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;">What changed</p>`,
          `<table style="width:100%;border-collapse:collapse;font-size:13px;">`,
          ...data.changes.map(
            (ch) =>
              `<tr><td style="padding:4px 8px 4px 0;font-weight:700;vertical-align:top;">${escapeHtml(ch.label)}</td>` +
              `<td style="padding:4px 8px;color:#555;text-decoration:line-through;vertical-align:top;">${escapeHtml(ch.before)}</td>` +
              `<td style="padding:4px 0 4px 8px;font-weight:700;vertical-align:top;">${escapeHtml(ch.after)}</td></tr>`,
          ),
          `</table></div>`,
        ].join("")
      : "";

  const joinBtnHtml =
    data.type !== "cancel" && validMeetLink
      ? `<a href="${escapeHtml(validMeetLink)}" style="display:inline-block;background:#000;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 18px;margin-right:10px;border:2px solid #000;">Join meeting</a>`
      : "";

  const html = [
    "<!doctype html>",
    `<html><body style="margin:0;padding:24px;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#000;">`,
    `<div style="max-width:560px;margin:0 auto;background:#fff;border:2px solid #000;padding:28px;">`,
    `<p style="margin:0 0 20px;font-size:18px;font-weight:800;letter-spacing:-0.02em;">Inlay</p>`,
    `<p style="margin:0 0 4px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#555;">${escapeHtml(heading)}</p>`,
    `<h1 style="margin:0 0 10px;font-size:24px;font-weight:800;line-height:1.2;">${escapeHtml(data.title)}</h1>`,
    `<p style="margin:0 0 20px;font-size:14px;color:#333;">${escapeHtml(actionLine)}</p>`,
    `<table style="width:100%;border-collapse:collapse;border-top:1px solid #d4d4d4;border-bottom:1px solid #d4d4d4;font-size:14px;">`,
    `<tr><td style="padding:10px 12px 10px 0;font-weight:700;width:120px;color:#555;">Date</td><td style="padding:10px 0;font-weight:600;">${escapeHtml(dayDate)}</td></tr>`,
    `<tr><td style="padding:10px 12px 10px 0;font-weight:700;color:#555;">Time</td><td style="padding:10px 0;font-weight:600;">${escapeHtml(startLabel)} &ndash; ${escapeHtml(endLabel)} IST</td></tr>`,
    `<tr><td style="padding:10px 12px 10px 0;font-weight:700;color:#555;">Place</td><td style="padding:10px 0;font-weight:600;">${escapeHtml(placeLabel)}</td></tr>`,
    data.clientName
      ? `<tr><td style="padding:10px 12px 10px 0;font-weight:700;color:#555;">Client</td><td style="padding:10px 0;font-weight:600;">${escapeHtml(data.clientName)}</td></tr>`
      : "",
    `<tr><td style="padding:10px 12px 10px 0;font-weight:700;color:#555;">Arranged by</td><td style="padding:10px 0;font-weight:600;">${escapeHtml(data.arrangedByName)}</td></tr>`,
    `</table>`,
    changesHtml,
    `<div style="margin-top:24px;">`,
    joinBtnHtml,
    `<a href="${DASHBOARD_MEETINGS_URL}" style="display:inline-block;background:#fff;color:#000;text-decoration:none;font-weight:700;font-size:14px;padding:11px 18px;border:2px solid #000;">Open dashboard</a>`,
    `</div>`,
    `</div></body></html>`,
  ].join("");

  const icsText = buildMeetingIcs(data, nowIso);
  const contentBase64 = Buffer.from(icsText, "utf8").toString("base64");

  return {
    from: data.from,
    to: data.recipientEmail,
    subject,
    text: textLines.join("\n"),
    html,
    idempotencyKey: data.idempotencyKey,
    attachment: {
      filename: "invite.ics",
      contentBase64,
      contentType: `text/calendar; charset=utf-8; method=${method}`,
    },
  };
}

export function createResendMeetingEmailSender(apiKey: string): MeetingEmailSender {
  return {
    async send(message: BuiltMeetingEmail, timeoutMs: number = EMAIL_TIMEOUT_MS) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(RESEND_EMAILS_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": message.idempotencyKey,
          },
          body: JSON.stringify({
            from: message.from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            html: message.html,
            attachments: [
              {
                filename: message.attachment.filename,
                content: message.attachment.contentBase64,
                content_type: message.attachment.contentType,
              },
            ],
          }),
          signal: controller.signal,
        });

        let payload: unknown = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }

        const errorObj =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof (payload as { error?: unknown }).error === "object" &&
          (payload as { error?: unknown }).error !== null
            ? (payload as { error: Record<string, unknown> }).error
            : null;

        if (!response.ok || errorObj) {
          const rec =
            errorObj ??
            (typeof payload === "object" && payload !== null
              ? (payload as Record<string, unknown>)
              : null);
          const errorName =
            typeof rec?.name === "string" && rec.name.trim()
              ? rec.name.trim()
              : undefined;
          const errorMessage =
            typeof rec?.message === "string" && rec.message.trim()
              ? rec.message.trim()
              : `resend_http_${response.status}`;
          throw new ResendApiError(
            response.status,
            `resend_http_${response.status}${errorName ? ` (${errorName})` : ""}: ${errorMessage}`,
            errorName,
          );
        }
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
