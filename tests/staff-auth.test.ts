import { sealData, unsealData } from 'iron-session';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as chapters } from '@/app/api/admin/chapters/route';
import { GET as content } from '@/app/api/admin/content/route';
import { GET as loginStatus } from '@/app/api/admin/login/route';
import { GET as quiz } from '@/app/api/admin/quiz/route';
import { GET as stats } from '@/app/api/admin/stats/route';
import { isAdminRequest } from '@/lib/adminAuth';
import { sessionOptions, type SessionData } from '@/lib/session';
import { getStaff } from '@/lib/staffAuth';
import { fakeSheet } from './helpers/fakeSheets';
import { fakeSupabase } from './helpers/fakeSupabase';
import { seedGuide, seedRegistrations } from './helpers/fixtures';
import { request } from './helpers/http';

const browser = vi.hoisted(() => ({ jar: new Map<string, string>(), readOnly: false, configured: true }));
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (name: string) => (browser.jar.has(name) ? { name, value: browser.jar.get(name)! } : undefined),
    set: (a: string | { name: string; value: string }, b?: string) => {
      // A server component can read cookies but not write them
      if (browser.readOnly) throw new Error('Cookies can only be modified in a Server Action or Route Handler.');
      const [name, value] = typeof a === 'string' ? [a, b!] : [a.name, a.value];
      if (value) browser.jar.set(name, value);
      else browser.jar.delete(name);
    },
  }),
}));
vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return { getSupabase: () => (browser.configured ? fakeSupabase.client : null) };
});

const COOKIE = sessionOptions.cookieName;
const password = () => sessionOptions.password as string;
const store = async (data: SessionData) => browser.jar.set(COOKIE, await sealData(data, { password: password() }));
const stored = async () => unsealData<SessionData>(browser.jar.get(COOKIE)!, { password: password() });

const signedIn = async (lastSeenAgoMs = 0) =>
  store({ staff: { id: 'u1', email: 'a@x.in', signedInAt: Date.now() - lastSeenAgoMs, lastSeenAt: Date.now() - lastSeenAgoMs } });
const profile = (fields: Record<string, unknown> = {}) =>
  (fakeSupabase.profiles = [{ id: 'u1', role: 'super_admin', disabled_at: null, ...fields }]);

beforeEach(() => {
  browser.jar.clear();
  browser.readOnly = false;
  browser.configured = true;
  fakeSupabase.reset();
  seedGuide();
  seedRegistrations();
  fakeSheet.seed('analytics', [['event_id', 'point_id', 'user_id', 'timestamp', 'language']]);
  profile();
});

describe('who counts as an admin', () => {
  it('an active super admin', async () => {
    await signedIn();
    expect(await getStaff()).toEqual({ id: 'u1', email: 'a@x.in', role: 'super_admin', district: null });
    expect(await isAdminRequest()).toBe(true);
  });

  it.each([
    ['a district admin', { role: 'district_admin' }],
    ['a camp creator', { role: 'camp_creator' }],
    ['a disabled super admin', { disabled_at: '2026-12-31T00:00:00Z' }],
    ['an account with no profile', { id: 'someone-else' }],
  ])('not %s', async (_, fields) => {
    profile(fields);
    await signedIn();
    expect(await isAdminRequest()).toBe(false);
  });

  it('not someone disabled during their session', async () => {
    await signedIn();
    expect(await isAdminRequest()).toBe(true);
    profile({ disabled_at: new Date().toISOString() });
    expect(await isAdminRequest()).toBe(false);
  });

  it('nobody with an account while Supabase is down or not set up', async () => {
    await signedIn();
    fakeSupabase.down = true;
    expect(await isAdminRequest()).toBe(false);
    fakeSupabase.down = false;
    browser.configured = false;
    expect(await isAdminRequest()).toBe(false);
  });

  it('not a cookie left over from the old shared password', async () => {
    await store({ isAdmin: true } as SessionData);
    expect(await isAdminRequest()).toBe(false);
  });
});

describe('who counts as staff', () => {
  it.each([
    ['district_admin', 'Mehsana'],
    ['camp_creator', 'Mehsana'],
  ] as const)('a %s is staff but not an admin', async (role, district) => {
    profile({ role, district });
    await signedIn();
    expect(await getStaff()).toEqual({ id: 'u1', email: 'a@x.in', role, district });
    expect(await isAdminRequest()).toBe(false);
    expect((await chapters()).status).toBe(401);
    expect(await (await loginStatus()).json()).toEqual({ isAdmin: false, isStaff: true });
  });

  it.each([
    ['disabled', { role: 'camp_creator', disabled_at: 'now' }],
    ['without a profile', { id: 'someone-else' }],
    ['with a role the app does not know', { role: 'reader' }],
  ])('an account %s is not staff', async (_, fields) => {
    profile(fields);
    await signedIn();
    expect(await getStaff()).toBeNull();
  });
});

describe('the idle clock', () => {
  const lastSeenAge = async () => Date.now() - (await stored()).staff!.lastSeenAt;

  it('restarts when the signed-in admin does something', async () => {
    await signedIn(61_000);
    await getStaff();
    expect(await lastSeenAge()).toBeLessThan(5_000);
  });

  it('does not restart for a status check', async () => {
    await signedIn(61_000);
    expect((await (await loginStatus()).json()).isAdmin).toBe(true);
    expect(await lastSeenAge()).toBeGreaterThanOrEqual(61_000);
  });

  it('leaves a server component working when the cookie cannot be written', async () => {
    await signedIn(61_000);
    browser.readOnly = true;
    expect(await getStaff()).not.toBeNull();
  });
});

describe('a staff sign-in opens every admin route', () => {
  it.each([
    ['chapters', () => chapters()],
    ['content', () => content()],
    ['quiz', () => quiz(request('/api/admin/quiz?pointId=p1'))],
    ['stats', () => stats()],
  ])('%s', async (_, call) => {
    await signedIn();
    expect((await call()).status).toBe(200);
  });
});
