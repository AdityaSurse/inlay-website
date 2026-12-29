import { z } from "zod";

export const MAX_BODY_BYTES = 20 * 1024;
export const NAME_MAX_LENGTH = 100;
export const EMAIL_MAX_LENGTH = 254;
export const MESSAGE_MAX_LENGTH = 5000;

const LINE_BREAK_PATTERN = /[\r\n]/;
const NUL_BYTE_PATTERN = /\0/;

export const contactPayloadSchema = z.object({
  name: z
    .string()
    .refine((value) => !LINE_BREAK_PATTERN.test(value), {
      message: "Line breaks are not allowed in name.",
    })
    .refine((value) => !NUL_BYTE_PATTERN.test(value), {
      message: "Invalid characters in name.",
    })
    .trim()
    .min(1)
    .max(NAME_MAX_LENGTH),
  email: z
    .string()
    .refine((value) => !LINE_BREAK_PATTERN.test(value), {
      message: "Line breaks are not allowed in email.",
    })
    .refine((value) => !NUL_BYTE_PATTERN.test(value), {
      message: "Invalid characters in email.",
    })
    .trim()
    .min(1)
    .max(EMAIL_MAX_LENGTH)
    .pipe(z.email()),
  message: z
    .string()
    .refine((value) => !NUL_BYTE_PATTERN.test(value), {
      message: "Invalid characters in message.",
    })
    .trim()
    .min(1)
    .max(MESSAGE_MAX_LENGTH),
});

export type ContactPayload = z.infer<typeof contactPayloadSchema>;

export function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  const mediaType = contentType.split(";", 1)[0]?.trim().toLowerCase();
  return mediaType === "application/json";
}

export function isAllowedOrigin(request: Request): boolean {
  const originHeader = request.headers.get("origin");
  if (originHeader === null) return true;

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

export type ReadBodyResult =
  | { ok: true; text: string }
  | { ok: false; reason: "too_large" | "invalid_encoding" | "empty" };

export async function readBodyWithLimit(
  request: Request,
  maxBytes: number = MAX_BODY_BYTES,
): Promise<ReadBodyResult> {
  if (!request.body) {
    return { ok: false, reason: "empty" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, reason: "too_large" };
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    return { ok: false, reason: "empty" };
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const text = decoder.decode(combined);
    if (text.trim().length === 0) {
      return { ok: false, reason: "empty" };
    }
    return { ok: true, text };
  } catch {
    return { ok: false, reason: "invalid_encoding" };
  }
}
