import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as changes } from '@/app/api/v1/changes/route';
import { GET as chapter } from '@/app/api/v1/chapters/[id]/route';
import { GET as chapters } from '@/app/api/v1/chapters/route';
import { GET as languages } from '@/app/api/v1/languages/route';
import { GET as point } from '@/app/api/v1/points/[id]/route';
import { hitRateLimit } from '@/lib/apiLog';
import { clientIp, ipAllowed, isValidRule } from '@/lib/partnerApi/ip';
import { cleanPartnerInput, createPartner, createToken, invalidatePartnerCache, revokeToken, rotateToken, updatePartner } from '@/lib/partnerApi/partners';
import { generateToken, hashesEqual, hashToken, parseBearer } from '@/lib/partnerApi/tokens';
import { fakeSheet } from './helpers/fakeSheets';
import { seedGuide } from './helpers/fixtures';
import { request } from './helpers/http';

vi.mock('@/lib/apiLog', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/apiLog')>()),
  hitRateLimit: vi.fn(async () => null),
  logApiCall: vi.fn(async () => {}),
  logAdminAudit: vi.fn(async () => {}),
}));

describe('tokens', () => {
  it('are stored as a hash and read from the Bearer header', () => {
    const { token, hash } = generateToken();
    expect(hash).toBe(hashToken(token));
    expect(hash).not.toContain(token);
    expect(parseBearer(`Bearer ${token}`)).toBe(token);
    expect(parseBearer(token)).toBeNull();
    expect(parseBearer('Bearer short')).toBeNull();
    expect(hashesEqual(hash, hash)).toBe(true);
    expect(hashesEqual('', '')).toBe(false);
  });
});

describe('IP allowlist', () => {
  it('matches single addresses and ranges', () => {
    expect(ipAllowed('10.1.2.3', ['10.1.0.0/16'])).toBe(true);
    expect(ipAllowed('10.2.0.1', ['10.1.0.0/16'])).toBe(false);
    expect(ipAllowed('::ffff:10.1.2.3', ['10.1.2.3'])).toBe(true);
    expect(ipAllowed('2001:db8::1', ['2001:db8::/32'])).toBe(true);
  });

  it('allows any address when empty, and refuses an unknown address when not', () => {
    expect(ipAllowed(null, [])).toBe(true);
    expect(ipAllowed(null, ['10.0.0.1'])).toBe(false);
  });

  it('rejects malformed rules', () => {
    expect(['10.0.0.1/33', 'abc', '10.0.0.1/8/8'].map(isValidRule)).toEqual([false, false, false]);
  });

  it('reads only the configured header', () => {
    const headers = new Headers({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2', 'x-real-ip': '3.3.3.3' });
    expect(clientIp(headers, 'x-forwarded-for')).toBe('1.1.1.1');
    expect(clientIp(headers, 'x-forwarded-for-last')).toBe('2.2.2.2');
    expect(clientIp(headers, 'cf-connecting-ip')).toBeNull();
  });
});

describe('/api/v1', () => {
  const base = {
    name: 'City Hospital',
    allowedLangs: ['en', 'hi'],
    ratePerMin: 5,
    ratePerDay: 100,
  };
  let token: string;
  let tokenId: string;

  beforeEach(async () => {
    seedGuide();
    invalidatePartnerCache();
    vi.mocked(hitRateLimit).mockResolvedValue(null);
    await createPartner(cleanPartnerInput(base));
    const created = await createToken('city-hospital', 'main', null);
    token = created.token;
    tokenId = created.record.id;
  });

  type Handler = typeof chapters;
  const call = (handler: Handler, path: string, opts: { token?: string | null; ip?: string; params?: Record<string, string> } = {}) => {
    const bearer = opts.token === undefined ? token : opts.token;
    const headers: Record<string, string> = {};
    if (bearer) headers.authorization = `Bearer ${bearer}`;
    if (opts.ip) headers['x-forwarded-for'] = opts.ip;
    return handler(request(`/api/v1${path}`, { headers }), { params: opts.params });
  };
  const errorCode = async (res: Response) => (await res.json()).error.code;

  it('never stores the plaintext token', () => {
    expect(JSON.stringify(fakeSheet.rows('api_tokens'))).not.toContain(token);
  });

  it('refuses missing, unknown and revoked tokens', async () => {
    for (const bad of [null, generateToken().token]) {
      const res = await call(chapters, '/chapters?lang=en', { token: bad });
      expect([res.status, await errorCode(res)]).toEqual([401, 'unauthorized']);
    }
    await revokeToken(tokenId);
    expect((await call(chapters, '/chapters?lang=en')).status).toBe(401);
  });

  it('keeps the old token working during rotation, then expires it', async () => {
    const { token: fresh } = await rotateToken(tokenId, 1);
    expect((await call(chapters, '/chapters?lang=en')).status).toBe(200);
    expect((await call(chapters, '/chapters?lang=en', { token: fresh })).status).toBe(200);

    vi.useFakeTimers({ now: Date.now() + 2 * 86_400_000, toFake: ['Date'] });
    expect(await errorCode(await call(chapters, '/chapters?lang=en'))).toBe('token_expired');
    vi.useRealTimers();
  });

  it('refuses a suspended partner and a disallowed IP', async () => {
    await updatePartner('city-hospital', cleanPartnerInput({ ...base, status: 'suspended' }));
    expect(await errorCode(await call(chapters, '/chapters?lang=en'))).toBe('partner_suspended');

    await updatePartner('city-hospital', cleanPartnerInput({ ...base, ipAllowlist: '10.0.0.0/8' }));
    expect(await errorCode(await call(chapters, '/chapters?lang=en', { ip: '8.8.8.8' }))).toBe('ip_not_allowed');
    expect((await call(chapters, '/chapters?lang=en', { ip: '10.1.1.1' })).status).toBe(200);
  });

  it('requires a language the partner is allowed to use', async () => {
    expect(await errorCode(await call(chapters, '/chapters'))).toBe('invalid_request');
    expect(await errorCode(await call(chapters, '/chapters?lang=gu'))).toBe('lang_not_allowed');
  });

  it('never leaks another language into a response', async () => {
    const list = await (await call(chapters, '/chapters?lang=hi')).json();
    expect(list.chapters.map((c: { id: string }) => c.id)).toEqual(['second']);
    expect((await call(chapter, '/chapters/first?lang=hi', { params: { id: 'first' } })).status).toBe(404);

    const res = await call(chapter, '/chapters/first?lang=en', { params: { id: 'first' } });
    const body = await res.text();
    expect(body).toContain('Heading 1');
    expect(body).not.toMatch(/[઀-૿]|abc123|dQw4w9WgXcQ|Hidden point/);
  });

  it('returns a point, and 404 for hidden ones', async () => {
    const res = await call(point, '/points/p2?lang=en', { params: { id: 'p2' } });
    expect((await res.json()).point).toMatchObject({ id: 'p2', heading: 'Heading 2', video: null, questions: [] });
    expect((await call(point, '/points/p3?lang=en', { params: { id: 'p3' } })).status).toBe(404);
  });

  it('lists only languages that are allowed and have content', async () => {
    const body = await (await call(languages, '/languages')).json();
    expect(body.languages.map((l: { code: string }) => l.code)).toEqual(['hi', 'en']);
  });

  it('reports hidden items as removed in the change feed', async () => {
    const body = await (await call(changes, '/changes')).json();
    const status = Object.fromEntries(body.points.map((p: { id: string; status: string }) => [p.id, p.status]));
    expect(status).toEqual({ p1: 'active', p2: 'active', p3: 'removed', s1: 'active' });
    expect((await (await call(changes, '/changes?since=2030-01-01T00:00:00Z')).json()).points).toEqual([]);
    expect((await call(changes, '/changes?since=yesterday')).status).toBe(400);
  });

  it('returns 429 over the rate limit', async () => {
    const reset = new Date(Date.now() + 30_000);
    vi.mocked(hitRateLimit).mockResolvedValue({ minCount: 6, minReset: reset, dayCount: 6, dayReset: reset });
    const res = await call(chapters, '/chapters?lang=en');
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBeTruthy();
    expect(res.headers.get('X-RateLimit-Remaining')).toBe('0');
  });

  // Current behaviour (see onRateStoreDown): partners are served, unlimited, if the counter is down
  it('still serves when the rate-limit store is unavailable', async () => {
    expect((await call(chapters, '/chapters?lang=en')).status).toBe(200);
  });

  it('answers 503 when the partner list cannot be read at all', async () => {
    invalidatePartnerCache();
    fakeSheet.down = true;
    expect((await call(chapters, '/chapters?lang=en')).status).toBe(503);
  });
});
