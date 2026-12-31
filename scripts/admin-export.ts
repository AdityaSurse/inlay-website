import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

/**
 * Neutralises spreadsheet formula injection (=, +, -, @, tab, CR) before RFC 4180 quoting.
 * Exported so unit tests can verify protection directly.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str =
    value instanceof Date
      ? value.toISOString()
      : Array.isArray(value)
        ? value.join("; ")
        : String(value);

  // Prefix cells that Excel / Google Sheets / LibreOffice would execute as formulas.
  const firstChar = str[0];
  if (
    firstChar === "=" ||
    firstChar === "+" ||
    firstChar === "-" ||
    firstChar === "@" ||
    firstChar === "\t" ||
    firstChar === "\r"
  ) {
    str = `'${str}`;
  }

  if (str.includes('"') || str.includes(",") || str.includes("\n") || str.includes("\r")) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function rowsToCsv(
  columns: readonly string[],
  rows: ReadonlyArray<Record<string, unknown>>,
): string {
  const header = columns.map(escapeCsvCell).join(",");
  const lines = rows.map((row) =>
    columns.map((col) => escapeCsvCell(row[col])).join(","),
  );
  return `${[header, ...lines].join("\r\n")}\r\n`;
}

function getSafeDbHost(databaseUrl: string): string {
  try {
    return new URL(databaseUrl).host;
  } catch {
    return "(unparseable host)";
  }
}

interface ExportTableConfig {
  name: string;
  query: string;
  columns: readonly string[];
}

const TABLES: readonly ExportTableConfig[] = [
  {
    name: "clients",
    query: `SELECT id, business_name, contact_person, phone, email, source, stage, owner_id, next_follow_up, notes, enquiry_id, created_at, updated_at, archived_at
            FROM dashboard.clients
            ORDER BY created_at ASC`,
    columns: [
      "id",
      "business_name",
      "contact_person",
      "phone",
      "email",
      "source",
      "stage",
      "owner_id",
      "next_follow_up",
      "notes",
      "enquiry_id",
      "created_at",
      "updated_at",
      "archived_at",
    ],
  },
  {
    name: "projects",
    query: `SELECT id, client_id, name, owner_id, status, start_date, deadline, price_inr, notes, created_at, updated_at, archived_at
            FROM dashboard.projects
            ORDER BY created_at ASC`,
    columns: [
      "id",
      "client_id",
      "name",
      "owner_id",
      "status",
      "start_date",
      "deadline",
      "price_inr",
      "notes",
      "created_at",
      "updated_at",
      "archived_at",
    ],
  },
  {
    name: "tasks",
    query: `SELECT id, title, description, owner_id, status, priority, due_date, client_id, project_id, position, created_at, updated_at, completed_at, archived_at
            FROM dashboard.tasks
            ORDER BY created_at ASC`,
    columns: [
      "id",
      "title",
      "description",
      "owner_id",
      "status",
      "priority",
      "due_date",
      "client_id",
      "project_id",
      "position",
      "created_at",
      "updated_at",
      "completed_at",
      "archived_at",
    ],
  },
  {
    name: "meetings",
    query: `SELECT
              m.id, m.title, m.starts_at, m.ends_at, m.place, m.meet_link, m.client_id,
              m.notes, m.decisions, m.created_by, m.created_at, m.updated_at, m.archived_at,
              COALESCE(array_agg(mp.user_id) FILTER (WHERE mp.user_id IS NOT NULL), '{}') AS attendee_ids
            FROM dashboard.meetings m
            LEFT JOIN dashboard.meeting_people mp ON mp.meeting_id = m.id
            GROUP BY m.id
            ORDER BY m.starts_at ASC`,
    columns: [
      "id",
      "title",
      "starts_at",
      "ends_at",
      "place",
      "meet_link",
      "client_id",
      "attendee_ids",
      "notes",
      "decisions",
      "created_by",
      "created_at",
      "updated_at",
      "archived_at",
    ],
  },
  {
    name: "payments",
    query: `SELECT id, direction, client_id, project_id, amount_inr, status, due_date, paid_date, category, reference, notes, created_by, created_at, updated_at, archived_at
            FROM dashboard.payments
            ORDER BY created_at ASC`,
    columns: [
      "id",
      "direction",
      "client_id",
      "project_id",
      "amount_inr",
      "status",
      "due_date",
      "paid_date",
      "category",
      "reference",
      "notes",
      "created_by",
      "created_at",
      "updated_at",
      "archived_at",
    ],
  },
];

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error("Missing DATABASE_URL in environment or .env.local.");
    process.exit(1);
  }

  const stamp = new Date().toISOString().replaceAll(/[:.]/g, "-").slice(0, 19);
  const outDir = resolve("exports", stamp);
  mkdirSync(outDir, { recursive: true });

  console.log(`Exporting dashboard data from ${getSafeDbHost(databaseUrl)}...`);
  const sql = neon(databaseUrl);

  for (const table of TABLES) {
    const rows = (await sql.query(table.query)) as Array<Record<string, unknown>>;
    const csv = rowsToCsv(table.columns, rows);
    const outFile = resolve(outDir, `${table.name}.csv`);
    writeFileSync(outFile, csv, { encoding: "utf8", mode: 0o600 });
    console.log(`  - ${table.name}.csv (${rows.length} rows)`);
  }

  console.log(`\nDone. Files saved to exports/${stamp}/ (ignored by git).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    const safe = message.replaceAll(process.env.DATABASE_URL ?? "\u0000", "[REDACTED]");
    console.error(`Export failed: ${safe}`);
    process.exit(1);
  });
}
