import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Minimal RFC 6238 TOTP implementation (SHA-1, 6 digits, 30s step) for the
 * optional two-factor login. Works with Google Authenticator / Aegis / 1Password
 * via the otpauth:// URI returned by POST /api/v1/auth/2fa/setup.
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;
const CODE_DIGITS = 6;
const VERIFY_WINDOW_STEPS = 1; // accept the previous/next 30s code for clock drift

export function generateTotpSecret(): string {
  // 20 random bytes -> 32 base32 chars (160-bit secret, standard for TOTP).
  const buf = randomBytes(20);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function base32Decode(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function hotp(secretBuf: Buffer, counter: number): string {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', secretBuf).update(buf).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);
  return String(binary % 10 ** CODE_DIGITS).padStart(CODE_DIGITS, '0');
}

function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** Verify a 6-digit code against the secret, allowing +/-1 step of clock drift. */
export function verifyTotp(secret: string, code: string, nowMs: number = Date.now()): boolean {
  const normalized = code.replace(/\D/g, '');
  if (normalized.length !== CODE_DIGITS) return false;
  const counter = Math.floor(nowMs / 1000 / STEP_SECONDS);
  const secretBuf = base32Decode(secret);
  if (secretBuf.length === 0) return false;
  for (let drift = -VERIFY_WINDOW_STEPS; drift <= VERIFY_WINDOW_STEPS; drift++) {
    const expected = hotp(secretBuf, counter + drift);
    if (constantTimeEqual(normalized, expected)) return true;
  }
  return false;
}

export function otpauthUri(name: string, secret: string): string {
  const label = encodeURIComponent(`${'Nintendo Chess'}:${name}`);
  const params = new URLSearchParams({
    secret,
    issuer: 'Nintendo Chess',
    algorithm: 'SHA1',
    digits: String(CODE_DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/** The code the authenticator app would show right now (used by tests). */
export function currentTotpCode(secret: string, nowMs: number = Date.now()): string {
  const counter = Math.floor(nowMs / 1000 / STEP_SECONDS);
  return hotp(base32Decode(secret), counter);
}
