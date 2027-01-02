import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import CampPage from '@/app/camp/page';
import { AssignList } from '@/components/camp/AssignCreators';
import Stranded, { strandedOf } from '@/components/camp/Stranded';
import CampList from '@/components/camp/CampList';
import FindPerson, { searchOf, SearchResults } from '@/components/camp/FindPerson';
import FollowUpForm from '@/components/camp/FollowUpForm';
import PeopleList from '@/components/camp/PeopleList';
import PersonForm, { CONSENT, showFromStart } from '@/components/camp/PersonForm';
import ReportView, { CopyNotice, copyText, countsFile, fullText, namesFile, PeopleBehind, shortText, summaryText } from '@/components/camp/ReportView';
import Reports, { ask } from '@/components/camp/Reports';
import SyncStatus, { type SyncStatusProps } from '@/components/camp/SyncStatus';
import type { DeviceCamp, DevicePerson } from '@/lib/campDevice';
import type { DevicePersonData } from '@/lib/campPeople';
import { NO_FOLLOW_UP, type FollowUp } from '@/lib/followUp';
import type { PersonFields, ScreeningSet } from '@/lib/personFields';

const status = (change: Partial<SyncStatusProps> = {}) =>
  renderToStaticMarkup(
    createElement(SyncStatus, {
      online: true, syncing: false, failed: false, waiting: 0, refused: 0, lastSyncAt: null, signInNeeded: false, ready: false, onSync: () => {}, ...change,
    })
  );

const entry = (id: string, change: Partial<DeviceCamp> = {}): DeviceCamp => ({
  id, state: 'synced', savedBy: 'u1', savedByEmail: 'asha@x.in', changedAt: 0,
  camp: { id, date: '2027-01-02', country: 'India', state: 'Gujarat', district: 'Mehsana', taluka: id,
    phc: 'Jagudan', village: '', campType: 'all', organiser: '', supporter: '' },
  ...change,
});
const list = (camps: DeviceCamp[]) =>
  renderToStaticMarkup(createElement(CampList, { camps, userId: 'u1', onOpen: () => {}, onPeople: () => {} }));

describe('the sync status line', () => {
  it('shows offline, the number waiting and that nothing has synced', () => {
    const html = status({ online: false, waiting: 2 });
    for (const words of ['Offline', '2 waiting to sync', 'Not synced yet', 'Sync now']) expect(html).toContain(words);
  });

  it('shows everything synced with the last sync time', () => {
    const html = status({ lastSyncAt: Date.parse('2027-01-02T10:00:00Z') });
    expect(html).toContain('Online');
    expect(html).toContain('Everything synced');
    expect(html).toContain('Last sync ');
  });

  it('says when entries were refused', () => {
    const html = status({ refused: 1 });
    expect(html).toContain('1 refused');
    expect(html).not.toContain('Everything synced');
  });

  it('says when a sync failed and will be tried again', () => {
    expect(status({ waiting: 1, failed: true })).toContain('Could not sync. Trying again.');
    expect(status({ waiting: 1 })).not.toContain('Trying again');
  });

  it('offers sign in when the session is over', () => {
    expect(status({ signInNeeded: true })).toContain('href="/admin/login"');
    expect(status()).not.toContain('/admin/login');
  });
});

describe('the camp list', () => {
  it('marks camps that are waiting or refused', () => {
    const html = list([entry('Visnagar', { state: 'waiting' }), entry('Kadi', { state: 'refused', reason: 'Enter the district.' })]);
    expect(html).toContain('Waiting');
    expect(html).toContain('Refused: Enter the district.');
  });

  it("does not show another person's unsynced camps, only that they are waiting", () => {
    const html = list([entry('Visnagar'), entry('Secretaluka', { state: 'waiting', savedBy: 'u9', savedByEmail: 'ravi@x.in' })]);
    expect(html).toContain('Visnagar');
    expect(html).not.toContain('Secretaluka');
    expect(html).toContain('1 entry saved by ravi@x.in is waiting for them to sign in.');
  });

  it('says so when there are no camps', () => {
    expect(list([])).toContain('No camps yet.');
  });
});

describe('the camp page', () => {
  it('carries no staff details, because it is kept on the device', () => {
    const html = renderToStaticMarkup(createElement(CampPage));
    expect(html).not.toContain('@');
    expect(html).not.toMatch(/Super admin|Manager|Camp creator/);
  });
});

const SET: ScreeningSet = {
  questions: [
    { id: 1, weight: 1, text: { gu: 'પહેલો પ્રશ્ન', hi: 'पहला सवाल', en: 'First question' } },
    { id: 2, weight: 4, text: { gu: 'બીજો પ્રશ્ન', hi: 'दूसरा सवाल', en: 'Second question' } },
  ],
};
const fields: PersonFields = {
  id: 'p1', campId: 'Visnagar', screeningDate: '2027-01-02', name: '', age: 0, sex: '', mobile: '', answers: { 1: false, 2: false },
};
const personEntry = (id: string, change: Partial<DevicePerson> = {}, person: Partial<DevicePerson['person']> = {}): DevicePerson => ({
  id, state: 'synced', savedBy: 'u1', savedByEmail: 'asha@x.in', changedAt: 0,
  person: { ...fields, answers: undefined, id, name: `Person ${id}`, age: 40, sex: 'female', mobile: '9000000001', score: 5, ...person },
  ...change,
});
const people = (change: Partial<Parameters<typeof PeopleList>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(PeopleList, {
      camp: entry('Visnagar'), people: [], userId: 'u1', hasQuestions: true,
      followUps: [], onAdd: () => {}, onOpen: () => {}, onFollowUp: () => {}, onBack: () => {}, ...change,
    })
  );
const form = (change: Partial<Parameters<typeof PersonForm>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(PersonForm, {
      initial: fields, isNew: true, set: SET, lang: 'gu', answersNote: '', others: [],
      onLang: () => {}, onChange: () => {}, onSave: async () => null, onCancel: () => {}, ...change,
    })
  );

describe('the people in a camp', () => {
  it('has a way in from each camp', () => {
    expect(list([entry('Visnagar')])).toContain('People');
  });

  it('shows each person with their score and state', () => {
    const html = people({ people: [
      personEntry('A', { state: 'waiting' }),
      personEntry('B', { state: 'refused', reason: 'Enter the name.' }),
    ] });
    for (const words of ['Person A', '40', 'Female', '9000000001', 'Score 5', 'Waiting', 'Refused: Enter the name.', 'Add person']) {
      expect(html).toContain(words);
    }
  });

  it("does not show another person's unsynced entries", () => {
    const html = people({ people: [personEntry('Secret', { state: 'waiting', savedBy: 'u9', savedByEmail: 'ravi@x.in' })] });
    expect(html).not.toContain('Person Secret');
    expect(html).toContain('1 entry saved by ravi@x.in is waiting for them to sign in.');
  });

  it('blocks adding until the questions are on the device', () => {
    const html = people({ hasQuestions: false });
    expect(html).toContain('Connect to the internet once to load the screening questions.');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Add person/);
  });

  it('says the list needs internet when it could not be fetched', () => {
    const html = people({ fetch: 'missing' });
    expect(html).toContain('The full list of this camp needs internet. Only entries still waiting on this device are listed.');
    expect(people()).not.toContain('needs internet');
  });

  it('says it is fetching, not that nobody is there', () => {
    const html = people({ fetch: 'loading' });
    expect(html).toContain('Fetching the list');
    expect(html).not.toContain('No people here yet.');
  });

  it('says when people are waiting for their camp', () => {
    const camp = entry('Visnagar', { state: 'refused', reason: 'Enter the district.' });
    expect(people({ camp, people: [personEntry('A', { state: 'waiting' })] })).toContain('after the camp itself is saved');
  });
});

describe('the person form', () => {
  it('asks every question on one screen, preset to No, with the score', () => {
    const html = form();
    expect(html).toContain('પહેલો પ્રશ્ન');
    expect(html).toContain('બીજો પ્રશ્ન');
    expect(html.match(/aria-pressed="true"[^>]*>No</g)).toHaveLength(2);
    expect(html).toContain('Score: <strong>0</strong>');
    expect(html).toContain(CONSENT.gu);
    for (const words of ['Save', 'Save and add next', 'English', 'हिन्दी', 'ગુજરાતી']) expect(html).toContain(words);
  });

  it('shows the questions in the language chosen', () => {
    expect(form({ lang: 'en' })).toContain('First question');
  });

  it('warns about a mobile already used, without blocking', () => {
    const html = form({ initial: { ...fields, mobile: '9000000001' }, others: [personEntry('A')] });
    expect(html).toContain('This mobile number is already used by Person A.');
    expect(html).not.toMatch(/<button[^>]*disabled/);
  });

  it('says in the consent line that an account is made', () => {
    expect(form({ isNew: true, lang: 'en' })).toContain('create my account on this website');
  });

  it('asks for consent only for a new person', () => {
    for (const text of Object.values(CONSENT)) expect(form({ isNew: false })).not.toContain(text);
    expect(form({ isNew: false })).not.toContain('Save and add next');
  });

  it('shows why answers cannot be changed when they are not here', () => {
    const { answers: _, ...bare } = fields;
    const html = form({ initial: bare, isNew: false, answersNote: 'Answers can be changed when online.', score: 5 });
    expect(html).toContain('Answers can be changed when online.');
    expect(html).not.toContain('પહેલો પ્રશ્ન');
    expect(html).toContain('Score: <strong>5</strong>');
  });
});

describe('ready for offline use', () => {
  it('is said only when it is true', () => {
    expect(status({ ready: true })).toContain('Ready for offline use');
    expect(status()).toContain('Not ready for offline use yet');
  });
});

const followForm = (change: Partial<Parameters<typeof FollowUpForm>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(FollowUpForm, {
      name: 'Test Person', sex: 'female', score: 3, checkScore: false, initial: NO_FOLLOW_UP,
      onSave: async () => null, onClose: () => {}, ...change,
    })
  );
const set = (x: Partial<FollowUp>): FollowUp => ({ ...NO_FOLLOW_UP, ...x });
const pressed = (html: string, label: string) => new RegExp(`aria-pressed="true"[^>]*>${label}<`).test(html);

describe('the follow-up form', () => {
  it('pre-selects follow-up and outcome by score', () => {
    const high = followForm();
    expect([pressed(high, 'Needed'), pressed(high, 'Not needed'), high.includes('Breast exam')]).toEqual([true, false, true]);
    const none = followForm({ score: 0 });
    expect([pressed(none, 'Needed'), pressed(none, 'Not needed'), pressed(none, 'Normal'), none.includes('Breast exam')])
      .toEqual([false, true, true, false]);
  });

  it('shows VIA to a woman, not to a man or other, but shows a recorded VIA anyway', () => {
    expect(followForm()).toContain('VIA exam');
    for (const sex of ['male', 'other'] as const) expect(followForm({ sex })).not.toContain('VIA exam');
    expect(followForm({ sex: 'male', initial: set({ via: 'normal' }) })).toContain('VIA exam');
  });

  it('keeps the exams on screen while a result is recorded, so it can be set back', () => {
    expect(followForm({ score: 0, initial: set({ followUp: 'no', breast: 'normal' }) })).toContain('Breast exam');
  });

  it('keeps Tests done on screen while it has text', () => {
    const html = followForm({ score: 0, initial: set({ testsDone: 'Biopsy' }) });
    expect([html.includes('Tests done'), html.includes('value="Biopsy"'), html.includes('Breast exam')]).toEqual([true, true, false]);
    expect(followForm({ score: 0 })).not.toContain('Tests done');
  });

  it('says when the score suggests something else', () => {
    expect(followForm({ score: 0, initial: set({ followUp: 'yes' }) })).toContain('The score suggests no follow-up.');
    expect(followForm({ initial: set({ followUp: 'no' }) })).toContain('The score suggests follow-up.');
    expect(followForm()).not.toContain('The score suggests');
  });

  it('shows what the server has when a change was refused', () => {
    const html = followForm({ initial: set({ via: 'abnormal' }), refused: 'Someone saved a newer VIA exam.', saved: set({ via: 'normal' }) });
    expect(html).toContain('Someone saved a newer VIA exam.');
    expect(html).toContain('Saved on the server: VIA exam — Normal');
  });
});

describe('follow-up in the people list', () => {
  const at = (id: string, person: Partial<DevicePerson['person']>) => personEntry(id, {}, person);

  it('says where each person stands and counts those needing follow-up', () => {
    const html = people({
      people: [
        at('p1', { score: 5 }),
        at('p2', { score: 0 }),
        at('p3', { score: 5, followUp: set({ outcome: 'cancer' }) }),
        at('p4', { score: 5, followUp: set({ followUp: 'no' }) }),
      ],
    });
    for (const words of ['Follow-up pending', 'No follow-up', 'Outcome: Cancer', 'No follow-up · outcome pending', 'Needs follow-up (1)']) {
      expect(html).toContain(words);
    }
  });

  it('shows a waiting change over what the server has, only to whoever made it', () => {
    const waiting = { id: 'p1', campId: 'Visnagar', state: 'waiting' as const, savedBy: 'u1', savedByEmail: 'asha@x.in',
      changedAt: 1, changes: { outcome: { value: 'pre_cancer', at: 1 } } };
    expect(people({ people: [at('p1', {})], followUps: [waiting] })).toContain('Outcome: Pre-Cancer');
    expect(people({ people: [at('p1', {})], followUps: [{ ...waiting, savedBy: 'u2' }] })).not.toContain('Pre-Cancer');
    const refused = { ...waiting, state: 'refused' as const, reason: 'Newer.' };
    expect(people({ people: [at('p1', {})], followUps: [refused] })).toContain('Follow-up refused: Newer.');
  });

  it('marks a score that needs checking', () => {
    expect(people({ people: [at('p1', { checkScore: true })] })).toContain('Check score');
  });
});

describe('find a person', () => {
  const results = (change: Partial<Parameters<typeof SearchResults>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(SearchResults, {
        people: [personEntry('A', {}, { campId: 'Visnagar' }).person], camps: [entry('Visnagar')], onlyDevice: false, onOpen: () => {}, ...change,
      })
    );

  it('lists results with their camp', () => {
    const html = results();
    for (const words of ['Person A', '9000000001', '2 Jan 2027', 'Jagudan', 'Open']) expect(html).toContain(words);
  });

  it('says when only this device was searched, and when nobody was found', () => {
    expect(results({ onlyDevice: true })).toContain('only the people on this device');
    expect(results()).not.toContain('only the people on this device');
    expect(results({ people: [] })).toContain('Nobody found.');
  });

  it('cannot open a camp that is not on the device yet', () => {
    const html = results({ camps: [] });
    expect(html).toContain('Sync to load this camp');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Open/);
  });

  it('has filters for district, taluka and PHC, and a search box', () => {
    const html = renderToStaticMarkup(
      createElement(FindPerson, {
        camps: [entry('Visnagar')], choice: { district: '', taluka: '', phc: '' }, onChoice: () => {},
        onSearch: async () => ({ people: [], onlyDevice: false }), onOpen: () => {},
      })
    );
    for (const words of ['District', 'Taluka', 'PHC', 'Mehsana', 'Name or mobile', 'Search']) expect(html).toContain(words);
  });

  it('gives a remembered search back only to whoever made it', () => {
    const searched = { userId: 'u1', query: 'asha', found: { people: [], onlyDevice: false } };
    expect(searchOf(searched, 'u1')).toBe(searched);
    expect(searchOf(searched, 'u2')).toBeUndefined();
    expect(searchOf(undefined, 'u1')).toBeUndefined();
  });

  it('puts the person who was searched for first in their camp', () => {
    const html = people({ first: 'B', people: [personEntry('A', { changedAt: 2 }), personEntry('B', { changedAt: 1 })] });
    expect(html.indexOf('Person B')).toBeLessThan(html.indexOf('Person A'));
  });

  it('says when the filters leave no camp', () => {
    const html = renderToStaticMarkup(createElement(CampList, {
      camps: [entry('Visnagar')], userId: 'u1', onOpen: () => {}, onPeople: () => {}, choice: { district: 'Patan', taluka: '', phc: '' },
    }));
    expect(html).toContain('No camps in the chosen place.');
    expect(html).not.toContain('Visnagar');
  });
});

const reportCamp = { ...entry('Visnagar').camp, createdBy: 'u1', createdAt: '2027-01-02T00:00:00.000Z', updatedAt: '', organiser: 'Example Trust', supporter: 'Example Club', village: 'Example Village', campType: 'women' as const };
const reportPeople = [
  { ...personEntry('A').person, campId: 'Visnagar', score: 5, checkScore: false, updatedAt: '', followUp: set({ via: 'abnormal' }) },
  { ...personEntry('B').person, campId: 'Visnagar', score: 0, checkScore: false, updatedAt: '', followUp: set({}) },
] as DevicePersonData[];
const BANDS = { screen: 1, doctor: 4 };
const CAMP_SCOPE = { campId: 'Visnagar' };
const DISTRICT_SCOPE = { district: 'Mehsana', from: '2027-01-01', to: '2027-01-31' };
const view = (change: Partial<Parameters<typeof ReportView>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(ReportView, { scope: CAMP_SCOPE, camps: [reportCamp], people: reportPeople, bands: BANDS, onRecord: async () => null, ...change })
  );

describe('a report across all districts', () => {
  const scope = { ...DISTRICT_SCOPE, district: '' };

  it('says so on screen, in the file and in the copied text', () => {
    expect(view({ scope })).toContain('<dt>District</dt><dd>All</dd>');
    expect(countsFile(scope, [reportCamp], reportPeople, BANDS)).toContain('"District","All"');
    expect(summaryText(scope, [reportCamp], reportPeople, BANDS)).toContain('District: All');
  });

  it('does not ask for a district', () => {
    const form = renderToStaticMarkup(createElement(Reports, { userId: 'u1', district: '' }));
    const district = form.match(/District<input[^>]*>/)![0];
    expect(district).not.toContain('required');
    expect(district).toContain('placeholder="All"');
    expect(form.match(/<input[^>]*required[^>]*>/g)).toHaveLength(2);
  });
});

describe('the camp report', () => {
  it('shows each section with its numbers', () => {
    const html = view();
    for (const words of ['Registered', 'Sex', 'Age', 'Score', 'VIA exam', 'Breast exam', 'Oral exam', 'Tests', 'Oncologist opinion', 'Final outcome']) {
      expect(html).toContain(words);
    }
    expect(html).toMatch(/Positive \(Abnormal\)<\/span><strong>1<\/strong>/);
    expect(html).toMatch(/4 and above<\/span><strong>1<\/strong>/);
  });

  it('heads the named list with camp type, date, organiser and supporter', () => {
    const html = view();
    for (const words of ['Women', '2 Jan 2027', 'Example Trust', 'Example Club', 'Serial no.', 'Example Village', 'Person A', '>Positive</td>']) {
      expect(html).toContain(words);
    }
    // No mobile, age or sex in the list given to officials
    expect(html).not.toContain('9000000001');
  });

  it('shows zeros for a camp with nobody', () => {
    const html = view({ people: [] });
    expect(html).toMatch(/Registered<\/span><strong>0<\/strong>/);
    expect(html).toContain('No people in this camp.');
    expect(namesFile(reportCamp, [])).toContain('Serial no.');
  });

  it('offers the named list for a camp only, with totals by place for a district', () => {
    expect(view()).toContain('Download names');
    const district = view({ scope: DISTRICT_SCOPE });
    expect(district).not.toContain('Download names');
    expect(district).not.toContain('Serial no.');
    for (const words of ['Mehsana', '1 Jan 2027', '31 Jan 2027', 'By taluka and PHC', 'Jagudan', 'Download counts', 'Print']) {
      expect(district).toContain(words);
    }
  });

  it('keeps names off paper until a print is recorded', () => {
    expect(view()).toContain('Use the Print button to print the names.');
  });

  it('lists the people behind a number', () => {
    const html = renderToStaticMarkup(createElement(PeopleBehind, { ids: ['B'], camps: [reportCamp], people: reportPeople }));
    for (const words of ['Person B', '9000000001', '2 Jan 2027', 'Jagudan']) expect(html).toContain(words);
    expect(html).not.toContain('Person A');
  });

  it('puts the heading and counts in the counts file, and no names', () => {
    const file = countsFile(DISTRICT_SCOPE, [reportCamp], reportPeople, BANDS);
    for (const words of ['"District","Mehsana"', '"Registered","Registered","2"', '"Taluka","PHC","Registered"', '"Visnagar","Jagudan","2"']) {
      expect(file).toContain(words);
    }
    expect(file).not.toMatch(/Person|9000000001/);
    expect(countsFile(CAMP_SCOPE, [reportCamp], reportPeople, BANDS)).toContain('"Organiser","Example Trust"');
  });

  it('is reached from each saved camp, only with internet', () => {
    const at = (online: boolean, camp = entry('Visnagar', { camp: reportCamp })) =>
      renderToStaticMarkup(createElement(CampList, { camps: [camp], userId: 'u1', onOpen: () => {}, onPeople: () => {}, online }));
    expect(at(true)).toContain('href="/camp/reports?camp=Visnagar"');
    expect(at(false)).not.toContain('Report');
    // Not yet on the server, so there is nothing to report
    expect(at(true, entry('Visnagar', { state: 'waiting' }))).not.toContain('Report');
  });
});

describe('sharing a camp', () => {
  const made = (change: Record<string, unknown> = {}) =>
    entry('Visnagar', { camp: { ...entry('Visnagar').camp, createdBy: 'u9', createdAt: '2027-01-02T00:00:00.000Z', ...change } });
  const shown = (camp: DeviceCamp, props: Record<string, unknown>) =>
    renderToStaticMarkup(createElement(CampList, { camps: [camp], userId: 'u1', onOpen: () => {}, onPeople: () => {}, onAssign: () => {}, online: true, ...props }));

  it('offers Assign to a manager or super admin, for a camp the server has, when online', () => {
    for (const role of ['manager', 'super_admin']) expect(shown(made(), { role })).toContain('>Assign<');
    expect(shown(made(), { role: 'camp_creator' })).not.toContain('>Assign<');
    expect(shown(made(), { role: 'manager', online: false })).not.toContain('>Assign<');
    expect(shown(made({ createdAt: undefined }), { role: 'manager' })).not.toContain('>Assign<');
  });

  it('says a camp is shared, and keeps Edit from someone it is only shared with', () => {
    const html = shown(made({ assignedTo: ['u1'] }), { role: 'camp_creator' });
    expect(html).toContain('Shared with you');
    expect(html).not.toContain('>Edit<');
    expect(html).toContain('>People<');
    expect(shown(made({ createdBy: 'u1' }), { role: 'camp_creator' })).toContain('>Edit<');
    expect(shown(made(), { role: 'manager' })).toContain('>Edit<');
  });

  it('ticks who already has the camp', () => {
    const creators = [{ id: 'a', name: 'Asha', email: 'asha@x.in' }, { id: 'b', name: 'Ravi', email: 'ravi@x.in' }];
    const html = renderToStaticMarkup(createElement(AssignList, { creators, chosen: ['b'], onToggle: () => {} }));
    expect(html).toContain('Asha');
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(renderToStaticMarkup(createElement(AssignList, { creators: [], chosen: [], onToggle: () => {} })))
      .toContain('No other camp creators to assign.');
  });

  it('marks an account that is disabled', () => {
    const creators = [{ id: 'a', name: 'Asha', email: 'asha@x.in', disabled: true }];
    expect(renderToStaticMarkup(createElement(AssignList, { creators, chosen: ['a'], onToggle: () => {} }))).toContain('Disabled');
  });
});

describe('entries left behind by a camp that is no longer theirs', () => {
  const person = (id: string, campId: string, change: Record<string, unknown> = {}) => ({
    id, state: 'refused', reason: 'No such camp.', savedBy: 'u1', savedByEmail: 'a@x.in', changedAt: 1,
    person: { id, campId, name: `Person ${id}`, mobile: '9000000001', screeningDate: '2027-01-02', age: 40, sex: 'female' }, ...change,
  }) as unknown as DevicePerson;
  const follow = (id: string, campId: string) => ({
    id, campId, state: 'refused', reason: 'No such camp.', savedBy: 'u1', savedByEmail: 'a@x.in', changedAt: 1, changes: {},
  }) as unknown as DeviceFollowUp;

  it('finds only their own refused entries whose camp is not on the device', () => {
    const camps = [entry('Visnagar')];
    const found = strandedOf(
      camps,
      [
        person('gone', 'x'),
        person('here', camps[0].id),
        person('waiting', 'x', { state: 'waiting' }),
        person('theirs', 'x', { savedBy: 'u2' }),
      ],
      [follow('f', 'x'), follow('g', camps[0].id)],
      'u1'
    );
    expect(found.people.map(p => p.id)).toEqual(['gone']);
    expect(found.followUps.map(f => f.id)).toEqual(['f']);
  });

  it('shows who they are and why, and says nothing when there are none', () => {
    const html = renderToStaticMarkup(createElement(Stranded, { people: [person('gone', 'x')], followUps: [follow('f', 'x')] }));
    for (const text of ['Person gone', '9000000001', 'No such camp.', '1 follow-up']) expect(html).toContain(text);
    expect(renderToStaticMarkup(createElement(Stranded, { people: [], followUps: [] }))).toBe('');
  });
});

describe('the next person after Save and add next', () => {
  it('brings the new form into view from its start, not where the buttons were', () => {
    const scrollIntoView = vi.fn();
    showFromStart({ scrollIntoView } as unknown as HTMLFormElement);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    // Called with null when the form goes away
    expect(() => showFromStart(null)).not.toThrow();
  });
});

describe('the consent line', () => {
  it('is shown in the language chosen for the questions', () => {
    for (const lang of ['gu', 'hi', 'en'] as const) {
      const html = form({ lang });
      expect(html).toContain(`<span lang="${lang}">${CONSENT[lang]}</span>`);
      expect(Object.values(CONSENT).filter(text => html.includes(text))).toHaveLength(1);
    }
  });

  // The approved wording: a change to it needs Dr. Nirav's approval again
  it('reads as approved in each language', () => {
    expect(CONSENT).toEqual({
      en: 'I agree that my details and answers are recorded for this health camp, used to contact me about follow-up, and used to create my account on this website, which is opened with my mobile number.',
      gu: 'હું સંમત છું કે મારી વિગતો અને જવાબો આ આરોગ્ય કેમ્પ માટે નોંધવામાં આવે, ફોલો-અપ બાબતે મારો સંપર્ક કરવા માટે વપરાય, અને આ વેબસાઇટ પર મારું એકાઉન્ટ બનાવવા માટે વપરાય, જે મારા મોબાઇલ નંબરથી ખૂલે છે.',
      hi: 'मैं सहमत हूँ कि मेरी जानकारी और उत्तर इस स्वास्थ्य शिविर के लिए दर्ज किए जाएँ, फ़ॉलो-अप के बारे में मुझसे संपर्क करने के लिए उपयोग किए जाएँ, और इस वेबसाइट पर मेरा खाता बनाने के लिए उपयोग किए जाएँ, जो मेरे मोबाइल नंबर से खुलता है।',
    });
  });
});

describe('the report as a WhatsApp message', () => {
  const summary = (scope = CAMP_SCOPE, people = reportPeople) => summaryText(scope, [reportCamp], people, BANDS);

  it('gives the heading and every count, in bold headings and bullet lines, with nobody named', () => {
    const text = summary();
    expect(text.startsWith('*Camp report*\n')).toBe(true);
    for (const words of ['Date: 2 Jan 2027', 'Organiser: Example Trust', '*Registered: 2*', '*Sex*\n• Male:', '*VIA exam*', '*Final outcome*', '• 4 and above: 1']) {
      expect(text).toContain(words);
    }
    expect(text).not.toMatch(/Person|9000000001/);
    // WhatsApp has no tables or headings of the Markdown kind
    expect(text).not.toMatch(/\||^#|\*\*/m);
  });

  it('adds totals by taluka and PHC to a district summary', () => {
    const text = summary(DISTRICT_SCOPE);
    for (const words of ['*District report*', 'District: Mehsana', 'Camps: 1', '*By taluka and PHC*\n• Visnagar · Jagudan: 2']) {
      expect(text).toContain(words);
    }
  });

  it('adds each person’s exams to the full report, and no mobile, age or sex', () => {
    const text = fullText(reportCamp, reportPeople, BANDS);
    expect(text.startsWith(summary())).toBe(true);
    expect(text).toContain('*Named list*');
    expect(text).toMatch(/1\. \*Person A\* \(2 Jan 2027\)\n {3}VIA: \S+ · Breast: .+ · Oral: /);
    expect(text).toContain('2. *Person B*');
    expect(text).not.toContain('9000000001');
  });

  it('says Pending only for someone who needs follow-up, and a dash otherwise', () => {
    const blank = (id: string, score: number) => ({ ...reportPeople[0], id, name: id, sex: 'female', score, followUp: NO_FOLLOW_UP });
    const text = fullText(reportCamp, [blank('Aa', 4), blank('Bb', 0)], BANDS);
    expect(text).toContain('*Aa* (2 Jan 2027)\n   VIA: Pending · Breast: Pending · Oral: Pending');
    expect(text).toContain('*Bb* (2 Jan 2027)\n   VIA: — · Breast: — · Oral: —');
  });

  it('keeps typed text from breaking the formatting', () => {
    const odd = { ...reportPeople[0], name: 'A*sha_ ~`Test' };
    expect(fullText(reportCamp, [odd], BANDS)).toContain('*Asha Test*');
    expect(summaryText(CAMP_SCOPE, [{ ...reportCamp, organiser: '*Trust*\nTwo' }], [], BANDS)).toContain('Organiser: Trust Two');
  });

  it('says so when a camp has nobody', () => {
    expect(fullText(reportCamp, [], BANDS)).toContain('No people in this camp.');
  });

  it('is offered from the report screen: the full report for a camp, the summary for a district', () => {
    // A camp has the short report in its place
    expect(view()).not.toContain('>Copy summary<');
    expect(view()).toContain('>Copy full report<');
    expect(view({ scope: DISTRICT_SCOPE })).toContain('>Copy summary<');
    expect(view({ scope: DISTRICT_SCOPE })).not.toContain('Copy full report');
  });

  it('says whether the clipboard took the text', async () => {
    const writeText = vi.fn(async () => {});
    expect(await copyText('hello', { writeText })).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
    // Some phones refuse once the copy is no longer the direct result of a tap
    expect(await copyText('hello', { writeText: async () => { throw new Error('NotAllowedError'); } })).toBe(false);
    expect(await copyText('hello', undefined)).toBe(false);
  });
});

describe('a copy that takes long', () => {
  it('gives up on a request that is never answered, so the buttons come back', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', (_: string, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))))
    );
    const reply = ask('/api/camp/reports/download', {}, 20_000);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await reply).toEqual({ error: 'The server did not answer in time. Please try again.' });
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const notice = (props: Parameters<typeof CopyNotice>[0]) => renderToStaticMarkup(createElement(CopyNotice, props));

  it('says it is working, then that the text is on the clipboard', () => {
    expect(notice({ busy: true, onCopy: () => {} })).toContain('Please wait');
    const done = notice({ busy: false, message: { text: 'Report', copied: true }, onCopy: () => {} });
    expect(done).toContain('✓ Copied to clipboard. Paste it into WhatsApp.');
    expect(done).toContain('role="status"');
    expect(done).not.toContain('<textarea');
  });

  it('shows the text and a Copy button when the clipboard refused it', () => {
    const html = notice({ busy: false, message: { text: 'Report', copied: false }, onCopy: () => {} });
    expect(html).toContain('Not copied yet');
    expect(html).toContain('>Copy</button>');
    expect(html).toContain('Report</textarea>');
    expect(notice({ busy: false, onCopy: () => {} })).toBe('');
  });
});

describe('the short report, as camp staff write it', () => {
  const person = (id: string, sex: string, followUp: Partial<FollowUp>) =>
    ({ ...reportPeople[0], id, sex, followUp: set(followUp) }) as DevicePersonData;
  const people = [
    person('a', 'female', { via: 'abnormal', breast: 'normal', oral: 'normal' }),
    person('b', 'female', { via: 'normal', breast: 'abnormal' }),
    person('c', 'female', {}),
  ];
  const camp = { ...reportCamp, date: '2027-01-02', phc: 'Jagudan', taluka: 'Visnagar', campType: 'women' as const };

  it('has their lines, with the counts filled in and nobody named', () => {
    expect(shortText(camp, people, BANDS)).toBe(
      'Date - 02/01/2027\nFemale cancer screening camp at\nPHC - JAGUDAN\nTAL- VISNAGAR\n' +
      'Total - 3\nVIA - 2\nBreast - 2\nOral examination - 1\nSuspected:-\nCervical - 1\nBreast - 1'
    );
  });

  it('lists suspected oral only when there is one', () => {
    expect(shortText(camp, [person('a', 'female', { oral: 'abnormal' })], BANDS)).toContain('\nBreast - 0\nOral - 1');
  });

  it('names the camp by its type, and leaves VIA and cervical out of a men’s camp', () => {
    expect(shortText({ ...camp, campType: 'all' }, [], BANDS)).toContain('\nCancer screening camp at\n');
    const men = shortText({ ...camp, campType: 'men' }, [person('m', 'male', { breast: 'normal' })], BANDS);
    expect(men).toContain('Male cancer screening camp at');
    expect(men).not.toMatch(/VIA|Cervical/);
  });

  it('is a button on a camp report', () => {
    expect(view()).toContain('>Copy short report<');
    expect(view({ scope: DISTRICT_SCOPE })).not.toContain('Copy short report');
  });
});
