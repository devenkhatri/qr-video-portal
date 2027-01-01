import { fakeSheet } from './fakeSheets';

/** The live headers of the `registrations` tab, A to R */
export const REGISTRATION_HEADERS = [
  'user_id', 'name', 'age', 'gender', 'mobile', 'email', 'country', 'state', 'district', 'userType', 'timestamp',
  'source', 'needsAssistance', 'screening_score', 'screening_band', 'screening_at', 'screening_answers', 'verified',
];

export const seedRegistrations = (...rows: string[][]) => fakeSheet.seed('registrations', [REGISTRATION_HEADERS, ...rows]);

/** The registrations by header name */
export function registrations(): Record<string, string>[] {
  const [head, ...rows] = fakeSheet.rows('registrations');
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
