import type { DeploymentEnvironment } from "./enquiries-repo.js";

export const EMAIL_TIMEOUT_MS = 8_000;
export const RESEND_EMAILS_URL = "https://api.resend.com/emails";

export interface EnquiryEmailPayload {
  id: string;
  createdAt: Date;
  name: string;
  email: string;
  message: string;
  environment: DeploymentEnvironment;
}

export interface EmailConfig {
  apiKey: string;
  from: string;
  to: string;
}

export interface EmailMessage {
  from: string;
  to: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
  idempotencyKey: string;
}

export interface EmailSender {
  send(message: EmailMessage, timeoutMs: number): Promise<void>;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatKolkataTime(date: Date): string {
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
  return `${formatted} IST`;
}

function stripLineBreaks(value: string): string {
  return value.replaceAll(/[\r\n]+/g, " ").trim();
}

export function buildEnquiryEmail(
  payload: EnquiryEmailPayload,
  config: Pick<EmailConfig, "from" | "to">,
): EmailMessage {
  const prefix = payload.environment === "production" ? "" : "[TEST] ";
  const subject = `${prefix}New enquiry from ${stripLineBreaks(payload.name)}`;
  const replyTo = stripLineBreaks(payload.email);
  const kolkataTime = formatKolkataTime(payload.createdAt);

  const text = [
    `Name: ${payload.name}`,
    `Email: ${payload.email}`,
    `Time (Asia/Kolkata): ${kolkataTime}`,
    `Enquiry ID: ${payload.id}`,
    "",
    "Message:",
    payload.message,
  ].join("\n");

  const html = [
    "<!doctype html>",
    "<html><body>",
    `<p><strong>Name:</strong> ${escapeHtml(payload.name)}</p>`,
    `<p><strong>Email:</strong> ${escapeHtml(payload.email)}</p>`,
    `<p><strong>Time (Asia/Kolkata):</strong> ${escapeHtml(kolkataTime)}</p>`,
    `<p><strong>Enquiry ID:</strong> ${escapeHtml(payload.id)}</p>`,
    "<p><strong>Message:</strong></p>",
    `<p style="white-space:pre-wrap">${escapeHtml(payload.message)}</p>`,
    "</body></html>",
  ].join("\n");

  return {
    from: config.from,
    to: config.to,
    replyTo,
    subject,
    text,
    html,
    idempotencyKey: payload.id,
  };
}

export class ResendApiError extends Error {
  readonly status: number;
  readonly errorName?: string;

  constructor(status: number, message: string, errorName?: string) {
    super(message);
    this.name = "ResendApiError";
    this.status = status;
    this.errorName = errorName;
  }
}

export function createResendEmailSender(apiKey: string): EmailSender {
  return {
    async send(message: EmailMessage, timeoutMs: number): Promise<void> {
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
            reply_to: message.replyTo,
            subject: message.subject,
            text: message.text,
            html: message.html,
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
            ? ((payload as { error: Record<string, unknown> }).error)
            : null;

        if (!response.ok || errorObj) {
          const record =
            errorObj ??
            (typeof payload === "object" && payload !== null
              ? (payload as Record<string, unknown>)
              : null);
          const errorName =
            typeof record?.name === "string" && record.name.trim()
              ? record.name.trim()
              : undefined;
          const errorMessage =
            typeof record?.message === "string" && record.message.trim()
              ? record.message.trim()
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
