import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as sendCodeRoute } from '@/app/api/admin/login/code/route';
import { POST as passwordLogin } from '@/app/api/admin/login/route';
import { POST as verifyRoute } from '@/app/api/admin/login/verify/route';
import { isAdminRequest } from '@/lib/adminAuth';
import { fakeSupabase } from './helpers/fakeSupabase';
import { request } from './helpers/http';

const browser = vi.hoisted(() => ({ jar: new Map<string, string>(), configured: true }));
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (name: string) => (browser.jar.has(name) ? { name, value: browser.jar.get(name)! } : undefined),
    set: (a: string | { name: string; value: string }, b?: string) => {
      const [name, value] = typeof a === 'string' ? [a, b!] : [a.name, a.value];
      if (value) browser.jar.set(name, value);
      else browser.jar.delete(name);
    },
  }),
}));
vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return {
    getSupabase: () => (browser.configured ? fakeSupabase.client : null),
    createAuthClient: () => (browser.configured ? fakeSupabase.authClient() : null),
  };
});

const EMAIL = 'deven@example.com';
const CANT_SEND = "We couldn't send the code. Try again in a few minutes.";

const post = (route: (req: ReturnType<typeof request>) => Promise<Response>, body: unknown, ip = '203.0.113.5') =>
  route(request('/api/admin/login/x', { body, headers: { 'x-forwarded-for': ip } }));
const send = (email: unknown = EMAIL, ip?: string) => post(sendCodeRoute, { email }, ip);
const verify = (email: unknown = EMAIL, code: unknown = '123456', ip?: string) => post(verifyRoute, { email, code }, ip);
const reply = async (res: Response) => [res.status, await res.json()];

beforeEach(() => {
  browser.jar.clear();
  browser.configured = true;
  fakeSupabase.reset();
  fakeSupabase.accounts[EMAIL] = { id: 'u1', code: '123456' };
  fakeSupabase.profiles = [{ id: 'u1', role: 'super_admin', disabled_at: null }];
});

describe('asking for a code', () => {
  it('asks Supabase for one without ever creating an account', async () => {
    expect(await reply(await send(' Deven@Example.com '))).toEqual([200, { ok: true }]);
    expect(fakeSupabase.authCalls).toEqual([
      { method: 'signInWithOtp', args: { email: EMAIL, options: { shouldCreateUser: false } } },
    ]);
  });

  it.each(['otp_disabled', 'signup_disabled'])('answers an unknown email (%s) like a known one', async code => {
    fakeSupabase.sendError = { status: 422, code, message: 'Signups not allowed for otp' };
    expect(await reply(await send('stranger@example.com'))).toEqual([200, { ok: true }]);
  });

  it.each([['', 'empty'], ['not-an-email', 'no @'], [42, 'not text'], [`${'a'.repeat(260)}@x.in`, 'too long']])(
    'refuses %j (%s)',
    async email => {
      expect(await reply(await send(email))).toEqual([400, { error: 'Enter a valid email address.' }]);
      expect(fakeSupabase.authCalls).toEqual([]);
    }
  );

  it.each([
    ['the email cannot be sent', () => (fakeSupabase.sendError = { status: 500, code: 'unexpected_failure', message: 'smtp' })],
    ['Supabase is down', () => (fakeSupabase.down = true)],
    ['Supabase is not set up', () => (browser.configured = false)],
  ])('says it could not send when %s', async (_, breakIt) => {
    breakIt();
    expect(await reply(await send())).toEqual([503, { error: CANT_SEND }]);
  });

  it('answers like any other when Supabase says this account already has a code', async () => {
    // Supabase only says this about accounts that exist
    fakeSupabase.sendError = { status: 429, code: 'over_email_send_rate_limit', message: 'wait 60 seconds' };
    expect(await reply(await send())).toEqual([200, { ok: true }]);
  });

  it('stops at 3 a minute for one email from one address', async () => {
    for (let i = 0; i < 3; i++) expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(429);
    expect(fakeSupabase.authCalls).toHaveLength(3);
  });

  it('does not let one address use up the limit for someone else', async () => {
    for (let i = 0; i < 30; i++) await send(EMAIL, '198.51.100.1');
    expect((await send()).status).toBe(200);
  });

  it('cannot be aimed at someone by writing their address into the email', async () => {
    for (let i = 0; i < 10; i++) await send(`${EMAIL}:203.0.113.5`, `198.51.100.${i}`);
    expect((await send()).status).toBe(200);
  });

  it('stops at 10 a minute for one email across many addresses', async () => {
    for (let i = 0; i < 10; i++) expect((await send(EMAIL, `203.0.113.${i}`)).status).toBe(200);
    expect((await send(EMAIL, '203.0.113.99')).status).toBe(429);
  });

  it('stops at 10 a minute from one address, whatever the email', async () => {
    for (let i = 0; i < 10; i++) expect((await send(`p${i}@example.com`)).status).toBe(200);
    expect((await send('p10@example.com')).status).toBe(429);
  });

  // The fake counts one total for both windows, so these also pass the minute limits
  it.each([
    ['for one email from one address', `otp-from:${EMAIL} 203.0.113.5`, 20],
    ['for one email', `otp-to:${EMAIL}`, 60],
    ['from one address', 'otp-ip:203.0.113.5', 50],
  ])('has a daily limit %s', async (_, key, perDay) => {
    fakeSupabase.hits[key] = perDay;
    expect((await send()).status).toBe(429);
  });
});

describe('entering the code', () => {
  it('signs the admin in', async () => {
    expect(await reply(await verify(' Deven@Example.com ', '123 456'))).toEqual([200, { success: true }]);
    expect(fakeSupabase.authCalls[0]).toEqual({ method: 'verifyOtp', args: { email: EMAIL, token: '123456', type: 'email' } });
    expect(await isAdminRequest()).toBe(true);
    expect(fakeSupabase.audit).toMatchObject([
      { action: 'staff.sign_in', target_type: 'staff', target_id: 'u1', actor_id: 'u1', actor_email: EMAIL },
    ]);
  });

  it('replaces an earlier password sign-in', async () => {
    process.env.ADMIN_PASSWORD = 'test-password';
    await passwordLogin(request('/api/admin/login', { body: { password: 'test-password' } }));
    await verify();
    fakeSupabase.profiles = [{ id: 'u1', role: 'super_admin', disabled_at: '2026-12-31T00:00:00Z' }];
    expect(await isAdminRequest()).toBe(false);
  });

  it.each([
    ['a wrong code', () => {}, '000000', 401, 'That code is wrong or has expired.'],
    ['a code that is not digits', () => {}, 'abcdef', 400, 'Enter the code from the email.'],
    ['an account without admin access', () => (fakeSupabase.profiles = []), '123456', 403, "This account doesn't have admin access."],
    ['a disabled account', () => (fakeSupabase.profiles = [{ id: 'u1', role: 'super_admin', disabled_at: 'now' }]), '123456', 403, "This account doesn't have admin access."],
    ['Supabase down', () => (fakeSupabase.down = true), '123456', 503, "We couldn't sign you in. Try again in a few minutes."],
    ['Supabase not set up', () => (browser.configured = false), '123456', 503, "We couldn't sign you in. Try again in a few minutes."],
  ])('does not sign in with %s', async (_, arrange, code, status, error) => {
    arrange();
    expect(await reply(await verify(EMAIL, code))).toEqual([status, { error }]);
    fakeSupabase.down = false;
    browser.configured = true;
    expect(await isAdminRequest()).toBe(false);
    expect(fakeSupabase.audit).toEqual([]);
  });

  it('stops at 5 tries a minute for one email from one address', async () => {
    for (let i = 0; i < 5; i++) expect((await verify(EMAIL, '000000')).status).toBe(401);
    expect((await verify()).status).toBe(429);
    expect(await isAdminRequest()).toBe(false);
  });

  it('does not let one address lock someone else out', async () => {
    for (let i = 0; i < 40; i++) await verify(EMAIL, '000000', '198.51.100.1');
    expect((await verify()).status).toBe(200);
  });

  it('stops at 20 tries a minute for one email across many addresses', async () => {
    for (let i = 0; i < 20; i++) expect((await verify(EMAIL, '000000', `203.0.113.${i}`)).status).toBe(401);
    expect((await verify(EMAIL, '123456', '203.0.113.99')).status).toBe(429);
  });

  it('stops at 10 tries a minute from one address, whatever the email', async () => {
    for (let i = 0; i < 10; i++) expect((await verify(`p${i}@example.com`, '000000')).status).toBe(401);
    expect((await verify()).status).toBe(429);
  });

  it('uses a separate Supabase client for each sign-in', async () => {
    await verify();
    await verify();
    expect(fakeSupabase.authClients).toBe(2);
  });
});

describe('the auth client', () => {
  it('is new on every call, so a sign-in never changes the server client', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'sb_secret_test');
    const real = await vi.importActual<typeof import('@/lib/supabase')>('@/lib/supabase');
    expect(real.createAuthClient()).not.toBe(real.createAuthClient());
    expect(real.createAuthClient()).not.toBe(real.getSupabase());
    vi.unstubAllEnvs();
  });
});
