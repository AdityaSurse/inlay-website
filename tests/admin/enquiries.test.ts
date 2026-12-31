import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClientRecord } from "../../server/admin/data-repo.js";
import type {
  AdminEnquiriesRepository,
  AdminEnquiryRecord,
} from "../../server/admin/enquiries-admin-repo.js";
import { hashPassword } from "../../server/admin/passwords.js";
import type { AdminAuthRepository, AdminSessionRecord, AdminUserRecord } from "../../server/admin/repo.js";
import { handleAdminRequest } from "../../server/admin/router.js";
import { generateSessionToken, hashSessionToken } from "../../server/admin/sessions.js";

const ORIGIN = "https://inlay.solutions";
const ENV = {
  DATABASE_URL: "postgres://fake:fake@localhost/fake",
  IP_HASH_SALT: "test-salt-enquiries",
  VERCEL_ENV: "production",
};

interface FakeEnquiryRow {
  id: string;
  created_at: string;
  name: string;
  email: string;
  message: string;
  status: "new" | "contacted" | "won" | "lost" | "spam";
  environment: "production" | "preview" | "development";
}

async function setupHarness(initialEnquiries: FakeEnquiryRow[], initialClients: ClientRecord[] = []) {
  const userId = randomUUID();
  const passwordHash = await hashPassword("correct-horse-battery-staple");
  const user: AdminUserRecord = {
    id: userId,
    name: "Aditya Surse",
    email: "aditya@inlay.solutions",
    roleTitle: "CEO & CTO",
    passwordHash,
    mustChangePassword: false,
    isActive: true,
    createdAt: new Date("2026-12-01T00:00:00Z"),
    lastLoginAt: new Date("2026-12-31T08:00:00Z"),
  };

  const token = generateSessionToken();
  const session: AdminSessionRecord = {
    id: randomUUID(),
    userId,
    tokenHash: hashSessionToken(token),
    createdAt: new Date("2026-12-31T08:00:00Z"),
    lastSeenAt: new Date("2026-12-31T08:00:00Z"),
    expiresAt: new Date("2027-01-30T08:00:00Z"),
  };
  const cookie = `__Host-inlay_admin_session=${token}`;

  const authRepo: AdminAuthRepository = {
    async findUserByEmail() {
      return user;
    },
    async findSessionByTokenHash(hash) {
      if (hash !== session.tokenHash) return null;
      return { session, user };
    },
    async checkLoginRateLimit() {
      return { blocked: false, retryAfterSeconds: 0 };
    },
    async recordLoginAttempt() {},
    async createSessionOnLogin() {
      return session;
    },
    async touchSession() {},
    async deleteSessionById() {},
    async updatePasswordAndRevokeOthers() {},
    async recordActivity() {},
  };

  const enquiries = structuredClone(initialEnquiries);
  const clients = structuredClone(initialClients);
  let convertedCount = 0;

  // Simulates Postgres advisory lock + UNIQUE(enquiry_id) strictly across concurrent calls.
  let convertingLock: Promise<void> = Promise.resolve();

  const enquiriesRepo: AdminEnquiriesRepository = {
    async listNewProductionEnquiries() {
      const items: AdminEnquiryRecord[] = enquiries
        .filter((e) => e.environment === "production" && e.status === "new")
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .map((e) => {
          const match = clients.find(
            (c) =>
              c.archived_at === null &&
              c.email !== null &&
              c.email.toLowerCase() === e.email.toLowerCase(),
          );
          return {
            id: e.id,
            created_at: e.created_at,
            name: e.name,
            email: e.email,
            message: e.message,
            status: e.status,
            matching_client: match
              ? {
                  id: match.id,
                  business_name: match.business_name,
                  contact_person: match.contact_person,
                  email: match.email,
                  stage: match.stage,
                  updated_at: match.updated_at,
                }
              : null,
          };
        });
      return { items, count: items.length };
    },

    async convertEnquiryToClient(enquiryId, input, _actorId, nowMs) {
      // Serialize just like pg_advisory_xact_lock + FOR UPDATE
      let release!: () => void;
      const prev = convertingLock;
      convertingLock = new Promise<void>((resolve) => {
        release = resolve;
      });
      await prev;
      try {
        // Yield once so concurrent callers genuinely race into this method.
        await new Promise((r) => setTimeout(r, 10));

        const enq = enquiries.find(
          (e) => e.id === enquiryId && e.environment === "production",
        );
        if (!enq) return { outcome: "not_found" };

        const existing = clients.find((c) => c.enquiry_id === enquiryId);
        if (existing) {
          return { outcome: "already_converted", client: existing };
        }
        if (enq.status !== "new") {
          return { outcome: "already_handled", status: enq.status };
        }

        const nowIso = new Date(nowMs).toISOString();
        const client: ClientRecord = {
          id: randomUUID(),
          business_name: input.business_name,
          contact_person: input.contact_person ?? null,
          phone: input.phone ?? null,
          email: input.email ?? null,
          source: "Website",
          stage: "new",
          owner_id: input.owner_id ?? null,
          next_follow_up: input.next_follow_up ?? null,
          notes: input.notes ?? null,
          enquiry_id: enq.id,
          created_at: nowIso,
          updated_at: nowIso,
          archived_at: null,
        };
        clients.push(client);
        enq.status = "contacted";
        convertedCount += 1;
        return { outcome: "converted", client, enquiry_id: enq.id };
      } finally {
        release();
      }
    },

    async appendEnquiryMessageToClient(enquiryId, clientId, _actorId, nowMs) {
      const enq = enquiries.find(
        (e) => e.id === enquiryId && e.environment === "production",
      );
      if (!enq) return { outcome: "not_found", which: "enquiry" };
      if (enq.status !== "new") {
        return { outcome: "already_handled", status: enq.status };
      }
      const client = clients.find((c) => c.id === clientId && c.archived_at === null);
      if (!client) return { outcome: "not_found", which: "client" };
      client.notes = client.notes
        ? `${client.notes}\n\n---\nWebsite enquiry:\n${enq.message}`
        : `Website enquiry:\n${enq.message}`;
      client.updated_at = new Date(nowMs).toISOString();
      enq.status = "contacted";
      return { outcome: "appended", client, enquiry_id: enq.id };
    },

    async updateProductionEnquiryStatus(enquiryId, status) {
      const enq = enquiries.find(
        (e) => e.id === enquiryId && e.environment === "production",
      );
      if (!enq) return { outcome: "not_found" };
      enq.status = status;
      return { outcome: "updated", id: enq.id, status };
    },
  };

  function call(method: string, path: string, body?: unknown, withAuth = true) {
    const headers: Record<string, string> = {};
    if (withAuth) headers.cookie = cookie;
    if (method !== "GET") {
      headers.origin = ORIGIN;
      headers["content-type"] = "application/json";
    }
    return handleAdminRequest(
      new Request(`${ORIGIN}/api/admin${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      }),
      {
        repo: authRepo,
        enquiriesRepo,
        env: ENV,
        now: () => Date.parse("2026-12-31T10:00:00.000Z"),
      },
    );
  }

  return {
    userId,
    enquiries,
    clients,
    getConvertedCount: () => convertedCount,
    call,
  };
}

describe("admin website enquiries API (Phase 8)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects every enquiry route with 401 when not logged in", async () => {
    const id = randomUUID();
    const h = await setupHarness([]);
    const routes: Array<[string, string, unknown?]> = [
      ["GET", "/enquiries"],
      ["POST", `/enquiries/${id}/convert`, { business_name: "Test" }],
      ["POST", `/enquiries/${id}/append-note`, { client_id: randomUUID() }],
      ["POST", `/enquiries/${id}/spam`, {}],
      ["POST", `/enquiries/${id}/handled`, {}],
    ];
    for (const [method, path, body] of routes) {
      const res = await h.call(method, path, body, false);
      expect(res.status).toBe(401);
    }
  });

  it("lists only production enquiries with status 'new'", async () => {
    const prodNew = randomUUID();
    const h = await setupHarness([
      {
        id: prodNew,
        created_at: "2026-12-31T09:00:00.000Z",
        name: "Asha Kulkarni",
        email: "asha@example.com",
        message: "Need an internal booking tool.",
        status: "new",
        environment: "production",
      },
      {
        id: randomUUID(),
        created_at: "2026-12-31T09:10:00.000Z",
        name: "Preview User",
        email: "prev@example.com",
        message: "From preview deploy",
        status: "new",
        environment: "preview",
      },
      {
        id: randomUUID(),
        created_at: "2026-12-31T09:15:00.000Z",
        name: "Local Dev",
        email: "dev@example.com",
        message: "From dev",
        status: "new",
        environment: "development",
      },
      {
        id: randomUUID(),
        created_at: "2026-12-31T09:20:00.000Z",
        name: "Already Handled",
        email: "done@example.com",
        message: "Old",
        status: "contacted",
        environment: "production",
      },
    ]);

    const res = await h.call("GET", "/enquiries");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: true; count: number; items: AdminEnquiryRecord[] };
    expect(body.count).toBe(1);
    expect(body.items[0]?.id).toBe(prodNew);
  });

  it("converts an enquiry into a client atomically and prevents concurrent duplicates", async () => {
    const enqId = randomUUID();
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const h = await setupHarness([
      {
        id: enqId,
        created_at: "2026-12-31T09:00:00.000Z",
        name: "Secret Visitor",
        email: "secret.visitor@example.com",
        message: "Confidential enquiry text",
        status: "new",
        environment: "production",
      },
    ]);

    const payload = {
      business_name: "Secret Visitor Studio",
      contact_person: "Secret Visitor",
      email: "secret.visitor@example.com",
      owner_id: h.userId,
      notes: "Confidential enquiry text",
    };

    // Simulate two co-founders clicking "Save client" at the exact same moment.
    const [r1, r2] = await Promise.all([
      h.call("POST", `/enquiries/${enqId}/convert`, payload),
      h.call("POST", `/enquiries/${enqId}/convert`, payload),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
    expect(h.getConvertedCount()).toBe(1);
    expect(h.clients).toHaveLength(1);
    expect(h.clients[0]?.source).toBe("Website");
    expect(h.clients[0]?.stage).toBe("new");
    expect(h.clients[0]?.enquiry_id).toBe(enqId);
    expect(h.enquiries[0]?.status).toBe("contacted");

    const conflictRes = r1.status === 409 ? r1 : r2;
    const conflictBody = (await conflictRes.json()) as {
      error: string;
      current: ClientRecord;
    };
    expect(conflictBody.error).toBe("already_converted");
    expect(conflictBody.current.id).toBe(h.clients[0]?.id);

    // Ensure zero visitor PII leaked into logs.
    const logged = infoSpy.mock.calls.flat().join(" ");
    expect(logged).not.toContain("Secret Visitor");
    expect(logged).not.toContain("secret.visitor@example.com");
    expect(logged).not.toContain("Confidential enquiry text");
  });

  it("matches existing client by email and appends message to its notes", async () => {
    const existingClientId = randomUUID();
    const enqId = randomUUID();
    const h = await setupHarness(
      [
        {
          id: enqId,
          created_at: "2026-12-31T09:00:00.000Z",
          name: "Neha Patil",
          email: "NEHA@deccan.example",
          message: "Follow-up message about phase 2.",
          status: "new",
          environment: "production",
        },
      ],
      [
        {
          id: existingClientId,
          business_name: "Deccan Logistics",
          contact_person: "Neha Patil",
          phone: null,
          email: "neha@deccan.example",
          source: "Referral",
          stage: "contacted",
          owner_id: null,
          next_follow_up: null,
          notes: "Initial referral note",
          enquiry_id: null,
          created_at: "2026-12-01T00:00:00.000Z",
          updated_at: "2026-12-01T00:00:00.000Z",
          archived_at: null,
        },
      ],
    );

    const listRes = await h.call("GET", "/enquiries");
    const listBody = (await listRes.json()) as { items: AdminEnquiryRecord[] };
    expect(listBody.items[0]?.matching_client?.id).toBe(existingClientId);

    const appendRes = await h.call("POST", `/enquiries/${enqId}/append-note`, {
      client_id: existingClientId,
    });
    expect(appendRes.status).toBe(200);
    expect(h.clients[0]?.notes).toContain("Initial referral note");
    expect(h.clients[0]?.notes).toContain("Follow-up message about phase 2.");
    expect(h.enquiries[0]?.status).toBe("contacted");
  });

  it("marks spam and handled on production rows and hides preview rows", async () => {
    const prodSpamId = randomUUID();
    const prodHandledId = randomUUID();
    const previewId = randomUUID();
    const h = await setupHarness([
      {
        id: prodSpamId,
        created_at: "2026-12-31T09:00:00.000Z",
        name: "Spammer",
        email: "spam@example.com",
        message: "Buy SEO",
        status: "new",
        environment: "production",
      },
      {
        id: prodHandledId,
        created_at: "2026-12-31T09:01:00.000Z",
        name: "Caller",
        email: "caller@example.com",
        message: "Already talked on phone",
        status: "new",
        environment: "production",
      },
      {
        id: previewId,
        created_at: "2026-12-31T09:02:00.000Z",
        name: "Preview",
        email: "prev@example.com",
        message: "Test",
        status: "new",
        environment: "preview",
      },
    ]);

    const spamRes = await h.call("POST", `/enquiries/${prodSpamId}/spam`, {});
    expect(spamRes.status).toBe(200);
    expect(h.enquiries[0]?.status).toBe("spam");

    const handledRes = await h.call("POST", `/enquiries/${prodHandledId}/handled`, {});
    expect(handledRes.status).toBe(200);
    expect(h.enquiries[1]?.status).toBe("contacted");

    const previewRes = await h.call("POST", `/enquiries/${previewId}/spam`, {});
    expect(previewRes.status).toBe(404);
  });

  it("returns HTML messages untouched as plain text and UI never uses dangerouslySetInnerHTML", async () => {
    const htmlMessage = `<script>alert("xss")</script><a href="https://evil.example">Click</a>`;
    const enqId = randomUUID();
    const h = await setupHarness([
      {
        id: enqId,
        created_at: "2026-12-31T09:00:00.000Z",
        name: "<b>Test</b>",
        email: "html@example.com",
        message: htmlMessage,
        status: "new",
        environment: "production",
      },
    ]);

    const res = await h.call("GET", "/enquiries");
    const body = (await res.json()) as { items: AdminEnquiryRecord[] };
    expect(body.items[0]?.message).toBe(htmlMessage);
    expect(body.items[0]?.name).toBe("<b>Test</b>");

    // Static safety check on HomeScreen where enquiry messages are rendered.
    const homeSource = readFileSync(
      resolve("src/admin/screens/home-screen.tsx"),
      "utf8",
    );
    expect(homeSource).not.toContain("dangerouslySetInnerHTML");
    expect(homeSource).not.toContain("innerHTML");
  });

  it("refuses unknown fields when converting an enquiry", async () => {
    const enqId = randomUUID();
    const h = await setupHarness([
      {
        id: enqId,
        created_at: "2026-12-31T09:00:00.000Z",
        name: "Asha",
        email: "asha@example.com",
        message: "Hello",
        status: "new",
        environment: "production",
      },
    ]);

    const res = await h.call("POST", `/enquiries/${enqId}/convert`, {
      business_name: "Asha Studio",
      source: "OverrideAttempt",
      stage: "won",
    });
    expect(res.status).toBe(400);
    expect(h.clients).toHaveLength(0);
  });
});
