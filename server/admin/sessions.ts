import { createHash, randomBytes } from "node:crypto";

export const SECURE_SESSION_COOKIE = "__Host-inlay_admin_session";
export const LOCAL_SESSION_COOKIE = "inlay_admin_session";

export const SESSION_IDLE_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_MAX_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isHttpsRequest(
  request: Request,
  env: Record<string, string | undefined>,
): boolean {
  if (env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview") {
    return true;
  }
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",", 1)[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto === "https") return true;
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function getCookieName(secure: boolean): string {
  return secure ? SECURE_SESSION_COOKIE : LOCAL_SESSION_COOKIE;
}

export function readCookieValue(
  cookieHeader: string | null,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      const value = part.slice(eqIndex + 1).trim();
      return value || null;
    }
  }
  return null;
}

export function readSessionToken(
  request: Request,
  env: Record<string, string | undefined>,
): string | null {
  const secure = isHttpsRequest(request, env);
  const name = getCookieName(secure);
  return readCookieValue(request.headers.get("cookie"), name);
}

export function buildSessionCookieHeader(
  token: string,
  secure: boolean,
): string {
  const name = getCookieName(secure);
  const attrs = [
    `${name}=${token}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

export function buildClearSessionCookieHeader(secure: boolean): string {
  const name = getCookieName(secure);
  const attrs = [
    `${name}=`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    "Max-Age=0",
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

export function isSessionExpired(
  session: { lastSeenAt: Date; expiresAt: Date },
  nowMs: number,
): boolean {
  if (nowMs >= session.expiresAt.getTime()) return true;
  if (nowMs - session.lastSeenAt.getTime() > SESSION_IDLE_MS) return true;
  return false;
}
