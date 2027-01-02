import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPerson, listCampPeople, listOwnPeople, saveFollowUpsAndList, savePeople, searchPeople } from '@/lib/campPeople';
import { recordDownload, reportData } from '@/lib/campReportData';
import { assignCamp, saveCamps } from '@/lib/camps';
import { cleanPerson, newPerson, scoreOf, type PersonFields, type ScreeningSet } from '@/lib/personFields';
import { SCREENING_QUESTIONS } from '@/lib/screening';
import type { Staff } from '@/lib/staffAuth';
import { NO_FOLLOW_UP } from '@/lib/followUp';
import { fakeSheet } from './helpers/fakeSheets';
import { fakeSupabase } from './helpers/fakeSupabase';
import { registrations, seedRegistrations } from './helpers/fixtures';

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
    seedRegistrations();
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

/** A change to follow-up fields, each made `msAgo` ago. */
const follow = (values: Record<string, string>, msAgo = 0, change: Record<string, unknown> = {}) => ({
  id: id(1), campId: id(900), changes: Object.fromEntries(Object.entries(values).map(([f, value]) => [f, { value, msAgo }])), ...change,
});
const saveFollow = async (input: object, actor = CREATOR) => (await saveFollowUpsAndList(actor, [input], null)).results[0];

describe('follow-up in the Sheet', () => {
  beforeEach(async () => {
    fakeSheet.reset();
    fakeSupabase.reset();
    seedRegistrations();
    await saveCamps(CREATOR, [camp], null);
    await savePeople(CREATOR, [entry(1, { editedMsAgo: 600_000 })], null);
  });

  it('merges different exams from two devices, whatever order they arrive in', async () => {
    await saveFollow(follow({ via: 'abnormal' }, 60_000));
    const result = await saveFollow(follow({ breast: 'normal' }, 120_000));
    expect(result.ok).toBe(true);
    expect(stored()[0]).toMatchObject({ via_exam: 'abnormal', breast_exam: 'normal', oral_exam: '' });
    expect(stored()).toHaveLength(1);
  });

  it('refuses an older change to the same field and names the field, not the value', async () => {
    await saveFollow(follow({ via: 'abnormal' }));
    const result = await saveFollow(follow({ via: 'normal', oral: 'normal' }, 60_000));
    expect(result).toMatchObject({
      ok: false, status: 409, error: 'Someone saved a newer VIA exam for this person. Open them, check and save again.',
    });
    expect(!result.ok && result.error).not.toMatch(/abnormal|normal/i);
    expect(stored()[0]).toMatchObject({ via_exam: 'abnormal', oral_exam: '' });
  });

  it('takes the newer change to a field', async () => {
    await saveFollow(follow({ outcome: 'pre_cancer' }, 60_000));
    await saveFollow(follow({ outcome: 'cancer' }));
    expect(stored()[0].final_outcome).toBe('cancer');
  });

  it('sending the same follow-up twice changes nothing', async () => {
    await saveFollow(follow({ remarks: 'Seen' }));
    const before = stored()[0];
    const writes = fakeSheet.writes.length;
    expect((await saveFollow(follow({ remarks: 'Seen' }))).ok).toBe(true);
    expect(stored()[0]).toEqual(before);
    expect(fakeSheet.writes).toHaveLength(writes);
  });

  it('a correction to details made before a follow-up is still accepted', async () => {
    await saveFollow(follow({ via: 'normal' }));
    const [result] = await savePeople(CREATOR, [entry(1, { name: 'Corrected Name', editedMsAgo: 60_000 })], null);
    expect(result.ok).toBe(true);
    expect(stored()[0]).toMatchObject({ name: 'Corrected Name', via_exam: 'normal' });
  });

  it('recording a result writes follow_up yes', async () => {
    await saveFollow(follow({ followUp: 'no' }, 60_000));
    await saveFollow(follow({ breast: 'normal' }));
    expect(stored()[0]).toMatchObject({ follow_up: 'yes', breast_exam: 'normal' });
  });

  it('refuses no follow-up while a result is recorded', async () => {
    await saveFollow(follow({ via: 'normal' }, 60_000));
    expect(await saveFollow(follow({ followUp: 'no' }))).toMatchObject({
      ok: false, status: 400, error: 'Set the exams, tests and opinion back to Pending to choose no follow-up.',
    });
    expect((await saveFollow(follow({ via: '', followUp: 'no' }))).ok).toBe(true);
    expect(stored()[0]).toMatchObject({ follow_up: 'no', via_exam: '' });
  });

  it('refuses a value that is not one of the choices', async () => {
    expect(await saveFollow(follow({ via: 'positive' }))).toMatchObject({ ok: false, status: 400 });
  });

  it('a creator cannot follow up another creator\u2019s person; a manager can', async () => {
    expect(await saveFollow(follow({ via: 'normal' }), OTHER)).toMatchObject({ ok: false, status: 404, error: 'No such person.' });
    expect(await saveFollow(follow({ via: 'normal' }, 0, { campId: id(901) }))).toMatchObject({ ok: false, status: 404 });
    expect(await saveFollow(follow({ via: 'normal' }, 0, { id: id(2) }))).toMatchObject({ ok: false, status: 404 });
    expect((await saveFollow(follow({ via: 'normal' }), MANAGER)).ok).toBe(true);
  });

  it('lists follow-up with each person, blank where never set', async () => {
    expect((await listOwnPeople(CREATOR))[0].followUp).toEqual(NO_FOLLOW_UP);
    await saveFollow(follow({ tests: 'not_done', testsDone: 'Biopsy', site: 'Oral' }));
    expect((await listOwnPeople(CREATOR))[0].followUp).toEqual({
      ...NO_FOLLOW_UP, followUp: 'yes', tests: 'not_done', testsDone: 'Biopsy', site: 'Oral',
    });
  });

  it('audits the change without health details', async () => {
    await saveFollow(follow({ outcome: 'cancer', remarks: 'Referred' }));
    const row = fakeSupabase.audit.find(a => a.action === 'camp_person.follow_up');
    expect(row).toMatchObject({ target_type: 'camp_person', target_id: id(1), details: { campId: id(900) } });
    expect(Object.keys(row!.details as object)).toEqual(['campId']);
  });

  // A new Google Sheet tab has 26 columns, fewer than the app writes
  it('widens a tab that is too narrow for its columns', async () => {
    fakeSheet.reset();
    seedRegistrations();
    fakeSheet.limit('camp_people', 1000, 26);
    await saveCamps(CREATOR, [camp], null);
    const [result] = await savePeople(CREATOR, [entry(1)], null);
    expect(result.ok).toBe(true);
    expect(fakeSheet.rows('camp_people')[0]).toContain('follow_up_times');
  });
});

describe('reader accounts for camp people', () => {
  const OWN = ['0', 'none', '2026-05-01T00:00:00.000Z', '1:N'];
  const screening = (r: Record<string, string>) => [r.screening_score, r.screening_band, r.screening_at, r.screening_answers];
  const save = (...entries: object[]) => savePeople(CREATOR, entries, null);

  beforeEach(async () => {
    fakeSupabase.reset();
    seedRegistrations();
    await saveCamps(CREATOR, [camp, { ...camp, id: id(901), phc: 'Second' }], null);
  });

  it('links a new person and copies the result', async () => {
    await save(entry(1));
    const [user] = registrations();
    expect(stored()[0].user_id).toBe(user.user_id);
    expect(user).toMatchObject({ mobile: '9000000001', district: 'Mehsana', state: 'Gujarat', source: id(900) });
    expect(screening(user)).toEqual(['4', 'doctor', '2027-01-02T06:30:00.000Z', stored()[0].answers]);
  });

  it('puts one user across two camps', async () => {
    await save(entry(1));
    await save(entry(2, { campId: id(901) }));
    expect(new Set(stored().map(p => p.user_id)).size).toBe(1);
    expect(registrations()).toHaveLength(1);
    expect(registrations()[0].source).toBe(id(900));
  });

  it('gives two people on one number in one sync one user', async () => {
    await save(entry(1), entry(2, { name: 'Relative' }));
    expect(new Set(stored().map(p => p.user_id)).size).toBe(1);
    expect(registrations()).toHaveLength(1);
  });

  it('leaves a person saved before this change unlinked', async () => {
    await save(entry(1, { editedMsAgo: 600_000 }));
    const column = fakeSheet.rows('camp_people')[0].indexOf('user_id');
    fakeSheet.seed('camp_people', fakeSheet.rows('camp_people').map((r, i) => r.map((v, c) => (i && c === column ? '' : v))));
    seedRegistrations();
    const [result] = await save(entry(1, { name: 'Corrected Name' }));
    expect(result.ok).toBe(true);
    expect(registrations()).toEqual([]);
    expect(stored()[0].user_id).toBe('');
  });

  it('copies nothing for a score to check', async () => {
    await save(entry(1, { answers: { 4: true }, deviceScore: 8 }));
    expect(screening(registrations()[0])).toEqual(['', '', '', '']);
  });

  it('updates its copy when answers are corrected', async () => {
    await save(entry(1, { editedMsAgo: 60_000 }));
    await save(entry(1, { answers: answers(4, 5) }));
    expect(registrations()[0]).toMatchObject({ screening_score: '8', screening_answers: stored()[0].answers });
  });

  // Otherwise nothing could find the old copy again, even on a wrong number
  it('takes its copy back when a correction leaves the score to check', async () => {
    await save(entry(1, { editedMsAgo: 60_000 }));
    await save(entry(1, { answers: { 4: true }, deviceScore: 8 }));
    expect(screening(registrations()[0])).toEqual(['', '', '', '']);
  });

  it('never replaces a result the reader got themselves', async () => {
    seedRegistrations(['u-1', 'Test Person', '40', 'Female', '9000000001', '', 'India', 'Gujarat', 'Patan', 'Nurse', '', 'qr', 'No', ...OWN]);
    await save(entry(1, { editedMsAgo: 60_000 }));
    await save(entry(1, { answers: answers(4, 5) }));
    expect(stored()[0].user_id).toBe('u-1');
    expect(screening(registrations()[0])).toEqual(OWN);
  });

  it('moves the link when the mobile is corrected, and leaves no result on the wrong number', async () => {
    await save(entry(1, { editedMsAgo: 60_000 }));
    await save(entry(1, { mobile: '9000000002' }));
    const [wrong, right] = registrations();
    expect(wrong.mobile).toBe('9000000001');
    expect(screening(wrong)).toEqual(['', '', '', '']);
    expect(right).toMatchObject({ mobile: '9000000002', screening_score: '4' });
    expect(stored()[0].user_id).toBe(right.user_id);
  });

  it('makes no second user when a save is resent after the camp write failed', async () => {
    const append = fakeSheet.client.spreadsheets.values.append;
    const failing = vi.spyOn(fakeSheet.client.spreadsheets.values, 'append').mockImplementation(async args => {
      if (args.range.startsWith('camp_people')) throw new Error('Sheets is down');
      return append(args);
    });
    await expect(save(entry(1))).rejects.toThrow('Sheets is down');
    failing.mockRestore();
    await save(entry(1));
    expect(registrations()).toHaveLength(1);
    expect(stored()[0].user_id).toBe(registrations()[0].user_id);
  });

  const NONE = ['', '', '', ''];
  const old = (change: Record<string, unknown> = {}) => entry(1, { editedMsAgo: 600_000, ...change });
  const onNumber = (mobile: string) => registrations().filter(r => r.mobile === mobile);
  /** Makes the camp tab's next writes fail, as a poor connection or a busy Sheet would */
  const failing = (method: 'append' | 'batchUpdate', tab: string) => {
    const real = fakeSheet.client.spreadsheets.values[method] as (args: never) => Promise<unknown>;
    return vi.spyOn(fakeSheet.client.spreadsheets.values, method).mockImplementation((async (args: { range?: string; requestBody: { data?: { range: string }[] } }) => {
      if ((args.range ?? args.requestBody.data?.[0].range ?? '').startsWith(tab)) throw new Error('Sheets is down');
      return real(args as never);
    }) as never);
  };

  it('keeps no stale result after a name correction and then new answers', async () => {
    await save(old({ name: 'Tset Person' }));
    await save(entry(1, { editedMsAgo: 300_000 }));
    await save(entry(1, { answers: answers(4, 5) }));
    expect(screening(registrations()[0])).toEqual(NONE);
  });

  it('takes the result back from someone whose name was entered by mistake', async () => {
    seedRegistrations(['u-1', 'Test Person', '40', 'Female', '9000000001']);
    await save(old());
    await save(entry(1, { name: 'Someone Else' }));
    expect(screening(registrations()[0])).toEqual(NONE);
  });

  it.each([
    ['mobile is corrected', { mobile: '9000000002' }],
    ['score turns into one to check', { answers: { 4: true }, deviceScore: 8 }],
  ])('keeps the result when a relative with the same answers has their %s', async (_, change) => {
    await save(old(), entry(2, { name: 'Relative', editedMsAgo: 600_000 }));
    await save(entry(2, { name: 'Relative', ...change }));
    expect(screening(onNumber('9000000001')[0])[0]).toBe('4');
  });

  it('leaves no result on a wrong number corrected before the resend of a failed save', async () => {
    const down = failing('append', 'camp_people');
    await expect(save(old())).rejects.toThrow('Sheets is down');
    down.mockRestore();
    await save(entry(1, { mobile: '9000000002' }));
    expect(screening(onNumber('9000000001')[0])).toEqual(NONE);
    expect(screening(onNumber('9000000002')[0])[0]).toBe('4');
  });

  it('copies the corrected answers when they change before the resend of a failed save', async () => {
    const down = failing('append', 'camp_people');
    await expect(save(old())).rejects.toThrow('Sheets is down');
    down.mockRestore();
    await save(entry(1, { answers: answers(4, 5) }));
    expect(registrations()[0].screening_score).toBe('8');
  });

  it('copies the result on a resend when only the copy failed', async () => {
    const down = failing('batchUpdate', 'registrations');
    await expect(save(entry(1, { editedMsAgo: 0 }))).rejects.toThrow('Sheets is down');
    down.mockRestore();
    await save(entry(1, { editedMsAgo: 0 }));
    expect(registrations()[0].screening_score).toBe('4');
  });

  it('removes the old copy even when saving the correction fails part way', async () => {
    await save(old());
    const down = failing('batchUpdate', 'camp_people');
    await expect(save(entry(1, { mobile: '9000000002' }))).rejects.toThrow('Sheets is down');
    down.mockRestore();
    expect(screening(onNumber('9000000001')[0])).toEqual(NONE);
    await save(entry(1, { mobile: '9000000002' }));
    expect(screening(onNumber('9000000002')[0])[0]).toBe('4');
  });

  // Two devices syncing one new number at once make two rows, and sign-in reads the later one
  it('removes its copy from every row of the number', async () => {
    await save(old());
    const [head, row] = fakeSheet.rows('registrations');
    fakeSheet.seed('registrations', [head, row, ['u-twin', ...row.slice(1)]]);
    await save(entry(1, { mobile: '9000000002' }));
    expect(onNumber('9000000001').map(screening)).toEqual([NONE, NONE]);
  });

  // The app keys entries by id; a request built by hand need not
  it('takes a person once from a batch that sends them twice', async () => {
    const results = await save(entry(1), entry(1, { mobile: '9000000002' }));
    expect(results.map(r => r.ok)).toEqual([true, false]);
    expect(registrations().map(r => r.mobile)).toEqual(['9000000001']);
    expect(stored()).toHaveLength(1);
  });

  it('makes no account for a refused person', async () => {
    await save(entry(1, { consentMsAgo: undefined }), entry(2, { campId: id(999) }));
    expect(registrations()).toEqual([]);
  });
});

describe('finding people and report data', () => {
  const range = { district: 'Mehsana', from: '2027-01-01', to: '2027-01-31' };

  beforeEach(async () => {
    fakeSheet.reset();
    fakeSupabase.reset();
    seedRegistrations();
    await saveCamps(CREATOR, [camp], null);
    await saveCamps(OTHER, [{ ...camp, id: id(901), date: '2027-02-10', district: ' mehsana ' }], null);
    await savePeople(CREATOR, [entry(1, { name: 'Asha Example', mobile: '9000000011' })], null);
    await savePeople(OTHER, [entry(2, { campId: id(901), name: 'Bina Example', mobile: '9000000022' })], null);
  });

  it('lists one camp’s people to whoever may see it', async () => {
    expect((await listCampPeople(MANAGER, id(901))).map(p => p.name)).toEqual(['Bina Example']);
    expect((await listCampPeople(CREATOR, id(900))).map(p => p.name)).toEqual(['Asha Example']);
    await expect(listCampPeople(MANAGER, id(999))).rejects.toMatchObject({ status: 404, message: 'No such camp.' });
  });

  it('gives a creator nothing of another’s camp by id, search or district', async () => {
    await expect(listCampPeople(CREATOR, id(901))).rejects.toMatchObject({ status: 404 });
    await expect(reportData(CREATOR, { campId: id(901) })).rejects.toMatchObject({ status: 404 });
    expect(await searchPeople(CREATOR, 'Bina')).toEqual([]);
    const report = await reportData(CREATOR, { ...range, to: '2027-12-31' });
    expect(report.camps.map(c => c.id)).toEqual([id(900)]);
    expect(report.people.map(p => p.name)).toEqual(['Asha Example']);
  });

  it('searches by part of a name or mobile', async () => {
    const names = async (q: string) => (await searchPeople(MANAGER, q)).map(p => p.name).sort();
    expect(await names('exam')).toEqual(['Asha Example', 'Bina Example']);
    expect(await names('  BINA   ex ')).toEqual(['Bina Example']);
    expect(await names('00022')).toEqual(['Bina Example']);
    expect(await names('+91 90000 00011')).toEqual(['Asha Example']);
    expect(await names('zzz')).toEqual([]);
  });

  it('finds a whole mobile written with 0, 91 or +91 in front', async () => {
    const names = async (q: string) => (await searchPeople(MANAGER, q)).map(p => p.name);
    for (const q of ['09000000022', '919000000022', '91 90000 00022', '0 90000-00022', '+919000000022']) {
      expect(await names(q), q).toEqual(['Bina Example']);
    }
    // 91 can also be how a number begins, so part of a number is searched for as typed
    expect(await names('9100')).toEqual([]);
    expect(await names('090000')).toEqual([]);
  });

  it('refuses a search of fewer than 3 characters', async () => {
    for (const q of ['ab', '  a  ', '', undefined, 123]) {
      await expect(searchPeople(MANAGER, q)).rejects.toMatchObject({ status: 400, message: 'Type at least 3 letters or digits.' });
    }
  });

  it('takes a district report’s camps by date, ignoring capitals', async () => {
    const all = await reportData(MANAGER, { district: 'MEHSANA', from: '2027-01-01', to: '2027-02-10' });
    expect(all.camps.map(c => c.id).sort()).toEqual([id(900), id(901)]);
    expect(all.people).toHaveLength(2);
    expect(all.bands).toEqual({ screen: 1, doctor: 4 });
    const january = await reportData(MANAGER, range);
    expect(january.camps.map(c => c.id)).toEqual([id(900)]);
    expect(january.people.map(p => p.name)).toEqual(['Asha Example']);
    expect(await reportData(MANAGER, { ...range, district: 'Patan' })).toMatchObject({ camps: [], people: [] });
  });

  it('takes every district the person may see when none is chosen', async () => {
    const dates = { from: '2027-01-01', to: '2027-02-10' };
    for (const district of ['', '  ', undefined]) {
      const all = await reportData(MANAGER, { ...dates, district });
      expect(all.camps.map(c => c.id).sort(), String(district)).toEqual([id(900), id(901)]);
    }
    const own = await reportData(CREATOR, { ...dates, district: '' });
    expect(own.camps.map(c => c.id)).toEqual([id(900)]);
  });

  it('asks for two dates in order', async () => {
    for (const scope of [null, {}, { ...range, district: 'x'.repeat(61) }, { ...range, from: '2027-02-30' }, { ...range, to: '2026-12-31' }]) {
      await expect(reportData(MANAGER, scope)).rejects.toMatchObject({ status: 400, message: 'Choose the dates.' });
    }
  });

  it('records a download of all districts', async () => {
    await recordDownload(MANAGER, { ...range, district: '' }, 'counts', null);
    expect(fakeSupabase.audit.at(-1)).toMatchObject({ action: 'camp_report.counts', target_id: 'all', details: { scope: { ...range, district: '' } } });
  });

  it('puts no answers in a report', async () => {
    const report = await reportData(MANAGER, { campId: id(900) });
    expect(report.camps.map(c => c.id)).toEqual([id(900)]);
    expect(report.people).toHaveLength(1);
    expect(report.people[0]).not.toHaveProperty('answers');
  });

  it('records a download with the scope and nothing about the people', async () => {
    await recordDownload(MANAGER, { campId: id(900) }, 'names', '1.2.3.4');
    await recordDownload(MANAGER, range, 'counts', null);
    const rows = fakeSupabase.audit.filter(a => String(a.action).startsWith('camp_report.'));
    expect(rows).toMatchObject([
      { action: 'camp_report.names', target_type: 'camp_report', target_id: id(900), details: { scope: { campId: id(900) } } },
      { action: 'camp_report.counts', target_type: 'camp_report', details: { scope: range } },
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/Asha|9000000011/);
  });

  it('refuses a download it cannot record', async () => {
    fakeSupabase.auditFails = true;
    await expect(recordDownload(MANAGER, { campId: id(900) }, 'counts', null)).rejects.toThrow(/audit log/);
  });

  it('records no download of another’s camp, of district names, or of an unknown kind', async () => {
    const before = fakeSupabase.audit.length;
    await expect(recordDownload(CREATOR, { campId: id(901) }, 'names', null)).rejects.toMatchObject({ status: 404 });
    await expect(recordDownload(MANAGER, range, 'names', null)).rejects.toMatchObject({ status: 400 });
    await expect(recordDownload(MANAGER, range, 'all', null)).rejects.toMatchObject({ status: 400 });
    expect(fakeSupabase.audit).toHaveLength(before);
  });
});

describe('a camp shared with another camp creator', () => {
  const OWNER: Staff = { id: 'u-creator', email: 'creator@x.in', role: 'camp_creator', district: 'Mehsana' };
  const HELPER: Staff = { ...OWNER, id: 'u-helper', email: 'helper@x.in' };
  const BOSS: Staff = { id: 'u-manager', email: 'manager@x.in', role: 'manager', district: null };
  const send = (who: Staff, n: number) => savePeople(who, [entry(n)], null);

  beforeEach(async () => {
    fakeSupabase.reset();
    seedRegistrations();
    fakeSupabase.profiles = [{ id: HELPER.id, email: HELPER.email, full_name: 'H', role: 'camp_creator', district: null, disabled_at: null }];
    await saveCamps(OWNER, [{
      id: id(900), date: '2027-01-02', country: 'India', state: 'Gujarat', district: 'Mehsana', taluka: 'Visnagar',
      phc: 'Jagudan', village: '', campType: 'all', organiser: '', supporter: '',
    }], null);
    await send(OWNER, 1);
  });

  it('gives them its people, search, follow-up and report until they are removed', async () => {
    expect((await send(HELPER, 2))[0]).toMatchObject({ ok: false, status: 404 });
    await assignCamp(BOSS, id(900), [HELPER.id], null);

    expect((await send(HELPER, 2))[0]).toMatchObject({ ok: true });
    expect((await listOwnPeople(HELPER)).map(p => p.id).sort()).toEqual([id(1), id(2)]);
    expect(await searchPeople(HELPER, 'Test')).toHaveLength(2);
    const followed = await saveFollowUpsAndList(HELPER, [{ id: id(1), campId: id(900), changes: { breast: { value: 'normal', msAgo: 0 } } }], null);
    expect(followed.results[0]).toMatchObject({ ok: true });
    expect((await reportData(HELPER, { campId: id(900) })).people).toHaveLength(2);

    await assignCamp(BOSS, id(900), [], null);
    expect(await listOwnPeople(HELPER)).toEqual([]);
    await expect(listCampPeople(HELPER, id(900))).rejects.toMatchObject({ status: 404 });
    expect((await listOwnPeople(OWNER))).toHaveLength(2);
  });
});
