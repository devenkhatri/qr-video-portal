import { beforeEach, describe, expect, it } from 'vitest';
import { POST } from '@/app/api/quiz-attempt/route';
import { fakeSheet } from './helpers/fakeSheets';
import { seedGuide } from './helpers/fixtures';
import { request } from './helpers/http';

const tap = (selected: string, extra: Record<string, unknown> = {}, headers?: Record<string, string>) =>
  POST(request('/api/quiz-attempt', { body: { questionId: 'q1', selected, userId: 'u-asha', language: 'gu', ...extra }, headers }));

/** The reader's row from the answers column on: answers, attempts, first_try_correct, solved. */
const logged = () => fakeSheet.rows('quiz_attempts')[1].slice(6, 10);

describe('/api/quiz-attempt', () => {
  beforeEach(() => {
    seedGuide();
    fakeSheet.seed('quiz_attempts', [
      ['timestamp', 'user_id', 'chapter_id', 'point_id', 'question_id', 'lang', 'answers', 'attempts', 'first_try_correct', 'solved', 'updated'],
    ]);
  });

  it('decides correctness on the server', async () => {
    const res = await tap('a', { correct: true });
    expect(await res.json()).toEqual({ success: true, correct: false });
    expect(fakeSheet.rows('quiz_attempts')[1].slice(1, 6)).toEqual(['u-asha', 'first', 'p1', 'q1', 'gu']);
    expect(logged()).toEqual(['a', '1', 'FALSE', 'FALSE']);
  });

  it('keeps one row per reader and question without overwriting the first try', async () => {
    await tap('a');
    await tap('b');
    await tap('a', {}, { 'x-quiz-new-run': '1' });
    expect(fakeSheet.rows('quiz_attempts')).toHaveLength(2);
    expect(logged()).toEqual(['a,b | a', '3', 'FALSE', 'TRUE']);
  });

  it('rejects bad input and unknown questions', async () => {
    expect((await tap('z')).status).toBe(400);
    expect((await tap('a', { questionId: 'missing' })).status).toBe(404);
  });

  it('does not block the reader when logging fails', async () => {
    fakeSheet.reset();
    seedGuide(); // questions load, but there is no quiz_attempts tab to write to
    const res = await tap('b');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: false });
  });
});
