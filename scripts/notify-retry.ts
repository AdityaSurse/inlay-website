import { createInterface } from "node:readline/promises";
import { Pool } from "@neondatabase/serverless";

const RESEND_EMAILS_URL = "https://api.resend.com/emails";
const EMAIL_TIMEOUT_MS = 8_000;
const DAILY_NOTIFY_LIMIT = 80;

interface RetryEnquiryRow {
  id: string;
  created_at: Date | string;
  name: string;
  email: string;
  message: string;
  status: string;
  notify_status: "failed" | "skipped";
  environment: "production" | "preview" | "development";
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing required environment variable: ${name}`);
    process.exit(1);
  }
  return value;
}

function parseDatabaseHost(url: string): string {
  try {
    const parsed = new URL(url);
    if (!parsed.host) throw new Error("Missing host");
    return parsed.host;
  } catch {
    console.error("DATABASE_URL is not a valid URL.");
    process.exit(1);
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function stripLineBreaks(value: string): string {
  return value.replaceAll(/[\r\n]+/g, " ").trim();
}

function formatKolkataTime(date: Date): string {
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
  return `${formatted} IST`;
}

function redactSecrets(text: string): string {
  let safe = text;
  for (const name of ["DATABASE_URL", "RESEND_API_KEY"]) {
    const value = process.env[name]?.trim();
    if (!value) continue;
    safe = safe.replaceAll(value, `[REDACTED_${name}]`);
    if (name === "DATABASE_URL") {
      try {
        const parsed = new URL(value);
        if (parsed.password) safe = safe.replaceAll(parsed.password, "[REDACTED]");
        if (parsed.username) safe = safe.replaceAll(parsed.username, "[REDACTED]");
      } catch {
        // Ignore parse failures while redacting.
      }
    }
  }
  return safe;
}

function formatError(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const record = error as {
      name?: unknown;
      code?: unknown;
      message?: unknown;
      type?: unknown;
      error?: unknown;
    };
    const parts: string[] = [];
    const ctorName = error.constructor?.name;
    if (typeof record.code === "string" && record.code) {
      parts.push(`code=${record.code}`);
    }
    if (typeof record.message === "string" && record.message.trim()) {
      parts.push(record.message.trim());
    } else if (
      typeof record.error === "object" &&
      record.error !== null &&
      "message" in record.error &&
      typeof (record.error as { message?: unknown }).message === "string" &&
      (record.error as { message: string }).message.trim()
    ) {
      parts.push((record.error as { message: string }).message.trim());
    } else if (ctorName === "ErrorEvent" || record.type === "error") {
      parts.push(
        "WebSocket connection failed (check network, DNS, or firewall access to the Neon database host)",
      );
    } else if (typeof record.name === "string" && record.name) {
      parts.push(record.name);
    }
    if (parts.length > 0) return redactSecrets(parts.join(" — "));
  }
  return redactSecrets(String(error));
}

async function confirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) {
    console.error("Refusing to send notifications without an interactive confirmation.");
    return false;
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(question);
    return answer.trim().toLowerCase() === "yes";
  } finally {
    rl.close();
  }
}

async function sendViaResend(
  row: RetryEnquiryRow,
  config: { apiKey: string; from: string; to: string },
): Promise<void> {
  const createdAt =
    row.created_at instanceof Date ? row.created_at : new Date(row.created_at);
  const prefix = row.environment === "production" ? "" : "[TEST] ";
  const subject = `${prefix}New enquiry from ${stripLineBreaks(row.name)}`;
  const replyTo = stripLineBreaks(row.email);
  const kolkataTime = formatKolkataTime(createdAt);

  const text = [
    `Name: ${row.name}`,
    `Email: ${row.email}`,
    `Time (Asia/Kolkata): ${kolkataTime}`,
    `Enquiry ID: ${row.id}`,
    "",
    "Message:",
    row.message,
  ].join("\n");

  const html = [
    "<!doctype html>",
    "<html><body>",
    `<p><strong>Name:</strong> ${escapeHtml(row.name)}</p>`,
    `<p><strong>Email:</strong> ${escapeHtml(row.email)}</p>`,
    `<p><strong>Time (Asia/Kolkata):</strong> ${escapeHtml(kolkataTime)}</p>`,
    `<p><strong>Enquiry ID:</strong> ${escapeHtml(row.id)}</p>`,
    "<p><strong>Message:</strong></p>",
    `<p style="white-space:pre-wrap">${escapeHtml(row.message)}</p>`,
    "</body></html>",
  ].join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EMAIL_TIMEOUT_MS);

  try {
    const response = await fetch(RESEND_EMAILS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": row.id,
      },
      body: JSON.stringify({
        from: config.from,
        to: [config.to],
        reply_to: replyTo,
        subject,
        text,
        html,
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
      const record =
        errorObj ??
        (typeof payload === "object" && payload !== null
          ? (payload as Record<string, unknown>)
          : null);
      const name = typeof record?.name === "string" ? record.name.trim() : "";
      const message =
        typeof record?.message === "string" && record.message.trim()
          ? record.message.trim()
          : `resend_http_${response.status}`;
      throw new Error(
        `resend_http_${response.status}${name ? ` (${name})` : ""}: ${message}`,
      );
    }
  } finally {
    clearTimeout(timer);
  }
}

async function main(): Promise<void> {
  const databaseUrl = requireEnv("DATABASE_URL");
  const apiKey = requireEnv("RESEND_API_KEY");
  const from = requireEnv("CONTACT_FROM_EMAIL");
  const to = requireEnv("CONTACT_TO_EMAIL");
  const host = parseDatabaseHost(databaseUrl);

  const pool = new Pool({
    connectionString: databaseUrl,
    max: 1,
    connectionTimeoutMillis: 10_000,
  });

  try {
    const client = await pool.connect();
    try {
      await client.query("SET statement_timeout = 15000");

      const now = new Date();
      const utcDayStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
      ).toISOString();

      const countRes = await client.query<{ sent_count: number }>(
        `SELECT count(*)::int AS sent_count
         FROM enquiries
         WHERE created_at >= $1::timestamptz
           AND notify_status = 'sent'`,
        [utcDayStart],
      );
      const sentToday = countRes.rows[0]?.sent_count ?? 0;

      const result = await client.query<RetryEnquiryRow>(`
        SELECT id, created_at, name, email, message, status, notify_status, environment
        FROM enquiries
        WHERE notify_status IN ('failed', 'skipped')
        ORDER BY created_at ASC
      `);

      console.log(`Database host: ${host}`);
      console.log(`Notifications already sent today (UTC): ${sentToday} / ${DAILY_NOTIFY_LIMIT}`);

      if (result.rows.length === 0) {
        console.log("No failed or skipped notifications found.");
        return;
      }

      console.log(`Found ${result.rows.length} notification(s) to resend:`);
      for (const row of result.rows) {
        const createdAt =
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : String(row.created_at);
        console.log(
          `  - ${row.id} | ${createdAt} | notify=${row.notify_status} | status=${row.status} | env=${row.environment}`,
        );
      }

      if (sentToday + result.rows.length > DAILY_NOTIFY_LIMIT) {
        console.warn(
          `Warning: sending all ${result.rows.length} notification(s) will exceed the ${DAILY_NOTIFY_LIMIT}/day soft limit (${sentToday + result.rows.length} total today).`,
        );
      }

      const ok = await confirm(
        `Type "yes" to resend these ${result.rows.length} notification(s): `,
      );
      if (!ok) {
        console.log("Aborted. No emails were sent.");
        return;
      }

      let sentCount = 0;
      let failedCount = 0;

      for (const row of result.rows) {
        try {
          await sendViaResend(row, { apiKey, from, to });
          await client.query(
            "UPDATE enquiries SET notify_status = 'sent' WHERE id = $1::uuid",
            [row.id],
          );
          sentCount += 1;
          console.log(`Sent notification for ${row.id}`);
        } catch (error) {
          try {
            await client.query(
              "UPDATE enquiries SET notify_status = 'failed' WHERE id = $1::uuid",
              [row.id],
            );
          } catch (updateError) {
            console.error(
              `Could not mark ${row.id} as failed: ${formatError(updateError)}`,
            );
          }
          failedCount += 1;
          console.error(`Failed notification for ${row.id}: ${formatError(error)}`);
        }
      }

      console.log(`Done. Sent: ${sentCount}, Failed: ${failedCount}.`);
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(`Retry failed: ${formatError(error)}`);
  process.exit(1);
});
