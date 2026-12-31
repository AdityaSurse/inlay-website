export interface AuthUser {
  id: string;
  name: string;
  email: string;
  roleTitle: string;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

export type AuthApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string; message: string };

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
): Promise<AuthApiResult<T>> {
  try {
    const response = await fetch(path, {
      credentials: "same-origin",
      ...init,
      headers: {
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });

    let body: Record<string, unknown> | null = null;
    try {
      body = (await response.json()) as Record<string, unknown>;
    } catch {
      body = null;
    }

    if (!response.ok || body?.ok === false) {
      return {
        ok: false,
        status: response.status,
        error:
          typeof body?.error === "string" ? body.error : `http_${response.status}`,
        message:
          typeof body?.message === "string"
            ? body.message
            : "Something went wrong. Please try again.",
      };
    }

    return { ok: true, data: body as T };
  } catch {
    return {
      ok: false,
      status: 0,
      error: "network_error",
      message: "Could not reach the server. Please check your connection.",
    };
  }
}

export function fetchMe(): Promise<AuthApiResult<{ ok: true; user: AuthUser }>> {
  return requestJson("/api/admin/me", { method: "GET" });
}

export function loginRequest(
  email: string,
  password: string,
): Promise<AuthApiResult<{ ok: true; user: AuthUser }>> {
  return requestJson("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function logoutRequest(): Promise<AuthApiResult<{ ok: true }>> {
  return requestJson("/api/admin/logout", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function changePasswordRequest(
  currentPassword: string,
  newPassword: string,
): Promise<AuthApiResult<{ ok: true; user: AuthUser }>> {
  return requestJson("/api/admin/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}
