/**
 * The counts and files of a camp report. Each count keeps the ids of the people behind it, so the screen
 * can list them without asking again. No server imports: this is part of the browser bundle.
 */
import type { DeviceCamp } from './campDevice';
import type { Camp, CampFields } from './campFields';
import type { DevicePersonData } from './campPeople';
import { normalizeDistrict } from './district';
import { effective, needsFollowUp, OUTCOME_NAMES, outcomeOf, RESULT_NAMES, type FollowUp } from './followUp';
import { SEX_NAMES, type Sex } from './personFields';
import type { BandThresholds } from './screening';

export interface Count {
  label: string;
  ids: string[];
}
export interface Section {
  title: string;
  counts: Count[];
}

type Test = (p: DevicePersonData) => boolean;

const AGE_GROUPS: [string, number, number][] = [['Under 30', 0, 29], ['30-44', 30, 44], ['45-59', 45, 59], ['60 and over', 60, Infinity]];

const followed = (p: DevicePersonData) => effective(p.followUp);
const needed: Test = p => needsFollowUp(followed(p), p.score);
const mayHaveVia: Test = p => p.sex === 'female' || Boolean(p.followUp.via);

export function summarise(people: DevicePersonData[], bands: BandThresholds): Section[] {
  const count = (label: string, test: Test): Count => ({ label, ids: people.filter(test).map(p => p.id) });
  const { screen, doctor } = bands;
  // In words: Excel reads 1-3 as a date
  const range = (from: number, to: number) => (from < to ? `${from} to ${to}` : String(from));

  const exam = (title: string, field: 'via' | 'breast' | 'oral', applies: Test): Section => {
    const has = (label: string, ...values: string[]) => count(label, p => applies(p) && values.includes(p.followUp[field]));
    const still = (label: string, value: string) => count(label, p => applies(p) && needed(p) && p.followUp[field] === value);
    return {
      title,
      counts: [
        has('Examined', 'abnormal', 'normal'), has('Positive (Abnormal)', 'abnormal'), has('Negative (Normal)', 'normal'),
        still('Pending', ''), still('Not done', 'not_done'),
      ],
    };
  };
  const status = (title: string, field: 'tests' | 'opinion'): Section => ({
    title,
    counts: Object.entries(RESULT_NAMES).map(([value, label]) => count(label, p => needed(p) && p.followUp[field] === value)),
  });
  const everyone: Test = () => true;

  return [
    { title: 'Registered', counts: [count('Registered', everyone)] },
    { title: 'Sex', counts: (Object.keys(SEX_NAMES) as Sex[]).map(sex => count(SEX_NAMES[sex], p => p.sex === sex)) },
    { title: 'Age', counts: AGE_GROUPS.map(([label, from, to]) => count(label, p => p.age >= from && p.age <= to)) },
    {
      title: 'Score',
      counts: [
        count(range(0, screen - 1), p => p.score < screen),
        count(range(screen, doctor - 1), p => p.score >= screen && p.score < doctor),
        count(`${doctor} and above`, p => p.score >= doctor),
      ],
    },
    exam('VIA exam', 'via', mayHaveVia),
    exam('Breast exam', 'breast', everyone),
    exam('Oral exam', 'oral', everyone),
    status('Tests', 'tests'),
    status('Oncologist opinion', 'opinion'),
    {
      title: 'Final outcome',
      counts: Object.entries(OUTCOME_NAMES).map(([value, label]) => count(label, p => outcomeOf(followed(p), p.score) === value)),
    },
  ];
}

export const countRows = (sections: Section[]): string[][] => [
  ['Section', 'Count', 'People'],
  ...sections.flatMap(s => s.counts.map(c => [s.title, c.label, String(c.ids.length)])),
];

export interface PlaceTotal {
  taluka: string;
  phc: string;
  ids: string[];
}

/** Places are typed by hand, so capitals and extra spaces must not make two of one. */
export function byPlace(camps: Camp[], people: DevicePersonData[]): PlaceTotal[] {
  const places = new Map<string, PlaceTotal>();
  const placeOfCamp = new Map<string, PlaceTotal>();
  for (const camp of camps) {
    const key = JSON.stringify([normalizeDistrict(camp.taluka), normalizeDistrict(camp.phc)]);
    const place = places.get(key) ?? { taluka: camp.taluka.trim(), phc: camp.phc.trim(), ids: [] };
    places.set(key, place);
    placeOfCamp.set(camp.id, place);
  }
  for (const person of people) placeOfCamp.get(person.campId)?.ids.push(person.id);
  return [...places.values()].sort((a, b) => a.taluka.localeCompare(b.taluka) || a.phc.localeCompare(b.phc));
}

// Reports say Positive and Negative where the screens say Abnormal and Normal
const EXAM_NAMES: Record<string, string> = { abnormal: 'Positive', normal: 'Negative', not_done: RESULT_NAMES.not_done };

/** Blank is pending. A VIA exam that does not apply is a dash. */
const examName = (f: FollowUp, field: 'via' | 'breast' | 'oral') => EXAM_NAMES[f[field]] ?? '';

/** The list given to officials, under its header row: no age, sex or mobile. */
export function namedRows(camp: Camp, people: DevicePersonData[]): string[][] {
  const listed = people
    .filter(p => p.campId === camp.id)
    .sort((a, b) => a.screeningDate.localeCompare(b.screeningDate) || a.name.localeCompare(b.name));
  return [
    ['Serial no.', 'Screening date', 'Taluka', 'Village', 'Name', 'VIA', 'Breast', 'Oral'],
    ...listed.map((p, i) => [
      String(i + 1), p.screeningDate, camp.taluka, camp.village, p.name,
      mayHaveVia(p) ? examName(p.followUp, 'via') : '—', examName(p.followUp, 'breast'), examName(p.followUp, 'oral'),
    ]),
  ];
}

// A cell starting with one of these is run by Excel as a formula
const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

/** With a byte order mark, or Excel shows Gujarati and Hindi names as nonsense. */
export const toCsv = (rows: string[][]): string => `\uFEFF${rows.map(row => `${row.map(cell).join(',')}\r\n`).join('')}`;

/** The places chosen above the camp list; blank is all of them. */
export interface PlaceChoice {
  district: string;
  taluka: string;
  phc: string;
}

const LEVELS = ['district', 'taluka', 'phc'] as const;

const within = (camp: CampFields, choice: PlaceChoice, levels: readonly (keyof PlaceChoice)[]) =>
  levels.every(level => !choice[level] || normalizeDistrict(camp[level]) === normalizeDistrict(choice[level]));

export const filterCamps = (camps: DeviceCamp[], choice: PlaceChoice): DeviceCamp[] => camps.filter(c => within(c.camp, choice, LEVELS));

/** What each filter offers: only places inside what is chosen above it. */
export function placeOptions(camps: DeviceCamp[], choice: PlaceChoice) {
  const names = (level: number) => {
    const found = new Map<string, string>();
    for (const { camp } of camps) {
      const name = camp[LEVELS[level]].trim();
      const key = normalizeDistrict(name);
      if (within(camp, choice, LEVELS.slice(0, level)) && name && !found.has(key)) found.set(key, name);
    }
    return [...found.values()].sort((a, b) => a.localeCompare(b));
  };
  return { districts: names(0), talukas: names(1), phcs: names(2) };
}
