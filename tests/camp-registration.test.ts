import { beforeEach, describe, expect, it } from 'vitest';
import { openRegistrations, type Registrant, type ScreeningCopy } from '@/lib/campRegistration';
import { fakeSheet } from './helpers/fakeSheets';

const HEADERS = [
  'user_id', 'name', 'age', 'gender', 'mobile', 'email', 'country', 'state', 'district', 'userType', 'timestamp',
  'source', 'needsAssistance', 'screening_score', 'screening_band', 'screening_at', 'screening_answers', 'verified',
];
const CAMP = '00000000-0000-4000-8000-000000000900';
const NOW = Date.parse('2027-01-02T10:00:00.000Z');
const person: Registrant = {
  name: 'Test Person', age: 40, sex: 'female', mobile: '9000000001',
  country: 'India', state: 'Gujarat', district: 'Mehsana', campId: CAMP,
};
const copy: ScreeningCopy = { score: 4, band: 'doctor', at: '2027-01-02T06:30:00.000Z', answers: '1:N,2:Y' };
const next: ScreeningCopy = { ...copy, score: 5, answers: '1:Y,2:Y' };

/** An existing registration; `screening` is columns N to Q */
const row = (id: string, name: string, mobile = '9000000001', screening = ['', '', '', '']) =>
  [id, name, '50', 'Male', mobile, 'a@x.in', 'India', 'Gujarat', 'Patan', 'Nurse', '2026-01-01T00:00:00.000Z', 'qr', 'No', ...screening, 'Yes'];
const seed = (...rows: string[][]) => fakeSheet.seed('registrations', [HEADERS, ...rows]);
const rows = () => fakeSheet.rows('registrations').slice(1);
const screening = (i: number) => [13, 14, 15, 16].map(c => rows()[i][c] ?? '');
const stored = (c: ScreeningCopy) => [String(c.score), c.band, c.at, c.answers];
const open = () => openRegistrations(NOW);

describe('camp registrations', () => {
  beforeEach(() => seed());

  it('adds a row for a new number', async () => {
    const users = await open();
    const id = users.link(person);
    await users.save();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].slice(0, 13)).toEqual([
      id, 'Test Person', '40', 'Female', '9000000001', '', 'India', 'Gujarat', 'Mehsana', 'Normal Person',
      '2027-01-02T10:00:00.000Z', CAMP, 'No',
    ]);
  });

  it('links an existing number, whatever the name', async () => {
    seed(row('u-1', 'Someone Else'));
    const before = rows();
    const users = await open();
    expect(users.link(person)).toBe('u-1');
    await users.save();
    expect(rows()).toEqual(before);
  });

  it('uses the latest of several rows, and reads +91 numbers', async () => {
    seed(row('u-1', 'A'), row('u-2', 'B', '+91 90000 00001'));
    expect((await open()).link(person)).toBe('u-2');
  });

  it('gives two people on one new number one user', async () => {
    const users = await open();
    const first = users.link(person);
    expect(users.link({ ...person, name: 'Relative' })).toBe(first);
    await users.save();
    expect(rows()).toHaveLength(1);
  });

  const apply = async (users: Awaited<ReturnType<typeof open>>) => {
    await users.save();
    await users.fill();
  };

  it('fills empty screening when the name matches', async () => {
    seed(row('u-1', 'Test Person'));
    const users = await open();
    expect(users.screen('u-1', person.mobile, '  test   PERSON ', copy)).toBe(true);
    await apply(users);
    expect(screening(0)).toEqual(stored(copy));
  });

  it('writes a copy only after the accounts are saved', async () => {
    const users = await open();
    users.screen(users.link(person), person.mobile, person.name, copy);
    await users.save();
    expect(screening(0)).toEqual(['', '', '', '']);
    await users.fill();
    expect(screening(0)).toEqual(stored(copy));
  });

  it('leaves screening alone for another name', async () => {
    seed(row('u-1', 'Someone Else'));
    const users = await open();
    expect(users.screen('u-1', person.mobile, person.name, copy)).toBe(false);
    await apply(users);
    expect(screening(0)).toEqual(['', '', '', '']);
  });

  it('leaves a user’s own result alone', async () => {
    const own = ['0', 'none', '2026-05-01T00:00:00.000Z', '1:N,2:N'];
    seed(row('u-1', 'Test Person', '9000000001', own));
    const users = await open();
    expect(users.screen('u-1', person.mobile, person.name, copy)).toBe(false);
    users.clear(person.mobile, copy);
    await apply(users);
    expect(screening(0)).toEqual(own);
  });

  it('leaves a result the reader got while the camp rows were being saved', async () => {
    const own = ['0', 'none', '2027-01-02T09:00:00.000Z', '1:N,2:N'];
    seed(row('u-1', 'Test Person'));
    const users = await open();
    users.screen('u-1', person.mobile, person.name, copy);
    await users.save();
    seed(row('u-1', 'Test Person', '9000000001', own));
    await users.fill();
    expect(screening(0)).toEqual(own);
  });

  it('checks the name again just before writing the copy', async () => {
    seed(row('u-1', 'Test Person'));
    const users = await open();
    users.screen('u-1', person.mobile, person.name, copy);
    await users.save();
    seed(row('u-1', 'Renamed Meanwhile'));
    await users.fill();
    expect(screening(0)).toEqual(['', '', '', '']);
  });

  it('does not write a copy that was cleared after it was queued', async () => {
    seed(row('u-1', 'Test Person'));
    const users = await open();
    users.screen('u-1', person.mobile, person.name, copy);
    users.clear(person.mobile, copy);
    await apply(users);
    expect(screening(0)).toEqual(['', '', '', '']);
  });

  it('replaces a copy by clearing it and screening again', async () => {
    seed(row('u-1', 'Test Person', '9000000001', stored(copy)));
    const users = await open();
    users.clear(person.mobile, copy);
    expect(users.screen('u-1', person.mobile, person.name, next)).toBe(true);
    await users.save();
    expect(screening(0)).toEqual(['', '', '', '']);
    await users.fill();
    expect(screening(0)).toEqual(stored(next));
  });

  it('clears a copy from every row of that number, and nothing else', async () => {
    seed(
      row('u-1', 'Test Person', '9000000001', stored(copy)), row('u-2', 'Test Person', '9000000001', stored(copy)),
      row('u-3', 'Test Person', '9000000001', stored(next)), row('u-4', 'Test Person', '9000000002', stored(copy)),
    );
    const users = await open();
    users.clear(person.mobile, copy);
    await apply(users);
    expect([0, 1, 2, 3].map(screening)).toEqual([['', '', '', ''], ['', '', '', ''], stored(next), stored(copy)]);
  });

  // The register route takes the id the browser sends, so another number can carry it
  it('fills only the row that has both the user id and the number', async () => {
    seed(row('u-1', 'Test Person'), row('u-1', 'Test Person', '9000000009'));
    const users = await open();
    users.screen('u-1', person.mobile, person.name, copy);
    await apply(users);
    expect(screening(0)).toEqual(stored(copy));
    expect(screening(1)).toEqual(['', '', '', '']);
  });

  it('writes text as typed and keeps column R', async () => {
    seed(row('u-1', 'Test Person'));
    const users = await open();
    users.screen('u-1', person.mobile, person.name, copy);
    users.link({ ...person, name: '=1+1', mobile: '9000000003' });
    await apply(users);
    expect(rows()[0][17]).toBe('Yes');
    expect(rows()[1][1]).toBe('=1+1');
  });
});
