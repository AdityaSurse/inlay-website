import { randomUUID } from "node:crypto";
import {
  contactPayloadSchema,
  isAllowedOrigin,
  isJsonContentType,
  readBodyWithLimit,
} from "./contact-validation.js";

type ErrorCode =
  | "method_not_allowed"
  | "forbidden_origin"
  | "unsupported_media_type"
  | "payload_too_large"
  | "invalid_json"
  | "validation_error"
  | "internal_error";

type ApiResponseBody = { ok: true } | { ok: false; error: ErrorCode };

function jsonResponse(
  status: number,
  body: ApiResponseBody,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });

  return new Response(JSON.stringify(body), { status, headers });
}

export async function handleContactRequest(request: Request): Promise<Response> {
  const requestId = randomUUID();
  const startedAt = performance.now();
  let status = 500;

  try {
    if (request.method !== "POST") {
      status = 405;
      return jsonResponse(
        status,
        { ok: false, error: "method_not_allowed" },
        { Allow: "POST" },
      );
    }

    if (!isAllowedOrigin(request)) {
      status = 403;
      return jsonResponse(status, { ok: false, error: "forbidden_origin" });
    }

    if (!isJsonContentType(request.headers.get("content-type"))) {
      status = 415;
      return jsonResponse(status, { ok: false, error: "unsupported_media_type" });
    }

    const bodyResult = await readBodyWithLimit(request);
    if (!bodyResult.ok) {
      if (bodyResult.reason === "too_large") {
        status = 413;
        return jsonResponse(status, { ok: false, error: "payload_too_large" });
      }
      status = 400;
      return jsonResponse(status, { ok: false, error: "invalid_json" });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyResult.text);
    } catch {
      status = 400;
      return jsonResponse(status, { ok: false, error: "invalid_json" });
    }

    const validation = contactPayloadSchema.safeParse(parsed);
    if (!validation.success) {
      status = 400;
      return jsonResponse(status, { ok: false, error: "validation_error" });
    }

    status = 200;
    return jsonResponse(status, { ok: true });
  } catch {
    status = 500;
    return jsonResponse(status, { ok: false, error: "internal_error" });
  } finally {
    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
    console.info(JSON.stringify({ requestId, status, durationMs }));
  }
}
