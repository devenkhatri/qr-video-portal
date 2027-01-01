import { describe, expect, it } from 'vitest';
import { cleanPerson, newPerson, scoreOf, type PersonFields, type ScreeningSet } from '@/lib/personFields';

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
