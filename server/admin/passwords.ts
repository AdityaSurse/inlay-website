import { randomBytes, scrypt as nodeScrypt, timingSafeEqual } from "node:crypto";

export const SCRYPT_N = 32768;
export const SCRYPT_R = 8;
export const SCRYPT_P = 3;
export const SCRYPT_KEYLEN = 64;
export const SCRYPT_SALT_BYTES = 16;
export const SCRYPT_MAXMEM = 128 * 1024 * 1024;

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 256;

const COMMON_PASSWORDS = new Set([
  "password1234",
  "password12345",
  "123456789012",
  "1234567890123",
  "qwertyuiop12",
  "qwerty123456",
  "letmein12345",
  "welcome12345",
  "admin1234567",
  "administrator",
  "changeme1234",
  "iloveyou1234",
  "abcdefghijkl",
  "111111111111",
  "000000000000",
  "passw0rd1234",
  "trustno12345",
  "football1234",
]);

function deriveKey(
  password: string,
  salt: Buffer,
  N: number,
  r: number,
  p: number,
  keylen: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nodeScrypt(
      password,
      salt,
      keylen,
      { N, r, p, maxmem: SCRYPT_MAXMEM },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      },
    );
  });
}

/**
 * Format: scrypt$N=32768$r=8$p=3$<saltHex>$<hashHex>
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SCRYPT_SALT_BYTES);
  const hash = await deriveKey(
    password,
    salt,
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    SCRYPT_KEYLEN,
  );
  return `scrypt$N=${SCRYPT_N}$r=${SCRYPT_R}$p=${SCRYPT_P}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

interface ParsedHash {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  expectedHash: Buffer;
}

function parseStoredHash(stored: string): ParsedHash | null {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;

  const nMatch = /^N=(\d+)$/.exec(parts[1] ?? "");
  const rMatch = /^r=(\d+)$/.exec(parts[2] ?? "");
  const pMatch = /^p=(\d+)$/.exec(parts[3] ?? "");
  if (!nMatch || !rMatch || !pMatch) return null;

  const N = Number(nMatch[1]);
  const r = Number(rMatch[1]);
  const p = Number(pMatch[1]);
  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    N < 1024 ||
    r < 1 ||
    p < 1
  ) {
    return null;
  }

  const saltHex = parts[4] ?? "";
  const hashHex = parts[5] ?? "";
  if (
    !/^[0-9a-f]+$/i.test(saltHex) ||
    saltHex.length % 2 !== 0 ||
    !/^[0-9a-f]+$/i.test(hashHex) ||
    hashHex.length % 2 !== 0
  ) {
    return null;
  }

  const salt = Buffer.from(saltHex, "hex");
  const expectedHash = Buffer.from(hashHex, "hex");
  if (salt.length < 16 || expectedHash.length < 32) return null;

  return { N, r, p, salt, expectedHash };
}

export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parsed = parseStoredHash(storedHash);
  if (!parsed) return false;

  const derived = await deriveKey(
    password,
    parsed.salt,
    parsed.N,
    parsed.r,
    parsed.p,
    parsed.expectedHash.length,
  );
  if (derived.length !== parsed.expectedHash.length) return false;
  return timingSafeEqual(derived, parsed.expectedHash);
}

// Valid dummy hash matching exact scrypt parameters so unknown emails do equal work.
const DUMMY_SALT_HEX = "0102030405060708090a0b0c0d0e0f10";
const DUMMY_HASH_HEX = "00".repeat(SCRYPT_KEYLEN);
export const DUMMY_PASSWORD_HASH = `scrypt$N=${SCRYPT_N}$r=${SCRYPT_R}$p=${SCRYPT_P}$${DUMMY_SALT_HEX}$${DUMMY_HASH_HEX}`;

export async function consumeDummyPasswordCheck(password: string): Promise<void> {
  await verifyPassword(password, DUMMY_PASSWORD_HASH);
}

export interface PasswordValidationContext {
  name: string;
  email: string;
}

export function validateNewPassword(
  password: string,
  ctx: PasswordValidationContext,
): { ok: true } | { ok: false; message: string } {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      message: `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`,
    };
  }

  const lower = password.toLowerCase();
  const compact = lower.replaceAll(/\s+/g, "");

  if (COMMON_PASSWORDS.has(compact) || COMMON_PASSWORDS.has(lower.trim())) {
    return {
      ok: false,
      message: "Choose a less common password.",
    };
  }

  if (lower.includes("inlay")) {
    return {
      ok: false,
      message: 'Password cannot contain "inlay".',
    };
  }

  const emailLower = ctx.email.trim().toLowerCase();
  const emailLocal = emailLower.split("@", 1)[0] ?? "";
  if (emailLower && lower.includes(emailLower)) {
    return {
      ok: false,
      message: "Password cannot contain your email address.",
    };
  }
  if (emailLocal.length >= 3 && lower.includes(emailLocal)) {
    return {
      ok: false,
      message: "Password cannot contain your email name.",
    };
  }

  const nameLower = ctx.name.trim().toLowerCase();
  if (nameLower && nameLower.length >= 3 && lower.includes(nameLower)) {
    return {
      ok: false,
      message: "Password cannot contain your name.",
    };
  }
  const nameTokens = nameLower
    .split(/\s+/)
    .filter((token) => token.length >= 3);
  for (const token of nameTokens) {
    if (lower.includes(token)) {
      return {
        ok: false,
        message: "Password cannot contain your name.",
      };
    }
  }

  return { ok: true };
}
