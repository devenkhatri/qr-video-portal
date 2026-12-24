import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/screening/route';
import { bandFor, DEFAULT_SCREENING_CONFIG, needsScreening, parseAnswers, pickQuestionInfo, questionInfoFor, scoreAnswers, serializeAnswers, SCREENING_QUESTIONS, SCREENING_UI, withCount, type Band } from '@/lib/screening';
import type { RawPoint } from '@/types/guide';
import type { ScreeningQuestion } from '@/lib/screening';
import { clearDraft, DRAFT_MAX_AGE_MS, loadDraft, resumeIndex, saveDraft } from '@/lib/screeningDraft';
import { screeningFromRow } from '@/lib/screeningSheet';
import {
  getScreeningConfig,
  invalidateScreeningConfigCache,
  parseBandCopy,
  parseIntroPoints,
  parseQuestions,
  parseRoles,
  parseSettings,
  parseTests,
  parseThresholds,
} from '@/lib/screeningConfig';
import { GET as getConfig } from '@/app/api/screening/config/route';
import { CLIENT_CONFIG_MAX_AGE_MS, getClientScreeningConfig, refreshClientScreeningConfig } from '@/lib/screeningClientConfig';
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
    expect([0, 1, 3, 4, 20].map(s => bandFor(s))).toEqual(['none', 'screen', 'screen', 'doctor', 'doctor']);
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

  it('counts every "Other: …" registration when Other is asked', () => {
    expect(needsScreening('Other: Driver', ['Other'])).toBe(true);
    expect(needsScreening('Other', ['Other'])).toBe(true);
    expect(needsScreening('Other: Driver', ['Normal Person'])).toBe(false);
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

describe('questions and bands edited in the Sheet', () => {
  const cookies = { qr_user_id: 'u-asha', qr_user_mobile: '9812345678' };
  const QUESTION_HEADERS = ['id', 'weight', 'text_gu', 'text_hi', 'text_en'];

  beforeEach(() => {
    invalidateScreeningConfigCache();
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => vi.useRealTimers());

  const seedQuestions = (...rows: (string | number)[][]) => fakeSheet.seed('screening_questions', [QUESTION_HEADERS, ...rows]);
  const seedBands = (screen: number | string, doctor: number | string) =>
    fakeSheet.seed('screening_bands', [['band', 'min_score'], ['screen', screen], ['doctor', doctor]]);

  it('uses the built-in questions and bands while the tabs do not exist', async () => {
    expect(await getScreeningConfig()).toEqual(DEFAULT_SCREENING_CONFIG);
  });

  it('uses the built-in questions when the tab has only a header row', async () => {
    seedQuestions();
    expect((await getScreeningConfig()).questions).toEqual(SCREENING_QUESTIONS);
  });

  it('reads the questions, weights and order from the Sheet', async () => {
    seedQuestions([7, 2, 'gu7', 'hi7', 'en7'], [3, 5, 'gu3', 'hi3', 'en3']);
    const { questions } = await getScreeningConfig();
    expect(questions).toEqual([
      { id: 7, weight: 2, text: { gu: 'gu7', hi: 'hi7', en: 'en7' } },
      { id: 3, weight: 5, text: { gu: 'gu3', hi: 'hi3', en: 'en3' } },
    ]);
  });

  it('shows another language instead of an empty question when one translation is blank', async () => {
    seedQuestions([1, 1, 'gu1', '', 'en1']);
    expect((await getScreeningConfig()).questions[0].text).toEqual({ gu: 'gu1', hi: 'gu1', en: 'en1' });
  });

  it('skips rows that cannot be used and keeps the rest', async () => {
    seedQuestions(
      [1, 1, 'ok', 'ok', 'ok'],
      [1, 4, 'duplicate id', '', ''],
      ['x', 4, 'bad id', '', ''],
      [2, 0, 'zero weight', '', ''],
      [3, 'abc', 'bad weight', '', ''],
      [4, 4, '', '', ''],
      [5, 4, 'also ok', '', ''],
    );
    expect((await getScreeningConfig()).questions.map(q => [q.id, q.weight])).toEqual([[1, 1], [5, 4]]);
  });

  it('reads the band cut-offs, keeping the built-in value for one that is missing', async () => {
    fakeSheet.seed('screening_bands', [['band', 'min_score'], ['doctor', 6]]);
    expect((await getScreeningConfig()).thresholds).toEqual({ screen: 1, doctor: 6 });
  });

  it('ignores cut-offs that put "screen" above "doctor"', async () => {
    seedBands(9, 4);
    expect((await getScreeningConfig()).thresholds).toEqual(DEFAULT_SCREENING_CONFIG.thresholds);
  });

  it('keeps the last good copy when Google cannot be reached', async () => {
    seedQuestions([1, 3, 'gu', 'hi', 'en']);
    await getScreeningConfig();
    fakeSheet.down = true;
    expireCache();
    expect((await getScreeningConfig()).questions.map(q => q.weight)).toEqual([3]);
  });

  it('falls back to the built-in set when Google is down and nothing was read before', async () => {
    fakeSheet.down = true;
    expect(await getScreeningConfig()).toEqual(DEFAULT_SCREENING_CONFIG);
  });

  it('scores and saves with the Sheet weights and cut-offs', async () => {
    seedRegistrations(ASHA);
    seedQuestions([1, 2, 'a', 'a', 'a'], [2, 3, 'b', 'b', 'b'], [9, 5, 'c', 'c', 'c']);
    seedBands(3, 8);

    // 2 + 5 = 7: above "screen" (3), below "doctor" (8)
    const res = await POST(request('/api/screening', { body: { answers: { 1: true, 2: false, 9: true } }, cookies }));
    expect((await res.json()).screening).toMatchObject({ score: 7, band: 'screen' });
    expect(fakeSheet.rows('registrations')[1][16]).toBe('1:Y,2:N,9:Y');

    // Same answers with 3 more points tip it into "doctor"
    expireCache();
    const res2 = await POST(request('/api/screening', { body: { answers: { 1: true, 2: true, 9: true } }, cookies }));
    expect((await res2.json()).screening).toMatchObject({ score: 10, band: 'doctor' });
  });

  it('asks for every question in the Sheet, not the built-in ones', async () => {
    seedRegistrations(ASHA);
    seedQuestions([1, 1, 'a', 'a', 'a'], [2, 1, 'b', 'b', 'b']);
    const res = await POST(request('/api/screening', { body: { answers: { 1: true } }, cookies }));
    expect(res.status).toBe(400);
    expect(fakeSheet.writes).toEqual([]);
  });

  it('reads saved answers back with the Sheet questions', () => {
    const questions = parseQuestionsForTest();
    expect(parseAnswers('7:Y,3:N,1:Y', questions)).toEqual({ 7: true, 3: false });
    expect(serializeAnswers({ 7: true, 3: false }, questions)).toBe('7:Y,3:N');
  });

  it('draft and resume follow the Sheet questions', () => {
    const questions = parseQuestionsForTest();
    expect(resumeIndex({ 7: true }, questions)).toBe(1);
    expect(resumeIndex({ 7: true, 3: false }, questions)).toBe(1);
  });
});

/** Moves the clock past the 60 s cache, so the next read has to go back to Google (and the last good copy is kept). */
function expireCache() {
  vi.setSystemTime(Date.now() + 61_000);
}

function parseQuestionsForTest() {
  return [
    { id: 7, weight: 2, text: { gu: 'a', hi: 'a', en: 'a' } },
    { id: 3, weight: 5, text: { gu: 'b', hi: 'b', en: 'b' } },
  ];
}

describe('pictures and videos typed against a question in the Sheet', () => {
  const HEADERS = ['id', 'weight', 'text_gu', 'text_hi', 'text_en', 'image_urls_gu', 'image_urls_hi', 'image_urls_en', 'video_url_gu', 'video_url_hi', 'video_url_en'];
  const read = (...row: string[]) => parseQuestions([HEADERS, ['1', '1', 'a', 'a', 'a', ...row]])[0];

  it('reads image links (comma or new line separated, Drive links made embeddable) and YouTube links per language', () => {
    const q = read('https://drive.google.com/file/d/abc123/view, https://x.test/b.png\nhttps://x.test/c.png', '', 'https://x.test/en.png', 'https://youtu.be/dQw4w9WgXcQ', '', 'dQw4w9WgXcQ');
    expect(q.images).toEqual({
      gu: ['https://lh3.googleusercontent.com/d/abc123', 'https://x.test/b.png', 'https://x.test/c.png'],
      en: ['https://x.test/en.png'],
    });
    expect(q.videos).toEqual({ gu: 'dQw4w9WgXcQ', en: 'dQw4w9WgXcQ' });
  });

  it('adds nothing when the columns are blank or absent, and ignores a video link that is not YouTube', () => {
    expect(read()).toEqual({ id: 1, weight: 1, text: { gu: 'a', hi: 'a', en: 'a' } });
    expect(read('', '', '', 'https://example.com/not-youtube')).not.toHaveProperty('videos');
  });

  const q = (over: Partial<ScreeningQuestion>): ScreeningQuestion => ({ id: 1, weight: 1, text: { gu: 'a', hi: 'a', en: 'a' }, ...over });
  const point = { text: 'point text', images: ['point.png'] };

  it("shows the question's own pictures instead of the guide point's, keeping the point's text", () => {
    expect(questionInfoFor(q({ images: { en: ['own.png'] } }), point, 'en')).toEqual({ text: 'point text', images: ['own.png'] });
  });

  it("keeps the guide point's pictures when the question has none", () => {
    expect(questionInfoFor(q({}), point, 'en')).toEqual(point);
  });

  it("falls back to the question's Gujarati pictures and video when the reader's language has none", () => {
    expect(questionInfoFor(q({ images: { gu: ['gu.png'] }, videos: { gu: 'vid' } }), null, 'hi')).toEqual({ text: '', images: ['gu.png'], videoId: 'vid' });
  });

  it('works for a new question with no guide point, and gives null when there is nothing at all', () => {
    expect(questionInfoFor(q({ videos: { en: 'vid' } }), null, 'en')).toEqual({ text: '', images: [], videoId: 'vid' });
    expect(questionInfoFor(q({}), null, 'en')).toBeNull();
  });
});

describe('the import files in docs/screening-sheet', () => {
  /** Minimal CSV reader: quoted fields, "" for a quote, commas and no line breaks inside fields. */
  const readCsv = (name: string): string[][] =>
    readFileSync(new URL(`../docs/screening-sheet/${name}`, import.meta.url), 'utf8')
      .trim()
      .split('\n')
      .map(line => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].slice(0, -1).map(m => m[1].replace(/^"|"$/g, '').replace(/""/g, '"')));
  const C = DEFAULT_SCREENING_CONFIG;
  const settings = () => parseSettings(readCsv('screening_settings.csv'));

  it('give exactly the built-in questions, weights and guide-point links when imported as the Sheet tab', () => {
    expect(parseQuestions(readCsv('screening_questions.csv'))).toEqual(SCREENING_QUESTIONS);
  });

  it('give exactly the built-in band cut-offs and result wording', () => {
    expect(parseThresholds(readCsv('screening_bands.csv'))).toEqual(C.thresholds);
    expect(parseBandCopy(readCsv('screening_bands.csv'))).toEqual(C.bandCopy);
  });

  it('give exactly the built-in recommended tests, intro-video points and roles', () => {
    expect(parseTests(readCsv('screening_tests.csv'), settings())).toEqual(C.tests);
    expect(parseIntroPoints(settings())).toEqual(C.introPoints);
    expect(parseRoles(settings())).toEqual(C.roles);
  });

  it('really carry the wording (not just fall back to the built-in values)', () => {
    expect(readCsv('screening_tests.csv')).toHaveLength(C.tests.en.tests.length + 1);
    expect(readCsv('screening_bands.csv')[3]).toContain(C.bandCopy.doctor.en.title);
    expect(settings().who_en).toBe(C.tests.en.who);
  });
});

describe('result wording, tests, intro points and roles edited in the Sheet', () => {
  beforeEach(() => {
    invalidateScreeningConfigCache();
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => vi.useRealTimers());

  const BAND_HEADERS = ['band', 'min_score', 'title_gu', 'title_hi', 'title_en', 'advice_gu', 'advice_hi', 'advice_en'];
  const C = DEFAULT_SCREENING_CONFIG;

  it('replaces the title and advice of one band and language, and keeps every other built-in wording', () => {
    const copy = parseBandCopy([BAND_HEADERS, ['doctor', '4', '', '', 'Visit the clinic', '', '', 'Please come in today.']]);
    expect(copy.doctor.en).toEqual({ title: 'Visit the clinic', advice: 'Please come in today.' });
    expect(copy.doctor.gu).toEqual(C.bandCopy.doctor.gu);
    expect(copy.screen).toEqual(C.bandCopy.screen);
    expect(copy.none).toEqual(C.bandCopy.none);
  });

  it('does not let the built-in wording be changed by an edit (no shared object)', () => {
    parseBandCopy([BAND_HEADERS, ['none', '0', 'x', 'x', 'x', 'x', 'x', 'x']]);
    expect(C.bandCopy.none.en.title).toBe('No risk factors right now');
  });

  it('ignores a band row it does not know', () => {
    expect(parseBandCopy([BAND_HEADERS, ['urgent', '9', 't', 't', 't', 'a', 'a', 'a']])).toEqual(C.bandCopy);
  });

  it('lists every test in every language, borrowing Gujarati, then Hindi, then English for a blank cell', () => {
    const tests = parseTests(
      [['test_gu', 'test_hi', 'test_en'], ['g1', '', 'e1'], ['', '', ''], ['', 'h2', 'e2'], ['', '', 'e3']],
      { who_en: 'Everyone over 40' },
    );
    expect(tests.gu).toEqual({ who: C.tests.gu.who, tests: ['g1', 'h2', 'e3'] });
    expect(tests.hi).toEqual({ who: C.tests.hi.who, tests: ['g1', 'h2', 'e3'] });
    expect(tests.en).toEqual({ who: 'Everyone over 40', tests: ['e1', 'e2', 'e3'] });
  });

  it('keeps the built-in tests when the tab has none', () => {
    expect(parseTests([['test_gu', 'test_hi', 'test_en']], {})).toEqual(C.tests);
  });

  it('reads the intro-video points and keeps the built-in one when a key is missing', () => {
    expect(parseIntroPoints({ intro_point_male: 'my-point' })).toEqual({ male: 'my-point', female: C.introPoints.female });
  });

  it('reads the roles (comma or line separated, trimmed) and keeps the built-in roles when blank', () => {
    expect(parseRoles({ roles: 'Normal Person ,\nCaregiver' })).toEqual(['Normal Person', 'Caregiver']);
    expect(parseRoles({})).toEqual(C.roles);
    expect(parseRoles({ roles: ' , ' })).toEqual(C.roles);
  });

  it('keys in the settings tab are case-insensitive and blank values are ignored', () => {
    expect(parseSettings([['key', 'value'], ['Roles', 'A'], ['who_en', ''], ['', 'orphan']])).toEqual({ roles: 'A' });
  });

  it('uses the question point and the images-only flag typed in the Sheet', () => {
    const [q] = parseQuestions([['id', 'weight', 'text_en', 'point_id', 'images_only'], ['1', '1', 'a', 'my-point', 'true']]);
    expect(q).toMatchObject({ pointId: 'my-point', imagesOnly: true });
    const [none] = parseQuestions([['id', 'weight', 'text_en', 'point_id', 'images_only'], ['1', '1', 'a', '', 'true']]);
    expect(none).not.toHaveProperty('pointId');
    expect(none).not.toHaveProperty('imagesOnly');
  });

  it('flows through getScreeningConfig, with the other parts staying built-in', async () => {
    fakeSheet.seed('screening_settings', [['key', 'value'], ['roles', 'Caregiver'], ['intro_point_male', 'p-m']]);
    fakeSheet.seed('screening_tests', [['test_en'], ['Only one test']]);
    const config = await getScreeningConfig();
    expect(config.roles).toEqual(['Caregiver']);
    expect(config.introPoints).toEqual({ male: 'p-m', female: C.introPoints.female });
    expect(config.tests.en.tests).toEqual(['Only one test']);
    expect(config.bandCopy).toEqual(C.bandCopy);
    expect(config.questions).toEqual(SCREENING_QUESTIONS);
  });

  it('decides who is asked to take the screening from the roles it is given', () => {
    expect(needsScreening('Caregiver', ['Caregiver'])).toBe(true);
    expect(needsScreening('Normal Person', ['Caregiver'])).toBe(false);
    expect(needsScreening(' Caregiver ', ['Caregiver'])).toBe(true);
  });
});

describe('GET /api/screening/config', () => {
  beforeEach(() => invalidateScreeningConfigCache());

  it('gives the number of questions that are on', async () => {
    fakeSheet.seed('screening_questions', [['id', 'weight', 'text_en', 'active'], ['1', '1', 'A', ''], ['2', '1', 'B', 'FALSE']]);
    expect((await getConfig().then(r => r.json())).questionCount).toBe(1);
  });

  it('gives the wording and roles without personal data, and can be cached for a minute', async () => {
    fakeSheet.seed('screening_settings', [['key', 'value'], ['roles', 'Caregiver']]);
    const res = await getConfig();
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(['bandCopy', 'questionCount', 'roles']);
    expect(body.roles).toEqual(['Caregiver']);
    expect(body.bandCopy.doctor.en.title).toBe(DEFAULT_SCREENING_CONFIG.bandCopy.doctor.en.title);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
  });

  it('still answers with the built-in setup when the Sheet is down', async () => {
    fakeSheet.down = true;
    expect((await getConfig().then(r => r.json())).roles).toEqual(DEFAULT_SCREENING_CONFIG.roles);
  });
});

describe('the wording and roles kept on the reader device', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  const live = { bandCopy: { ...DEFAULT_SCREENING_CONFIG.bandCopy }, roles: ['Caregiver'] };
  const serve = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response);

  it('uses the built-in wording and roles until the server has answered', () => {
    expect(getClientScreeningConfig()).toEqual({ bandCopy: DEFAULT_SCREENING_CONFIG.bandCopy, roles: DEFAULT_SCREENING_CONFIG.roles, questionCount: 13 });
  });

  it('saves what the server says and reports that it changed', async () => {
    vi.stubGlobal('fetch', serve(live));
    expect(await refreshClientScreeningConfig(1000)).toBe(true);
    expect(getClientScreeningConfig().roles).toEqual(['Caregiver']);
  });

  it('does not ask again within 10 minutes, then asks again', async () => {
    const fetchMock = serve(live);
    vi.stubGlobal('fetch', fetchMock);
    await refreshClientScreeningConfig(1000);
    await refreshClientScreeningConfig(1000 + CLIENT_CONFIG_MAX_AGE_MS - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await refreshClientScreeningConfig(1000 + CLIENT_CONFIG_MAX_AGE_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps what it has when the request fails or the answer is damaged', async () => {
    vi.stubGlobal('fetch', serve(live));
    await refreshClientScreeningConfig(1000);
    vi.stubGlobal('fetch', serve({ roles: 'nope' }));
    expect(await refreshClientScreeningConfig(1000 + CLIENT_CONFIG_MAX_AGE_MS)).toBe(false);
    vi.stubGlobal('fetch', serve({}, false));
    expect(await refreshClientScreeningConfig(1000 + CLIENT_CONFIG_MAX_AGE_MS)).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await refreshClientScreeningConfig(1000 + CLIENT_CONFIG_MAX_AGE_MS)).toBe(false);
    expect(getClientScreeningConfig().roles).toEqual(['Caregiver']);
  });

  it('shows the built-in count for a copy saved before the count existed', () => {
    localStorage.setItem('screening_client_config_v1', JSON.stringify({ config: live, at: 1 }));
    expect(getClientScreeningConfig().questionCount).toBe(13);
  });

  it('survives damaged saved data', () => {
    localStorage.setItem('screening_client_config_v1', '{not json');
    expect(getClientScreeningConfig().roles).toEqual(DEFAULT_SCREENING_CONFIG.roles);
  });
});

describe('switching a question off', () => {
  const header = ['id', 'weight', 'text_en', 'active'];

  it('leaves out a question that is off, unless asked for all of them', () => {
    const rows = [header, ['1', '1', 'A', 'FALSE'], ['2', '1', 'B', 'TRUE']];
    expect(parseQuestions(rows).map(q => q.id)).toEqual([2]);
    expect(parseQuestions(rows, { includeOff: true }).map(q => q.id)).toEqual([1, 2]);
  });

  it('gives the config both the asked questions and all of them', async () => {
    invalidateScreeningConfigCache();
    fakeSheet.seed('screening_questions', [header, ['1', '1', 'A', 'FALSE'], ['2', '1', 'B', '']]);
    const config = await getScreeningConfig();
    expect(config.questions.map(q => q.id)).toEqual([2]);
    expect(config.allQuestions.map(q => q.id)).toEqual([1, 2]);
    // Saved answers to the question that is off are still read back
    expect(parseAnswers('1:Y,2:N', config.allQuestions)).toEqual({ 1: true, 2: false });
    invalidateScreeningConfigCache();
  });
});

describe('the number of questions in the wording', () => {
  it.each(['gu', 'hi', 'en'] as const)('is filled in for %s', lang => {
    for (const text of [SCREENING_UI[lang].intro, SCREENING_UI[lang].bannerText]) {
      expect(text).toContain('{count}');
      expect(withCount(text, 7)).toContain('7');
      expect(withCount(text, 7)).not.toMatch(/\{count\}|13/);
    }
  });
});
