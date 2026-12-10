import { randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 64;

/** Hash a password with scrypt. Format: scrypt$N$r$p$saltB64$hashB64 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password.normalize("NFKC"), salt, KEYLEN, {
    N,
    r: R,
    p: P,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, saltB64, hashB64] = stored.split("$");
  if (algo !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(password.normalize("NFKC"), Buffer.from(saltB64, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: 64 * 1024 * 1024,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const OBVIOUS = new Set([
  "123456", "1234567", "12345678", "123456789", "1234567890", "654321", "123123", "112233", "121212",
  "password", "qwerty", "abc123", "abcdef", "iloveyou", "india123", "000000",
]);

/**
 * Password rule (kept easy on purpose, D-015): at least 6 characters, and not an obvious one
 * (a known common password, one repeated character, or the user's own mobile number).
 */
export function isStrongEnough(password: string, opts: { phone?: string | null } = {}): boolean {
  const p = password.normalize("NFKC");
  if (p.length < 6) return false;
  if (/^(.)\1+$/.test(p)) return false;
  if (OBVIOUS.has(p.toLowerCase())) return false;
  if (opts.phone && p.replace(/\D/g, "").includes(opts.phone)) return false;
  return true;
}

/** Random secret for accounts that have no password yet (nobody knows it). */
export function randomSecret(): string {
  return randomBytes(24).toString("base64url");
}

/** 6-digit one-time setup code, e.g. "482913" (shown as "482 913"). */
export function generateSetupCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export const formatSetupCode = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`;
