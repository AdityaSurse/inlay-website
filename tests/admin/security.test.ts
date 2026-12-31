import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { escapeCsvCell, rowsToCsv } from "../../scripts/admin-export.js";
import type { AdminAuthRepository } from "../../server/admin/repo.js";
import { handleAdminRequest } from "../../server/admin/router.js";

const ORIGIN = "https://inlay.solutions";
const ENV = {
  DATABASE_URL: "postgres://supersecretuser:supersecretpass@db.example/inlay",
  IP_HASH_SALT: "test-salt-security",
  VERCEL_ENV: "production",
};

function makeEmptyAuthRepo(): AdminAuthRepository {
  return {
    async findUserByEmail() {
      return null;
    },
    async findSessionByTokenHash() {
      return null;
    },
    async checkLoginRateLimit() {
      return { blocked: false, retryAfterSeconds: 0 };
    },
    async recordLoginAttempt() {},
    async createSessionOnLogin() {
      throw new Error("Should not create session");
    },
    async touchSession() {},
    async deleteSessionById() {},
    async updatePasswordAndRevokeOthers() {},
    async recordActivity() {},
  };
}

function collectFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...collectFiles(full));
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

/**
 * Exhaustive manifest of every route inside api/admin.ts.
 * If someone adds a new route in router.ts, data-routes.ts, or enquiries-admin-routes.ts,
 * the static check below FAILS until it is added here and verified to return 401 without login.
 */
const PROTECTED_ROUTES: Array<{ method: string; path: string; body?: unknown }> = [
  // Auth / session routes (router.ts)
  { method: "GET", path: "/me" },
  { method: "POST", path: "/logout", body: {} },
  { method: "POST", path: "/change-password", body: { currentPassword: "a", newPassword: "b" } },

  // Shared read routes (data-routes.ts)
  { method: "GET", path: "/users" },
  { method: "GET", path: "/home" },
  { method: "GET", path: "/money/summary" },
  { method: "GET", path: "/search?q=test" },

  // Resource CRUD + archive/restore routes (data-routes.ts)
  ...["clients", "projects", "tasks", "meetings", "payments"].flatMap((res) => {
    const id = randomUUID();
    return [
      { method: "GET", path: `/${res}` },
      { method: "POST", path: `/${res}`, body: {} },
      { method: "GET", path: `/${res}/${id}` },
      { method: "PATCH", path: `/${res}/${id}`, body: {} },
      { method: "POST", path: `/${res}/${id}/archive`, body: {} },
      { method: "POST", path: `/${res}/${id}/restore`, body: {} },
    ];
  }),

  // Website enquiry routes (enquiries-admin-routes.ts)
  { method: "GET", path: "/enquiries" },
  { method: "POST", path: `/enquiries/${randomUUID()}/convert`, body: {} },
  { method: "POST", path: `/enquiries/${randomUUID()}/append-note`, body: {} },
  { method: "POST", path: `/enquiries/${randomUUID()}/spam`, body: {} },
  { method: "POST", path: `/enquiries/${randomUUID()}/handled`, body: {} },

  // Meeting notification retry route (data-routes.ts)
  { method: "POST", path: `/meetings/${randomUUID()}/notifications/retry`, body: {} },

  // Unknown route must STILL return 401 (auth runs before router!)
  { method: "GET", path: "/unknown-future-route" },
  { method: "POST", path: "/unknown-future-route", body: {} },
];

describe("admin security review suite (Phase 9)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("auto-discovers every admin route path and ensures none are omitted from the 401 manifest", () => {
    const routerSrc = readFileSync(resolve("server/admin/router.ts"), "utf8");
    const dataSrc = readFileSync(resolve("server/admin/data-routes.ts"), "utf8");
    const enqSrc = readFileSync(resolve("server/admin/enquiries-admin-routes.ts"), "utf8");

    // Extract literal `"/..."` route checks from router.ts
    const routerPaths = new Set<string>();
    for (const m of routerSrc.matchAll(/"(\/[a-z-]+)":\s*\{/g)) {
      routerPaths.add(m[1]!);
    }
    for (const p of routerPaths) {
      expect(PROTECTED_ROUTES.some((r) => r.path === p)).toBe(true);
    }

    // Extract literal `path === "/..."` checks from data-routes.ts
    for (const m of dataSrc.matchAll(/path === "(\/[a-z/-]+)"/g)) {
      expect(PROTECTED_ROUTES.some((r) => r.path.split("?")[0] === m[1])).toBe(true);
    }

    // Verify all resource names match manifest
    const resourceBlock = dataSrc.match(/const RESOURCE_NAMES = new Set<ResourceName>\(\[([\s\S]*?)\]\)/);
    expect(resourceBlock).not.toBeNull();
    for (const m of (resourceBlock?.[1] ?? "").matchAll(/"([a-z]+)"/g)) {
      expect(PROTECTED_ROUTES.some((r) => r.path === `/${m[1]}`)).toBe(true);
    }

    // Verify all enquiry actions match manifest
    for (const action of ["convert", "append-note", "spam", "handled"]) {
      expect(enqSrc).toContain(`"${action}"`);
      expect(PROTECTED_ROUTES.some((r) => r.path.endsWith(`/${action}`))).toBe(true);
    }
  });

  it("returns 401 on EVERY protected admin route when no session cookie is sent", async () => {
    const repo = makeEmptyAuthRepo();
    for (const route of PROTECTED_ROUTES) {
      const headers: Record<string, string> = {};
      if (route.method !== "GET") {
        headers.origin = ORIGIN;
        headers["content-type"] = "application/json";
      }
      const res = await handleAdminRequest(
        new Request(`${ORIGIN}/api/admin${route.path}`, {
          method: route.method,
          headers,
          ...(route.body !== undefined ? { body: JSON.stringify(route.body) } : {}),
        }),
        { repo, env: ENV },
      );
      expect(res.status, `${route.method} ${route.path} should require login`).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-robots-tag")).toContain("noindex");
    }
  });

  it("rejects cross-site Origin, null Origin, and missing Origin on mutating routes with 403", async () => {
    const repo = makeEmptyAuthRepo();
    const badOrigins = ["https://evil.example", "https://inlay.solutions.evil.example", "null", ""];
    for (const origin of badOrigins) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (origin) headers.origin = origin;
      const res = await handleAdminRequest(
        new Request(`${ORIGIN}/api/admin/login`, {
          method: "POST",
          headers,
          body: JSON.stringify({ email: "a@inlay.solutions", password: "password1234" }),
        }),
        { repo, env: ENV },
      );
      expect(res.status, `Origin=${origin || "(missing)"}`).toBe(403);
    }
  });

  it("redacts database URLs, salts, and emails in error logs", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const repo = makeEmptyAuthRepo();
    repo.findUserByEmail = async () => {
      throw new Error(
        `DB boom at ${ENV.DATABASE_URL} for founder@inlay.solutions and other@client.example using ${ENV.IP_HASH_SALT}`,
      );
    };
    const res = await handleAdminRequest(
      new Request(`${ORIGIN}/api/admin/login`, {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ email: "founder@inlay.solutions", password: "long-password-123" }),
      }),
      { repo, env: ENV },
    );
    expect(res.status).toBe(500);
    const logged = errorSpy.mock.calls.flat().join(" ");
    expect(logged).not.toContain("supersecretpass");
    expect(logged).not.toContain("test-salt-security");
    expect(logged).not.toContain("founder@inlay.solutions");
    expect(logged).not.toContain("other@client.example");
    expect(logged).toContain("[REDACTED]");
    expect(logged).toContain("[EMAIL]");
  });

  it("protects src/admin/ against unsafe DOM sinks, unsafe links, and stale post-logout state", () => {
    const files = collectFiles(resolve("src/admin"));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      expect(content, file).not.toMatch(/dangerouslySetInnerHTML|innerHTML|outerHTML|document\.write|\beval\(|new Function/);
    }

    const adminApp = readFileSync(resolve("src/admin/AdminApp.tsx"), "utf8");
    expect(adminApp).toContain("clearPrivateState()");
    expect(adminApp).toContain("setClients([])");
    expect(adminApp).toContain("setProjects([])");
    expect(adminApp).toContain("setTeamUsers([])");
    expect(adminApp).toContain("setNewEnquiriesCount(0)");

    const eventCard = readFileSync(resolve("src/admin/components/event-card.tsx"), "utf8");
    expect(eventCard).toContain('startsWith("https://")');
    const meetingsScreen = readFileSync(resolve("src/admin/screens/meetings-screen.tsx"), "utf8");
    expect(meetingsScreen).toContain('startsWith("https://")');
  });

  it("protects CSV export cells against spreadsheet formula injection", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-100")).toBe("'-100");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell("\t=1")).toBe("'\t=1");
    expect(escapeCsvCell('Hello, "World"')).toBe('"Hello, ""World"""');
    expect(escapeCsvCell(null)).toBe("");

    const csv = rowsToCsv(["name", "notes"], [{ name: "=1+1", notes: "ok" }]);
    expect(csv).toBe("name,notes\r\n'=1+1,ok\r\n");
  });
});
