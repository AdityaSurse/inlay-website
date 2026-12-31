import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import adminEntry from "../../api/admin.js";
import {
  SCRYPT_N,
  SCRYPT_P,
  SCRYPT_R,
  hashPassword,
  validateNewPassword,
  verifyPassword,
} from "../../server/admin/passwords.js";
import {
  LOGIN_MAX_PER_EMAIL_IP,
  LOGIN_MAX_PER_IP,
  LOGIN_WINDOW_MS,
  type ActiveSessionWithUser,
  type AdminAuthRepository,
  type AdminSessionRecord,
  type AdminUserRecord,
  type LoginRateLimitStatus,
} from "../../server/admin/repo.js";
import {
  INVALID_CREDENTIALS_MESSAGE,
  adminJson,
  handleAdminRequest,
  resolveAdminRoute,
  type AdminRouterDeps,
} from "../../server/admin/router.js";
import {
  LOCAL_SESSION_COOKIE,
  SECURE_SESSION_COOKIE,
  SESSION_IDLE_MS,
  SESSION_MAX_MS,
  hashSessionToken,
} from "../../server/admin/sessions.js";

const HTTPS_ORIGIN = "https://www.inlay.solutions";
const LOCAL_ORIGIN = "http://localhost:3000";
const TEST_SALT = "test-only-admin-salt-not-real";
const TEST_DB_URL = "postgresql://fake:fake@localhost/fake_admin_db";

const PROD_ENV: Record<string, string | undefined> = {
  DATABASE_URL: TEST_DB_URL,
  IP_HASH_SALT: TEST_SALT,
  VERCEL_ENV: "production",
};

const LOCAL_ENV: Record<string, string | undefined> = {
  DATABASE_URL: TEST_DB_URL,
  IP_HASH_SALT: TEST_SALT,
  VERCEL_ENV: "development",
};

interface FakeLoginAttempt {
  emailHash: string;
  ipHash: string;
  succeeded: boolean;
  createdAtMs: number;
}

class FakeAdminAuthRepository implements AdminAuthRepository {
  readonly users = new Map<string, AdminUserRecord>();
  readonly sessions = new Map<string, AdminSessionRecord>();
  readonly attempts: FakeLoginAttempt[] = [];
  readonly activity: Array<{ userId: string | null; action: string }> = [];

  seedUser(user: AdminUserRecord) {
    this.users.set(user.id, { ...user });
  }

  async findUserByEmail(email: string): Promise<AdminUserRecord | null> {
    const target = email.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === target) return { ...user };
    }
    return null;
  }

  async checkLoginRateLimit(
    emailHash: string,
    ipHash: string,
    nowMs: number,
  ): Promise<LoginRateLimitStatus> {
    const cutoff = nowMs - LOGIN_WINDOW_MS;
    const byIp = this.attempts
      .filter((a) => !a.succeeded && a.ipHash === ipHash && a.createdAtMs >= cutoff)
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
    const byPair = byIp.filter((a) => a.emailHash === emailHash);

    if (byPair.length >= LOGIN_MAX_PER_EMAIL_IP) {
      const oldest = byPair[0]!.createdAtMs;
      return {
        blocked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + LOGIN_WINDOW_MS - nowMs) / 1000)),
      };
    }

    if (byIp.length >= LOGIN_MAX_PER_IP) {
      const oldest = byIp[0]!.createdAtMs;
      return {
        blocked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + LOGIN_WINDOW_MS - nowMs) / 1000)),
      };
    }

    return { blocked: false, retryAfterSeconds: 0 };
  }

  async recordLoginAttempt(
    emailHash: string,
    ipHash: string,
    succeeded: boolean,
    nowMs: number,
  ): Promise<void> {
    this.attempts.push({ emailHash, ipHash, succeeded, createdAtMs: nowMs });
  }

  async createSessionOnLogin(
    userId: string,
    tokenHash: string,
    nowMs: number,
  ): Promise<AdminSessionRecord> {
    const session: AdminSessionRecord = {
      id: randomUUID(),
      userId,
      tokenHash,
      createdAt: new Date(nowMs),
      lastSeenAt: new Date(nowMs),
      expiresAt: new Date(nowMs + SESSION_MAX_MS),
    };
    this.sessions.set(session.id, session);
    const user = this.users.get(userId);
    if (user) user.lastLoginAt = new Date(nowMs);
    return { ...session };
  }

  async findSessionByTokenHash(
    tokenHash: string,
  ): Promise<ActiveSessionWithUser | null> {
    for (const session of this.sessions.values()) {
      if (session.tokenHash === tokenHash) {
        const user = this.users.get(session.userId);
        if (!user) return null;
        return { session: { ...session }, user: { ...user } };
      }
    }
    return null;
  }

  async touchSession(sessionId: string, nowMs: number): Promise<void> {
    const s = this.sessions.get(sessionId);
    if (s) s.lastSeenAt = new Date(nowMs);
  }

  async deleteSessionById(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }

  async updatePasswordAndRevokeOthers(
    userId: string,
    keepSessionId: string,
    newPasswordHash: string,
  ): Promise<void> {
    const user = this.users.get(userId);
    if (user) {
      user.passwordHash = newPasswordHash;
      user.mustChangePassword = false;
    }
    for (const [id, session] of this.sessions.entries()) {
      if (session.userId === userId && id !== keepSessionId) {
        this.sessions.delete(id);
      }
    }
    this.activity.push({ userId, action: "password_changed" });
  }

  async recordActivity(userId: string | null, action: string): Promise<void> {
    this.activity.push({ userId, action });
  }
}

async function jsonOf(res: Response): Promise<Record<string, any>> {
  return (await res.json()) as Record<string, any>;
}

function extractCookiePair(setCookie: string | null): string {
  expect(setCookie).toBeTruthy();
  return setCookie!.split(";", 1)[0]!;
}

function extractCookieToken(setCookie: string | null): string {
  const pair = extractCookiePair(setCookie);
  return pair.slice(pair.indexOf("=") + 1);
}

describe("admin passwords & routing", () => {
  const FOUNDER_PASS = "coffee over morning rain 2026";
  let founderHash = "";

  beforeAll(async () => {
    founderHash = await hashPassword(FOUNDER_PASS);
  }, 15_000);

  it("hashes with scrypt N=32768, r=8, p=3 and random 16-byte salt", async () => {
    expect(founderHash).toMatch(
      new RegExp(`^scrypt\\$N=${SCRYPT_N}\\$r=${SCRYPT_R}\\$p=${SCRYPT_P}\\$[0-9a-f]{32}\\$[0-9a-f]{128}$`),
    );
    expect(await verifyPassword(FOUNDER_PASS, founderHash)).toBe(true);
    expect(await verifyPassword("wrong password value here", founderHash)).toBe(false);
  }, 15_000);

  it("enforces password strength rules and allows spaces", () => {
    const ctx = { name: "Aditya Surse", email: "aditya@inlay.solutions" };
    expect(validateNewPassword("short pass", ctx).ok).toBe(false);
    expect(validateNewPassword("my inlay secret 2026", ctx).ok).toBe(false);
    expect(validateNewPassword("hello aditya 2026!", ctx).ok).toBe(false);
    expect(validateNewPassword("password1234", ctx).ok).toBe(false);
    expect(validateNewPassword("correct horse battery staple", ctx)).toEqual({ ok: true });
  });

  it("resolves path and query correctly for both direct and Vercel-rewritten URLs", () => {
    const direct = resolveAdminRoute(
      new Request(`${HTTPS_ORIGIN}/api/admin/me?tab=clients&page=2`),
    );
    expect(direct.path).toBe("/me");
    expect(direct.query.get("tab")).toBe("clients");
    expect(direct.query.get("page")).toBe("2");

    const rewritten = resolveAdminRoute(
      new Request(`${HTTPS_ORIGIN}/api/admin?__path=me&tab=clients&page=2`),
    );
    expect(rewritten.path).toBe("/me");
    expect(rewritten.query.get("tab")).toBe("clients");
    expect(rewritten.query.get("page")).toBe("2");
    expect(rewritten.query.has("__path")).toBe(false);
  });
});

describe("admin auth API (/api/admin)", () => {
  const VALID_PASSWORD = "correct horse battery staple";
  const NEW_PASSWORD = "monsoon sky over sahyadri 99";
  let validHash = "";
  let newHash = "";
  let repo: FakeAdminAuthRepository;
  let currentNow: number;
  let founderId: string;

  beforeAll(async () => {
    validHash = await hashPassword(VALID_PASSWORD);
    newHash = await hashPassword(NEW_PASSWORD);
  }, 15_000);

  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    repo = new FakeAdminAuthRepository();
    currentNow = Date.parse("2026-12-31T14:00:00.000Z");
    founderId = randomUUID();
    repo.seedUser({
      id: founderId,
      name: "Aditya Surse",
      email: "aditya@inlay.solutions",
      roleTitle: "CEO & CTO",
      passwordHash: validHash,
      mustChangePassword: false,
      isActive: true,
      createdAt: new Date(currentNow - 86_400_000),
      lastLoginAt: null,
    });
  });

  function makeDeps(overrides: Partial<AdminRouterDeps> = {}): AdminRouterDeps {
    return {
      repo,
      env: { ...PROD_ENV },
      now: () => currentNow,
      ...overrides,
    };
  }

  function makeLoginReq(
    email: string,
    password: string,
    opts: { ip?: string; origin?: string; url?: string } = {},
  ) {
    const base = opts.url ?? `${HTTPS_ORIGIN}/api/admin/login`;
    return new Request(base, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: opts.origin ?? HTTPS_ORIGIN,
        "x-vercel-forwarded-for": opts.ip ?? "203.0.113.10",
      },
      body: JSON.stringify({ email, password }),
    });
  }

  it("default export routes unauthenticated /api/admin/me to 401", async () => {
    const prevDb = process.env.DATABASE_URL;
    const prevSalt = process.env.IP_HASH_SALT;
    process.env.DATABASE_URL = TEST_DB_URL;
    process.env.IP_HASH_SALT = TEST_SALT;
    try {
      const res = await adminEntry.fetch(new Request(`${HTTPS_ORIGIN}/api/admin/me`));
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
    } finally {
      if (prevDb === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDb;
      if (prevSalt === undefined) delete process.env.IP_HASH_SALT;
      else process.env.IP_HASH_SALT = prevSalt;
    }
  });

  it("protects every admin route except login by default (401 without session)", async () => {
    const deps = makeDeps({
      extraRoutes: {
        "/clients": {
          GET: async (ctx) =>
            adminJson(200, { ok: true, tab: ctx.query.get("tab") }),
        },
      },
    });

    const cases: Array<[string, string]> = [
      ["GET", "/api/admin/me"],
      ["POST", "/api/admin/logout"],
      ["POST", "/api/admin/change-password"],
      ["GET", "/api/admin/clients?tab=all"],
      ["GET", "/api/admin/unknown-future-route"],
    ];

    for (const [method, path] of cases) {
      const res = await handleAdminRequest(
        new Request(`${HTTPS_ORIGIN}${path}`, {
          method,
          headers:
            method === "POST"
              ? { "Content-Type": "application/json", Origin: HTTPS_ORIGIN }
              : {},
          body: method === "POST" ? "{}" : undefined,
        }),
        deps,
      );
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("logs in on HTTPS with __Host- Secure SameSite=Strict HttpOnly cookie and hashed token in DB", async () => {
    const res = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD),
      makeDeps(),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const setCookie = res.headers.get("set-cookie");
    expect(setCookie).toContain(`${SECURE_SESSION_COOKIE}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Path=/");

    const rawToken = extractCookieToken(setCookie);
    const storedSession = [...repo.sessions.values()][0]!;
    expect(storedSession.tokenHash).toBe(hashSessionToken(rawToken));
    expect(storedSession.tokenHash).not.toBe(rawToken);

    const body = (await res.json()) as { ok: boolean; user: Record<string, unknown> };
    expect(body.ok).toBe(true);
    expect(body.user.email).toBe("aditya@inlay.solutions");
    expect("passwordHash" in body.user).toBe(false);
    expect("password_hash" in body.user).toBe(false);
  });

  it("uses non-__Host- cookie without Secure on local http", async () => {
    const res = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD, {
        url: `${LOCAL_ORIGIN}/api/admin/login`,
        origin: LOCAL_ORIGIN,
      }),
      makeDeps({ env: { ...LOCAL_ENV } }),
    );
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${LOCAL_SESSION_COOKIE}=`);
    expect(setCookie).not.toContain("__Host-");
    expect(setCookie).not.toContain("Secure");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Strict");
  });

  it("returns the exact same message for wrong password and unknown email", async () => {
    const wrongPw = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", "not the right password"),
      makeDeps(),
    );
    expect(wrongPw.status).toBe(401);
    expect((await jsonOf(wrongPw)).message).toBe(INVALID_CREDENTIALS_MESSAGE);

    const unknownEmail = await handleAdminRequest(
      makeLoginReq("nobody@inlay.solutions", "not the right password"),
      makeDeps(),
    );
    expect(unknownEmail.status).toBe(401);
    expect((await jsonOf(unknownEmail)).message).toBe(INVALID_CREDENTIALS_MESSAGE);
  }, 15_000);

  it("rate limits 5 wrong tries per email+IP without locking out the founder from another IP", async () => {
    for (let i = 0; i < LOGIN_MAX_PER_EMAIL_IP; i += 1) {
      const r = await handleAdminRequest(
        makeLoginReq("aditya@inlay.solutions", "wrong password", { ip: "198.51.100.1" }),
        makeDeps(),
      );
      expect(r.status).toBe(401);
    }

    const blocked = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD, { ip: "198.51.100.1" }),
      makeDeps(),
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();

    // Founder from another IP can still log in cleanly!
    const founderOk = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD, { ip: "203.0.113.99" }),
      makeDeps(),
    );
    expect(founderOk.status).toBe(200);
  }, 15_000);

  it("rate limits 20 wrong tries per IP across different emails", async () => {
    for (let i = 0; i < LOGIN_MAX_PER_IP; i += 1) {
      repo.attempts.push({
        emailHash: `email-hash-${i}`,
        ipHash: (await import("../../server/admin/repo.js")).hashLoginKey("198.51.100.55", TEST_SALT),
        succeeded: false,
        createdAtMs: currentNow - 60_000,
      });
    }

    const blocked = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD, { ip: "198.51.100.55" }),
      makeDeps(),
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });

  it("rejects idle-expired (7 days) and max-expired (30 days) sessions with 401", async () => {
    const loginRes = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD),
      makeDeps(),
    );
    const cookie = extractCookiePair(loginRes.headers.get("set-cookie"));

    // Idle > 7 days
    currentNow += SESSION_IDLE_MS + 1000;
    const idleRes = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/me`, { headers: { Cookie: cookie } }),
      makeDeps(),
    );
    expect(idleRes.status).toBe(401);
    expect(repo.sessions.size).toBe(0);

    // Absolute > 30 days
    const loginRes2 = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD),
      makeDeps(),
    );
    const cookie2 = extractCookiePair(loginRes2.headers.get("set-cookie"));
    const session2 = [...repo.sessions.values()][0]!;
    currentNow += SESSION_MAX_MS + 1000;
    session2.lastSeenAt = new Date(currentNow - 1000);

    const maxRes = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/me`, { headers: { Cookie: cookie2 } }),
      makeDeps(),
    );
    expect(maxRes.status).toBe(401);
  });

  it("blocks disabled user from logging in and invalidates existing sessions immediately", async () => {
    const loginRes = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD),
      makeDeps(),
    );
    const cookie = extractCookiePair(loginRes.headers.get("set-cookie"));

    repo.users.get(founderId)!.isActive = false;

    const meRes = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/me`, { headers: { Cookie: cookie } }),
      makeDeps(),
    );
    expect(meRes.status).toBe(401);

    const loginBlocked = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD),
      makeDeps(),
    );
    expect(loginBlocked.status).toBe(401);
    expect((await jsonOf(loginBlocked)).message).toBe(INVALID_CREDENTIALS_MESSAGE);
  });

  it("enforces forced password change on every route except /me, /change-password, and /logout, and revokes other sessions", async () => {
    repo.users.get(founderId)!.mustChangePassword = true;

    const login1 = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD),
      makeDeps(),
    );
    const cookie1 = extractCookiePair(login1.headers.get("set-cookie"));

    const login2 = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD),
      makeDeps(),
    );
    const cookie2 = extractCookiePair(login2.headers.get("set-cookie"));

    const deps = makeDeps({
      extraRoutes: {
        "/projects": { GET: async () => adminJson(200, { ok: true }) },
      },
    });

    // Blocked on other routes until changed
    const blocked = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/projects`, {
        headers: { Cookie: cookie1 },
      }),
      deps,
    );
    expect(blocked.status).toBe(403);
    expect((await jsonOf(blocked)).error).toBe("password_change_required");

    // Allowed on /me
    const meOk = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/me`, { headers: { Cookie: cookie1 } }),
      deps,
    );
    expect(meOk.status).toBe(200);
    expect((await jsonOf(meOk)).user.mustChangePassword).toBe(true);

    // Weak password rejected
    const weak = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/change-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: HTTPS_ORIGIN,
          Cookie: cookie1,
        },
        body: JSON.stringify({
          currentPassword: VALID_PASSWORD,
          newPassword: "inlay aditya password",
        }),
      }),
      deps,
    );
    expect(weak.status).toBe(400);

    // Valid change succeeds, clears flag, revokes cookie2, keeps cookie1 alive
    const changed = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/change-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: HTTPS_ORIGIN,
          Cookie: cookie1,
        },
        body: JSON.stringify({
          currentPassword: VALID_PASSWORD,
          newPassword: NEW_PASSWORD,
        }),
      }),
      deps,
    );
    expect(changed.status).toBe(200);
    expect((await jsonOf(changed)).user.mustChangePassword).toBe(false);

    // cookie2 revoked
    const otherSession = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/me`, { headers: { Cookie: cookie2 } }),
      deps,
    );
    expect(otherSession.status).toBe(401);

    // cookie1 now accesses /projects
    const allowedNow = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/projects`, {
        headers: { Cookie: cookie1 },
      }),
      deps,
    );
    expect(allowedNow.status).toBe(200);
    expect(await verifyPassword(NEW_PASSWORD, repo.users.get(founderId)!.passwordHash)).toBe(true);
    expect(newHash).toBeTruthy();
  }, 15_000);

  it("rejects wrong or missing Origin on mutations with 403", async () => {
    const missing = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "aditya@inlay.solutions", password: VALID_PASSWORD }),
      }),
      makeDeps(),
    );
    expect(missing.status).toBe(403);

    const wrong = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD, {
        origin: "https://evil.example",
      }),
      makeDeps(),
    );
    expect(wrong.status).toBe(403);
  });

  it("logs out, deletes the session, and clears the cookie", async () => {
    const loginRes = await handleAdminRequest(
      makeLoginReq("aditya@inlay.solutions", VALID_PASSWORD),
      makeDeps(),
    );
    const cookie = extractCookiePair(loginRes.headers.get("set-cookie"));

    const logoutRes = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/logout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: HTTPS_ORIGIN,
          Cookie: cookie,
        },
        body: "{}",
      }),
      makeDeps(),
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(repo.sessions.size).toBe(0);

    const afterLogout = await handleAdminRequest(
      new Request(`${HTTPS_ORIGIN}/api/admin/me`, { headers: { Cookie: cookie } }),
      makeDeps(),
    );
    expect(afterLogout.status).toBe(401);
  });
});
