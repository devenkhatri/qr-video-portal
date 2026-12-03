import { createHash, randomBytes, timingSafeEqual } from 'crypto';

/**
 * Partner API tokens look like `qrp_live_<43 base64url chars>` (32 random bytes).
 *
 * Only a SHA-256 hash is stored. A slow hash (bcrypt/argon2) protects low-entropy passwords
 * against guessing; a 256-bit random token can't be guessed, so a fast hash is enough and keeps
 * every API call cheap.
 */
const PREFIX = 'qrp_live_';
const TOKEN_RE = /^qrp_live_[A-Za-z0-9_-]{43}$/;

export function generateToken(): { token: string; hash: string; prefix: string } {
  const token = PREFIX + randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token), prefix: displayPrefix(token) };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** What admins see in the token list: enough to tell tokens apart, useless to an attacker. */
export function displayPrefix(token: string): string {
  return token.slice(0, PREFIX.length + 6);
}

/** Extracts the token from `Authorization: Bearer <token>`; null if missing or malformed. */
export function parseBearer(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match || !TOKEN_RE.test(match[1])) return null;
  return match[1];
}

/** Constant-time comparison of two hex hashes of equal length. */
export function hashesEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && ba.length > 0 && timingSafeEqual(ba, bb);
}
