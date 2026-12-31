import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  isJsonContentType,
  readBodyWithLimit,
} from "../contact-validation.js";
import { extractClientIp } from "../enquiries-repo.js";
import {
  createNeonAdminDataRepository,
  type AdminDataRepository,
} from "./data-repo.js";
import { dispatchAdminDataRoute } from "./data-routes.js";
import {
  createNeonAdminEnquiriesRepository,
  type AdminEnquiriesRepository,
} from "./enquiries-admin-repo.js";
import { dispatchAdminEnquiriesRoute } from "./enquiries-admin-routes.js";
import type { MeetingEmailSender } from "./meeting-email.js";
import {
  createNeonMeetingNotificationRepo,
  type MeetingNotificationRepo,
} from "./meeting-notifications.js";
import {
  consumeDummyPasswordCheck,
  hashPassword,
  validateNewPassword,
  verifyPassword,
} from "./passwords.js";
import {
  ADMIN_DB_TIMEOUT_MS,
  createNeonAdminAuthRepository,
  hashLoginKey,
  toPublicUser,
  type ActiveSessionWithUser,
  type AdminAuthRepository,
} from "./repo.js";
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  generateSessionToken,
  hashSessionToken,
  isHttpsRequest,
  isSessionExpired,
  readSessionToken,
} from "./sessions.js";

export const ADMIN_MAX_BODY_BYTES = 8 * 1024;
export const INVALID_CREDENTIALS_MESSAGE = "Email or password is not correct.";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const PASSWORD_CHANGE_ALLOWED_PATHS = new Set([
  "/me",
  "/change-password",
  "/logout",
]);

const loginSchema = z.object({
  email: z.string().trim().min(1).max(254).pipe(z.email()),
  password: z.string().min(1).max(256),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(1).max(256),
});

export interface AdminRouteContext {
  request: Request;
  path: string;
  query: URLSearchParams;
  requestId: string;
  nowMs: number;
  secure: boolean;
  repo: AdminAuthRepository;
  session: ActiveSessionWithUser | null;
}

export type AdminRouteHandler = (ctx: AdminRouteContext) => Promise<Response>;

export interface AdminRouterDeps {
  repo?: AdminAuthRepository;
  dataRepo?: AdminDataRepository;
  enquiriesRepo?: AdminEnquiriesRepository;
  meetingNotifyRepo?: MeetingNotificationRepo;
  meetingEmailSender?: MeetingEmailSender;
  env?: Record<string, string | undefined>;
  now?: () => number;
  dbTimeoutMs?: number;
  extraRoutes?: Record<string, Partial<Record<string, AdminRouteHandler>>>;
}

export function adminJson(
  status: number,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    ...extraHeaders,
  });
  return new Response(JSON.stringify(body), { status, headers });
}

export function hasMatchingStrictOrigin(request: Request): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) return false;

  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    return false;
  }

  if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") {
    return false;
  }

  const requestHost = (request.headers.get("host") ?? new URL(request.url).host)
    .trim()
    .toLowerCase();
  if (!requestHost) return false;

  return originUrl.host.toLowerCase() === requestHost;
}

/**
 * Resolves the route path and original query parameters for both:
 * - Direct calls: /api/admin/me?tab=active
 * - Vercel rewrites: /api/admin?__path=me&tab=active
 */
export function resolveAdminRoute(request: Request): {
  path: string;
  query: URLSearchParams;
} {
  const url = new URL(request.url);
  const query = new URLSearchParams(url.searchParams);
  let path = "";

  if (url.pathname.startsWith("/api/admin/")) {
    path = url.pathname.slice("/api/admin".length);
  } else if (url.searchParams.has("__path")) {
    const raw = url.searchParams.get("__path") ?? "";
    query.delete("__path");
    path = raw.startsWith("/") ? raw : `/${raw}`;
  } else if (url.pathname === "/api/admin") {
    path = "/";
  } else {
    path = url.pathname;
  }

  if (path.length > 1 && path.endsWith("/")) {
    path = path.replace(/\/+$/, "");
  }
  return { path, query };
}

async function readJsonBody(
  request: Request,
): Promise<
  | { ok: true; data: unknown }
  | { ok: false; response: Response }
> {
  if (!isJsonContentType(request.headers.get("content-type"))) {
    return {
      ok: false,
      response: adminJson(415, {
        ok: false,
        error: "unsupported_media_type",
        message: "Content-Type must be application/json.",
      }),
    };
  }

  const bodyResult = await readBodyWithLimit(request, ADMIN_MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    if (bodyResult.reason === "too_large") {
      return {
        ok: false,
        response: adminJson(413, {
          ok: false,
          error: "payload_too_large",
          message: "Request body is too large.",
        }),
      };
    }
    return {
      ok: false,
      response: adminJson(400, {
        ok: false,
        error: "invalid_json",
        message: "Invalid request body.",
      }),
    };
  }

  try {
    return { ok: true, data: JSON.parse(bodyResult.text) };
  } catch {
    return {
      ok: false,
      response: adminJson(400, {
        ok: false,
        error: "invalid_json",
        message: "Invalid JSON.",
      }),
    };
  }
}

function formatSafeError(
  error: unknown,
  redactions: Array<string | undefined>,
): { code?: string; message: string } {
  let code: string | undefined;
  let message = "unknown_error";
  if (typeof error === "object" && error !== null) {
    const rec = error as { code?: unknown; message?: unknown; name?: unknown };
    if (typeof rec.code === "string" && rec.code.trim()) code = rec.code.trim();
    if (typeof rec.message === "string" && rec.message.trim()) {
      message = rec.message.trim();
    } else if (typeof rec.name === "string" && rec.name.trim()) {
      message = rec.name.trim();
    }
  }
  for (const secret of redactions) {
    if (!secret) continue;
    message = message.replaceAll(secret, "[REDACTED]");
  }
  message = message.replaceAll(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    "[EMAIL]",
  );
  if (message.length > 240) message = `${message.slice(0, 240)}...`;
  return code ? { code, message } : { message };
}

export async function handleAdminRequest(
  request: Request,
  deps: AdminRouterDeps = {},
): Promise<Response> {
  const requestId = randomUUID();
  const startedAt = performance.now();
  const env = deps.env ?? process.env;
  const now = deps.now ?? Date.now;
  const nowMs = now();
  const secure = isHttpsRequest(request, env);
  const { path, query } = resolveAdminRoute(request);
  const redactions: Array<string | undefined> = [
    env.DATABASE_URL?.trim(),
    env.IP_HASH_SALT?.trim(),
  ];
  let status = 500;

  try {
    // 1. Strict Origin check on every state-changing request.
    if (MUTATING_METHODS.has(request.method) && !hasMatchingStrictOrigin(request)) {
      status = 403;
      return adminJson(status, {
        ok: false,
        error: "forbidden_origin",
        message: "Request origin is not allowed.",
      });
    }

    const databaseUrl = env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      console.error(JSON.stringify({ requestId, missingEnv: "DATABASE_URL" }));
      status = 500;
      return adminJson(status, {
        ok: false,
        error: "internal_error",
        message: "Server configuration error.",
      });
    }

    const ipHashSalt = env.IP_HASH_SALT?.trim();
    if (!ipHashSalt) {
      console.error(JSON.stringify({ requestId, missingEnv: "IP_HASH_SALT" }));
      status = 500;
      return adminJson(status, {
        ok: false,
        error: "internal_error",
        message: "Server configuration error.",
      });
    }

    const repo =
      deps.repo ??
      createNeonAdminAuthRepository(databaseUrl, deps.dbTimeoutMs ?? ADMIN_DB_TIMEOUT_MS);

    // 2. Public route allowlist: ONLY POST /api/admin/login bypasses session check.
    if (path === "/login" && request.method === "POST") {
      const parsedBody = await readJsonBody(request);
      if (!parsedBody.ok) {
        status = parsedBody.response.status;
        return parsedBody.response;
      }

      const validated = loginSchema.safeParse(parsedBody.data);
      if (!validated.success) {
        status = 400;
        return adminJson(status, {
          ok: false,
          error: "validation_error",
          message: "Please enter a valid email and password.",
        });
      }

      const { email, password } = validated.data;
      redactions.push(email, password);

      const clientIp = extractClientIp(request);
      if (clientIp !== "unknown") redactions.push(clientIp);
      const emailHash = hashLoginKey(email.toLowerCase(), ipHashSalt);
      const ipHash = hashLoginKey(clientIp, ipHashSalt);

      const rateLimit = await repo.checkLoginRateLimit(emailHash, ipHash, nowMs);
      if (rateLimit.blocked) {
        status = 429;
        return adminJson(
          status,
          {
            ok: false,
            error: "rate_limited",
            message: "Too many attempts. Please wait and try again.",
          },
          { "Retry-After": String(rateLimit.retryAfterSeconds) },
        );
      }

      const user = await repo.findUserByEmail(email);
      let passwordOk = false;

      if (!user || !user.isActive) {
        await consumeDummyPasswordCheck(password);
        passwordOk = false;
      } else {
        passwordOk = await verifyPassword(password, user.passwordHash);
      }

      if (!passwordOk || !user || !user.isActive) {
        await repo.recordLoginAttempt(emailHash, ipHash, false, nowMs);
        status = 401;
        return adminJson(status, {
          ok: false,
          error: "invalid_credentials",
          message: INVALID_CREDENTIALS_MESSAGE,
        });
      }

      const token = generateSessionToken();
      const tokenHash = hashSessionToken(token);
      await repo.recordLoginAttempt(emailHash, ipHash, true, nowMs);
      await repo.createSessionOnLogin(user.id, tokenHash, nowMs);
      await repo.recordActivity(user.id, "login", "user", user.id);

      status = 200;
      return adminJson(
        status,
        { ok: true, user: toPublicUser({ ...user, lastLoginAt: new Date(nowMs) }) },
        { "Set-Cookie": buildSessionCookieHeader(token, secure) },
      );
    }

    // 3. Shared session check BEFORE router — every other route is protected by default.
    const token = readSessionToken(request, env);
    if (!token) {
      status = 401;
      return adminJson(status, {
        ok: false,
        error: "unauthorized",
        message: "Please log in.",
      });
    }

    const tokenHash = hashSessionToken(token);
    const active = await repo.findSessionByTokenHash(tokenHash);
    if (!active) {
      status = 401;
      return adminJson(
        status,
        { ok: false, error: "unauthorized", message: "Please log in." },
        { "Set-Cookie": buildClearSessionCookieHeader(secure) },
      );
    }

    if (
      !active.user.isActive ||
      isSessionExpired(active.session, nowMs)
    ) {
      await repo.deleteSessionById(active.session.id);
      status = 401;
      return adminJson(
        status,
        { ok: false, error: "unauthorized", message: "Your session has ended. Please log in again." },
        { "Set-Cookie": buildClearSessionCookieHeader(secure) },
      );
    }

    // Force password change before any other route is usable.
    if (
      active.user.mustChangePassword &&
      !PASSWORD_CHANGE_ALLOWED_PATHS.has(path)
    ) {
      status = 403;
      return adminJson(status, {
        ok: false,
        error: "password_change_required",
        message: "Please choose a new password before continuing.",
      });
    }

    if (nowMs - active.session.lastSeenAt.getTime() >= 60_000) {
      await repo.touchSession(active.session.id, nowMs);
    }

    // 4. Protected routes.
    const baseRoutes: Record<string, Partial<Record<string, AdminRouteHandler>>> = {
      "/me": {
        GET: async (ctx) =>
          adminJson(200, {
            ok: true,
            user: toPublicUser(ctx.session!.user),
          }),
      },
      "/logout": {
        POST: async (ctx) => {
          await ctx.repo.deleteSessionById(ctx.session!.session.id);
          await ctx.repo.recordActivity(
            ctx.session!.user.id,
            "logout",
            "user",
            ctx.session!.user.id,
          );
          return adminJson(
            200,
            { ok: true },
            { "Set-Cookie": buildClearSessionCookieHeader(ctx.secure) },
          );
        },
      },
      "/change-password": {
        POST: async (ctx) => {
          const parsedBody = await readJsonBody(ctx.request);
          if (!parsedBody.ok) return parsedBody.response;

          const validated = changePasswordSchema.safeParse(parsedBody.data);
          if (!validated.success) {
            return adminJson(400, {
              ok: false,
              error: "validation_error",
              message: "Please enter your current and new password.",
            });
          }

          const { currentPassword, newPassword } = validated.data;
          redactions.push(currentPassword, newPassword);

          const currentOk = await verifyPassword(
            currentPassword,
            ctx.session!.user.passwordHash,
          );
          if (!currentOk) {
            return adminJson(401, {
              ok: false,
              error: "invalid_current_password",
              message: "Current password is not correct.",
            });
          }

          const strength = validateNewPassword(newPassword, {
            name: ctx.session!.user.name,
            email: ctx.session!.user.email,
          });
          if (!strength.ok) {
            return adminJson(400, {
              ok: false,
              error: "weak_password",
              message: strength.message,
            });
          }

          const newHash = await hashPassword(newPassword);
          await ctx.repo.updatePasswordAndRevokeOthers(
            ctx.session!.user.id,
            ctx.session!.session.id,
            newHash,
            ctx.nowMs,
          );

          return adminJson(200, {
            ok: true,
            user: toPublicUser({
              ...ctx.session!.user,
              mustChangePassword: false,
            }),
          });
        },
      },
      ...deps.extraRoutes,
    };

    const routeMethods = baseRoutes[path];
    if (!routeMethods) {
      if (path === "/enquiries" || path.startsWith("/enquiries/")) {
        const enquiriesRepo =
          deps.enquiriesRepo ??
          createNeonAdminEnquiriesRepository(
            databaseUrl,
            deps.dbTimeoutMs ?? ADMIN_DB_TIMEOUT_MS,
          );
        const enqResponse = await dispatchAdminEnquiriesRoute({
          method: request.method,
          path,
          actorId: active.user.id,
          nowMs,
          enquiriesRepo,
          readJson: () => readJsonBody(request),
          json: adminJson,
        });
        if (enqResponse) {
          status = enqResponse.status;
          return enqResponse;
        }
      }

      const dataRepo =
        deps.dataRepo ??
        createNeonAdminDataRepository(
          databaseUrl,
          deps.dbTimeoutMs ?? ADMIN_DB_TIMEOUT_MS,
        );
      const meetingNotifyRepo =
        deps.meetingNotifyRepo ??
        (path === "/meetings" || path.startsWith("/meetings/")
          ? createNeonMeetingNotificationRepo(
              databaseUrl,
              deps.dbTimeoutMs ?? ADMIN_DB_TIMEOUT_MS,
            )
          : undefined);
      const dataResponse = await dispatchAdminDataRoute({
        method: request.method,
        path,
        query,
        actorId: active.user.id,
        nowMs,
        requestId,
        env,
        dataRepo,
        meetingNotifyRepo,
        meetingEmailSender: deps.meetingEmailSender,
        readJson: () => readJsonBody(request),
        json: adminJson,
      });
      if (dataResponse) {
        status = dataResponse.status;
        return dataResponse;
      }

      status = 404;
      return adminJson(status, {
        ok: false,
        error: "not_found",
        message: "Route not found.",
      });
    }

    const handler = routeMethods[request.method];
    if (!handler) {
      const allowed = Object.keys(routeMethods).join(", ");
      status = 405;
      return adminJson(
        status,
        {
          ok: false,
          error: "method_not_allowed",
          message: "Method not allowed.",
        },
        { Allow: allowed },
      );
    }

    const response = await handler({
      request,
      path,
      query,
      requestId,
      nowMs,
      secure,
      repo,
      session: active,
    });
    status = response.status;
    return response;
  } catch (error) {
    status = 500;
    const safe = formatSafeError(error, redactions);
    console.error(JSON.stringify({ requestId, stage: "admin_api", path, ...safe }));
    return adminJson(status, {
      ok: false,
      error: "internal_error",
      message: "Something went wrong. Please try again.",
    });
  } finally {
    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
    console.info(JSON.stringify({ requestId, path, status, durationMs }));
  }
}
