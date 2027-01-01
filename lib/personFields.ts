/**
 * What is recorded about a person at a camp, and the checks on it. The device runs the same checks as
 * the server, so an entry saved offline is not refused later for something fixable on the spot.
 * No server imports: this is part of the browser bundle.
 */
import { localDate } from './campFields';
import type { Lang } from './languages';
import { scoreAnswers, type ScreeningConfig } from './screening';

export const SEXES = ['male', 'female', 'other'] as const;
export type Sex = (typeof SEXES)[number];

export interface PersonFields {
  /** Made on the device, so sending the same person twice writes one row */
  id: string;
  campId: string;
  screeningDate: string;
  name: string;
  /** 0 until it is typed */
  age: number;
  sex: Sex | '';
  mobile: string;
  /** Left out when correcting someone whose answers are not on this device: the stored ones stay */
  answers?: Record<number, boolean>;
}

/** The screening questions as the device keeps them, to ask and score without internet. */
export interface ScreeningSet {
  questions: { id: number; weight: number; text: Record<Lang, string> }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const clean = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/**
 * Ten digits, or ten after +91, 91 or 0. Anything longer is refused: keeping the last ten digits, as
 * the reader registration does, would turn a typing slip into someone else's number.
 */
function tenDigits(value: unknown): string | null {
  const digits = clean(value).replace(/[\s\-()+]/g, '');
  const match = /^(?:91|0)?(\d{10})$/.exec(digits);
  return match ? match[1] : null;
}

function cleanAnswers(input: unknown): Record<number, boolean> | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const entries = Object.entries(input).filter(([id, v]) => /^\d+$/.test(id) && typeof v === 'boolean');
  return Object.fromEntries(entries) as Record<number, boolean>;
}

export function cleanPerson(input: unknown): { person: PersonFields } | { error: string } {
  const raw = (input ?? {}) as Record<string, unknown>;
  const id = clean(raw.id);
  if (!UUID.test(id)) return { error: 'This person has no valid id.' };
  const campId = clean(raw.campId);
  if (!UUID.test(campId)) return { error: 'This person has no valid camp.' };
  const screeningDate = clean(raw.screeningDate);
  if (!isDate(screeningDate)) return { error: 'Enter a valid screening date.' };
  const name = clean(raw.name);
  if (!name) return { error: 'Enter the name.' };
  if (name.length > 100) return { error: 'Keep the name to 100 characters.' };
  const age = Number(raw.age);
  if (!Number.isInteger(age) || age < 1 || age > 120) return { error: 'Enter an age from 1 to 120.' };
  const sex = raw.sex as Sex;
  if (!SEXES.includes(sex)) return { error: 'Choose the sex.' };
  const mobile = tenDigits(raw.mobile);
  if (!mobile) return { error: 'Enter a 10-digit mobile number.' };
  const answers = cleanAnswers(raw.answers);
  return { person: { id, campId, screeningDate, name, age, sex, mobile, ...(answers ? { answers } : {}) } };
}

/** A blank entry, with every question at No. */
export function newPerson(now: Date, campId: string, set: ScreeningSet): PersonFields {
  return {
    id: crypto.randomUUID(),
    campId,
    screeningDate: localDate(now),
    name: '',
    age: 0,
    sex: '',
    mobile: '',
    answers: Object.fromEntries(set.questions.map(q => [q.id, false])),
  };
}

/** Null unless every question is answered, so a part-filled form never reads as low risk. */
export function scoreOf(set: ScreeningSet, answers: Record<number, boolean>): number | null {
  if (!set.questions.length) return null;
  // Only the weights decide the score; the band is not shown in camps
  const config = { questions: set.questions, thresholds: { screen: 1, doctor: 4 } } as unknown as ScreeningConfig;
  return scoreAnswers(answers, config)?.score ?? null;
}

export const SEX_NAMES: Record<Sex, string> = { male: 'Male', female: 'Female', other: 'Other' };

/** The name of someone else already using this number. Families share phones, so this only warns. */
export function sameMobile(others: { id: string; name: string; mobile: string }[], mobile: string, id: string): string | null {
  const digits = tenDigits(mobile);
  return (digits && others.find(p => p.id !== id && p.mobile === digits)?.name) || null;
}

/**
 * Matches part of a name or mobile; null for a search too short to make. The server and the device,
 * when it is offline, search by the same rule.
 */
export function personMatcher(query: unknown): ((person: { name: string; mobile: string }) => boolean) | null {
  const tidy = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
  const text = typeof query === 'string' ? tidy(query) : '';
  if (text.length < 3) return null;
  // A number written with spaces or +91 is still that number
  const digits = /^[\d+\s-]+$/.test(text) ? text.replace(/[\s-]/g, '').replace(/^\+91/, '') : '';
  // A whole number with 0 or 91 in front, as entry accepts it. Only whole: a number can itself begin with 91
  const whole = digits ? tenDigits(digits) : null;
  return person =>
    tidy(person.name).includes(text) || person.mobile === whole || (digits.length >= 3 && person.mobile.includes(digits));
}
