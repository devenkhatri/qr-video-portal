import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPerson, listOwnPeople, savePeople } from '@/lib/campPeople';
import { saveCamps } from '@/lib/camps';
import { cleanPerson, newPerson, scoreOf, type PersonFields, type ScreeningSet } from '@/lib/personFields';
import { SCREENING_QUESTIONS } from '@/lib/screening';
import type { Staff } from '@/lib/staffAuth';
import { fakeSheet } from './helpers/fakeSheets';
import { fakeSupabase } from './helpers/fakeSupabase';

vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return { getSupabase: () => fakeSupabase.client };
});

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const text = { gu: 'પ્ર', hi: 'प्र', en: 'Q' };
const SET: ScreeningSet = { questions: [{ id: 1, weight: 1, text }, { id: 2, weight: 4, text }] };
const person = (n: number, change: Partial<PersonFields> = {}): PersonFields => ({
  id: id(n), campId: id(900), screeningDate: '2027-01-02', name: 'Test Person', age: 40, sex: 'female',
  mobile: '9000000001', answers: { 1: false, 2: true }, ...change,
});
const errorFor = (change: Record<string, unknown>) =>
  (cleanPerson({ ...person(1), ...change }) as { error?: string }).error;

describe('person fields', () => {
  it('asks for each required field by name', () => {
    expect(errorFor({ name: '  ' })).toBe('Enter the name.');
    for (const age of [0, 121, '', 40.5]) expect(errorFor({ age })).toBe('Enter an age from 1 to 120.');
    expect(errorFor({ sex: '' })).toBe('Choose the sex.');
    expect(errorFor({ mobile: '12345' })).toBe('Enter a 10-digit mobile number.');
    expect(errorFor({ screeningDate: '2027-02-30' })).toBe('Enter a valid screening date.');
    expect(errorFor({ id: 'p1' })).toBe('This person has no valid id.');
    expect(errorFor({ campId: '' })).toBe('This person has no valid camp.');
    expect(cleanPerson(null)).toHaveProperty('error');
  });

  it('accepts a mobile written with +91, 0 or spaces, and refuses 11 other digits', () => {
    for (const mobile of ['+91 98765 43210', '09876543210', '98765-43210']) {
      expect(cleanPerson(person(1, { mobile }))).toEqual({ person: person(1, { mobile: '9876543210' }) });
    }
    expect(errorFor({ mobile: '98765432101' })).toBe('Enter a 10-digit mobile number.');
  });

  it('keeps only yes or no answers, and leaves answers out when none were sent', () => {
    const odd = { 1: true, 2: 'Y', x: false } as unknown as Record<number, boolean>;
    expect(cleanPerson(person(1, { answers: odd }))).toEqual({ person: person(1, { answers: { 1: true } }) });
    const { answers: _, ...bare } = person(1);
    expect(cleanPerson(bare)).toEqual({ person: bare });
  });

  it('starts every question at No', () => {
    const fresh = newPerson(new Date(2027, 0, 2), id(900), SET);
    expect(fresh).toMatchObject({ campId: id(900), screeningDate: '2027-01-02', name: '', sex: '', mobile: '' });
    expect(fresh.answers).toEqual({ 1: false, 2: false });
    expect(scoreOf(SET, fresh.answers!)).toBe(0);
  });

  it('scores only a fully answered set', () => {
    expect(scoreOf(SET, { 1: true, 2: true })).toBe(5);
    expect(scoreOf(SET, { 1: true })).toBeNull();
    expect(scoreOf({ questions: [] }, {})).toBeNull();
  });
});

const CREATOR: Staff = { id: 'u-creator', email: 'creator@x.in', role: 'camp_creator', district: 'Mehsana' };
const OTHER: Staff = { ...CREATOR, id: 'u-other', email: 'other@x.in' };
const MANAGER: Staff = { id: 'u-manager', email: 'manager@x.in', role: 'manager', district: null };
const camp = {
  id: id(900), date: '2027-01-02', country: 'India', state: 'Gujarat', district: 'Mehsana', taluka: 'Visnagar',
  phc: 'Jagudan', village: '', campType: 'all', organiser: '', supporter: '',
};

// The built-in questions are in use here: ids 1-3 weigh 1, ids 4-13 weigh 4
const answers = (...yes: number[]) => Object.fromEntries(SCREENING_QUESTIONS.map(q => [q.id, yes.includes(q.id)]));
const entry = (n: number, change: Record<string, unknown> = {}) => ({
  ...person(n, { answers: answers(4) }), editedMsAgo: 0, consentMsAgo: 0, deviceScore: 4, ...change,
});
const stored = () => {
  const [head, ...rows] = fakeSheet.rows('camp_people');
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
};

describe('people in the Sheet', () => {
  beforeEach(async () => {
    fakeSupabase.reset();
    await saveCamps(CREATOR, [camp], null);
  });

  it('writes a person once however often it is sent', async () => {
    await savePeople(CREATOR, [entry(1)], null);
    const [again] = await savePeople(CREATOR, [entry(1)], null);
    expect(again.ok).toBe(true);
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toMatchObject({ person_id: id(1), camp_id: id(900), age: '40', created_by: 'u-creator', created_by_email: 'creator@x.in' });
    expect(stored()[0].consent_at).not.toBe('');
  });

  it('scores on the server and ignores the score the device sent', async () => {
    const [result] = await savePeople(CREATOR, [entry(1, { deviceScore: 99 })], null);
    expect(stored()[0]).toMatchObject({ score: '4', check_score: 'FALSE' });
    expect(result).toMatchObject({ ok: true, person: { score: 4, checkScore: false } });
    expect(result.ok && 'answers' in result.person).toBe(false);
  });

  it('keeps the device score and marks it when a question is unanswered', async () => {
    await savePeople(CREATOR, [entry(1, { answers: { 4: true }, deviceScore: 8 })], null);
    expect(stored()[0]).toMatchObject({ score: '8', check_score: 'TRUE', answers: '4:Y' });
  });

  it('keeps answers, score and consent time when an update has no answers', async () => {
    await savePeople(CREATOR, [entry(1)], null);
    const before = stored()[0];
    const { answers: _, consentMsAgo: __, deviceScore: ___, ...bare } = entry(1, { age: 41 });
    await savePeople(CREATOR, [bare], null);
    expect(stored()[0]).toMatchObject({ age: '41', answers: before.answers, score: '4', consent_at: before.consent_at });
  });

  it('refuses a new person without consent or answers', async () => {
    const results = await savePeople(CREATOR, [entry(1, { consentMsAgo: undefined }), entry(2, { answers: undefined })], null);
    expect(results.map(r => !r.ok && r.error)).toEqual(['Tick the consent box.', 'Answer the questions.']);
    expect(fakeSheet.rows('camp_people')).toHaveLength(1);
  });

  it('will not let a creator add to, change or read people in another creator’s camp', async () => {
    await savePeople(CREATOR, [entry(1)], null);
    const results = await savePeople(OTHER, [entry(2), entry(1, { name: 'Changed' })], null);
    for (const r of results) expect(r).toMatchObject({ ok: false, status: 404, error: 'No such camp.' });
    await expect(getPerson(OTHER, id(1))).rejects.toMatchObject({ status: 404 });
    expect(await listOwnPeople(OTHER)).toEqual([]);
    expect(stored()).toHaveLength(1);
  });

  it('will not move a person to another camp', async () => {
    await savePeople(CREATOR, [entry(1)], null);
    await saveCamps(OTHER, [{ ...camp, id: id(901) }], null);
    const [result] = await savePeople(OTHER, [entry(1, { campId: id(901), name: 'Taken' })], null);
    expect(result).toMatchObject({ ok: false, status: 404 });
    expect(stored()[0].name).toBe('Test Person');
  });

  it('lets a manager add to any camp', async () => {
    const [result] = await savePeople(MANAGER, [entry(1)], null);
    expect(result.ok).toBe(true);
    expect(await listOwnPeople(MANAGER)).toEqual([]);
    expect((await listOwnPeople(CREATOR)).map(p => p.id)).toEqual([id(1)]);
  });

  it('gives one person with their answers, to someone who may see them', async () => {
    await savePeople(CREATOR, [entry(1)], null);
    expect(await getPerson(MANAGER, id(1))).toMatchObject({ id: id(1), answers: answers(4), score: 4 });
  });

  it('keeps the later edit, not the later sync', async () => {
    await savePeople(CREATOR, [entry(1, { name: 'Newer Name' })], null);
    const [result] = await savePeople(CREATOR, [entry(1, { name: 'Older Name', answers: answers(5), editedMsAgo: 60_000 })], null);
    expect(result).toMatchObject({
      ok: false, status: 409,
      error: 'Someone saved a newer change to this person (name is now "Newer Name", answers differ). Open them, check and save again.',
    });
    expect(stored()[0].name).toBe('Newer Name');
  });

  it('leaves the follow-up columns blank', async () => {
    await savePeople(CREATOR, [entry(1)], null);
    for (const column of ['follow_up', 'via_exam', 'breast_exam', 'oral_exam', 'tests_status', 'tests_done', 'oncologist_opinion', 'final_outcome', 'suspected_site', 'remarks']) {
      expect(stored()[0][column]).toBe('');
    }
  });

  it('writes a name starting with = as text', async () => {
    await savePeople(CREATOR, [entry(1, { name: '=1+1' })], null);
    expect(stored()[0].name).toBe('=1+1');
  });

  it('puts no health detail in the audit row', async () => {
    await savePeople(CREATOR, [entry(1)], null);
    const row = fakeSupabase.audit.find(a => a.action === 'camp_person.create');
    expect(row).toMatchObject({ target_type: 'camp_person', target_id: id(1), details: { campId: id(900) } });
    expect(Object.keys(row!.details as object)).toEqual(['campId']);
  });
});
