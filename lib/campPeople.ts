/**
 * Server-side reads and writes of the `camp_people` tab: the people screened at camps. It holds health
 * details, so nothing from it goes into the audit log, the server log or an address.
 *
 * - A person is seen and changed by whoever may see their camp.
 * - Each new person is linked to a reader account by mobile number (campRegistration.ts).
 * - The server scores the answers itself; the device's score is kept only when it cannot.
 * - The later edit wins, not the later sync.
 * - The follow-up columns are left blank until someone sets them (DRNT-63). They are saved and judged
 *   field by field, so two devices recording different exams do not undo each other.
 */
import { writeRequiredAudit } from './apiLog';
import type { Camp } from './campFields';
import { openRegistrations, type ScreeningCopy } from './campRegistration';
import { listCamps, MAX_BATCH } from './camps';
import { readTab, readyTab, timeAgo, writeRows, type Change, type Row } from './campTab';
import {
  cleanChanges, FIELD_NAMES, FOLLOW_FIELDS, hasResult, type FollowField, type FollowUp,
} from './followUp';
import { cleanPerson, scoreOf, type PersonFields, type ScreeningSet, type Sex } from './personFields';
import { bandFor, type BandThresholds } from './screening';
import { getLiveScreeningConfig } from './screeningConfig';
import { RANGES } from './sheets';
import type { Staff } from './staffAuth';
import { StaffError } from './staffManage';

/** What a device may keep after syncing: no answers and no consent record. */
export type DevicePersonData = Omit<PersonFields, 'answers'> & {
  score: number;
  checkScore: boolean;
  updatedAt: string;
  followUp: FollowUp;
};

/** One camp entry of a reader account, for the admin Users screen. */
export interface CampVisit {
  userId: string;
  personId: string;
  campId: string;
  screeningDate: string;
  name: string;
  sex: Sex;
  score: number;
  checkScore: boolean;
  campDate: string;
  phc: string;
  taluka: string;
  district: string;
  followUp: FollowUp;
}

export type PersonResult =
  | { id: string; ok: true; person: DevicePersonData }
  | { id: string; ok: false; status: number; error: string };

const SPEC = {
  tab: 'camp_people',
  range: RANGES.campPeople,
  idColumn: 'person_id',
  columns: [
    'person_id', 'camp_id', 'screening_date', 'name', 'age', 'sex', 'mobile', 'consent_at', 'answers', 'score',
    'check_score', 'follow_up', 'via_exam', 'breast_exam', 'oral_exam', 'tests_status', 'tests_done',
    'oncologist_opinion', 'final_outcome', 'suspected_site', 'remarks', 'created_by', 'created_by_email',
    'created_at', 'updated_at', 'details_at', 'follow_up_times', 'user_id', 'copied_to',
  ],
};

type Values = Record<string, string>;

const FOLLOW_COLUMNS: Record<FollowField, string> = {
  followUp: 'follow_up', via: 'via_exam', breast: 'breast_exam', oral: 'oral_exam', tests: 'tests_status',
  testsDone: 'tests_done', opinion: 'oncologist_opinion', outcome: 'final_outcome', site: 'suspected_site', remarks: 'remarks',
};

const readFollowUp = (v: Values) =>
  Object.fromEntries(FOLLOW_FIELDS.map(field => [field, v[FOLLOW_COLUMNS[field]] ?? ''])) as FollowUp;

const toData = (v: Values): DevicePersonData => ({
  id: v.person_id,
  campId: v.camp_id,
  screeningDate: v.screening_date,
  name: v.name,
  age: Number(v.age),
  sex: v.sex as Sex,
  mobile: v.mobile,
  score: Number(v.score),
  checkScore: v.check_score === 'TRUE',
  updatedAt: v.updated_at,
  followUp: readFollowUp(v),
});

const writeAnswers = (answers: Record<number, boolean>) =>
  Object.keys(answers).map(Number).sort((a, b) => a - b).map(q => `${q}:${answers[q] ? 'Y' : 'N'}`).join(',');

const readAnswers = (text: string): Record<number, boolean> =>
  Object.fromEntries(text.split(',').filter(Boolean).map(part => part.split(':')).map(([q, v]) => [q, v === 'Y']));

const campIds = (camps: Camp[]) => new Set(camps.map(c => c.id));

/** Newest screening date first, then the latest entered. */
function listFrom(rows: Values[], camps: Set<string>): DevicePersonData[] {
  return rows
    .filter(v => camps.has(v.camp_id))
    .sort((a, b) => b.screening_date.localeCompare(a.screening_date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    .map(toData);
}

const ownCamps = (actor: Staff, camps: Camp[]) => campIds(camps.filter(c => c.createdBy === actor.id));

const readRows = async (): Promise<Values[]> => [...((await readTab(SPEC))?.rows.values() ?? [])].map(r => r.values);

/** The people in any of these camps. Check first that the actor may see them. */
export const peopleIn = async (camps: Camp[]): Promise<DevicePersonData[]> => listFrom(await readRows(), campIds(camps));

/** The people in camps this staff member created: the ones their device keeps. */
export async function listOwnPeople(actor: Staff): Promise<DevicePersonData[]> {
  const camps = ownCamps(actor, await listCamps(actor));
  return listFrom(await readRows(), camps);
}

export async function listCampPeople(actor: Staff, campId: string): Promise<DevicePersonData[]> {
  const camp = (await listCamps(actor)).find(c => c.id === campId);
  if (!camp) throw new StaffError('No such camp.', 404);
  return peopleIn([camp]);
}

const SEARCH_LIMIT = 50;

/** By part of a name or mobile, in the camps the actor may see. Newest screening date first. */
export async function searchPeople(actor: Staff, query: unknown): Promise<DevicePersonData[]> {
  const text = typeof query === 'string' ? query.trim().replace(/\s+/g, ' ').toLowerCase() : '';
  if (text.length < 3) throw new StaffError('Type at least 3 letters or digits.', 400);
  // A number written with spaces or +91 is still that number
  const digits = /^[\d+\s-]+$/.test(text) ? text.replace(/[\s-]/g, '').replace(/^\+91/, '') : '';
  const camps = campIds(await listCamps(actor));
  const found = (await readRows()).filter(v =>
    v.name.replace(/\s+/g, ' ').toLowerCase().includes(text) || (digits.length >= 3 && v.mobile.includes(digits)));
  return listFrom(found, camps).slice(0, SEARCH_LIMIT);
}

export async function getPerson(actor: Staff, id: string): Promise<PersonFields & DevicePersonData> {
  const visible = campIds(await listCamps(actor));
  const row = (await readTab(SPEC))?.rows.get(id);
  if (!row || !visible.has(row.values.camp_id)) throw new StaffError('No such person.', 404);
  return { ...toData(row.values), answers: readAnswers(row.values.answers ?? '') };
}

/** Every linked camp entry the actor may see, newest screening date first. */
export async function listCampVisits(actor: Staff): Promise<CampVisit[]> {
  const camps = new Map((await listCamps(actor)).map(c => [c.id, c]));
  const rows = await readRows();
  return rows
    .filter(v => v.user_id && camps.has(v.camp_id))
    .sort((a, b) => b.screening_date.localeCompare(a.screening_date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    .map(v => {
      const camp = camps.get(v.camp_id)!;
      const { id: personId, campId, screeningDate, name, sex, score, checkScore, followUp } = toData(v);
      return {
        userId: v.user_id, personId, campId, screeningDate, name, sex: sex as Sex, score, checkScore, followUp,
        campDate: camp.date, phc: camp.phc, taluka: camp.taluka, district: camp.district,
      };
    });
}

/** Which details differ; `answers` is compared only when they were sent. */
function differing(current: Values, person: PersonFields) {
  const fields: [string, string, string][] = [
    ['screening date', current.screening_date, person.screeningDate],
    ['name', current.name, person.name],
    ['age', current.age, String(person.age)],
    ['sex', current.sex, person.sex],
    ['mobile', current.mobile, person.mobile],
  ];
  return {
    details: fields.filter(([, before, after]) => before !== after),
    answers: Boolean(person.answers) && writeAnswers(person.answers!) !== current.answers,
  };
}

function newerMessage(changes: ReturnType<typeof differing>) {
  const named = changes.details.map(([name, before]) => `${name} is now "${before}"`);
  // The answers themselves are health details, and this message is kept with the entry
  if (changes.answers) named.push('answers differ');
  return `Someone saved a newer change to this person (${named.join(', ')}). Open them, check and save again.`;
}

function scored(person: PersonFields, deviceScore: unknown, set: ScreeningSet) {
  const score = scoreOf(set, person.answers!);
  if (score !== null) return { score: String(score), check_score: 'FALSE' };
  // The questions changed while the device was away: keep its score, and say it needs checking
  const theirs = Number(deviceScore);
  return Number.isInteger(theirs) && theirs >= 0 ? { score: String(theirs), check_score: 'TRUE' } : null;
}

/** What a camp row puts on the reader's account: nothing while its score needs checking. */
const copyOf = (v: Values, thresholds: BandThresholds): ScreeningCopy | null =>
  v.check_score === 'TRUE' ? null : {
    score: Number(v.score),
    band: bandFor(Number(v.score), thresholds),
    // Noon in India, so the date shown is the screening date
    at: `${v.screening_date}T06:30:00.000Z`,
    answers: v.answers ?? '',
  };

const refused = (id: string, error: string, status = 400): PersonResult => ({ id, ok: false, status, error });

/** The later of two ISO times */
const later = (a: string | undefined, b: string) => (a && a > b ? a : b);

const idOf = (input: unknown) => String((input as { id?: unknown } | null)?.id ?? '');

interface Sent {
  editedMsAgo?: unknown;
  consentMsAgo?: unknown;
  deviceScore?: unknown;
}

/** Who changed whom, and nothing about what: the values are health details. */
const audit = (actor: Staff, ip: string | null, action: string, id: string, campId: string) =>
  writeRequiredAudit({
    action,
    targetType: 'camp_person',
    targetId: id,
    details: { campId },
    ip,
    actor: { actorId: actor.id, actorEmail: actor.email },
  });

/** Saves, and gives the list the device keeps as it then is, from one read of each tab. */
export async function savePeopleAndList(
  actor: Staff,
  inputs: unknown,
  ip: string | null
): Promise<{ results: PersonResult[]; people: DevicePersonData[] }> {
  if (!Array.isArray(inputs)) throw new StaffError('Send the people to save.', 400);
  if (inputs.length > MAX_BATCH) throw new StaffError(`Send up to ${MAX_BATCH} people at a time.`, 400);

  const checked = inputs.map(input => ({ input, result: cleanPerson(input) }));
  if (!checked.some(c => 'person' in c.result)) {
    return { results: checked.map(c => refused(idOf(c.input), (c.result as { error: string }).error)), people: await listOwnPeople(actor) };
  }

  const camps = await listCamps(actor);
  const visible = campIds(camps);
  const config = await getLiveScreeningConfig();
  const set: ScreeningSet = config;
  const tab = await readyTab(SPEC);
  const rows = new Map([...tab.rows].map(([id, row]) => [id, row.values]));
  const now = Date.now();
  const changed = new Map<string, Change & { campId: string }>();
  const users = await openRegistrations(now);

  /**
   * The account this person belongs to, with their screening copied or taken back as their row now says.
   * `copied_to` names the account this entry put its result on: only that entry may remove it, as
   * relatives on one number often have the very same answers.
   */
  const linked = (person: PersonFields, before: Values | undefined, after: Values): Values => {
    // Saved before accounts were linked: they agreed to the earlier consent line
    if (before && !before.user_id) return {};
    const previous = before ? copyOf(before, config.thresholds) : null;
    const copy = copyOf(after, config.thresholds);
    const moved = Boolean(before) && before!.mobile !== person.mobile;
    let userId = before?.user_id ?? '';
    let copiedTo = before?.copied_to ?? '';
    const altered = moved || before?.name !== after.name || JSON.stringify(previous) !== JSON.stringify(copy);
    if (copiedTo && previous && altered) {
      users.clear(before!.mobile, previous);
      copiedTo = '';
    }
    if (!before || moved) {
      const camp = camps.find(c => c.id === person.campId)!;
      userId = users.link({ ...person, sex: person.sex as Sex, country: camp.country, state: camp.state, district: camp.district, campId: camp.id });
    }
    if (copy && users.screen(userId, person.mobile, person.name, copy)) copiedTo = userId;
    return { user_id: userId, copied_to: copiedTo };
  };

  const seen = new Set<string>();

  const save = (person: PersonFields, sent: Sent): PersonResult => {
    // A second copy would be judged against the Sheet as it was, and could leave a result behind
    if (seen.has(person.id)) return refused(person.id, 'This person was sent twice.');
    seen.add(person.id);
    const row: Row | undefined = tab.rows.get(person.id);
    const current = row?.values;
    // A person stays in their camp. The same answer for "not yours" and "not there"
    if (!visible.has(person.campId) || (current && current.camp_id !== person.campId)) {
      return refused(person.id, 'No such camp.', 404);
    }
    if (!current && sent.consentMsAgo === undefined) return refused(person.id, 'Tick the consent box.');
    if (!current && !person.answers) return refused(person.id, 'Answer the questions.');

    const changes = current && differing(current, person);
    if (changes && !changes.details.length && !changes.answers) {
      // Sent again, perhaps because only the copy to their account failed
      const { copied_to } = linked(person, current, current!);
      if (copied_to && copied_to !== current!.copied_to) {
        changed.set(person.id, { values: { ...changed.get(person.id)?.values, copied_to }, row, campId: person.campId });
      }
      return { id: person.id, ok: true, person: toData(current!) };
    }
    const edited = timeAgo(sent.editedMsAgo, now);
    // Not `updated_at` alone: recording a follow-up moves that on without touching these details
    if (current && (current.details_at || current.updated_at) > edited) return refused(person.id, newerMessage(changes!), 409);

    const answered = !current || changes!.answers;
    const score = answered ? scored(person, sent.deviceScore, set) : {};
    if (!score) return refused(person.id, 'Answer the questions.');

    const values: Values = {
      person_id: person.id,
      camp_id: person.campId,
      screening_date: person.screeningDate,
      name: person.name,
      age: String(person.age),
      sex: person.sex,
      mobile: person.mobile,
      ...(answered ? { answers: writeAnswers(person.answers!) } : {}),
      ...score,
      updated_at: later(current?.updated_at, edited),
      details_at: edited,
      ...(current ? {} : {
        consent_at: timeAgo(sent.consentMsAgo, now),
        created_by: actor.id,
        created_by_email: actor.email,
        created_at: new Date(now).toISOString(),
      }),
    };
    Object.assign(values, linked(person, current, { ...current, ...values }));
    const after = { ...current, ...values };
    rows.set(person.id, after);
    changed.set(person.id, { values, row, campId: person.campId });
    return { id: person.id, ok: true, person: toData(after) };
  };

  const results = checked.map(({ input, result }) =>
    'error' in result ? refused(idOf(input), result.error) : save(result.person, input as Sent)
  );

  for (const [id, { row, campId }] of changed) {
    await audit(actor, ip, row ? 'camp_person.update' : 'camp_person.create', id, campId);
  }
  // New accounts first, so that sending again finds them by number; results only once the people are saved
  await users.save();
  await writeRows(SPEC, tab.headers, [...changed.values()]);
  await users.fill();

  return { results, people: listFrom([...rows.values()], ownCamps(actor, camps)) };
}

export async function savePeople(actor: Staff, inputs: unknown, ip: string | null): Promise<PersonResult[]> {
  return (await savePeopleAndList(actor, inputs, ip)).results;
}

const NOT_WHILE_RECORDED = 'Set the exams, tests and opinion back to Pending to choose no follow-up.';

interface SentField {
  value?: unknown;
  msAgo?: unknown;
}

/** When each follow-up field was last changed */
function readTimes(text: string | undefined): Partial<Record<FollowField, string>> {
  try {
    return JSON.parse(text || '{}') ?? {};
  } catch {
    // Edited by hand in the Sheet: treated as never changed
    return {};
  }
}

/** A resent change works out a slightly later time, by the network's delay: longer than a request may take. */
const laterThanResend = (time: string | undefined) => (time ? new Date(Date.parse(time) + 30_000).toISOString() : '');

/** Saves the follow-up fields a device changed, and gives the list it keeps as it then is. */
export async function saveFollowUpsAndList(
  actor: Staff,
  inputs: unknown,
  ip: string | null
): Promise<{ results: PersonResult[]; people: DevicePersonData[] }> {
  if (!Array.isArray(inputs)) throw new StaffError('Send the follow-ups to save.', 400);
  if (inputs.length > MAX_BATCH) throw new StaffError(`Send up to ${MAX_BATCH} follow-ups at a time.`, 400);

  const camps = await listCamps(actor);
  const visible = campIds(camps);
  const tab = await readyTab(SPEC);
  const rows = new Map([...tab.rows].map(([id, row]) => [id, row.values]));
  const now = Date.now();
  const changed = new Map<string, Change & { campId: string }>();

  const save = (input: unknown): PersonResult => {
    const id = idOf(input);
    const { campId, changes: sent } = (input ?? {}) as { campId?: unknown; changes?: Record<string, SentField> };
    const row = tab.rows.get(id);
    const current = rows.get(id);
    // The same answer for "not yours" and "not there"
    if (!row || !current || !visible.has(current.camp_id) || current.camp_id !== campId) {
      return refused(id, 'No such person.', 404);
    }
    const cleaned = cleanChanges(Object.fromEntries(Object.entries(sent ?? {}).map(([f, c]) => [f, c?.value])));
    if ('error' in cleaned) return refused(id, cleaned.error);

    const stored = readFollowUp(current);
    const times = readTimes(current.follow_up_times);
    const accepted: Partial<FollowUp> = {};
    const newer: string[] = [];
    let latest = '';
    for (const field of FOLLOW_FIELDS) {
      const value = cleaned.changes[field];
      if (value === undefined) continue;
      const edited = timeAgo(sent![field].msAgo, now);
      if (value === stored[field]) {
        // Entered again later, it is the latest word, and an older change must not beat it
        if (edited > laterThanResend(times[field])) {
          times[field] = edited;
          latest = later(latest, edited);
        }
      } else if ((times[field] ?? '') > edited) newer.push(FIELD_NAMES[field]);
      else {
        accepted[field] = value;
        times[field] = edited;
        latest = later(latest, edited);
      }
    }
    if (newer.length) {
      return refused(id, `Someone saved a newer ${newer.join(', ')} for this person. Open them, check and save again.`, 409);
    }
    if (!latest) return { id, ok: true, person: toData(current) };

    const merged = { ...stored, ...accepted };
    if (hasResult(merged)) {
      if (accepted.followUp === 'no') return refused(id, NOT_WHILE_RECORDED);
      // Whatever the score says, someone who has a result is being followed up
      if (merged.followUp !== 'yes') {
        accepted.followUp = 'yes';
        times.followUp = latest;
      }
    }

    const values: Values = {
      ...Object.fromEntries(Object.entries(accepted).map(([f, v]) => [FOLLOW_COLUMNS[f as FollowField], v])),
      follow_up_times: JSON.stringify(times),
      details_at: current.details_at || current.updated_at,
      updated_at: later(current.updated_at, latest),
    };
    const after = { ...current, ...values };
    rows.set(id, after);
    changed.set(id, { values: { ...changed.get(id)?.values, ...values }, row, campId: current.camp_id });
    return { id, ok: true, person: toData(after) };
  };

  const results = inputs.map(save);

  for (const [id, { campId }] of changed) await audit(actor, ip, 'camp_person.follow_up', id, campId);
  await writeRows(SPEC, tab.headers, [...changed.values()]);

  return { results, people: listFrom([...rows.values()], ownCamps(actor, camps)) };
}
