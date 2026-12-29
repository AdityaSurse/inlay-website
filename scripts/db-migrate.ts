import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { Pool } from "@neondatabase/serverless";

const MIGRATIONS_DIR = join(process.cwd(), "db", "migrations");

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
    console.error("Refusing to modify the database without an interactive confirmation.");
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
  const entries = await readdir(MIGRATIONS_DIR);
  const files = entries.filter((name) => name.endsWith(".sql")).sort();

  if (files.length === 0) {
    console.log("No migration files found in db/migrations.");
    return;
  }

  const pool = new Pool({
    connectionString: url,
    max: 1,
    connectionTimeoutMillis: 10_000,
  });

  try {
    const client = await pool.connect();
    try {
      await client.query("SET statement_timeout = 15000");

      const tableCheck = await client.query<{ exists: string | null }>(
        "SELECT to_regclass('public.schema_migrations')::text AS exists",
      );
      const migrationsTableExists = tableCheck.rows[0]?.exists !== null;

      const applied = new Set<string>();
      if (migrationsTableExists) {
        const appliedResult = await client.query<{ filename: string }>(
          "SELECT filename FROM schema_migrations ORDER BY filename ASC",
        );
        for (const row of appliedResult.rows) {
          applied.add(row.filename);
        }
      }

      const pending = files.filter((filename) => !applied.has(filename));
      if (pending.length === 0) {
        console.log(`Database host: ${host}`);
        console.log("No pending migrations.");
        return;
      }

      console.log(`Database host: ${host}`);
      if (!migrationsTableExists) {
        console.log("Will create tracking table: schema_migrations");
      }
      console.log("Pending migrations:");
      for (const filename of pending) {
        console.log(`  - ${filename}`);
      }

      const ok = await confirm(`Type "yes" to apply these migrations on ${host}: `);
      if (!ok) {
        console.log("Aborted. No changes were made.");
        return;
      }

      if (!migrationsTableExists) {
        await client.query(`
          CREATE TABLE IF NOT EXISTS schema_migrations (
            filename text PRIMARY KEY,
            applied_at timestamptz NOT NULL DEFAULT now()
          )
        `);
      }

      for (const filename of pending) {
        const sql = await readFile(join(MIGRATIONS_DIR, filename), "utf8");
        await client.query("BEGIN");
        try {
          await client.query(sql);
          await client.query(
            "INSERT INTO schema_migrations (filename) VALUES ($1)",
            [filename],
          );
          await client.query("COMMIT");
          console.log(`Applied ${filename}`);
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      }

      console.log(`Done. Applied ${pending.length} migration(s) on ${host}.`);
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
  console.error(`Migration failed: ${formatError(error)}`);
  process.exit(1);
});
