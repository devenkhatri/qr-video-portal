import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as verify } from '@/app/api/admin/login/verify/route';
import { GET, POST } from '@/app/api/camp/staff/route';
import type { Role } from '@/lib/staffAuth';
import type { StaffRow } from '@/lib/staffManage';
import { fakeSupabase } from './helpers/fakeSupabase';
import { request } from './helpers/http';

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (a: string | { name: string; value: string }, b?: string) => {
      const [name, value] = typeof a === 'string' ? [a, b!] : [a.name, a.value];
      if (value) jar.set(name, value);
      else jar.delete(name);
    },
  }),
}));
vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return { getSupabase: () => fakeSupabase.client, createAuthClient: () => fakeSupabase.authClient() };
});

type Handler = (req: Request, ctx: { params: Record<string, string> }) => Promise<Response>;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
const CAMP_DIR = join(process.cwd(), 'app/api/camp');
const campRoutes = (readdirSync(CAMP_DIR, { recursive: true }) as string[]).filter(f => f.endsWith('route.ts')).sort();

async function handlers(file: string) {
  const mod = (await import(/* @vite-ignore */ join(CAMP_DIR, file))) as Record<string, Handler>;
  return METHODS.filter(m => mod[m]).map(m => [m, mod[m]] as const);
}

const call = (handler: Handler, file: string, method: string) =>
  handler(request(`/${relative(process.cwd(), join(CAMP_DIR, file))}`, { method, body: method === 'GET' ? undefined : {} }), {
    params: { id: 'c2' },
  });

const NEW = { email: 'new@example.com', fullName: 'New Person', role: 'camp_creator', district: 'Mehsana' };

async function signInAs(role: Role) {
  fakeSupabase.profiles = [{ id: 'u1', email: 'a@x.in', full_name: 'A', role, district: 'Mehsana', disabled_at: null }];
  await verify(request('/api/admin/login/verify', { body: { email: 'a@x.in', code: '123456' } }));
}

beforeEach(() => {
  jar.clear();
  fakeSupabase.reset();
  fakeSupabase.accounts['a@x.in'] = { id: 'u1', code: '123456' };
});

describe('every camp route', () => {
  it('is found', () => expect(campRoutes.length).toBeGreaterThanOrEqual(3));

  it.each(campRoutes)('%s refuses visitors who are not signed in', async file => {
    for (const [method, handler] of await handlers(file)) {
      expect((await call(handler, file, method)).status, `${method} ${file}`).toBe(401);
    }
  });

  it.each(['staff/route.ts', 'staff/[id]/route.ts', 'staff/[id]/resend/route.ts'])('%s refuses a camp creator', async file => {
    await signInAs('camp_creator');
    for (const [method, handler] of await handlers(file)) {
      expect((await call(handler, file, method)).status, `${method} ${file}`).toBe(403);
    }
  });
});

describe('the staff API', () => {
  it('a super admin adds and lists staff', async () => {
    await signInAs('super_admin');
    const res = await POST(request('/api/camp/staff', { body: NEW }));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await (await GET()).json()).staff.map((s: StaffRow) => s.email)).toContain('new@example.com');
  });

  it('passes on the reason for a refusal', async () => {
    await signInAs('district_admin');
    const res = await POST(request('/api/camp/staff', { body: { ...NEW, role: 'super_admin' } }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('You can only add and manage camp creators in your own district.');
  });

  it('says so when the change cannot be recorded', async () => {
    await signInAs('super_admin');
    fakeSupabase.auditFails = true;
    const res = await POST(request('/api/camp/staff', { body: NEW }));
    expect(res.status).toBe(503);
    expect(fakeSupabase.invited).toEqual([]);
  });
});
