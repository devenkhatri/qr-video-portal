import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/screening/route';
import { bandFor, needsScreening, parseAnswers, pickQuestionInfo, scoreAnswers, serializeAnswers, SCREENING_QUESTIONS, type Band } from '@/lib/screening';
import type { RawPoint } from '@/types/guide';
import { clearDraft, DRAFT_MAX_AGE_MS, loadDraft, resumeIndex, saveDraft } from '@/lib/screeningDraft';
import { screeningFromRow } from '@/lib/screeningSheet';
import { fakeSheet } from './helpers/fakeSheets';
import { ASHA, seedRegistrations } from './helpers/fixtures';
import { request } from './helpers/http';

/** Answers with "yes" to the listed question numbers and "no" to all others. */
const yes = (...ids: number[]): Record<number, boolean> =>
  Object.fromEntries(SCREENING_QUESTIONS.map(q => [q.id, ids.includes(q.id)]));

/**
 * Patient scenarios that must never change by accident.
 * TODO(clinician): add 3-5 real cases, e.g. ['smoker with a voice change', [2, 5], 'doctor'],
 */
const REAL_CASES: [description: string, yesTo: number[], expected: Band][] = [
  ['no to everything', [], 'none'],
  ['family history only', [1], 'screen'],
  ['all three lifestyle/history risks', [1, 2, 3], 'screen'],
  ['recent weight loss alone', [4], 'doctor'],
  ['voice change alone', [5], 'doctor'],
];

describe('screening score', () => {
  it.each(REAL_CASES)('%s', (_description, ids, expected) => {
    expect(scoreAnswers(yes(...ids))?.band).toBe(expected);
  });

  it('keeps the agreed weight of every question', () => {
    expect(Object.fromEntries(SCREENING_QUESTIONS.map(q => [q.id, q.weight]))).toMatchSnapshot();
  });

  it('uses 0 / 1-3 / 4+ as the band boundaries', () => {
    expect([0, 1, 3, 4, 20].map(bandFor)).toEqual(['none', 'screen', 'screen', 'doctor', 'doctor']);
  });

  it('refuses an incomplete form instead of calling it low risk', () => {
    const answers = yes();
    delete answers[SCREENING_QUESTIONS[0].id];
    expect(scoreAnswers(answers)).toBeNull();
  });

  it('reads back the answers it stored in the Sheet', () => {
    expect(parseAnswers(serializeAnswers(yes(2, 4)))).toEqual(yes(2, 4));
  });

  it('asks only the intended roles to take it', () => {
    expect(needsScreening('Normal Person')).toBe(true);
    expect(needsScreening('Relative of Patient')).toBe(true);
    expect(needsScreening('Oncologist')).toBe(false);
    expect(needsScreening('')).toBe(false);
  });

  it('ignores a blank or damaged screening in a row', () => {
    expect(screeningFromRow(ASHA.slice(0, 13))).toBeNull();
    expect(screeningFromRow(ASHA)).toEqual({ score: 4, band: 'doctor', at: '2026-01-02T00:00:00.000Z' });
  });
});

describe('/api/screening', () => {
  const cookies = { qr_user_id: 'u-asha', qr_user_mobile: '9812345678' };
  const body = (answers: Record<number, boolean>) => ({ answers });

  it('rejects someone who has not registered', async () => {
    expect((await POST(request('/api/screening', { body: body(yes()) }))).status).toBe(401);
    expect((await GET(request('/api/screening'))).status).toBe(401);
  });

  it('saves only the screening columns (N:Q) of the reader row', async () => {
    seedRegistrations(ASHA);
    const res = await POST(request('/api/screening', { body: body(yes(1)), cookies }));

    expect(res.status).toBe(200);
    expect((await res.json()).screening).toMatchObject({ score: 1, band: 'screen' });
    expect(fakeSheet.writes).toEqual([{ op: 'update', range: 'registrations!N2:Q2' }]);
    const row = fakeSheet.rows('registrations')[1];
    expect(row.slice(0, 13)).toEqual(ASHA.slice(0, 13));
    expect(row.slice(13, 15)).toEqual(['1', 'screen']);
    expect(row[16]).toBe(serializeAnswers(yes(1)));
    expect(res.cookies.get('qr_screening_band')?.value).toBe('screen');
  });

  it('writes nothing for a partial form', async () => {
    seedRegistrations(ASHA);
    const res = await POST(request('/api/screening', { body: { answers: { 1: true } }, cookies }));
    expect(res.status).toBe(400);
    expect(fakeSheet.writes).toEqual([]);
  });

  it('will not write to a row when the mobile does not match the user id', async () => {
    seedRegistrations(ASHA);
    const res = await POST(request('/api/screening', { body: body(yes()), cookies: { ...cookies, qr_user_mobile: '9000000000' } }));
    expect(res.status).toBe(404);
    expect(fakeSheet.writes).toEqual([]);
  });

  it('returns the saved result and role', async () => {
    seedRegistrations(ASHA);
    const res = await GET(request('/api/screening', { cookies }));
    expect(await res.json()).toMatchObject({ role: 'Normal Person', screening: { score: 4, band: 'doctor' } });
  });
});

describe('resuming a half-finished screening on the device', () => {
  const [q1, q2, q3] = SCREENING_QUESTIONS;

  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it('brings back the answers and continues at the next unanswered question', () => {
    saveDraft('u1', { [q1.id]: true, [q2.id]: false });
    const draft = loadDraft('u1');
    expect(draft).toEqual({ [q1.id]: true, [q2.id]: false });
    expect(resumeIndex(draft)).toBe(2);
  });

  it('starts from the first question when nothing is saved', () => {
    expect(loadDraft('u1')).toEqual({});
    expect(resumeIndex({})).toBe(0);
  });

  it('stays on the last question when every question is answered but it was never sent', () => {
    expect(resumeIndex(yes(1))).toBe(SCREENING_QUESTIONS.length - 1);
  });

  it('does not give one reader the answers of another on a shared phone', () => {
    saveDraft('u1', { [q1.id]: true });
    expect(loadDraft('u2')).toEqual({});
    expect(loadDraft('')).toEqual({});
  });

  it('forgets a draft after 30 days', () => {
    const t0 = 1_000_000;
    saveDraft('u1', { [q1.id]: true }, t0);
    expect(loadDraft('u1', t0 + DRAFT_MAX_AGE_MS)).toEqual({ [q1.id]: true });
    expect(loadDraft('u1', t0 + DRAFT_MAX_AGE_MS + 1)).toEqual({});
  });

  it('is gone once cleared (after submit or retake)', () => {
    saveDraft('u1', { [q1.id]: true });
    clearDraft();
    expect(loadDraft('u1')).toEqual({});
  });

  it('ignores unknown questions and non yes/no values', () => {
    localStorage.setItem(
      'screening_draft_v1',
      JSON.stringify({ uid: 'u1', at: Date.now(), answers: { [q1.id]: true, [q3.id]: 'yes', 999: true } }),
    );
    expect(loadDraft('u1')).toEqual({ [q1.id]: true });
  });

  it('survives damaged storage', () => {
    localStorage.setItem('screening_draft_v1', '{not json');
    expect(loadDraft('u1')).toEqual({});
    expect(resumeIndex(loadDraft('u1'))).toBe(0);
  });
});

describe('pickQuestionInfo', () => {
  const point = (texts: RawPoint['texts'], images: RawPoint['images']): RawPoint => ({
    id: 'p', chapterId: 'c', order: 1, headings: {}, texts, images, videos: {}, updatedAt: '',
  });

  it('returns null for an undefined point', () => {
    expect(pickQuestionInfo(undefined, 'gu')).toBeNull();
  });

  it('returns null when the point has neither text nor images', () => {
    expect(pickQuestionInfo(point({}, {}), 'gu')).toBeNull();
  });

  it("uses the reader's language text and images", () => {
    const p = point({ gu: 'gu text', hi: 'hi text' }, { gu: ['gu.png'], hi: ['hi.png'] });
    expect(pickQuestionInfo(p, 'hi')).toEqual({ text: 'hi text', images: ['hi.png'] });
  });

  it("falls back to Gujarati text and images when the reader's language has none", () => {
    const p = point({ gu: 'gu text' }, { gu: ['gu.png'] });
    expect(pickQuestionInfo(p, 'en')).toEqual({ text: 'gu text', images: ['gu.png'] });
  });

  it('takes images from Gujarati when only the text is translated', () => {
    const p = point({ gu: 'gu text', hi: 'hi text' }, { gu: ['gu.png'] });
    expect(pickQuestionInfo(p, 'hi')).toEqual({ text: 'hi text', images: ['gu.png'] });
  });

  it('imagesOnly drops the text but keeps the images', () => {
    const p = point({ gu: 'gu text' }, { gu: ['gu.png'] });
    expect(pickQuestionInfo(p, 'gu', true)).toEqual({ text: '', images: ['gu.png'] });
  });

  it('imagesOnly with no images returns null', () => {
    expect(pickQuestionInfo(point({ gu: 'gu text' }, {}), 'gu', true)).toBeNull();
  });
});
