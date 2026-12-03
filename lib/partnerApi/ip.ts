import { isIP } from 'net';

/**
 * Which request header holds the real client IP. This is security-sensitive: the IP allowlist is
 * only as trustworthy as this header, and the right answer depends on the host / proxy in front.
 * Set CLIENT_IP_HEADER when moving hosts:
 *
 *   x-forwarded-for       (default) FIRST entry. Correct on Vercel, which overwrites the header
 *                         with the real client address. Elsewhere it's usually client-controlled.
 *   x-forwarded-for-last  LAST entry. For a single proxy that appends to the header (nginx,
 *                         AWS ALB, Render, Railway): the last entry is what that proxy saw.
 *   x-real-ip             Set by nginx (`proxy_set_header X-Real-IP $remote_addr`).
 *   cf-connecting-ip      Cloudflare.
 *   fly-client-ip         Fly.io.
 *
 * Only the configured header is read, with no fallback to another one: a fallback would let a
 * client supply the IP itself whenever the trusted header is missing.
 */
const CLIENT_IP_HEADERS = ['x-forwarded-for', 'x-forwarded-for-last', 'x-real-ip', 'cf-connecting-ip', 'fly-client-ip'] as const;
type ClientIpHeader = (typeof CLIENT_IP_HEADERS)[number];

/** The configured header, or null if CLIENT_IP_HEADER has an unknown value (fails closed). */
function configuredHeader(): ClientIpHeader | null {
  const v = (process.env.CLIENT_IP_HEADER || 'x-forwarded-for').trim().toLowerCase();
  if ((CLIENT_IP_HEADERS as readonly string[]).includes(v)) return v as ClientIpHeader;
  console.error(`[partnerApi] Unknown CLIENT_IP_HEADER "${v}"; partners with an IP allowlist will be refused.`);
  return null;
}

/** Client IP from the trusted header; null if unknown, which an IP allowlist treats as "not allowed". */
export function clientIp(headers: Headers, mode: ClientIpHeader | null = configuredHeader()): string | null {
  let ip = '';
  if (mode === 'x-forwarded-for' || mode === 'x-forwarded-for-last') {
    const parts = (headers.get('x-forwarded-for') || '').split(',').map(s => s.trim()).filter(Boolean);
    ip = (mode === 'x-forwarded-for' ? parts[0] : parts[parts.length - 1]) || '';
  } else if (mode) {
    ip = headers.get(mode)?.trim() || '';
  }
  return isIP(ip) ? ip : null;
}

/** Parses the sheet cell: comma/newline separated IPs or CIDR ranges. Blank means "any IP". */
export function parseAllowlist(cell: string): string[] {
  return cell
    .split(/[\s,]+/)
    .map(s => s.trim())
    .filter(Boolean);
}

/** A rule is valid when it's an IP, or an IP followed by /prefix in range for its family. */
export function isValidRule(rule: string): boolean {
  const [addr, bits, extra] = rule.split('/');
  const family = isIP(addr);
  if (!family || extra !== undefined) return false;
  if (bits === undefined) return true;
  const n = Number(bits);
  return Number.isInteger(n) && n >= 0 && n <= (family === 4 ? 32 : 128);
}

// tsconfig targets ES2017, which has no `0n` literals; BigInt() calls are equivalent
const ZERO = BigInt(0);
const B8 = BigInt(8);
const B16 = BigInt(16);

function toBigInt(ip: string): { family: 4 | 6; value: bigint } | null {
  const family = isIP(ip);
  if (family === 4) {
    const value = ip.split('.').reduce((acc, part) => (acc << B8) + BigInt(Number(part)), ZERO);
    return { family: 4, value };
  }
  if (family === 6) {
    // IPv4-mapped IPv6 (::ffff:1.2.3.4) is matched as IPv4
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (mapped) return toBigInt(mapped[1]);
    const [head, tail = ''] = ip.split('::');
    const h = head ? head.split(':') : [];
    const t = tail ? tail.split(':') : [];
    const groups = ip.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
    const value = groups.reduce((acc, g) => (acc << B16) + BigInt(parseInt(g || '0', 16)), ZERO);
    return { family: 6, value };
  }
  return null;
}

function matches(ip: string, rule: string): boolean {
  const [addr, bitsRaw] = rule.split('/');
  const a = toBigInt(ip);
  const b = toBigInt(addr);
  if (!a || !b || a.family !== b.family) return false;
  const width = a.family === 4 ? 32 : 128;
  const bits = bitsRaw === undefined ? width : Number(bitsRaw);
  const shift = BigInt(width - bits);
  return a.value >> shift === b.value >> shift;
}

/** True when the allowlist is empty (no restriction) or the IP matches one of its rules. */
export function ipAllowed(ip: string | null, allowlist: string[]): boolean {
  if (allowlist.length === 0) return true;
  if (!ip) return false;
  return allowlist.some(rule => isValidRule(rule) && matches(ip, rule));
}
