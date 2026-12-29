import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../api/contact.js";
import {
  EMAIL_MAX_LENGTH,
  MAX_BODY_BYTES,
  MESSAGE_MAX_LENGTH,
  NAME_MAX_LENGTH,
} from "../server/contact-validation.js";

const API_URL = "https://inlay.example/api/contact";

const VALID_PAYLOAD = {
  name: "Asha Kulkarni",
  email: "asha@example.com",
  message: "We would like help building an internal scheduling tool.",
};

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

  beforeEach(() => {
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
  });

  afterEach(() => {
    infoSpy.mockRestore();
  });

  it("accepts a valid enquiry and returns 200 { ok: true }", async () => {
    const response = await handler.fetch(makeRequest(VALID_PAYLOAD));
    expect(response.status).toBe(200);
    assertCommonSecurityHeaders(response);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("trims whitespace around fields and allows line breaks in message", async () => {
    const response = await handler.fetch(
      makeRequest({
        name: "  Asha Kulkarni  ",
        email: "  asha@example.com  ",
        message: "  Hello Inlay,\nLine two.\r\nLine three.  ",
      }),
    );
    expect(response.status).toBe(200);
    assertCommonSecurityHeaders(response);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("accepts application/json with charset parameter and same-host Origin", async () => {
    const response = await handler.fetch(
      makeRequest(VALID_PAYLOAD, {
        headers: {
          "Content-Type": "APPLICATION/JSON; charset=utf-8",
          Origin: "https://inlay.example",
        },
      }),
    );
    expect(response.status).toBe(200);
    assertCommonSecurityHeaders(response);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("matches Origin against Host header when present", async () => {
    const response = await handler.fetch(
      makeRequest(VALID_PAYLOAD, {
        url: "http://localhost:3000/api/contact",
        headers: {
          "Content-Type": "application/json",
          Host: "inlay.studio",
          Origin: "https://inlay.studio",
        },
      }),
    );
    expect(response.status).toBe(200);
    assertCommonSecurityHeaders(response);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("logs only requestId, status, and durationMs without PII", async () => {
    await handler.fetch(makeRequest(VALID_PAYLOAD));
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
  });

  it("accepts Hindi and Marathi Devanagari text and emoji", async () => {
    const hindiResponse = await handler.fetch(
      makeRequest({
        name: "आशा कुलकर्णी 🙏",
        email: "asha@example.com",
        message: "नमस्ते, हमें अपनी वेबसाइट और डैशबोर्ड के लिए मदद चाहिए। 🚀✨",
      }),
    );
    expect(hindiResponse.status).toBe(200);
    assertCommonSecurityHeaders(hindiResponse);
    expect(await hindiResponse.json()).toEqual({ ok: true });

    const marathiResponse = await handler.fetch(
      makeRequest({
        name: "अमित देशमुख",
        email: "amit@example.com",
        message: "नमस्कार, आम्हाला नवीन वेब अ‍ॅप बनवायचे आहे. कधी बोलता येईल? 😊",
      }),
    );
    expect(marathiResponse.status).toBe(200);
    assertCommonSecurityHeaders(marathiResponse);
    expect(await marathiResponse.json()).toEqual({ ok: true });
  });

  describe("method check (405)", () => {
    it.each(["GET", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])(
      "rejects %s with 405 and Allow: POST",
      async (method) => {
        const response = await handler.fetch(makeRequest(undefined, { method }));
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
      const response = await handler.fetch(
        makeRequest(VALID_PAYLOAD, {
          headers: {
            "Content-Type": "application/json",
            Origin: origin,
          },
        }),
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
      const response = await handler.fetch(
        makeRequest(VALID_PAYLOAD, { headers }),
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

      const response = await handler.fetch(
        makeRequest(undefined, { rawBody: raw }),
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

      const response = await handler.fetch(
        makeRequest(undefined, {
          rawBody: raw,
          headers: {
            "Content-Type": "application/json",
            "Content-Length": "10",
          },
        }),
      );
      expect(response.status).toBe(413);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({
        ok: false,
        error: "payload_too_large",
      });
    });

    it("accepts a small body even when Content-Length claims more than 20 KB", async () => {
      const response = await handler.fetch(
        makeRequest(VALID_PAYLOAD, {
          headers: {
            "Content-Type": "application/json",
            "Content-Length": String(MAX_BODY_BYTES * 5),
          },
        }),
      );
      expect(response.status).toBe(200);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({ ok: true });
    });

    it("measures multi-byte emoji UTF-8 bytes rather than character count", async () => {
      const base = { name: "A", email: "a@b.co", message: "🚀".repeat(5200) };
      const raw = JSON.stringify(base);
      expect(Buffer.byteLength(raw, "utf8")).toBeGreaterThan(MAX_BODY_BYTES);

      const response = await handler.fetch(
        makeRequest(undefined, { rawBody: raw }),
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
      const response = await handler.fetch(makeRequest(undefined, { rawBody }));
      expect(response.status).toBe(400);
      assertCommonSecurityHeaders(response);
      expect(await response.json()).toEqual({ ok: false, error: "invalid_json" });
    });
  });

  describe("validation and exact length limits (400 / 200)", () => {
    it("accepts exact minimum and maximum lengths for name, email, and message", async () => {
      const minResponse = await handler.fetch(
        makeRequest({
          name: "A",
          email: "a@b.co",
          message: "X",
        }),
      );
      expect(minResponse.status).toBe(200);

      const maxEmail = makeValidEmailOfLength(EMAIL_MAX_LENGTH);
      expect(maxEmail.length).toBe(EMAIL_MAX_LENGTH);

      const maxResponse = await handler.fetch(
        makeRequest({
          name: "N".repeat(NAME_MAX_LENGTH),
          email: maxEmail,
          message: "M".repeat(MESSAGE_MAX_LENGTH),
        }),
      );
      expect(maxResponse.status).toBe(200);
      assertCommonSecurityHeaders(maxResponse);
      expect(await maxResponse.json()).toEqual({ ok: true });
    });

    it("rejects fields one character past their maximum lengths", async () => {
      const tooLongName = await handler.fetch(
        makeRequest({ ...VALID_PAYLOAD, name: "N".repeat(NAME_MAX_LENGTH + 1) }),
      );
      expect(tooLongName.status).toBe(400);
      expect(await tooLongName.json()).toEqual({ ok: false, error: "validation_error" });

      const tooLongEmail = makeValidEmailOfLength(EMAIL_MAX_LENGTH + 1);
      expect(tooLongEmail.length).toBe(EMAIL_MAX_LENGTH + 1);
      const tooLongEmailRes = await handler.fetch(
        makeRequest({ ...VALID_PAYLOAD, email: tooLongEmail }),
      );
      expect(tooLongEmailRes.status).toBe(400);
      expect(await tooLongEmailRes.json()).toEqual({ ok: false, error: "validation_error" });

      const tooLongMessage = await handler.fetch(
        makeRequest({ ...VALID_PAYLOAD, message: "M".repeat(MESSAGE_MAX_LENGTH + 1) }),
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
      const response = await handler.fetch(makeRequest(payload));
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

      const response = await handler.fetch(brokenRequest);
      expect(response.status).toBe(500);
      assertCommonSecurityHeaders(response);

      const text = await response.text();
      expect(JSON.parse(text)).toEqual({ ok: false, error: "internal_error" });
      expect(text).not.toContain("secret");
      expect(text).not.toContain("stack");
    });
  });
});
