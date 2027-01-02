import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { inspect } from 'node:util';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as verify } from '@/app/api/admin/login/verify/route';
import { GET as getAssign, POST as postAssign } from '@/app/api/camp/camps/assign/route';
import { GET as getCamps, POST as postCamps } from '@/app/api/camp/camps/route';
import { POST as postFollowUps } from '@/app/api/camp/follow-ups/route';
import { GET as getMe } from '@/app/api/camp/me/route';
import { GET as getPeople, POST as postPeople } from '@/app/api/camp/people/route';
import { POST as postSearch } from '@/app/api/camp/people/search/route';
import { POST as postDownload } from '@/app/api/camp/reports/download/route';
import { POST as postReport } from '@/app/api/camp/reports/route';
import { GET as getQuestions } from '@/app/api/camp/screening/route';
import { GET, POST } from '@/app/api/camp/staff/route';
import { POST as checkUser } from '@/app/api/check-user/route';
import type { Role } from '@/lib/staffAuth';
import type { StaffRow } from '@/lib/staffManage';
import { invalidateScreeningConfigCache } from '@/lib/screeningConfig';
import { fakeSheet } from './helpers/fakeSheets';
import { fakeSupabase } from './helpers/fakeSupabase';
import { seedRegistrations } from './helpers/fixtures';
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
  seedRegistrations();
});

describe('every camp route', () => {
  it('is found', () => expect(campRoutes.length).toBeGreaterThanOrEqual(3));

  it.each(campRoutes)('%s refuses visitors who are not signed in', async file => {
    for (const [method, handler] of await handlers(file)) {
      expect((await call(handler, file, method)).status, `${method} ${file}`).toBe(401);
    }
  });

  it.each(['camps/assign/route.ts', 'staff/route.ts', 'staff/[id]/route.ts', 'staff/[id]/resend/route.ts'])('%s refuses a camp creator', async file => {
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
    await signInAs('manager');
    const res = await POST(request('/api/camp/staff', { body: { ...NEW, role: 'super_admin' } }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('You can only add and manage camp creators.');
  });

  it('says so when the change cannot be recorded', async () => {
    await signInAs('super_admin');
    fakeSupabase.auditFails = true;
    const res = await POST(request('/api/camp/staff', { body: NEW }));
    expect(res.status).toBe(503);
    expect(fakeSupabase.invited).toEqual([]);
  });
});

const CAMP = {
  id: '00000000-0000-4000-8000-000000000001', date: '2027-01-02', country: 'India', state: 'Gujarat',
  district: 'Mehsana', taluka: 'Visnagar', phc: 'Jagudan', village: '', campType: 'all', organiser: '', supporter: '',
};
const saveCamp = (as = 'u1') => postCamps(request('/api/camp/camps', { body: { as, camps: [CAMP] } }));
const listCampsAs = (as = 'u1') => getCamps(request(`/api/camp/camps?as=${as}`));

describe('the camp API', () => {
  it('says who is signed in and how long ago', async () => {
    await signInAs('manager');
    const res = await getMe();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const me = await res.json();
    expect(me).toMatchObject({ id: 'u1', email: 'a@x.in', role: 'manager', district: 'Mehsana' });
    expect(me.signedInMsAgo).toBeGreaterThanOrEqual(0);
    expect(me.signedInMsAgo).toBeLessThan(5000);
  });

  it('a camp creator saves a camp and gets it back', async () => {
    await signInAs('camp_creator');
    const saved = await saveCamp();
    expect(saved.status).toBe(200);
    expect((await saved.json()).results).toMatchObject([{ id: CAMP.id, ok: true }]);
    const listed = await listCampsAs();
    expect(listed.headers.get('cache-control')).toBe('no-store');
    expect((await listed.json()).camps).toMatchObject([{ phc: 'Jagudan', createdBy: 'u1' }]);
  });

  it('a manager assigns a camp creator to a camp', async () => {
    await signInAs('manager');
    await saveCamp();
    fakeSupabase.profiles.push({ id: 'u2', email: 'b@x.in', full_name: 'B', role: 'camp_creator', district: null, disabled_at: null });
    const url = `/api/camp/camps/assign`;
    const offered = await getAssign(request(`${url}?as=u1&camp=${CAMP.id}`));
    expect(offered.headers.get('cache-control')).toBe('no-store');
    expect(await offered.json()).toEqual({ creators: [{ id: 'u2', name: 'B', email: 'b@x.in' }], assigned: [] });
    const saved = await postAssign(request(url, { body: { as: 'u1', campId: CAMP.id, creators: ['u2'], was: [] } }));
    expect(await saved.json()).toEqual({ assigned: ['u2'] });
    // A screen opened before that change would put back, or drop, what it never showed
    for (const was of [[], undefined]) {
      expect((await postAssign(request(url, { body: { as: 'u1', campId: CAMP.id, creators: [], was } }))).status).toBe(409);
    }
    expect((await postAssign(request(url, { body: { as: 'u1', campId: CAMP.id, creators: [], was: ['u2'] } }))).status).toBe(200);
    expect((await postAssign(request(url, { body: { as: 'u9', campId: CAMP.id, creators: [] } }))).status).toBe(409);
    expect((await getAssign(request(`${url}?as=u9&camp=${CAMP.id}`))).status).toBe(409);
  });

  it('refuses a device that thinks someone else is signed in', async () => {
    await signInAs('camp_creator');
    for (const res of [await saveCamp('u9'), await listCampsAs('u9'), await listCampsAs('')]) {
      expect(res.status).toBe(409);
    }
    expect(fakeSheet.rows('camps')).toEqual([]);
  });

  it('answers 429 when Google Sheets is at its limit', async () => {
    await signInAs('camp_creator');
    const get = vi.spyOn(fakeSheet.client.spreadsheets.values, 'get').mockRejectedValue({ code: 429 });
    const res = await saveCamp();
    get.mockRestore();
    expect(res.status).toBe(429);
  });

  it('answers 500 without detail when Sheets is down', async () => {
    await signInAs('camp_creator');
    fakeSheet.down = true;
    const res = await listCampsAs();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('Something went wrong. Please try again.');
  });
});

const PERSON = {
  id: '00000000-0000-4000-8000-000000000101', campId: CAMP.id, screeningDate: '2027-01-02', name: 'Test Person',
  age: 40, sex: 'female', mobile: '9000000001', editedMsAgo: 0, consentMsAgo: 0, deviceScore: 0,
  answers: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [i + 1, i === 3])),
};
const savePerson = (as = 'u1') => postPeople(request('/api/camp/people', { body: { as, people: [PERSON] } }));
const peopleAs = (query = 'as=u1') => getPeople(request(`/api/camp/people?${query}`));

describe('the camp people API', () => {
  it('lets the person sign in to the reader site with their number, and see the result', async () => {
    await signInAs('camp_creator');
    await saveCamp();
    await savePerson();
    const res = await checkUser(request('/api/check-user', { body: { mobile: PERSON.mobile } }));
    expect(await res.json()).toMatchObject({ exists: true, user: { name: 'Test Person' }, screening: { score: 4, band: 'doctor' } });
  });

  it('saves a person and answers with the list, without their answers', async () => {
    await signInAs('camp_creator');
    await saveCamp();
    const res = await savePerson();
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body.results).toMatchObject([{ id: PERSON.id, ok: true }]);
    expect(body.people).toMatchObject([{ id: PERSON.id, score: 4 }]);
    expect(body.people[0]).not.toHaveProperty('answers');
    expect((await (await peopleAs()).json()).people).toHaveLength(1);
  });

  it('gives one person with their answers', async () => {
    await signInAs('camp_creator');
    await saveCamp();
    await savePerson();
    const { person } = await (await peopleAs(`as=u1&id=${PERSON.id}`)).json();
    expect(person.answers[4]).toBe(true);
    expect((await peopleAs('as=u1&id=none')).status).toBe(404);
  });

  it('refuses a device that thinks someone else is signed in', async () => {
    await signInAs('camp_creator');
    for (const res of [await savePerson('u9'), await peopleAs('as=u9'), await peopleAs('')]) expect(res.status).toBe(409);
    expect(fakeSheet.rows('camp_people')).toEqual([]);
  });

  it('reads each tab once for a post', async () => {
    await signInAs('camp_creator');
    await saveCamp();
    await savePerson();
    const get = vi.spyOn(fakeSheet.client.spreadsheets.values, 'get');
    await savePerson();
    const ranges = get.mock.calls.map(c => c[0].range).filter(r => r.startsWith('camp'));
    get.mockRestore();
    expect(ranges.sort()).toEqual(['camp_people!A:AZ', 'camps!A:Z']);
  });

  it('answers a camp post with the camps, from one read', async () => {
    await signInAs('camp_creator');
    await saveCamp();
    const get = vi.spyOn(fakeSheet.client.spreadsheets.values, 'get');
    const body = await (await saveCamp()).json();
    expect(get).toHaveBeenCalledTimes(1);
    get.mockRestore();
    expect(body.camps).toMatchObject([{ id: CAMP.id }]);
  });

  it('gives the questions in use, with their weights only', async () => {
    await signInAs('camp_creator');
    fakeSheet.seed('screening_questions', [
      ['id', 'weight', 'text_en', 'active', 'point_id'],
      [1, 1, 'One', '', 'p1'],
      [2, 4, 'Two', 'FALSE', ''],
    ]);
    invalidateScreeningConfigCache();
    const res = await getQuestions();
    invalidateScreeningConfigCache();
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ questions: [{ id: 1, weight: 1, text: { en: 'One', gu: 'One', hi: 'One' } }] });
  });
});

describe('the server log', () => {
  // A Google error carries the request it was for, and its message can quote a value from it
  it('gets no names, numbers or answers when saving a person fails', async () => {
    await signInAs('camp_creator');
    await saveCamp();
    const failure = Object.assign(new Error('Invalid value at data.values: "Test Person"'), {
      code: 400,
      config: { body: JSON.stringify(PERSON) },
      response: { data: { values: ['Test Person', '9000000001', '4:Y'] } },
    });
    const append = vi.spyOn(fakeSheet.client.spreadsheets.values, 'append').mockRejectedValue(failure);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await savePerson();
    append.mockRestore();
    const logged = inspect(log.mock.calls, { depth: Infinity });
    log.mockRestore();
    expect(res.status).toBe(500);
    expect(logged).toContain('people POST');
    expect(logged).toContain('400');
    for (const secret of ['Test Person', '9000000001', '4:Y']) expect(logged).not.toContain(secret);
  });
});

const FOLLOW_UP = { id: PERSON.id, campId: PERSON.campId, changes: { via: { value: 'abnormal', msAgo: 0 }, remarks: { value: 'Private remark', msAgo: 0 } } };
const saveFollowUp = (as = 'u1') => postFollowUps(request('/api/camp/follow-ups', { body: { as, followUps: [FOLLOW_UP] } }));

describe('the camp follow-up API', () => {
  it('saves and answers with the list', async () => {
    await signInAs('camp_creator');
    await saveCamp();
    await savePerson();
    const res = await saveFollowUp();
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body.results).toMatchObject([{ id: PERSON.id, ok: true }]);
    expect(body.people).toMatchObject([{ id: PERSON.id, followUp: { via: 'abnormal' } }]);
  });

  it('refuses a device that thinks someone else is signed in', async () => {
    await signInAs('camp_creator');
    expect((await saveFollowUp('u9')).status).toBe(409);
  });

  it('gets no details in the server log when saving a follow-up fails', async () => {
    await signInAs('camp_creator');
    await saveCamp();
    await savePerson();
    const failure = Object.assign(new Error('Invalid value: "Private remark"'), {
      code: 400, config: { body: 'abnormal Private remark' },
    });
    const write = vi.spyOn(fakeSheet.client.spreadsheets.values, 'batchUpdate').mockRejectedValue(failure);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await saveFollowUp();
    write.mockRestore();
    const logged = inspect(log.mock.calls, { depth: Infinity });
    log.mockRestore();
    expect(res.status).toBe(500);
    expect(logged).toContain('follow-ups POST');
    for (const secret of ['Private remark', 'abnormal']) expect(logged).not.toContain(secret);
  });
});

// Built-in questions in place of the live ones would ask, and score, the wrong thing
describe('when the screening tabs cannot be read', () => {
  const failScreening = () => {
    const real = fakeSheet.client.spreadsheets.values.get;
    return vi.spyOn(fakeSheet.client.spreadsheets.values, 'get').mockImplementation(async args => {
      if (args.range.startsWith('screening_')) throw Object.assign(new Error('quota'), { code: 429 });
      return real(args);
    });
  };

  it('gives a device no questions, so it keeps the copy it has', async () => {
    await signInAs('camp_creator');
    invalidateScreeningConfigCache();
    const get = failScreening();
    const res = await getQuestions();
    get.mockRestore();
    expect(res.status).toBe(429);
    expect(await res.json()).not.toHaveProperty('questions');
  });

  it('saves no person, so they stay waiting on the device', async () => {
    await signInAs('camp_creator');
    await saveCamp();
    invalidateScreeningConfigCache();
    const get = failScreening();
    const res = await savePerson();
    get.mockRestore();
    expect(res.status).toBe(429);
    expect(fakeSheet.rows('camp_people')).toEqual([]);
  });
});

describe('the camp search and report API', () => {
  const send = (handler: typeof postSearch, path: string, body: object) =>
    handler(request(`/api/camp/${path}`, { body }));
  const ALL = [
    [postSearch, 'people/search', { q: 'Test' }],
    [postReport, 'reports', { scope: { campId: CAMP.id } }],
    [postDownload, 'reports/download', { scope: { campId: CAMP.id }, kind: 'names' }],
  ] as const;

  beforeEach(async () => {
    await signInAs('camp_creator');
    await saveCamp();
    await savePerson();
  });

  it('answers a search, a report and a download, none of them cached', async () => {
    const replies = [];
    for (const [handler, path, body] of ALL) {
      const res = await send(handler, path, { as: 'u1', ...body });
      expect(res.status, path).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      replies.push(await res.json());
    }
    expect(replies[0].people).toMatchObject([{ id: PERSON.id }]);
    expect(replies[1]).toMatchObject({ camps: [{ id: CAMP.id }], people: [{ id: PERSON.id }], bands: { screen: 1, doctor: 4 } });
    expect(replies[2]).toEqual({ ok: true });
  });

  it('lists one camp’s people', async () => {
    expect((await (await peopleAs(`as=u1&camp=${CAMP.id}`)).json()).people).toMatchObject([{ id: PERSON.id }]);
    expect((await peopleAs('as=u1&camp=00000000-0000-4000-8000-000000000999')).status).toBe(404);
  });

  it('refuses a device that thinks someone else is signed in', async () => {
    for (const [handler, path, body] of ALL) {
      expect((await send(handler, path, { as: 'u2', ...body })).status, path).toBe(409);
    }
    expect((await peopleAs(`as=u2&camp=${CAMP.id}`)).status).toBe(409);
  });

  it('keeps the search text out of the server log and the audit log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const before = fakeSupabase.audit.length;
    await send(postSearch, 'people/search', { as: 'u1', q: '9000000001' });
    expect(fakeSupabase.audit).toHaveLength(before);
    fakeSheet.down = true;
    const res = await send(postSearch, 'people/search', { as: 'u1', q: '9000000001' });
    expect(res.status).toBe(500);
    expect(inspect(log.mock.calls, { depth: 9 })).not.toContain('9000000001');
    log.mockRestore();
  });
});
