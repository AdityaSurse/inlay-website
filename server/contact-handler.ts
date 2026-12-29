import { randomUUID } from "node:crypto";
import {
  contactPayloadSchema,
  isAllowedOrigin,
  isJsonContentType,
  readBodyWithLimit,
} from "./contact-validation.js";
import {
  DB_TIMEOUT_MS,
  createNeonEnquiryRepository,
  extractClientIp,
  getDeploymentEnvironment,
  hashIp,
  type EnquiryRepository,
} from "./enquiries-repo.js";

type ErrorCode =
  | "method_not_allowed"
  | "forbidden_origin"
  | "unsupported_media_type"
  | "payload_too_large"
  | "invalid_json"
  | "validation_error"
  | "rate_limited"
  | "internal_error";

type ApiResponseBody = { ok: true } | { ok: false; error: ErrorCode };

export interface ContactHandlerDeps {
  repository?: EnquiryRepository;
  env?: Record<string, string | undefined>;
  now?: () => number;
  dbTimeoutMs?: number;
}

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

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("db_timeout")), timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function handleContactRequest(
  request: Request,
  deps: ContactHandlerDeps = {},
): Promise<Response> {
  const requestId = randomUUID();
  const startedAt = performance.now();
  const env = deps.env ?? process.env;
  const now = deps.now ?? Date.now;
  const dbTimeoutMs = deps.dbTimeoutMs ?? DB_TIMEOUT_MS;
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

    const databaseUrl = env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      console.error(JSON.stringify({ requestId, missingEnv: "DATABASE_URL" }));
      status = 500;
      return jsonResponse(status, { ok: false, error: "internal_error" });
    }

    const ipHashSalt = env.IP_HASH_SALT?.trim();
    if (!ipHashSalt) {
      console.error(JSON.stringify({ requestId, missingEnv: "IP_HASH_SALT" }));
      status = 500;
      return jsonResponse(status, { ok: false, error: "internal_error" });
    }

    const repository =
      deps.repository ?? createNeonEnquiryRepository(databaseUrl, dbTimeoutMs);
    const ipHash = hashIp(extractClientIp(request), ipHashSalt);
    const environment = getDeploymentEnvironment(env.VERCEL_ENV);

    const saveResult = await withTimeout(
      repository.saveEnquiry(
        {
          name: validation.data.name,
          email: validation.data.email,
          message: validation.data.message,
          environment,
          ipHash,
        },
        now(),
      ),
      dbTimeoutMs,
    );

    if (saveResult.outcome === "rate_limited") {
      status = 429;
      return jsonResponse(
        status,
        { ok: false, error: "rate_limited" },
        { "Retry-After": String(saveResult.retryAfterSeconds) },
      );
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
