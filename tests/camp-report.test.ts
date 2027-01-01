import { describe, expect, it } from 'vitest';
import type { Camp } from '@/lib/campFields';
import type { DevicePersonData } from '@/lib/campPeople';
import type { DeviceCamp } from '@/lib/campDevice';
import { byPlace, countRows, filterCamps, namedRows, placeOptions, summarise, toCsv, type Section } from '@/lib/campReport';
import { NO_FOLLOW_UP, type FollowUp } from '@/lib/followUp';
import type { Sex } from '@/lib/personFields';

const camp = (id: string, change: Partial<Camp> = {}): Camp => ({
  id, date: '2027-01-02', country: 'India', state: 'Gujarat', district: 'Mehsana', taluka: 'Visnagar', phc: 'Jagudan',
  village: 'Example Village', campType: 'all', organiser: '', supporter: '', createdBy: 'u1', createdAt: '', updatedAt: '', ...change,
});

const person = (id: string, age: number, sex: Sex, score: number, followUp: Partial<FollowUp> = {}, change: Partial<DevicePersonData> = {}): DevicePersonData => ({
  id, campId: 'c1', screeningDate: '2027-01-02', name: `Person ${id}`, age, sex, mobile: `900000000${id}`, score,
  checkScore: false, updatedAt: '', followUp: { ...NO_FOLLOW_UP, ...followUp }, ...change,
});

const PEOPLE = [
  person('1', 29, 'female', 0),
  person('2', 30, 'female', 1),
  person('3', 44, 'female', 3, { followUp: 'yes', via: 'abnormal', breast: 'not_done', tests: 'normal', outcome: 'pre_cancer' }),
  person('4', 45, 'male', 4),
  // A result recorded for someone whose score asks for nothing
  person('5', 59, 'male', 0, { followUp: 'yes', oral: 'normal' }),
  // A VIA result on someone who is not down as female
  person('6', 60, 'other', 0, { followUp: 'yes', via: 'normal' }),
  person('7', 61, 'female', 5, { followUp: 'no' }),
];
const BANDS = { screen: 1, doctor: 4 };

const of = (sections: Section[], title: string) =>
  Object.fromEntries(sections.find(s => s.title === title)!.counts.map(c => [c.label, c.ids.join('')]));

describe('camp report counts', () => {
  const report = summarise(PEOPLE, BANDS);

  it('has the sections of the report, in order', () => {
    expect(report.map(s => s.title)).toEqual([
      'Registered', 'Sex', 'Age', 'Score', 'VIA exam', 'Breast exam', 'Oral exam', 'Tests', 'Oncologist opinion', 'Final outcome',
    ]);
    expect(of(report, 'Registered')).toEqual({ Registered: '1234567' });
  });

  it('counts by sex and age at the boundaries 29/30, 44/45, 59/60', () => {
    expect(of(report, 'Sex')).toEqual({ Female: '1237', Male: '45', Other: '6' });
    expect(of(report, 'Age')).toEqual({ 'Under 30': '1', '30-44': '23', '45-59': '45', '60 and over': '67' });
  });

  it('bands the score by the Sheet’s limits', () => {
    expect(of(report, 'Score')).toEqual({ '0': '156', '1 to 3': '23', '4 and above': '47' });
    expect(of(summarise(PEOPLE, { screen: 2, doctor: 5 }), 'Score')).toEqual({ '0 to 1': '1256', '2 to 4': '34', '5 and above': '7' });
  });

  it('counts pending only among those needing follow-up', () => {
    // 1 scores nothing and 7 is marked as not needing it
    expect(of(report, 'Breast exam')).toEqual({ Examined: '', 'Positive (Abnormal)': '', 'Negative (Normal)': '', Pending: '2456', 'Not done': '3' });
  });

  it('counts a result for someone whose score says none', () => {
    expect(of(report, 'Oral exam')).toMatchObject({ Examined: '5', 'Negative (Normal)': '5', 'Positive (Abnormal)': '', Pending: '2346' });
  });

  it('counts VIA for women and anyone with a VIA result', () => {
    expect(of(report, 'VIA exam')).toEqual({ Examined: '36', 'Positive (Abnormal)': '3', 'Negative (Normal)': '6', Pending: '2', 'Not done': '' });
  });

  it('counts tests and opinion by status for those needing follow-up', () => {
    expect(of(report, 'Tests')).toEqual({ Pending: '2456', 'Not done': '', Abnormal: '', Normal: '3' });
    expect(of(report, 'Oncologist opinion')).toMatchObject({ Pending: '23456' });
  });

  it('counts pending outcomes', () => {
    // Only a score of 0 with no follow-up is Normal by itself
    expect(of(report, 'Final outcome')).toEqual({ Pending: '24567', Normal: '1', 'Pre-Cancer': '3', Cancer: '' });
  });

  it('gives zeros for nobody', () => {
    expect(summarise([], BANDS).flatMap(s => s.counts).every(c => c.ids.length === 0)).toBe(true);
    expect(countRows(summarise([], BANDS))).toContainEqual(['Registered', 'Registered', '0']);
  });

  it('puts the counts in rows for the file', () => {
    expect(countRows(report).slice(0, 3)).toEqual([['Section', 'Count', 'People'], ['Registered', 'Registered', '7'], ['Sex', 'Male', '2']]);
  });
});

describe('score band labels', () => {
  it('cannot be read by Excel as a date', () => {
    for (const bands of [BANDS, { screen: 2, doctor: 5 }]) {
      for (const { label } of summarise([], bands).find(s => s.title === 'Score')!.counts) expect(label).not.toMatch(/^\d+\s*[-/]\s*\d+$/);
    }
  });
});

describe('totals by taluka and PHC', () => {
  it('counts one place typed two ways as one row, and keeps an empty camp', () => {
    const camps = [
      camp('c1'),
      camp('c2', { taluka: ' visnagar ', phc: 'JAGUDAN' }),
      camp('c3', { taluka: 'Kadi', phc: 'Nandasan' }),
    ];
    const people = [person('1', 40, 'female', 0), person('2', 40, 'female', 0, {}, { campId: 'c2' })];
    expect(byPlace(camps, people)).toEqual([
      { taluka: 'Kadi', phc: 'Nandasan', ids: [] },
      { taluka: 'Visnagar', phc: 'Jagudan', ids: ['1', '2'] },
    ]);
  });
});

describe('the named list', () => {
  const people = [
    person('2', 44, 'female', 3, { via: 'abnormal', breast: 'not_done', oral: 'normal' }),
    person('1', 45, 'male', 4, {}, { screeningDate: '2027-01-03' }),
    person('3', 50, 'male', 4, {}, { campId: 'elsewhere' }),
  ];

  it('lists the camp’s people by screening date then name', () => {
    expect(namedRows(camp('c1'), people)).toEqual([
      ['Serial no.', 'Screening date', 'Taluka', 'Village', 'Name', 'VIA', 'Breast', 'Oral'],
      ['1', '2027-01-02', 'Visnagar', 'Example Village', 'Person 2', 'Positive', 'Not done', 'Negative'],
      ['2', '2027-01-03', 'Visnagar', 'Example Village', 'Person 1', '—', '', ''],
    ]);
  });

  it('names no age, sex or mobile', () => {
    const text = toCsv(namedRows(camp('c1'), people));
    expect(text).not.toMatch(/9000000001|female|Male|"44"|"45"/);
  });

  it('gives a header only for nobody', () => {
    expect(namedRows(camp('c1'), [])).toHaveLength(1);
  });
});

describe('the CSV file', () => {
  it('is quoted, with a byte order mark and CRLF lines', () => {
    expect(toCsv([['a', 'say "hi", twice'], ['આશા', '']])).toBe('\uFEFF"a","say ""hi"", twice"\r\n"આશા",""\r\n');
  });

  it('writes a formula-like value as text', () => {
    for (const value of ['=1+1', '+91', '-2', '@x', '\tx', '\rx']) {
      expect(toCsv([[value]])).toBe(`\uFEFF"'${value}"\r\n`);
    }
  });
});

describe('filters on the camp list', () => {
  const at = (id: string, district: string, taluka: string, phc: string): DeviceCamp => ({
    id, state: 'synced', savedBy: 'u1', savedByEmail: 'a@x.in', changedAt: 0, camp: camp(id, { district, taluka, phc }),
  });
  const camps = [
    at('c1', 'Mehsana', 'Visnagar', 'Jagudan'),
    at('c2', ' mehsana ', 'VISNAGAR', 'Gozaria'),
    at('c3', 'Mehsana', 'Kadi', 'Nandasan'),
    at('c4', 'Patan', 'Sidhpur', 'Kakoshi'),
  ];
  const ids = (choice: { district?: string; taluka?: string; phc?: string }) =>
    filterCamps(camps, { district: '', taluka: '', phc: '', ...choice }).map(c => c.id).join();

  it('narrows camps by district, taluka and PHC, ignoring capitals', () => {
    expect(ids({})).toBe('c1,c2,c3,c4');
    expect(ids({ district: 'Mehsana' })).toBe('c1,c2,c3');
    expect(ids({ district: 'Mehsana', taluka: 'visnagar' })).toBe('c1,c2');
    expect(ids({ district: 'Mehsana', taluka: 'Visnagar', phc: 'jagudan' })).toBe('c1');
  });

  it('offers only places inside the one chosen', () => {
    expect(placeOptions(camps, { district: '', taluka: '', phc: '' }).districts).toEqual(['Mehsana', 'Patan']);
    expect(placeOptions(camps, { district: 'mehsana', taluka: '', phc: '' })).toMatchObject({
      talukas: ['Kadi', 'Visnagar'], phcs: ['Gozaria', 'Jagudan', 'Nandasan'],
    });
    expect(placeOptions(camps, { district: 'Mehsana', taluka: 'Visnagar', phc: '' }).phcs).toEqual(['Gozaria', 'Jagudan']);
  });
});
