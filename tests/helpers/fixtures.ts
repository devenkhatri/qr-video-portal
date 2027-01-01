/** Small sample Sheet. Column order matches what the app reads and writes. */
import { invalidateGuideCache } from '@/lib/guide';
import { fakeSheet } from './fakeSheets';

export const REGISTRATION_HEADERS = [
  'user_id', 'name', 'age', 'gender', 'mobile', 'email', 'country', 'state', 'district',
  'user_type', 'timestamp', 'source', 'needs_assistance',
  'screening_score', 'screening_band', 'screening_at', 'screening_answers',
];

/** An existing reader who has already completed the screening. */
export const ASHA = [
  'u-asha', 'Asha', '40', 'Female', '9812345678', '', 'India', 'Gujarat', 'Surat',
  'Normal Person', '2026-01-01T00:00:00.000Z', 'camp-surat', 'No',
  '4', 'doctor', '2026-01-02T00:00:00.000Z', '1:N,2:N,3:N,4:Y',
];

export function seedRegistrations(...rows: string[][]) {
  fakeSheet.seed('registrations', [REGISTRATION_HEADERS, ...rows]);
}

/** The registrations by header name */
export function registrations(): Record<string, string>[] {
  const [head, ...rows] = fakeSheet.rows('registrations');
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const OLD = '2026-01-01T00:00:00.000Z';

/**
 * Chapters: "second" (order 2), "first" (order 1, no Hindi title), "hidden".
 * Point p1 has an image and video only in Gujarati; p2 is English only; p3 is hidden.
 */
export function seedGuide() {
  fakeSheet.seed('chapters', [
    ['chapter_id', 'order', 'active', 'icon', 'title_gu', 'title_hi', 'title_en', 'description_gu', 'description_hi', 'description_en', 'updated_at'],
    ['second', 2, '', 'B', 'બીજું', 'दूसरा', 'Second', '', '', '', OLD],
    ['first', 1, 'TRUE', 'A', 'પહેલું', '', 'First', 'વર્ણન', '', 'About', OLD],
    ['hidden', 3, 'FALSE', 'C', 'છુપું', '', 'Hidden', '', '', '', OLD],
  ]);
  fakeSheet.seed('points', [
    ['point_id', 'chapter_id', 'order', 'active', 'heading_gu', 'heading_hi', 'heading_en', 'text_gu', 'text_hi', 'text_en',
      'image_urls_gu', 'image_urls_hi', 'image_urls_en', 'video_url_gu', 'video_url_hi', 'video_url_en', 'updated_at'],
    ['p1', 'first', 1, '', 'મથાળું ૧', '', 'Heading 1', 'લખાણ', '', 'Text 1',
      'https://drive.google.com/file/d/abc123/view', '', '', 'https://youtu.be/dQw4w9WgXcQ', '', '', OLD],
    ['p2', 'first', 2, '', '', '', 'Heading 2', '', '', 'Text 2', '', '', '', '', '', '', OLD],
    ['p3', 'first', 3, 'no', 'છુપું', '', 'Hidden point', '', '', '', '', '', '', '', '', '', OLD],
    ['s1', 'second', 1, '', 'બ', 'ब', 'S1', '', '', '', '', '', '', '', '', '', OLD],
  ]);
  fakeSheet.seed('quiz', [
    ['question_id', 'chapter_id', 'point_id', 'lang', 'order', 'question', 'opt_a', 'opt_b', 'opt_c', 'opt_d', 'correct', 'explanation', 'active'],
    ['q1', 'first', 'p1', 'gu', 1, 'પ્રશ્ન?', 'ક', 'ખ', '', '', 'b', '', 'TRUE'],
    ['bad-answer', 'first', 'p1', 'gu', 2, 'Answer points at an empty option', 'ક', 'ખ', '', '', 'd', '', 'TRUE'],
    ['one-option', 'first', 'p1', 'gu', 3, 'Only one option', 'ક', '', '', '', 'a', '', 'TRUE'],
    ['off', 'first', 'p1', 'gu', 4, 'Switched off', 'ક', 'ખ', '', '', 'a', '', 'FALSE'],
  ]);
  invalidateGuideCache();
}
