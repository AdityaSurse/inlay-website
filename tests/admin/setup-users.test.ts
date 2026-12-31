import { describe, expect, it } from "vitest";
import {
  generateTempPassword,
  parseFoundersJson,
  runSetupAccounts,
  type SetupDbClient,
} from "../../scripts/admin-user.ts";
import { COMMON_WORDS, WORDLIST_SIZE } from "../../scripts/wordlist.ts";
import {
  validateNewPassword,
  verifyPassword,
} from "../../server/admin/passwords.js";

interface FakeUserRow {
  id: string;
  name: string;
  email: string;
  role_title: string;
  password_hash: string;
  must_change_password: boolean;
  is_active: boolean;
}

function makeFakeDb(initial: FakeUserRow[] = []) {
  const users: FakeUserRow[] = structuredClone(initial);
  const activities: Array<{ action: string; record_id: string }> = [];
  let txLog: string[] = [];

  const client: SetupDbClient = {
    async query<T>(text: string, values: unknown[] = []) {
      const sql = text.trim();
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") {
        txLog.push(sql);
        return { rows: [] as T[] };
      }
      if (sql.includes("FROM dashboard.users") && sql.includes("is_active")) {
        return {
          rows: users.map((u) => ({
            email: u.email.toLowerCase(),
            is_active: u.is_active,
          })) as T[],
        };
      }
      if (sql.startsWith("INSERT INTO dashboard.users")) {
        users.push({
          id: String(values[0]),
          name: String(values[1]),
          email: String(values[2]),
          role_title: String(values[3]),
          password_hash: String(values[4]),
          must_change_password: true,
          is_active: true,
        });
        return { rows: [] as T[] };
      }
      if (sql.startsWith("INSERT INTO dashboard.activity")) {
        activities.push({
          action: "user_created",
          record_id: String(values[1]),
        });
        return { rows: [] as T[] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };

  return { users, activities, txLog, client };
}

describe("admin:user setup & word passphrases", () => {
  it("ships at least 2,000 unique common English words without 'inlay'", () => {
    expect(WORDLIST_SIZE).toBeGreaterThanOrEqual(2000);
    const wordSet = new Set(COMMON_WORDS);
    for (const w of wordSet) {
      expect(w).not.toContain("inlay");
    }
  });

  it("generates 5 hyphen-joined words that satisfy password policy", () => {
    const pw = generateTempPassword({ name: "Aditya Surse", email: "aditya@example.com" });
    const parts = pw.split("-");
    expect(parts).toHaveLength(5);
    const check = validateNewPassword(pw, {
      name: "Aditya Surse",
      email: "aditya@example.com",
    });
    expect(check.ok).toBe(true);
  });

  it("validates founders.local.json and rejects empty/bad/duplicate entries without leaking contents", () => {
    expect(() =>
      parseFoundersJson(JSON.stringify([{ name: "", email: "", role: "" }])),
    ).toThrow(/missing name, email, or role/i);

    expect(() => parseFoundersJson("{bad json secret-value")).toThrow(
      /not valid JSON/i,
    );
    try {
      parseFoundersJson("{bad json secret-value");
    } catch (err) {
      expect(String(err)).not.toContain("secret-value");
    }

    expect(() =>
      parseFoundersJson(
        JSON.stringify([
          { name: "One", email: "same@example.com", role: "CEO" },
          { name: "Two", email: "SAME@example.com", role: "CBO" },
        ]),
      ),
    ).toThrow(/Duplicate email/i);

    const parsed = parseFoundersJson(
      JSON.stringify([
        { name: " Founder One ", email: "One@Example.com", role: " CEO " },
      ]),
    );
    expect(parsed).toEqual([
      { name: "Founder One", email: "one@example.com", role: "CEO" },
    ]);
  });

  it("creates all missing founders with unique 5-word passwords, scrypt hashes, and skips existing", async () => {
    const db = makeFakeDb([
      {
        id: "existing-1",
        name: "Existing Founder",
        email: "one@example.com",
        role_title: "CEO",
        password_hash: "scrypt$N=32768$r=8$p=3$00$00",
        must_change_password: false,
        is_active: true,
      },
    ]);
    const logs: string[] = [];
    let confirmCalls = 0;

    const result = await runSetupAccounts(
      db.client,
      "ep-test.ap-southeast-1.aws.neon.tech",
      [
        { name: "Existing Founder", email: "ONE@example.com", role: "CEO" },
        { name: "Founder Two", email: "two@example.com", role: "CBO" },
        { name: "Founder Three", email: "three@example.com", role: "CDO" },
      ],
      async () => {
        confirmCalls += 1;
        return true;
      },
      (line) => logs.push(line),
    );

    expect(confirmCalls).toBe(1);
    expect(result.aborted).toBe(false);
    expect(result.skipped).toHaveLength(1);
    expect(result.created).toHaveLength(2);
    expect(db.users).toHaveLength(3);
    expect(db.activities).toHaveLength(2);
    expect(db.txLog).toEqual(["BEGIN", "COMMIT"]);

    const [pwTwo, pwThree] = result.created.map((c) => c.tempPassword);
    expect(pwTwo).not.toBe(pwThree);
    expect(pwTwo?.split("-")).toHaveLength(5);
    expect(pwThree?.split("-")).toHaveLength(5);

    const rowTwo = db.users.find((u) => u.email === "two@example.com")!;
    expect(rowTwo.must_change_password).toBe(true);
    expect(rowTwo.password_hash.startsWith("scrypt$N=32768$r=8$p=3$")).toBe(true);
    expect(rowTwo.password_hash).not.toContain(pwTwo!);
    expect(await verifyPassword(pwTwo!, rowTwo.password_hash)).toBe(true);

    const printed = logs.join("\n");
    expect(printed).toContain("ep-test.ap-southeast-1.aws.neon.tech");
    expect(printed).toContain(pwTwo!);
    expect(printed).toContain(pwThree!);
  });

  it("aborts cleanly with zero writes when user declines confirmation", async () => {
    const db = makeFakeDb();
    const result = await runSetupAccounts(
      db.client,
      "ep-test.neon.tech",
      [{ name: "Founder One", email: "one@example.com", role: "CEO" }],
      async () => false,
      () => {},
    );
    expect(result.aborted).toBe(true);
    expect(result.created).toHaveLength(0);
    expect(db.users).toHaveLength(0);
  });

  it("refuses to exceed maximum of 4 active accounts", async () => {
    const db = makeFakeDb([
      { id: "1", name: "A", email: "a@example.com", role_title: "R", password_hash: "h", must_change_password: false, is_active: true },
      { id: "2", name: "B", email: "b@example.com", role_title: "R", password_hash: "h", must_change_password: false, is_active: true },
      { id: "3", name: "C", email: "c@example.com", role_title: "R", password_hash: "h", must_change_password: false, is_active: true },
    ]);
    await expect(
      runSetupAccounts(
        db.client,
        "ep-test.neon.tech",
        [
          { name: "D", email: "d@example.com", role: "R" },
          { name: "E", email: "e@example.com", role: "R" },
        ],
        async () => true,
        () => {},
      ),
    ).rejects.toThrow(/maximum of 4/i);
    expect(db.users).toHaveLength(3);
  });
});
