import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../api/contact.js";
import {
  handleContactRequest,
  type ContactHandlerDeps,
} from "../server/contact-handler.js";
import {
  EMAIL_MAX_LENGTH,
  MAX_BODY_BYTES,
  MESSAGE_MAX_LENGTH,
  NAME_MAX_LENGTH,
} from "../server/contact-validation.js";
import {
  DUPLICATE_WINDOW_MS,
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_MS,
  computeRetryAfterSeconds,
  hashIp,
  type DeploymentEnvironment,
  type EnquiryInsertInput,
  type EnquiryRepository,
  type SaveEnquiryResult,
} from "../server/enquiries-repo.js";

const API_URL = "https://inlay.example/api/contact";
const TEST_SALT = "test-only-ip-hash-salt-not-a-real-secret";
const TEST_DB_URL = "postgresql://fake:fake@localhost/fake_test_db";

const BASE_ENV: Record<string, string | undefined> = {
  DATABASE_URL: TEST_DB_URL,
  IP_HASH_SALT: TEST_SALT,
  VERCEL_ENV: "preview",
};

const VALID_PAYLOAD = {
  name: "Asha Kulkarni",
  email: "asha@example.com",
  message: "We would like help building an internal scheduling tool.",
};

interface StoredEnquiry extends EnquiryInsertInput {
  id: string;
  createdAtMs: number;
  status: "new";
  notifyStatus: "pending";
}

interface FakeRepoOptions {
  failWith?: Error;
  delayMs?: number;
}

class FakeEnquiryRepository implements EnquiryRepository {
  readonly rows: StoredEnquiry[] = [];
  private tail: Promise<void> = Promise.resolve();
  private options: FakeRepoOptions;

  constructor(options: FakeRepoOptions = {}) {
    this.options = options;
  }

  async saveEnquiry(
    input: EnquiryInsertInput,
    nowMs: number,
  ): Promise<SaveEnquiryResult> {
    const run = async (): Promise<SaveEnquiryResult> => {
      if (this.options.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, this.options.delayMs));
      }
      if (this.options.failWith) {
        throw this.options.failWith;
      }

      const duplicateCutoff = nowMs - DUPLICATE_WINDOW_MS;
      const isDuplicate = this.rows.some(
        (row) =>
          row.email.toLowerCase() === input.email.toLowerCase() &&
          row.message === input.message &&
          row.createdAtMs >= duplicateCutoff,
      );
      if (isDuplicate) {
        return { outcome: "duplicate" };
      }

      const windowCutoff = nowMs - RATE_LIMIT_WINDOW_MS;
      const recentByIp = this.rows
        .filter((row) => row.ipHash === input.ipHash && row.createdAtMs >= windowCutoff)
        .sort((a, b) => a.createdAtMs - b.createdAtMs);

      if (recentByIp.length >= RATE_LIMIT_MAX) {
        const oldest = recentByIp[recentByIp.length - RATE_LIMIT_MAX];
        return {
          outcome: "rate_limited",
          retryAfterSeconds: computeRetryAfterSeconds(oldest.createdAtMs, nowMs),
        };
      }

      const id = randomUUID();
      this.rows.push({
        ...input,
        id,
        createdAtMs: nowMs,
        status: "new",
        notifyStatus: "pending",
      });
      return { outcome: "saved", id };
    };

    const resultPromise = this.tail.then(run);
    this.tail = resultPromise.then(
      () => undefined,
      () => undefined,
    );
    return resultPromise;
  }
}

function makeRequest(
  body: unknown,
  init: {
    method?: string;
    headers?: Record<string, string>;
    url?: string;
    rawBody?: RequestInit["body"];
  } = {},
): Request {
  const method = init.method ?? "POST";
  const headers = new Headers(
    init.headers ?? {
      "Content-Type": "application/json",
    },
  );
  const requestInit: RequestInit = { method, headers };

  if (method !== "GET" && method !== "HEAD") {
    if ("rawBody" in init) {
      requestInit.body = init.rawBody;
    } else if (body !== undefined) {
      requestInit.body = JSON.stringify(body);
    }
  }

  return new Request(init.url ?? API_URL, requestInit);
}

function assertCommonSecurityHeaders(response: Response) {
  expect(response.headers.get("cache-control")).toBe("no-store");
  for (const key of response.headers.keys()) {
    expect(key.toLowerCase().startsWith("access-control-")).toBe(false);
  }
}

function makeValidEmailOfLength(targetLength: number): string {
  const local = "a".repeat(64);
  const labelD = "d".repeat(63);
  const fixed = `${local}@${"c".repeat(60)}.${labelD}.com`;
  const remaining = targetLength - fixed.length - 1;
  return `${local}@${"b".repeat(remaining)}.${"c".repeat(60)}.${labelD}.com`;
}

describe("POST /api/contact", () => {
  let infoSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let fakeDb: FakeEnquiryRepository;
  let currentNow: number;

  function makeDeps(overrides: Partial<ContactHandlerDeps> = {}): ContactHandlerDeps {
    return {
      repository: fakeDb,
      env: { ...BASE_ENV },
      now: () => currentNow,
      ...overrides,
    };
  }

  beforeEach(() => {
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    fakeDb = new FakeEnquiryRepository();
    currentNow = Date.parse("2026-12-29T12:00:00.000Z");
  });

  afterEach(() => {
    infoSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it("default export routes GET through handleContactRequest returning 405", async () => {
    const response = await handler.fetch(makeRequest(undefined, { method: "GET" }));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
    assertCommonSecurityHeaders(response);
  });

  it("accepts a valid enquiry, hashes IP with HMAC-SHA256, and saves to repository", async () => {
    const rawIp = "203.0.113.42";
    const response = await handleContactRequest(
      makeRequest(VALID_PAYLOAD, {
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": `${rawIp}, 10.0.0.1`,
        },
      }),
      makeDeps({ env: { ...BASE_ENV, VERCEL_ENV: "production" } }),
    );

    expect(response.status).toBe(200);
    assertCommonSecurityHeaders(response);
    expect(await response.json()).toEqual({ ok: true });

    expect(fakeDb.rows).toHaveLength(1);
    const saved = fakeDb.rows[0];
    expect(saved.name).toBe(VALID_PAYLOAD.name);
    expect(saved.email).toBe(VALID_PAYLOAD.email);
    expect(saved.message).toBe(VALID_PAYLOAD.message);
    expect(saved.status).toBe("new");
    expect(saved.notifyStatus).toBe("pending");
    expect(saved.environment).toBe("production");
    expect(saved.ipHash).toBe(hashIp(rawIp, TEST_SALT));
    expect(saved.ipHash).not.toContain(rawIp);
  });

  it.each<[string | undefined, DeploymentEnvironment]>([
    ["production", "production"],
    ["preview", "preview"],
    ["development", "development"],
    [undefined, "development"],
  ])("maps VERCEL_ENV=%j to environment=%s", async (vercelEnv, expected) => {
    const response = await handleContactRequest(
      makeRequest(VALID_PAYLOAD),
      makeDeps({ env: { ...BASE_ENV, VERCEL_ENV: vercelEnv } }),
    );
    expect(response.status).toBe(200);
    expect(fakeDb.rows[0]?.environment).toBe(expected);
  });

  it("trims whitespace around fields and allows line breaks in message", async () => {
    const response = await handleContactRequest(
      makeRequest({
        name: "  Asha Kulkarni  ",
        email: "  asha@example.com  ",
        message: "  Hello Inlay,\nLine two.\r\nLine three.  ",
      }),
      makeDeps(),
    );
    expect(response.status).toBe(200);
    assertCommonSecurityHeaders(response);
    expect(await response.json()).toEqual({ ok: true });
    expect(fakeDb.rows[0]?.name).toBe("Asha Kulkarni");
    expect(fakeDb.rows[0]?.email).toBe("asha@example.com");
    expect(fakeDb.rows[0]?.message).toBe("Hello Inlay,\nLine two.\r\nLine three.");
  });

  it("accepts application/json with charset parameter and same-host Origin", async () => {
    const response = await handleContactRequest(
      makeRequest(VALID_PAYLOAD, {
        headers: {
          "Content-Type": "APPLICATION/JSON; charset=utf-8",
          Origin: "https://inlay.example",
        },
      }),
      makeDeps(),
    );
    expect(response.status).toBe(200);
    assertCommonSecurityHeaders(response);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("matches Origin against Host header when present", async () => {
    const response = await handleContactRequest(
      makeRequest(VALID_PAYLOAD, {
        url: "http://localhost:3000/api/contact",
        headers: {
          "Content-Type": "application/json",
          Host: "inlay.studio",
          Origin: "https://inlay.studio",
        },
      }),
      makeDeps(),
    );
    expect(response.status).toBe(200);
    assertCommonSecurityHeaders(response);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("logs only requestId, status, and durationMs without PII or raw IP", async () => {
    const rawIp = "198.51.100.77";
    await handleContactRequest(
      makeRequest(VALID_PAYLOAD, {
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": rawIp,
        },
      }),
      makeDeps(),
    );
    expect(infoSpy).toHaveBeenCalledTimes(1);

    const logged = String(infoSpy.mock.calls[0]?.[0]);
    const entry = JSON.parse(logged) as Record<string, unknown>;
    expect(Object.keys(entry).sort()).toEqual(["durationMs", "requestId", "status"]);
    expect(typeof entry.requestId).toBe("string");
    expect(entry.status).toBe(200);
    expect(typeof entry.durationMs).toBe("number");
    expect(logged).not.toContain(VALID_PAYLOAD.name);
    expect(logged).not.toContain(VALID_PAYLOAD.email);
    expect(logged).not.toContain(VALID_PAYLOAD.message);
    expect(logged).not.toContain(rawIp);
  });

  it("accepts Hindi and Marathi Devanagari text and emoji", async () => {
    const hindiResponse = await handleContactRequest(
      makeRequest({
        name: "आशा कुलकर्णी 🙏",
        email: "asha@example.com",
        message: "नमस्ते, हमें अपनी वेबसाइट और डैशबोर्ड के लिए मदद चाहिए। 🚀✨",
      }),
      makeDeps(),
    );
    expect(hindiResponse.status).toBe(200);
    assertCommonSecurityHeaders(hindiResponse);
    expect(await hindiResponse.json()).toEqual({ ok: true });

    const marathiResponse = await handleContactRequest(
      makeRequest({
        name: "अमित देशमुख",
        email: "amit@example.com",
        message: "नमस्कार, आम्हाला नवीन वेब अ‍ॅप बनवायचे आहे. कधी बोलता येईल? 😊",
      }),
      makeDeps(),
    );
    expect(marathiResponse.status).toBe(200);
    assertCommonSecurityHeaders(marathiResponse);
    expect(await marathiResponse.json()).toEqual({ ok: true });
    expect(fakeDb.rows).toHaveLength(2);
  });

  describe("duplicates (10-minute window)", () => {
    it("returns 200 without saving a second copy for same email (case-insensitive) and message within 10 min", async () => {
      const first = await handleContactRequest(makeRequest(VALID_PAYLOAD), makeDeps());
      expect(first.status).toBe(200);

      currentNow += 5 * 60 * 1000;
      const second = await handleContactRequest(
        makeRequest({
          ...VALID_PAYLOAD,
          email: "ASHA@EXAMPLE.COM",
        }),
        makeDeps(),
      );
      expect(second.status).toBe(200);
      expect(await second.json()).toEqual({ ok: true });
      expect(fakeDb.rows).toHaveLength(1);
    });

    it("saves a new copy once the 10-minute duplicate window has passed", async () => {
      const first = await handleContactRequest(makeRequest(VALID_PAYLOAD), makeDeps());
      expect(first.status).toBe(200);

      currentNow += DUPLICATE_WINDOW_MS + 1;
      const second = await handleContactRequest(makeRequest(VALID_PAYLOAD), makeDeps());
      expect(second.status).toBe(200);
      expect(fakeDb.rows).toHaveLength(2);
    });

    it("treats a double click on the 5th enquiry as 200 instead of 429", async () => {
      const headers = {
        "Content-Type": "application/json",
        "x-forwarded-for": "203.0.113.5",
      };

      for (let i = 1; i <= RATE_LIMIT_MAX; i += 1) {
        const res = await handleContactRequest(
          makeRequest({ ...VALID_PAYLOAD, message: `Message ${i}` }, { headers }),
          makeDeps(),
        );
        expect(res.status).toBe(200);
      }

      const doubleClick = await handleContactRequest(
        makeRequest({ ...VALID_PAYLOAD, message: `Message ${RATE_LIMIT_MAX}` }, { headers }),
        makeDeps(),
      );
      expect(doubleClick.status).toBe(200);
      expect(fakeDb.rows).toHaveLength(RATE_LIMIT_MAX);
    });
  });

  describe("rate limit (5 per ip_hash per hour)", () => {
    it("allows 5 enquiries per hour per IP, returns 429 with Retry-After on the 6th, and resets after 1 hour", async () => {
      const headers = {
        "Content-Type": "application/json",
        "x-forwarded-for": "203.0.113.99",
      };

      for (let i = 1; i <= RATE_LIMIT_MAX; i += 1) {
        const res = await handleContactRequest(
          makeRequest({ ...VALID_PAYLOAD, message: `Enquiry #${i}` }, { headers }),
          makeDeps(),
        );
        expect(res.status).toBe(200);
      }

      currentNow += 10 * 60 * 1000;
      const blocked = await handleContactRequest(
        makeRequest({ ...VALID_PAYLOAD, message: "Enquiry #6" }, { headers }),
        makeDeps(),
      );
      expect(blocked.status).toBe(429);
      assertCommonSecurityHeaders(blocked);
      expect(await blocked.json()).toEqual({ ok: false, error: "rate_limited" });
      expect(blocked.headers.get("retry-after")).toBe("3000");

      // Different IP is unaffected
      const otherIp = await handleContactRequest(
        makeRequest(
          { ...VALID_PAYLOAD, message: "From another IP" },
          {
            headers: {
              "Content-Type": "application/json",
              "x-forwarded-for": "203.0.113.100",
            },
          },
        ),
        makeDeps(),
      );
      expect(otherIp.status).toBe(200);

      // After the first enquiry ages past 1 hour, a new one is allowed
      currentNow += 50 * 60 * 1000 + 1;
      const allowedAgain = await handleContactRequest(
        makeRequest({ ...VALID_PAYLOAD, message: "Enquiry #7" }, { headers }),
        makeDeps(),
      );
      expect(allowedAgain.status).toBe(200);
    });

    it("handles concurrent requests safely without exceeding 5 saved rows", async () => {
      const headers = {
        "Content-Type": "application/json",
        "x-forwarded-for": "203.0.113.150",
      };

      const responses = await Promise.all(
        Array.from({ length: 8 }, (_, idx) =>
          handleContactRequest(
            makeRequest(
              { ...VALID_PAYLOAD, message: `Concurrent enquiry ${idx + 1}` },
              { headers },
            ),
            makeDeps(),
          ),
        ),
      );

      const statuses = responses.map((res) => res.status);
      expect(statuses.filter((code) => code === 200)).toHaveLength(RATE_LIMIT_MAX);
      expect(statuses.filter((code) => code === 429)).toHaveLength(3);
      expect(fakeDb.rows).toHaveLength(RATE_LIMIT_MAX);
    });
  });

  describe("database failures, timeouts, and missing env vars (500)", () => {
    it("returns 500 internal_error when database save throws and leaks no details", async () => {
      const failingRepo = new FakeEnquiryRepository({
        failWith: new Error("password authentication failed for postgres://secret"),
      });

      const response = await handleContactRequest(
        makeRequest(VALID_PAYLOAD),
        makeDeps({ repository: failingRepo }),
      );
      expect(response.status).toBe(500);
      assertCommonSecurityHeaders(response);
      const bodyText = await response.text();
      expect(JSON.parse(bodyText)).toEqual({ ok: false, error: "internal_error" });
      expect(bodyText).not.toContain("secret");
      expect(bodyText).not.toContain("password");
    });

    it("returns 500 internal_error when database save exceeds timeout", async () => {
      const slowRepo = new FakeEnquiryRepository({ delayMs: 120 });

      const response = await handleContactRequest(
        makeRequest(VALID_PAYLOAD),
        makeDeps({ repository: slowRepo, dbTimeoutMs: 25 }),
      );
      expect(response.status).toBe(500);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({ ok: false, error: "internal_error" });
    });

    it.each(["DATABASE_URL", "IP_HASH_SALT"])(
      "logs only the missing env var name (%s) and returns 500",
      async (envName) => {
        const env = { ...BASE_ENV };
        delete env[envName];

        const response = await handleContactRequest(
          makeRequest(VALID_PAYLOAD),
          makeDeps({ env }),
        );
        expect(response.status).toBe(500);
        assertCommonSecurityHeaders(response);
        expect(await response.json()).toEqual({ ok: false, error: "internal_error" });

        expect(errorSpy).toHaveBeenCalledTimes(1);
        const logged = String(errorSpy.mock.calls[0]?.[0]);
        expect(logged).toContain(envName);
        expect(logged).not.toContain(TEST_DB_URL);
        expect(logged).not.toContain(TEST_SALT);
      },
    );
  });

  describe("method check (405)", () => {
    it.each(["GET", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])(
      "rejects %s with 405 and Allow: POST",
      async (method) => {
        const response = await handleContactRequest(
          makeRequest(undefined, { method }),
          makeDeps(),
        );
        expect(response.status).toBe(405);
        expect(response.headers.get("allow")).toBe("POST");
        assertCommonSecurityHeaders(response);
        expect(await response.json()).toEqual({ ok: false, error: "method_not_allowed" });
      },
    );
  });

  describe("origin check (403)", () => {
    it.each([
      "https://evil.example",
      "https://inlay.example.evil.com",
      "https://inlay.example:8443",
      "null",
      "",
      "ftp://inlay.example",
    ])("rejects invalid or mismatched Origin %j with 403", async (origin) => {
      const response = await handleContactRequest(
        makeRequest(VALID_PAYLOAD, {
          headers: {
            "Content-Type": "application/json",
            Origin: origin,
          },
        }),
        makeDeps(),
      );
      expect(response.status).toBe(403);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({ ok: false, error: "forbidden_origin" });
    });
  });

  describe("content-type check (415)", () => {
    it.each<Record<string, string>>([
      {},
      { "Content-Type": "text/plain" },
      { "Content-Type": "application/x-www-form-urlencoded" },
      { "Content-Type": "multipart/form-data; boundary=abc" },
      { "Content-Type": "application/json-patch+json" },
    ])("rejects %j with 415", async (headers) => {
      const response = await handleContactRequest(
        makeRequest(VALID_PAYLOAD, { headers }),
        makeDeps(),
      );
      expect(response.status).toBe(415);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({
        ok: false,
        error: "unsupported_media_type",
      });
    });
  });

  describe("body size check (413)", () => {
    it("accepts a real body of exactly 20 KB", async () => {
      const base = { name: "A", email: "a@b.co", message: "Hi", pad: "" };
      const overhead = Buffer.byteLength(JSON.stringify(base), "utf8");
      const raw = JSON.stringify({
        ...base,
        pad: "x".repeat(MAX_BODY_BYTES - overhead),
      });
      expect(Buffer.byteLength(raw, "utf8")).toBe(MAX_BODY_BYTES);

      const response = await handleContactRequest(
        makeRequest(undefined, { rawBody: raw }),
        makeDeps(),
      );
      expect(response.status).toBe(200);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({ ok: true });
    });

    it("rejects a real body of 20 KB + 1 byte even if Content-Length lies", async () => {
      const base = { name: "A", email: "a@b.co", message: "Hi", pad: "" };
      const overhead = Buffer.byteLength(JSON.stringify(base), "utf8");
      const raw = JSON.stringify({
        ...base,
        pad: "x".repeat(MAX_BODY_BYTES - overhead + 1),
      });
      expect(Buffer.byteLength(raw, "utf8")).toBe(MAX_BODY_BYTES + 1);

      const response = await handleContactRequest(
        makeRequest(undefined, {
          rawBody: raw,
          headers: {
            "Content-Type": "application/json",
            "Content-Length": "10",
          },
        }),
        makeDeps(),
      );
      expect(response.status).toBe(413);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({
        ok: false,
        error: "payload_too_large",
      });
    });

    it("accepts a small body even when Content-Length claims more than 20 KB", async () => {
      const response = await handleContactRequest(
        makeRequest(VALID_PAYLOAD, {
          headers: {
            "Content-Type": "application/json",
            "Content-Length": String(MAX_BODY_BYTES * 5),
          },
        }),
        makeDeps(),
      );
      expect(response.status).toBe(200);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({ ok: true });
    });

    it("measures multi-byte emoji UTF-8 bytes rather than character count", async () => {
      const base = { name: "A", email: "a@b.co", message: "🚀".repeat(5200) };
      const raw = JSON.stringify(base);
      expect(Buffer.byteLength(raw, "utf8")).toBeGreaterThan(MAX_BODY_BYTES);

      const response = await handleContactRequest(
        makeRequest(undefined, { rawBody: raw }),
        makeDeps(),
      );
      expect(response.status).toBe(413);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({
        ok: false,
        error: "payload_too_large",
      });
    });
  });

  describe("JSON parsing and empty body (400)", () => {
    it.each([
      ["null body", null],
      ["empty string", ""],
      ["whitespace only", "   \n\t  "],
      ["broken JSON", '{"name":"Asha"'],
      ["invalid UTF-8 bytes", new Uint8Array([0xff, 0xfe, 0xfd])],
    ])("rejects %s with 400 invalid_json", async (_label, rawBody) => {
      const response = await handleContactRequest(
        makeRequest(undefined, { rawBody }),
        makeDeps(),
      );
      expect(response.status).toBe(400);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({ ok: false, error: "invalid_json" });
    });
  });

  describe("validation and exact length limits (400 / 200)", () => {
    it("accepts exact minimum and maximum lengths for name, email, and message", async () => {
      const minResponse = await handleContactRequest(
        makeRequest({
          name: "A",
          email: "a@b.co",
          message: "X",
        }),
        makeDeps(),
      );
      expect(minResponse.status).toBe(200);

      const maxEmail = makeValidEmailOfLength(EMAIL_MAX_LENGTH);
      expect(maxEmail.length).toBe(EMAIL_MAX_LENGTH);

      const maxResponse = await handleContactRequest(
        makeRequest({
          name: "N".repeat(NAME_MAX_LENGTH),
          email: maxEmail,
          message: "M".repeat(MESSAGE_MAX_LENGTH),
        }),
        makeDeps(),
      );
      expect(maxResponse.status).toBe(200);
      assertCommonSecurityHeaders(maxResponse);
      expect(await maxResponse.json()).toEqual({ ok: true });
    });

    it("rejects fields one character past their maximum lengths", async () => {
      const tooLongName = await handleContactRequest(
        makeRequest({ ...VALID_PAYLOAD, name: "N".repeat(NAME_MAX_LENGTH + 1) }),
        makeDeps(),
      );
      expect(tooLongName.status).toBe(400);
      expect(await tooLongName.json()).toEqual({ ok: false, error: "validation_error" });

      const tooLongEmail = makeValidEmailOfLength(EMAIL_MAX_LENGTH + 1);
      expect(tooLongEmail.length).toBe(EMAIL_MAX_LENGTH + 1);
      const tooLongEmailRes = await handleContactRequest(
        makeRequest({ ...VALID_PAYLOAD, email: tooLongEmail }),
        makeDeps(),
      );
      expect(tooLongEmailRes.status).toBe(400);
      expect(await tooLongEmailRes.json()).toEqual({ ok: false, error: "validation_error" });

      const tooLongMessage = await handleContactRequest(
        makeRequest({ ...VALID_PAYLOAD, message: "M".repeat(MESSAGE_MAX_LENGTH + 1) }),
        makeDeps(),
      );
      expect(tooLongMessage.status).toBe(400);
      expect(await tooLongMessage.json()).toEqual({ ok: false, error: "validation_error" });
    });

    it.each([
      ["whitespace-only name", { ...VALID_PAYLOAD, name: "   " }],
      ["missing name", { email: VALID_PAYLOAD.email, message: VALID_PAYLOAD.message }],
      ["invalid email", { ...VALID_PAYLOAD, email: "not-an-email" }],
      ["whitespace-only message", { ...VALID_PAYLOAD, message: "   \t  " }],
      ["non-object JSON array", [VALID_PAYLOAD]],
      ["non-object JSON null", null],
      ["line feed in name", { ...VALID_PAYLOAD, name: "Asha\nKulkarni" }],
      ["carriage return in name", { ...VALID_PAYLOAD, name: "Asha\rKulkarni" }],
      ["trailing newline in name", { ...VALID_PAYLOAD, name: "Asha\n" }],
      ["line feed in email", { ...VALID_PAYLOAD, email: "asha@example.com\n" }],
      ["CRLF header injection in email", { ...VALID_PAYLOAD, email: "asha@example.com\r\nBcc:x@y.com" }],
    ])("rejects %s with 400 validation_error", async (_label, payload) => {
      const response = await handleContactRequest(makeRequest(payload), makeDeps());
      expect(response.status).toBe(400);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({ ok: false, error: "validation_error" });
    });
  });

  describe("internal error safety (500)", () => {
    it("returns 500 internal_error without leaking exception details", async () => {
      const brokenRequest = {
        method: "POST",
        url: API_URL,
        get headers(): Headers {
          throw new Error("secret database password leak");
        },
      } as unknown as Request;

      const response = await handleContactRequest(brokenRequest, makeDeps());
      expect(response.status).toBe(500);
      assertCommonSecurityHeaders(response);

      const text = await response.text();
      expect(JSON.parse(text)).toEqual({ ok: false, error: "internal_error" });
      expect(text).not.toContain("secret");
      expect(text).not.toContain("stack");
    });
  });
});
