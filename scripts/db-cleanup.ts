import { createInterface } from "node:readline/promises";
import { Pool } from "@neondatabase/serverless";

interface OldEnquiryRow {
  id: string;
  created_at: Date | string;
  status: string;
  notify_status: string;
  environment: string;
}

function getDatabaseUrl(): { url: string; host: string } {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error("Missing required environment variable: DATABASE_URL");
    process.exit(1);
  }

  try {
    const parsed = new URL(url);
    if (!parsed.host) throw new Error("Missing host");
    return { url, host: parsed.host };
  } catch {
    console.error("DATABASE_URL is not a valid URL.");
    process.exit(1);
  }
}

async function confirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) {
    console.error("Refusing to delete rows without an interactive confirmation.");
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

async function main(): Promise<void> {
  const { url, host } = getDatabaseUrl();
  const pool = new Pool({
    connectionString: url,
    max: 1,
    connectionTimeoutMillis: 10_000,
  });

  try {
    const client = await pool.connect();
    try {
      await client.query("SET statement_timeout = 15000");

      const result = await client.query<OldEnquiryRow>(`
        SELECT id, created_at, status, notify_status, environment
        FROM enquiries
        WHERE created_at < now() - interval '12 months'
        ORDER BY created_at ASC
      `);

      console.log(`Database host: ${host}`);
      if (result.rows.length === 0) {
        console.log("No enquiries older than 12 months found.");
        return;
      }

      console.log(`Found ${result.rows.length} enquiry(ies) older than 12 months:`);
      for (const row of result.rows) {
        const createdAt =
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : String(row.created_at);
        console.log(
          `  - ${row.id} | ${createdAt} | status=${row.status} | notify=${row.notify_status} | env=${row.environment}`,
        );
      }

      const ok = await confirm(
        `Type "yes" to permanently delete these ${result.rows.length} enquiry(ies) on ${host}: `,
      );
      if (!ok) {
        console.log("Aborted. No enquiries were deleted.");
        return;
      }

      const ids = result.rows.map((row) => row.id);
      await client.query("BEGIN");
      try {
        const deleted = await client.query(
          `
          DELETE FROM enquiries
          WHERE id = ANY($1::uuid[])
            AND created_at < now() - interval '12 months'
          `,
          [ids],
        );
        await client.query("COMMIT");
        console.log(`Deleted ${deleted.rowCount ?? 0} enquiry(ies) from ${host}.`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

function redactSecrets(text: string): string {
  const rawUrl = process.env.DATABASE_URL?.trim();
  let safe = text;
  if (rawUrl) {
    safe = safe.replaceAll(rawUrl, "[REDACTED_DATABASE_URL]");
    try {
      const parsed = new URL(rawUrl);
      if (parsed.password) safe = safe.replaceAll(parsed.password, "[REDACTED]");
      if (parsed.username) safe = safe.replaceAll(parsed.username, "[REDACTED]");
    } catch {
      // Ignore parse failures while redacting.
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

    if (parts.length > 0) {
      return redactSecrets(parts.join(" — "));
    }
  }
  return redactSecrets(String(error));
}

main().catch((error: unknown) => {
  console.error(`Cleanup failed: ${formatError(error)}`);
  process.exit(1);
});
