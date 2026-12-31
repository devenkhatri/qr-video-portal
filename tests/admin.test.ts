import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PATCH, POST, PUT } from '@/app/api/admin/content/route';
import { DELETE as logout, GET as loginStatus } from '@/app/api/admin/login/route';
import { POST as verify } from '@/app/api/admin/login/verify/route';
import { PUT as saveQuiz } from '@/app/api/admin/quiz/route';
import { getChapters } from '@/lib/guide';
import { cleanQuestions } from '@/lib/quizAdmin';
import { fakeSheet } from './helpers/fakeSheets';
import { fakeSupabase } from './helpers/fakeSupabase';
import { ASHA, seedGuide, seedRegistrations } from './helpers/fixtures';
import { request } from './helpers/http';

// The browser's cookie jar; iron-session itself is real, so sessions are really sealed and verified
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
const ADMIN_DIR = join(process.cwd(), 'app/api/admin');
const adminRoutes = (readdirSync(ADMIN_DIR, { recursive: true }) as string[])
  .filter(f => f.endsWith('route.ts') && !f.startsWith('login'))
  .sort();

async function handlers(file: string) {
  const mod = (await import(/* @vite-ignore */ join(ADMIN_DIR, file))) as Record<string, Handler>;
  return METHODS.filter(m => mod[m]).map(m => [m, mod[m]] as const);
}

const call = (handler: Handler, file: string, method: string) =>
  handler(
    // pointId is the one query parameter a GET requires (the quiz editor)
    request(`/${relative(process.cwd(), join(ADMIN_DIR, file))}?pointId=p1`, { method, body: method === 'GET' ? undefined : {} }),
    { params: { id: 'u-asha', tokenId: 'x' } }
  );

const signIn = () => verify(request('/api/admin/login/verify', { body: { email: 'a@x.in', code: '123456' } }));

function seedAll() {
  seedGuide();
  seedRegistrations(ASHA);
  fakeSheet.seed('analytics', [['event_id', 'point_id', 'user_id', 'timestamp', 'language']]);
  fakeSheet.seed('quiz_attempts', [['timestamp', 'user_id', 'chapter_id', 'point_id', 'question_id', 'lang', 'answers', 'attempts', 'first_try_correct', 'solved', 'updated']]);
}

beforeEach(() => {
  jar.clear();
  fakeSupabase.reset();
  fakeSupabase.accounts['a@x.in'] = { id: 'u1', code: '123456' };
  fakeSupabase.profiles = [{ id: 'u1', role: 'super_admin', disabled_at: null }];
  seedAll();
});

describe('admin login', () => {
  const isAdmin = async () => (await (await loginStatus()).json()).isAdmin;

  it('signs in by emailed code and out again', async () => {
    expect(await isAdmin()).toBe(false);
    expect((await signIn()).status).toBe(200);
    expect(await isAdmin()).toBe(true);
    await logout();
    expect(await isAdmin()).toBe(false);
  });

  it('ignores a forged session cookie', async () => {
    jar.set('qr_portal_admin_session', 'isAdmin=true');
    expect(await isAdmin()).toBe(false);
  });
});

describe('every admin route', () => {
  it('is found', () => {
    expect(adminRoutes.length).toBeGreaterThan(10);
  });

  it.each(adminRoutes)('%s refuses visitors who are not signed in', async file => {
    for (const [method, handler] of await handlers(file)) {
      expect((await call(handler, file, method)).status, `${method} ${file}`).toBe(401);
    }
    expect(fakeSheet.writes).toEqual([]);
  });

  it.each(adminRoutes)('%s loads for a signed-in admin', async file => {
    await signIn();
    for (const [method, handler] of await handlers(file)) {
      if (method !== 'GET') continue;
      const res = await call(handler, file, method);
      // The API usage screen needs Supabase, which tests deliberately leave unconfigured
      if (file.startsWith('api-usage')) expect(res.status).not.toBe(401);
      else expect(res.status, `GET ${file}`).toBe(200);
    }
  });
});

describe('content editing', () => {
  beforeEach(async () => void (await signIn()));

  const send = (handler: typeof POST, method: string, body: unknown) =>
    handler(request('/api/admin/content', { method, body }));
  const ids = async () => (await getChapters('en')).map(c => c.id);

  it('creates, edits, hides and reorders chapters, and readers see it immediately', async () => {
    const res = await send(POST, 'POST', { kind: 'chapter', data: { titles: { en: 'Diet Plan' } } });
    expect(res.status).toBe(200);
    expect(await ids()).toEqual(['first', 'second', 'diet-plan']);

    await send(PUT, 'PUT', { kind: 'chapter', id: 'diet-plan', data: { titles: { en: 'Food' } } });
    expect((await getChapters('en'))[2].title).toBe('Food');

    // The first step passes the hidden chapter that sits just above; the second passes "second"
    await send(PATCH, 'PATCH', { kind: 'chapter', id: 'diet-plan', direction: 'up' });
    await send(PATCH, 'PATCH', { kind: 'chapter', id: 'diet-plan', direction: 'up' });
    expect(await ids()).toEqual(['first', 'diet-plan', 'second']);

    await send(PATCH, 'PATCH', { kind: 'chapter', id: 'diet-plan', active: false });
    expect(await ids()).toEqual(['first', 'second']);
  });

  it('does not disturb other rows when editing one', async () => {
    const before = fakeSheet.rows('points');
    await send(PUT, 'PUT', { kind: 'point', id: 'p2', data: { headings: { en: 'New' } } });
    const after = fakeSheet.rows('points');
    expect(after.filter(r => r[0] !== 'p2')).toEqual(before.filter(r => r[0] !== 'p2'));
  });

  it.each([
    ['no title', { kind: 'chapter', data: {} }],
    ['bad video link', { kind: 'point', data: { chapterId: 'first', headings: { en: 'X' }, videoUrls: { en: 'https://example.com' } } }],
    ['bad image link', { kind: 'point', data: { chapterId: 'first', headings: { en: 'X' }, imageUrls: { en: ['ftp://x'] } } }],
  ])('rejects %s without writing', async (_name, body) => {
    expect((await send(POST, 'POST', body)).status).toBe(400);
    expect(fakeSheet.writes).toEqual([]);
  });
});

describe('quiz editing', () => {
  const question = { question: 'Q?', options: { a: 'yes', b: 'no' }, correct: 'a' };

  it('rejects a question without a usable correct answer', () => {
    expect(() => cleanQuestions([{ ...question, correct: 'd' }])).toThrow();
    expect(() => cleanQuestions([{ ...question, options: { a: 'only' } }])).toThrow();
  });

  it('replaces one point and language, leaving other questions alone', async () => {
    await signIn();
    const other = ['other', 'second', 's1', 'gu', '1', 'Keep me', 'a', 'b', '', '', 'a', '', 'TRUE'];
    fakeSheet.seed('quiz', [...fakeSheet.rows('quiz'), other]);

    const res = await saveQuiz(
      request('/api/admin/quiz', { method: 'PUT', body: { pointId: 'p1', chapterId: 'first', lang: 'gu', questions: [question] } })
    );

    expect(res.status).toBe(200);
    const rows = fakeSheet.rows('quiz').slice(1).filter(r => r[0]);
    expect(rows.map(r => r[5])).toEqual(['Keep me', 'Q?']);
  });
});
