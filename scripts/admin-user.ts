import { randomBytes, randomUUID, scrypt as nodeScrypt } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Pool } from "@neondatabase/serverless";

const MAX_ACTIVE_USERS = 4;
const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 3;
const SCRYPT_KEYLEN = 64;
const SCRYPT_SALT_BYTES = 16;
const SCRYPT_MAXMEM = 128 * 1024 * 1024;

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

function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SCRYPT_SALT_BYTES);
  return new Promise((resolve, reject) => {
    nodeScrypt(
      password,
      salt,
      SCRYPT_KEYLEN,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM },
      (err, derivedKey) => {
        if (err) reject(err);
        else {
          resolve(
            `scrypt$N=${SCRYPT_N}$r=${SCRYPT_R}$p=${SCRYPT_P}$${salt.toString("hex")}$${derivedKey.toString("hex")}`,
          );
        }
      },
    );
  });
}

function generateTempPassword(): string {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*-_";
  const bytes = randomBytes(20);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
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
      // Ignore parse errors while redacting.
    }
  }
  return safe;
}

function formatError(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const rec = error as {
      code?: unknown;
      message?: unknown;
      name?: unknown;
      type?: unknown;
      error?: unknown;
    };
    const parts: string[] = [];
    if (typeof rec.code === "string" && rec.code) parts.push(`code=${rec.code}`);
    if (typeof rec.message === "string" && rec.message.trim()) {
      parts.push(rec.message.trim());
    } else if (
      typeof rec.error === "object" &&
      rec.error !== null &&
      "message" in rec.error &&
      typeof (rec.error as { message?: unknown }).message === "string" &&
      (rec.error as { message: string }).message.trim()
    ) {
      parts.push((rec.error as { message: string }).message.trim());
    } else if (error.constructor?.name === "ErrorEvent" || rec.type === "error") {
      parts.push(
        "WebSocket connection failed (check network, DNS, or firewall access to the Neon database host)",
      );
    } else if (typeof rec.name === "string" && rec.name) {
      parts.push(rec.name);
    }
    if (parts.length > 0) return redactSecrets(parts.join(" — "));
  }
  return redactSecrets(String(error));
}

function createRl() {
  if (!process.stdin.isTTY) {
    console.error("This command requires an interactive terminal.");
    process.exit(1);
  }
  return createInterface({ input: process.stdin, output: process.stdout });
}

interface UserListRow {
  id: string;
  name: string;
  email: string;
  role_title: string;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: Date | string | null;
}

async function main(): Promise<void> {
  const command = process.argv[2]?.trim().toLowerCase();
  if (!command || !["add", "reset", "disable", "list"].includes(command)) {
    console.error("Usage: npm run admin:user -- <add|reset|disable|list>");
    process.exit(1);
  }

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

      if (command === "list") {
        const res = await client.query<UserListRow>(
          `SELECT id, name, email, role_title, is_active, must_change_password, last_login_at
           FROM dashboard.users
           ORDER BY created_at ASC`,
        );
        console.log(`Database host: ${host}`);
        if (res.rows.length === 0) {
          console.log("No admin users found.");
          return;
        }
        for (const row of res.rows) {
          const status = row.is_active ? "active" : "disabled";
          const lastLogin = row.last_login_at
            ? new Date(row.last_login_at).toISOString()
            : "never";
          console.log(
            `- ${row.name} <${row.email}> | ${row.role_title} | ${status} | must_change=${row.must_change_password} | last_login=${lastLogin}`,
          );
        }
        return;
      }

      const rl = createRl();
      try {
        if (command === "add") {
          const countRes = await client.query<{ active_count: number }>(
            `SELECT count(*)::int AS active_count FROM dashboard.users WHERE is_active = true`,
          );
          const activeCount = countRes.rows[0]?.active_count ?? 0;
          if (activeCount >= MAX_ACTIVE_USERS) {
            console.error(
              `Cannot add user: already at maximum of ${MAX_ACTIVE_USERS} active accounts.`,
            );
            process.exit(1);
          }

          const name = (await rl.question("Name: ")).trim();
          const email = (await rl.question("Email: ")).trim().toLowerCase();
          const roleTitle = (await rl.question("Role title: ")).trim();

          if (!name || !email || !email.includes("@") || !roleTitle) {
            console.error("Name, valid email, and role title are all required.");
            process.exit(1);
          }

          console.log(`\nDatabase host: ${host}`);
          console.log(`Will create user: ${name} <${email}> (${roleTitle})`);
          const ok = (await rl.question(`Type "yes" to create this account: `))
            .trim()
            .toLowerCase();
          if (ok !== "yes") {
            console.log("Aborted. No account was created.");
            return;
          }

          const tempPassword = generateTempPassword();
          const passwordHash = await hashPassword(tempPassword);
          const id = randomUUID();

          await client.query("BEGIN");
          try {
            await client.query(
              `INSERT INTO dashboard.users (id, name, email, role_title, password_hash, must_change_password, is_active)
               VALUES ($1::uuid, $2::text, $3::text, $4::text, $5::text, true, true)`,
              [id, name, email, roleTitle, passwordHash],
            );
            await client.query(
              `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id)
               VALUES ($1::uuid, NULL, 'user_created', 'user', $2::uuid)`,
              [randomUUID(), id],
            );
            await client.query("COMMIT");
          } catch (error) {
            await client.query("ROLLBACK");
            throw error;
          }

          console.log(`\nAccount created for ${name} <${email}>.`);
          console.log("Temporary password (shown ONCE — store safely and share securely):");
          console.log(tempPassword);
          console.log("They will be forced to choose a new password on first login.");
          return;
        }

        const email = (await rl.question("Email: ")).trim().toLowerCase();
        if (!email) {
          console.error("Email is required.");
          process.exit(1);
        }

        const foundRes = await client.query<{
          id: string;
          name: string;
          email: string;
          is_active: boolean;
        }>(
          `SELECT id, name, email, is_active
           FROM dashboard.users
           WHERE lower(email) = lower($1::text)
           LIMIT 1`,
          [email],
        );
        const target = foundRes.rows[0];
        if (!target) {
          console.error("No account found with that email.");
          process.exit(1);
        }

        console.log(`\nDatabase host: ${host}`);
        if (command === "reset") {
          console.log(
            `Will reset password and end all sessions for: ${target.name} <${target.email}>`,
          );
          const ok = (await rl.question(`Type "yes" to proceed: `))
            .trim()
            .toLowerCase();
          if (ok !== "yes") {
            console.log("Aborted. No changes were made.");
            return;
          }

          const tempPassword = generateTempPassword();
          const passwordHash = await hashPassword(tempPassword);

          await client.query("BEGIN");
          try {
            await client.query(
              `UPDATE dashboard.users
               SET password_hash = $2::text, must_change_password = true
               WHERE id = $1::uuid`,
              [target.id, passwordHash],
            );
            await client.query(
              `DELETE FROM dashboard.sessions WHERE user_id = $1::uuid`,
              [target.id],
            );
            await client.query(
              `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id)
               VALUES ($1::uuid, NULL, 'password_reset', 'user', $2::uuid)`,
              [randomUUID(), target.id],
            );
            await client.query("COMMIT");
          } catch (error) {
            await client.query("ROLLBACK");
            throw error;
          }

          console.log(`\nPassword reset for ${target.name} <${target.email}>.`);
          console.log("All active sessions have been ended.");
          console.log("Temporary password (shown ONCE — share securely):");
          console.log(tempPassword);
          return;
        }

        if (command === "disable") {
          console.log(
            `Will DISABLE account and end all sessions for: ${target.name} <${target.email}>`,
          );
          const ok = (await rl.question(`Type "yes" to disable this account: `))
            .trim()
            .toLowerCase();
          if (ok !== "yes") {
            console.log("Aborted. No changes were made.");
            return;
          }

          await client.query("BEGIN");
          try {
            await client.query(
              `UPDATE dashboard.users SET is_active = false WHERE id = $1::uuid`,
              [target.id],
            );
            await client.query(
              `DELETE FROM dashboard.sessions WHERE user_id = $1::uuid`,
              [target.id],
            );
            await client.query(
              `INSERT INTO dashboard.activity (id, user_id, action, record_type, record_id)
               VALUES ($1::uuid, NULL, 'user_disabled', 'user', $2::uuid)`,
              [randomUUID(), target.id],
            );
            await client.query("COMMIT");
          } catch (error) {
            await client.query("ROLLBACK");
            throw error;
          }

          console.log(`Disabled ${target.name} <${target.email}> and ended all sessions.`);
        }
      } finally {
        rl.close();
      }
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(`admin:user failed: ${formatError(error)}`);
  process.exit(1);
});
