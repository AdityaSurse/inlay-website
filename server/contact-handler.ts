import { randomUUID } from "node:crypto";
import {
  contactPayloadSchema,
  isAllowedOrigin,
  isJsonContentType,
  readBodyWithLimit,
} from "./contact-validation.js";
import {
  EMAIL_TIMEOUT_MS,
  buildEnquiryEmail,
  createResendEmailSender,
  type EmailSender,
} from "./email.js";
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
  emailSender?: EmailSender;
  env?: Record<string, string | undefined>;
  now?: () => number;
  dbTimeoutMs?: number;
  emailTimeoutMs?: number;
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

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  code: string,
): Promise<T> {
  // Prevent unhandled rejection if the underlying promise fails after timeout wins.
  promise.catch(() => undefined);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(code)), timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function formatSafeError(
  error: unknown,
  redactions: Array<string | undefined>,
): { code?: string; message: string } {
  let code: string | undefined;
  let message = "unknown_error";

  if (typeof error === "object" && error !== null) {
    const record = error as { code?: unknown; message?: unknown; name?: unknown };
    if (typeof record.code === "string" && record.code.trim()) {
      code = record.code.trim();
    }
    if (typeof record.message === "string" && record.message.trim()) {
      message = record.message.trim();
    } else if (typeof record.name === "string" && record.name.trim()) {
      message = record.name.trim();
    }
  } else if (typeof error === "string" && error.trim()) {
    message = error.trim();
  }

  for (const secret of redactions) {
    if (!secret) continue;
    message = message.replaceAll(secret, "[REDACTED]");
  }

  if (message.length > 300) {
    message = `${message.slice(0, 300)}...`;
  }

  return code ? { code, message } : { message };
}

async function safelyUpdateNotifyStatus(
  repository: EnquiryRepository,
  id: string,
  notifyStatus: "sent" | "failed",
  dbTimeoutMs: number,
  requestId: string,
  redactions: Array<string | undefined>,
): Promise<void> {
  try {
    await withTimeout(
      repository.updateNotifyStatus(id, notifyStatus),
      dbTimeoutMs,
      "db_timeout",
    );
  } catch (error) {
    const safe = formatSafeError(error, redactions);
    console.error(
      JSON.stringify({ requestId, stage: "notify_status_update", ...safe }),
    );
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
  const emailTimeoutMs = deps.emailTimeoutMs ?? EMAIL_TIMEOUT_MS;
  const redactions: Array<string | undefined> = [
    env.DATABASE_URL?.trim(),
    env.IP_HASH_SALT?.trim(),
    env.RESEND_API_KEY?.trim(),
    env.CONTACT_FROM_EMAIL?.trim(),
    env.CONTACT_TO_EMAIL?.trim(),
  ];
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

    redactions.push(
      validation.data.name,
      validation.data.email,
      validation.data.message,
    );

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

    const clientIp = extractClientIp(request);
    if (clientIp !== "unknown") {
      redactions.push(clientIp);
    }
    const repository =
      deps.repository ?? createNeonEnquiryRepository(databaseUrl, dbTimeoutMs);
    const ipHash = hashIp(clientIp, ipHashSalt);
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
      "db_timeout",
    );

    if (saveResult.outcome === "rate_limited") {
      status = 429;
      return jsonResponse(
        status,
        { ok: false, error: "rate_limited" },
        { "Retry-After": String(saveResult.retryAfterSeconds) },
      );
    }

    if (saveResult.outcome === "saved" && saveResult.notifyStatus === "pending") {
      const resendApiKey = env.RESEND_API_KEY?.trim();
      const contactFromEmail = env.CONTACT_FROM_EMAIL?.trim();
      const contactToEmail = env.CONTACT_TO_EMAIL?.trim();

      if (!resendApiKey || !contactFromEmail || !contactToEmail) {
        const missingEmailEnv = !resendApiKey
          ? "RESEND_API_KEY"
          : !contactFromEmail
            ? "CONTACT_FROM_EMAIL"
            : "CONTACT_TO_EMAIL";
        console.error(JSON.stringify({ requestId, missingEnv: missingEmailEnv }));
        await safelyUpdateNotifyStatus(
          repository,
          saveResult.id,
          "failed",
          dbTimeoutMs,
          requestId,
          redactions,
        );
      } else {
        const emailSender = deps.emailSender ?? createResendEmailSender(resendApiKey);
        const message = buildEnquiryEmail(
          {
            id: saveResult.id,
            createdAt: saveResult.createdAt,
            name: validation.data.name,
            email: validation.data.email,
            message: validation.data.message,
            environment,
          },
          { from: contactFromEmail, to: contactToEmail },
        );

        let sent = false;
        try {
          await withTimeout(
            emailSender.send(message, emailTimeoutMs),
            emailTimeoutMs,
            "email_timeout",
          );
          sent = true;
        } catch (error) {
          sent = false;
          const safe = formatSafeError(error, redactions);
          console.error(
            JSON.stringify({ requestId, stage: "email_notify", ...safe }),
          );
        }

        await safelyUpdateNotifyStatus(
          repository,
          saveResult.id,
          sent ? "sent" : "failed",
          dbTimeoutMs,
          requestId,
          redactions,
        );
      }
    }

    status = 200;
    return jsonResponse(status, { ok: true });
  } catch (error) {
    status = 500;
    const safe = formatSafeError(error, redactions);
    console.error(
      JSON.stringify({ requestId, stage: "db_or_internal", ...safe }),
    );
    return jsonResponse(status, { ok: false, error: "internal_error" });
  } finally {
    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
    console.info(JSON.stringify({ requestId, status, durationMs }));
  }
}
