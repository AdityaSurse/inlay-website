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
  ResendApiError,
  createResendEmailSender,
  type EmailMessage,
  type EmailSender,
} from "../server/email.js";
import {
  DAILY_NOTIFY_LIMIT,
  DUPLICATE_WINDOW_MS,
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_MS,
  buildDedupeKey,
  computeRetryAfterSeconds,
  getUtcDayStartIso,
  hashIp,
  type DeploymentEnvironment,
  type EnquiryInsertInput,
  type EnquiryRepository,
  type NotifyStatus,
  type SaveEnquiryResult,
} from "../server/enquiries-repo.js";

const API_URL = "https://inlay.example/api/contact";
const TEST_SALT = "test-only-ip-hash-salt-not-a-real-secret";
const TEST_DB_URL = "postgresql://fake:fake@localhost/fake_test_db";
const TEST_RESEND_KEY = "re_test_fake_key_not_real";
const TEST_FROM = "Inlay Website <hello@inlay.example>";
const TEST_TO = "team@inlay.example";

const BASE_ENV: Record<string, string | undefined> = {
  DATABASE_URL: TEST_DB_URL,
  IP_HASH_SALT: TEST_SALT,
  RESEND_API_KEY: TEST_RESEND_KEY,
  CONTACT_FROM_EMAIL: TEST_FROM,
  CONTACT_TO_EMAIL: TEST_TO,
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
  notifyStatus: NotifyStatus;
}

interface FakeRepoOptions {
  failWith?: Error;
  delayMs?: number;
  failUpdateNotify?: boolean;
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

      const dayStartMs = Date.parse(getUtcDayStartIso(nowMs));
      const dailyCount = this.rows.filter(
        (row) =>
          row.createdAtMs >= dayStartMs &&
          (row.notifyStatus === "sent" || row.notifyStatus === "pending"),
      ).length;

      const notifyStatus: "pending" | "skipped" =
        dailyCount >= DAILY_NOTIFY_LIMIT ? "skipped" : "pending";

      const id = randomUUID();
      this.rows.push({
        ...input,
        id,
        createdAtMs: nowMs,
        status: "new",
        notifyStatus,
      });
      return { outcome: "saved", id, createdAt: new Date(nowMs), notifyStatus };
    };

    const resultPromise = this.tail.then(run);
    this.tail = resultPromise.then(
      () => undefined,
      () => undefined,
    );
    return resultPromise;
  }

  async updateNotifyStatus(
    id: string,
    notifyStatus: Exclude<NotifyStatus, "pending">,
  ): Promise<void> {
    if (this.options.failUpdateNotify) {
      throw new Error("update_notify_failed");
    }
    const row = this.rows.find((entry) => entry.id === id);
    if (row) {
      row.notifyStatus = notifyStatus;
    }
  }
}

interface FakeEmailOptions {
  failWith?: Error;
  delayMs?: number;
  onSend?: (message: EmailMessage) => void;
}

class FakeEmailSender implements EmailSender {
  readonly sent: Array<{ message: EmailMessage; timeoutMs: number }> = [];
  private options: FakeEmailOptions;

  constructor(options: FakeEmailOptions = {}) {
    this.options = options;
  }

  async send(message: EmailMessage, timeoutMs: number): Promise<void> {
    this.sent.push({ message, timeoutMs });
    this.options.onSend?.(message);
    if (this.options.delayMs) {
      await new Promise((resolve) => setTimeout(resolve, this.options.delayMs));
    }
    if (this.options.failWith) {
      throw this.options.failWith;
    }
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
  let fakeEmail: FakeEmailSender;
  let currentNow: number;

  function makeDeps(overrides: Partial<ContactHandlerDeps> = {}): ContactHandlerDeps {
    return {
      repository: fakeDb,
      emailSender: fakeEmail,
      env: { ...BASE_ENV },
      now: () => currentNow,
      ...overrides,
    };
  }

  beforeEach(() => {
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    fakeDb = new FakeEnquiryRepository();
    fakeEmail = new FakeEmailSender();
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

  it("accepts a valid enquiry, hashes IP, saves first, sends notification, and sets notify_status=sent", async () => {
    const rawIp = "203.0.113.42";
    const order: string[] = [];
    const trackedEmail = new FakeEmailSender({
      onSend: () => {
        expect(fakeDb.rows).toHaveLength(1);
        expect(fakeDb.rows[0]?.notifyStatus).toBe("pending");
        order.push("email_sent");
      },
    });

    const response = await handleContactRequest(
      makeRequest(VALID_PAYLOAD, {
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": `${rawIp}, 10.0.0.1`,
        },
      }),
      makeDeps({
        emailSender: trackedEmail,
        env: { ...BASE_ENV, VERCEL_ENV: "production" },
      }),
    );
    order.push("responded");

    expect(response.status).toBe(200);
    assertCommonSecurityHeaders(response);
    expect(await response.json()).toEqual({ ok: true });
    expect(order).toEqual(["email_sent", "responded"]);

    expect(fakeDb.rows).toHaveLength(1);
    const saved = fakeDb.rows[0];
    expect(saved.name).toBe(VALID_PAYLOAD.name);
    expect(saved.email).toBe(VALID_PAYLOAD.email);
    expect(saved.message).toBe(VALID_PAYLOAD.message);
    expect(saved.status).toBe("new");
    expect(saved.notifyStatus).toBe("sent");
    expect(saved.environment).toBe("production");
    expect(saved.ipHash).toBe(hashIp(rawIp, TEST_SALT));
    expect(saved.ipHash).not.toContain(rawIp);

    expect(trackedEmail.sent).toHaveLength(1);
    const sentCall = trackedEmail.sent[0];
    expect(sentCall.timeoutMs).toBe(8_000);
    expect(sentCall.message.from).toBe(TEST_FROM);
    expect(sentCall.message.to).toBe(TEST_TO);
    expect(sentCall.message.to).not.toBe(VALID_PAYLOAD.email);
    expect(sentCall.message.replyTo).toBe(VALID_PAYLOAD.email);
    expect(sentCall.message.subject).toBe(`New enquiry from ${VALID_PAYLOAD.name}`);
    expect(sentCall.message.idempotencyKey).toBe(saved.id);
    expect(sentCall.message.text).toContain(saved.id);
    expect(sentCall.message.text).toContain("IST");
    expect(sentCall.message.text).toContain("5:30 pm");
    expect(sentCall.message.text).toContain(VALID_PAYLOAD.message);
    expect(sentCall.message.html).toContain(saved.id);
    expect(sentCall.message.html).toContain("IST");
  });

  it("prefixes subject with [TEST] in preview and development environments", async () => {
    await handleContactRequest(
      makeRequest(VALID_PAYLOAD),
      makeDeps({ env: { ...BASE_ENV, VERCEL_ENV: "preview" } }),
    );
    expect(fakeEmail.sent[0]?.message.subject).toBe(
      `[TEST] New enquiry from ${VALID_PAYLOAD.name}`,
    );

    await handleContactRequest(
      makeRequest({ ...VALID_PAYLOAD, message: "Second enquiry" }),
      makeDeps({ env: { ...BASE_ENV, VERCEL_ENV: "development" } }),
    );
    expect(fakeEmail.sent[1]?.message.subject).toBe(
      `[TEST] New enquiry from ${VALID_PAYLOAD.name}`,
    );
  });

  it("escapes HTML inside visitor name and message while keeping plain text readable", async () => {
    const xssName = `<script>alert("xss")</script> & 'Co'`;
    const xssMessage = `Hello <b>world</b> <img src=x onerror="steal()"> & 'friends'`;

    const response = await handleContactRequest(
      makeRequest({
        name: xssName,
        email: "asha@example.com",
        message: xssMessage,
      }),
      makeDeps(),
    );
    expect(response.status).toBe(200);
    expect(fakeEmail.sent).toHaveLength(1);

    const { html, text } = fakeEmail.sent[0].message;
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;Co&#39;");
    expect(html).toContain(
      "&lt;b&gt;world&lt;/b&gt; &lt;img src=x onerror=&quot;steal()&quot;&gt; &amp; &#39;friends&#39;",
    );
    expect(text).toContain(xssName);
    expect(text).toContain(xssMessage);
  });

  it("still returns 200 and marks notify_status=failed when email sending fails", async () => {
    const failingEmail = new FakeEmailSender({
      failWith: new Error("resend_http_500 secret_api_key"),
    });

    const response = await handleContactRequest(
      makeRequest(VALID_PAYLOAD),
      makeDeps({ emailSender: failingEmail }),
    );
    expect(response.status).toBe(200);
    assertCommonSecurityHeaders(response);
    expect(await response.json()).toEqual({ ok: true });
    expect(fakeDb.rows).toHaveLength(1);
    expect(fakeDb.rows[0]?.notifyStatus).toBe("failed");
  });

  it("still returns 200 and marks notify_status=failed when email sending times out", async () => {
    const slowEmail = new FakeEmailSender({ delayMs: 120 });

    const response = await handleContactRequest(
      makeRequest(VALID_PAYLOAD),
      makeDeps({ emailSender: slowEmail, emailTimeoutMs: 25 }),
    );
    expect(response.status).toBe(200);
    assertCommonSecurityHeaders(response);
    expect(await response.json()).toEqual({ ok: true });
    expect(fakeDb.rows).toHaveLength(1);
    expect(fakeDb.rows[0]?.notifyStatus).toBe("failed");
  });

  it("still returns 200 if updating notify_status fails after saving", async () => {
    const flakyRepo = new FakeEnquiryRepository({ failUpdateNotify: true });
    const response = await handleContactRequest(
      makeRequest(VALID_PAYLOAD),
      makeDeps({ repository: flakyRepo }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(flakyRepo.rows).toHaveLength(1);
  });

  it.each(["RESEND_API_KEY", "CONTACT_FROM_EMAIL", "CONTACT_TO_EMAIL"])(
    "logs only missing email env var name (%s), marks failed, and still returns 200",
    async (envName) => {
      const env = { ...BASE_ENV };
      delete env[envName];

      const response = await handleContactRequest(
        makeRequest(VALID_PAYLOAD),
        makeDeps({ env }),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true });
      expect(fakeEmail.sent).toHaveLength(0);
      expect(fakeDb.rows[0]?.notifyStatus).toBe("failed");

      expect(errorSpy).toHaveBeenCalledTimes(1);
      const logged = String(errorSpy.mock.calls[0]?.[0]);
      expect(logged).toContain(envName);
      expect(logged).not.toContain(TEST_RESEND_KEY);
    },
  );

  it("saves with notify_status=skipped and does not send after 80 notifications in one UTC day", async () => {
    const dayStartMs = Date.parse(getUtcDayStartIso(currentNow));
    for (let i = 0; i < DAILY_NOTIFY_LIMIT; i += 1) {
      fakeDb.rows.push({
        id: randomUUID(),
        createdAtMs: dayStartMs + i * 1000,
        name: `Prior ${i}`,
        email: `prior${i}@example.com`,
        message: `Prior message ${i}`,
        environment: "production",
        ipHash: `other-ip-${i}`,
        status: "new",
        notifyStatus: "sent",
      });
    }

    const skippedResponse = await handleContactRequest(
      makeRequest(VALID_PAYLOAD),
      makeDeps(),
    );
    expect(skippedResponse.status).toBe(200);
    expect(await skippedResponse.json()).toEqual({ ok: true });
    expect(fakeEmail.sent).toHaveLength(0);
    const saved = fakeDb.rows[fakeDb.rows.length - 1];
    expect(saved?.notifyStatus).toBe("skipped");

    // Next UTC day resets the daily limit
    currentNow = dayStartMs + 24 * 60 * 60 * 1000 + 60_000;
    const nextDayResponse = await handleContactRequest(
      makeRequest({ ...VALID_PAYLOAD, message: "Next day enquiry" }),
      makeDeps(),
    );
    expect(nextDayResponse.status).toBe(200);
    expect(fakeEmail.sent).toHaveLength(1);
    expect(fakeDb.rows[fakeDb.rows.length - 1]?.notifyStatus).toBe("sent");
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
    expect(fakeEmail.sent).toHaveLength(2);
  });

  describe("duplicates (10-minute window)", () => {
    it("returns 200 without saving or emailing a second time within 10 min", async () => {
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
      expect(fakeEmail.sent).toHaveLength(1);
    });

    it("saves and emails again once the 10-minute duplicate window has passed", async () => {
      const first = await handleContactRequest(makeRequest(VALID_PAYLOAD), makeDeps());
      expect(first.status).toBe(200);

      currentNow += DUPLICATE_WINDOW_MS + 1;
      const second = await handleContactRequest(makeRequest(VALID_PAYLOAD), makeDeps());
      expect(second.status).toBe(200);
      expect(fakeDb.rows).toHaveLength(2);
      expect(fakeEmail.sent).toHaveLength(2);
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
      expect(fakeEmail.sent).toHaveLength(RATE_LIMIT_MAX);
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
      expect(fakeEmail.sent).toHaveLength(RATE_LIMIT_MAX);
    });
  });

  describe("database failures, timeouts, and missing env vars (500)", () => {
    it("returns 500 internal_error when database save throws and does not send email", async () => {
      const failingRepo = new FakeEnquiryRepository({
        failWith: new Error("password authentication failed for postgres://secret"),
      });

      const response = await handleContactRequest(
        makeRequest(VALID_PAYLOAD),
        makeDeps({ repository: failingRepo }),
      );
      expect(response.status).toBe(500);
      assertCommonSecurityHeaders(response);
      expect(fakeEmail.sent).toHaveLength(0);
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
      expect(fakeEmail.sent).toHaveLength(0);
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
      ["NUL byte in name", { ...VALID_PAYLOAD, name: "Asha\0Kulkarni" }],
      ["NUL byte in email", { ...VALID_PAYLOAD, email: "asha\0@example.com" }],
      ["NUL byte in message", { ...VALID_PAYLOAD, message: "Hello\0world" }],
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

  describe("regression tests: dedupeKey NUL byte & error observability", () => {
    it("buildDedupeKey returns safe ASCII hex with no NUL bytes (avoids Postgres 22021)", () => {
      const key = buildDedupeKey("Delivered@Resend.Dev", "Testing the contact form");
      expect(key).not.toContain("\0");
      expect(key).toMatch(/^[0-9a-f]{64}$/);
      expect(buildDedupeKey("delivered@resend.dev", "Testing the contact form")).toBe(key);
      expect(buildDedupeKey("a@b.c", "d")).not.toBe(buildDedupeKey("a@b.", "cd"));
    });

    it("logs email_notify errors clearly without leaking visitor details or secrets", async () => {
      const failingEmail = new FakeEmailSender({
        failWith: new ResendApiError(
          403,
          `resend_http_403 (validation_error): domain not verified for ${VALID_PAYLOAD.email} ${TEST_RESEND_KEY}`,
          "validation_error",
        ),
      });

      const response = await handleContactRequest(
        makeRequest(VALID_PAYLOAD),
        makeDeps({ emailSender: failingEmail }),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true });
      expect(fakeDb.rows).toHaveLength(1);
      expect(fakeDb.rows[0]?.notifyStatus).toBe("failed");

      expect(errorSpy).toHaveBeenCalledTimes(1);
      const logged = String(errorSpy.mock.calls[0]?.[0]);
      const entry = JSON.parse(logged) as Record<string, unknown>;
      expect(entry.stage).toBe("email_notify");
      expect(String(entry.message)).toContain("resend_http_403");
      expect(String(entry.message)).toContain("domain not verified");
      expect(logged).not.toContain(VALID_PAYLOAD.email);
      expect(logged).not.toContain(VALID_PAYLOAD.name);
      expect(logged).not.toContain(VALID_PAYLOAD.message);
      expect(logged).not.toContain(TEST_RESEND_KEY);
    });

    it("logs db_or_internal error code clearly on 500 without leaking secrets or PII", async () => {
      const pgError = Object.assign(
        new Error(`invalid byte sequence for encoding "UTF8": 0x00 (${TEST_DB_URL})`),
        { code: "22021" },
      );
      const failingRepo = new FakeEnquiryRepository({ failWith: pgError });

      const response = await handleContactRequest(
        makeRequest(VALID_PAYLOAD),
        makeDeps({ repository: failingRepo }),
      );
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ ok: false, error: "internal_error" });

      expect(errorSpy).toHaveBeenCalledTimes(1);
      const logged = String(errorSpy.mock.calls[0]?.[0]);
      const entry = JSON.parse(logged) as Record<string, unknown>;
      expect(entry.stage).toBe("db_or_internal");
      expect(entry.code).toBe("22021");
      expect(String(entry.message)).toContain("0x00");
      expect(logged).not.toContain(TEST_DB_URL);
      expect(logged).not.toContain(VALID_PAYLOAD.email);
    });

    it("createResendEmailSender surfaces HTTP error details and 200 error payloads", async () => {
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              statusCode: 403,
              name: "validation_error",
              message: "The inlay.solutions domain is not verified.",
            }),
            { status: 403, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              data: null,
              error: {
                name: "rate_limit_exceeded",
                message: "Too many requests",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );

      try {
        const sender = createResendEmailSender(TEST_RESEND_KEY);
        const msg: EmailMessage = {
          from: TEST_FROM,
          to: TEST_TO,
          replyTo: VALID_PAYLOAD.email,
          subject: "New enquiry from Inlay Test",
          text: "Hello",
          html: "<p>Hello</p>",
          idempotencyKey: randomUUID(),
        };

        await expect(sender.send(msg, 5_000)).rejects.toThrow(
          "resend_http_403 (validation_error): The inlay.solutions domain is not verified.",
        );
        await expect(sender.send(msg, 5_000)).rejects.toThrow(
          "resend_http_200 (rate_limit_exceeded): Too many requests",
        );
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });
});
