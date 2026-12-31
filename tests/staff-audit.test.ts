import { sealData } from 'iron-session';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PATCH as moveContent, POST as createContent, PUT as editContent } from '@/app/api/admin/content/route';
import { POST as createPartnerRoute } from '@/app/api/admin/partners/route';
import { PUT as saveQuiz } from '@/app/api/admin/quiz/route';
import { PUT as saveSettingsRoute } from '@/app/api/admin/settings/route';
import { POST as broadcastRoute } from '@/app/api/admin/whatsapp/broadcast/route';
import { PUT as savePlanRoute } from '@/app/api/admin/whatsapp/plan/route';
import { writeRequiredAudit } from '@/lib/apiLog';
import { invalidateGuideCache } from '@/lib/guide';
import { sessionOptions, type SessionData } from '@/lib/session';
import { fakeSheet } from './helpers/fakeSheets';
import { fakeSupabase } from './helpers/fakeSupabase';
import { seedGuide, seedRegistrations } from './helpers/fixtures';
import { request } from './helpers/http';

const browser = vi.hoisted(() => ({ jar: new Map<string, string>(), outsideRequest: false }));
vi.mock('next/headers', () => ({
  cookies: () => {
    if (browser.outsideRequest) throw new Error('cookies() was called outside a request scope');
    return {
      get: (name: string) => (browser.jar.has(name) ? { name, value: browser.jar.get(name)! } : undefined),
      set: () => {},
    };
  },
}));
vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return { getSupabase: () => fakeSupabase.client };
});
vi.mock('@/lib/whatsapp/messenger', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/whatsapp/messenger')>()),
  contentConfig: () => ({}),
}));
vi.mock('@/lib/whatsapp/broadcast', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/whatsapp/broadcast')>()),
  broadcast: async () => ({ sent: 2, failed: 0, skipped: 0, remaining: 0 }),
}));
vi.mock('@/lib/whatsapp/msg91', () => ({ msg91Messenger: () => ({}) }));

const send = (handler: (req: ReturnType<typeof request>) => Promise<Response>, method: string, body: unknown) =>
  handler(request('/api/admin/x', { method, body }));

const signIn = async (data: SessionData) =>
  browser.jar.set(sessionOptions.cookieName, await sealData(data, { password: sessionOptions.password as string }));

beforeEach(async () => {
  browser.jar.clear();
  browser.outsideRequest = false;
  fakeSupabase.reset();
  seedGuide();
  seedRegistrations();
  invalidateGuideCache();
  fakeSupabase.profiles = [{ id: 'u1', role: 'super_admin', disabled_at: null }];
  await signIn({ staff: { id: 'u1', email: 'a@x.in', signedInAt: Date.now(), lastSeenAt: Date.now() } });
});

const question = { question: 'Q?', options: { a: 'yes', b: 'no' }, correct: 'a' };

const changes: [string, () => Promise<Response>, Record<string, unknown>][] = [
  [
    'creating a chapter',
    () => send(createContent, 'POST', { kind: 'chapter', data: { titles: { en: 'Diet Plan' } } }),
    { action: 'content.create', target_type: 'chapter', target_id: 'diet-plan' },
  ],
  [
    'editing a chapter',
    () => send(editContent, 'PUT', { kind: 'chapter', id: 'first', data: { titles: { en: 'Start' } } }),
    { action: 'content.update', target_type: 'chapter', target_id: 'first' },
  ],
  [
    'moving a chapter',
    () => send(moveContent, 'PATCH', { kind: 'chapter', id: 'second', direction: 'up' }),
    { action: 'content.move', target_type: 'chapter', target_id: 'second', details: { direction: 'up' } },
  ],
  [
    'hiding a point',
    () => send(moveContent, 'PATCH', { kind: 'point', id: 'p1', active: false }),
    { action: 'content.visibility', target_type: 'point', target_id: 'p1', details: { active: false } },
  ],
  [
    'saving a quiz',
    () => send(saveQuiz, 'PUT', { pointId: 'p1', chapterId: 'first', lang: 'gu', questions: [question] }),
    { action: 'quiz.update', target_type: 'quiz', target_id: 'p1', details: { lang: 'gu', questions: 1 } },
  ],
  [
    'saving settings',
    () => send(saveSettingsRoute, 'PUT', { values: { intro_video_url_en: '' } }),
    { action: 'settings.update', target_type: 'settings', target_id: 'settings', details: { values: { intro_video_url_en: '' } } },
  ],
  [
    'saving the WhatsApp plan',
    () => send(savePlanRoute, 'PUT', { userType: 'ASHA', frequency: 'weekly', pointIds: ['p1'] }),
    { action: 'whatsapp_plan.update', target_type: 'whatsapp_plan', target_id: 'ASHA' },
  ],
  [
    'sending a WhatsApp broadcast',
    () => send(broadcastRoute, 'POST', { userType: 'ASHA', pointId: 'p1' }),
    { action: 'whatsapp.broadcast', target_type: 'whatsapp', target_id: 'p1', details: { userType: 'ASHA', sent: 2 } },
  ],
  [
    'adding a partner',
    () => send(createPartnerRoute, 'POST', { name: 'City Hospital', allowedLangs: ['en'] }),
    { action: 'partner.create', target_type: 'partner' },
  ],
];

describe('every admin change is recorded with who made it', () => {
  it.each(changes)('%s', async (_, change, expected) => {
    expect((await change()).status).toBeLessThan(300);
    expect(fakeSupabase.audit).toHaveLength(1);
    expect(fakeSupabase.audit[0]).toMatchObject({ ...expected, actor_id: 'u1', actor_email: 'a@x.in' });
  });

  it('records nothing for a change that was refused', async () => {
    expect((await send(createContent, 'POST', { kind: 'nonsense' })).status).toBe(400);
    expect((await send(saveSettingsRoute, 'PUT', { values: { intro_video_url_en: 'nope' } })).status).toBe(400);
    expect(fakeSupabase.audit).toEqual([]);
  });

  it('still saves when the record cannot be written', async () => {
    fakeSupabase.auditFails = true;
    expect((await send(createContent, 'POST', { kind: 'chapter', data: { titles: { en: 'Diet' } } })).status).toBe(200);
    expect(fakeSheet.rows('chapters').some(r => r.includes('diet'))).toBe(true);
  });

  it('records a password sign-in without a name', async () => {
    await signIn({ isAdmin: true });
    await send(editContent, 'PUT', { kind: 'chapter', id: 'first', data: { titles: { en: 'Start' } } });
    expect(fakeSupabase.audit[0]).toMatchObject({ action: 'content.update', actor_id: null, actor_email: null });
  });

  it('names the person on changes that must be recorded first', async () => {
    await writeRequiredAudit({ action: 'screening_tests.update', targetType: 'screening_tests', targetId: 't', ip: null });
    expect(fakeSupabase.audit[0]).toMatchObject({ actor_email: 'a@x.in' });
  });

  it('works outside a request, without a name', async () => {
    browser.outsideRequest = true;
    await writeRequiredAudit({ action: 'screening_tests.update', targetType: 'screening_tests', targetId: 't', ip: null });
    expect(fakeSupabase.audit[0]).toMatchObject({ actor_email: null });
  });
});
