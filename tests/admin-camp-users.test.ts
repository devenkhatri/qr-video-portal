import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getUser } from '@/app/api/admin/users/[id]/route';
import { GET as getUsers } from '@/app/api/admin/users/route';
import AdminShell, { ADMIN_TABS } from '@/components/admin/AdminShell';
import { startsCollapsed } from '@/components/admin/SideBar';
import CampVisits from '@/components/admin/CampVisits';
import type { CampVisit } from '@/lib/campPeople';
import { NO_FOLLOW_UP } from '@/lib/followUp';
import { getGuideIndex } from '@/lib/guide';
import { getStaff, type Staff } from '@/lib/staffAuth';
import { buildUserDetail, buildUserRows, buildUsersCsv, type AnalyticsData, type RawUser } from '@/lib/userAnalytics';
import { fakeSheet } from './helpers/fakeSheets';
import { seedGuide, seedRegistrations } from './helpers/fixtures';
import { request } from './helpers/http';

vi.mock('@/lib/staffAuth', () => ({ getStaff: vi.fn(async () => null) }));

const SUPER: Staff = { id: 'u1', email: 'a@x.in', role: 'super_admin', district: null };
const signIn = (role: Staff['role'] | null) => vi.mocked(getStaff).mockResolvedValue(role ? { ...SUPER, role } : null);

const CAMP = '00000000-0000-4000-8000-000000000900';
const visit = (change: Partial<CampVisit> = {}): CampVisit => ({
  userId: 'u-old', personId: 'p1', campId: CAMP, screeningDate: '2027-01-02', name: 'Test Person', sex: 'female',
  score: 4, checkScore: false, campDate: '2027-01-02', phc: 'Jagudan', taluka: 'Visnagar', district: 'Mehsana',
  followUp: { ...NO_FOLLOW_UP, via: 'abnormal', outcome: 'pre_cancer', remarks: 'Private remark' }, ...change,
});

const user = (change: Partial<RawUser> = {}): RawUser => ({
  userId: 'u-new', name: 'Test Person', age: '40', gender: 'Female', mobile: '9000000001', email: '', country: 'India',
  state: 'Gujarat', district: 'Mehsana', userType: 'Normal Person', registeredAt: 1, source: CAMP,
  needsAssistance: false, aliases: ['u-old', 'u-new'], ...change,
});
const data = (...users: RawUser[]): AnalyticsData => ({ users, events: [], isDemo: false });
const TWO = [visit(), visit({ userId: 'u-new', personId: 'p2', campId: 'other' })];

beforeEach(() => {
  seedGuide();
  signIn('super_admin');
});

describe('camp visits in the users data', () => {
  it('counts visits through every user id of a number', async () => {
    const rows = buildUserRows(data(user(), user({ userId: 'u-x', aliases: ['u-x'] })), await getGuideIndex(), TWO);
    expect(rows.map(r => r.camps).sort()).toEqual([0, 2]);
  });

  it('gives a user’s visits in the detail', async () => {
    const detail = buildUserDetail(data(user()), await getGuideIndex(), 'u-new', TWO);
    expect(detail?.camps).toEqual(TWO);
  });

  it('names the camp a user joined through, and leaves other sources alone', async () => {
    const guide = await getGuideIndex();
    const [fromCamp, fromQr] = buildUserRows(data(user(), user({ userId: 'u-q', aliases: ['u-q'], source: 'qr' })), guide, TWO);
    expect(fromCamp.source).toBe('Camp: Jagudan, 2 Jan 2027');
    expect(fromQr.source).toBe('qr');
    expect(buildUserDetail(data(user()), guide, 'u-new', TWO)?.profile.source).toBe('Camp: Jagudan, 2 Jan 2027');
  });

  it('exports a count of camps and no health detail', async () => {
    const [header, line] = buildUsersCsv(data(user()), await getGuideIndex(), TWO).split('\r\n');
    expect(header.endsWith(',camps_attended')).toBe(true);
    expect(line.endsWith(',2')).toBe(true);
    expect(line).toContain(CAMP);
    expect(line).not.toMatch(/Private remark|abnormal|pre_cancer|Pre-Cancer/);
  });
});

describe('the admin users routes', () => {
  beforeEach(() => {
    seedRegistrations(['u-1', 'Test Person', '40', 'Female', '9000000001', '', 'India', 'Gujarat', 'Mehsana', 'Normal Person', '2027-01-02T00:00:00.000Z', CAMP, 'No']);
    fakeSheet.seed('analytics', [['event_id', 'point_id', 'user_id', 'timestamp', 'language']]);
    fakeSheet.seed('camps', [['camp_id', 'date', 'district', 'taluka', 'phc', 'created_by'], [CAMP, '2027-01-02', 'Mehsana', 'Visnagar', 'Jagudan', 'someone']]);
    fakeSheet.seed('camp_people', [
      ['person_id', 'camp_id', 'screening_date', 'name', 'sex', 'score', 'via_exam', 'user_id'],
      ['p1', CAMP, '2027-01-02', 'Test Person', 'female', '4', 'abnormal', 'u-1'],
      ['p2', CAMP, '2027-01-02', 'Saved Earlier', 'male', '0', '', ''],
    ]);
  });

  const list = () => getUsers(request('/api/admin/users'));
  const detail = () => getUser(request('/api/admin/users/u-1'), { params: { id: 'u-1' } });

  it('give a super admin the camp visits', async () => {
    expect((await (await list()).json()).users).toMatchObject([{ userId: 'u-1', camps: 1, source: 'Camp: Jagudan, 2 Jan 2027' }]);
    expect((await (await detail()).json()).camps).toMatchObject([{ personId: 'p1', phc: 'Jagudan', score: 4, followUp: { via: 'abnormal' } }]);
  });

  it.each([['manager'], ['camp_creator'], [null]] as const)('refuse %s', async role => {
    signIn(role);
    expect((await list()).status).toBe(401);
    expect((await detail()).status).toBe(401);
  });
});

describe('the camps section of a user', () => {
  const html = (visits: CampVisit[]) => renderToStaticMarkup(createElement(CampVisits, { visits }));

  it('shows where, who, the score and the results', () => {
    const out = html([visit()]);
    for (const text of ['Camps', 'Jagudan', 'Visnagar', '2 Jan 2027', 'Test Person', 'Score 4', 'Follow-up', 'Needed', 'VIA exam', 'Abnormal', 'Breast exam', 'Final outcome', 'Pre-Cancer']) {
      expect(out).toContain(text);
    }
  });

  it('leaves the exams out when no follow-up is needed, and marks a score to check', () => {
    const out = html([visit({ score: 0, checkScore: true, followUp: NO_FOLLOW_UP })]);
    expect(out).toContain('Not needed');
    expect(out).toContain('to check');
    expect(out).toContain('Normal');
    expect(out).not.toContain('VIA exam');
  });

  it('asks no VIA of a man', () => {
    expect(html([visit({ sex: 'male', followUp: { ...NO_FOLLOW_UP, followUp: 'yes' } })])).not.toContain('VIA exam');
  });

  it('shows nothing without visits', () => {
    expect(html([])).toBe('');
  });
});

describe('the admin header', () => {
  it('links to the camps', () => {
    const noop = () => {};
    const props = { active: 'users' as const, onTabChange: noop, onRefresh: noop, refreshing: false, onLogout: noop };
    const out = renderToStaticMarkup(createElement(AdminShell, { ...props, children: null }));
    expect(out).toMatch(/<a[^>]*href="\/camp"[^>]*>.*?Camps<\/span><\/a>/);
  });
});

describe('the admin side menu', () => {
  const noop = () => {};
  const out = renderToStaticMarkup(createElement(AdminShell,
    { active: 'users', onTabChange: noop, onRefresh: noop, refreshing: false, onLogout: noop, children: null }));
  const menu = out.match(/<dialog[\s\S]*<\/dialog>/)?.[0] ?? '';

  it('has a button that opens it', () => {
    expect(out).toMatch(/<button[^>]*id="admin-menu-btn"[^>]*>/);
    const button = out.match(/<button[^>]*id="admin-menu-btn"[^>]*>/)![0];
    expect(button).toContain('aria-label="Open menu"');
    expect(button).toContain('aria-expanded="false"');
  });

  it.each([...ADMIN_TABS.map(t => t.label), 'Camps', 'Staff', 'View the guidebook', 'Sign out'])('lists %s', label => {
    expect(menu).toContain(`<span>${label}</span>`);
  });

  it('marks the open section', () => {
    expect(menu).toMatch(/aria-current="page"[^>]*>(?:(?!<\/button>).)*<span>Users<\/span>/);
  });
});

describe('the admin sidebar on wide screens', () => {
  const noop = () => {};
  const out = renderToStaticMarkup(createElement(AdminShell,
    { active: 'users', onTabChange: noop, onRefresh: noop, refreshing: false, onLogout: noop, children: null }));
  const side = out.match(/<aside[\s\S]*<\/aside>/)?.[0] ?? '';

  it('holds every section, outside the top bar', () => {
    for (const { id, label } of ADMIN_TABS) {
      expect(side).toContain(`id="tab-btn-${id}"`);
      expect(side).toContain(`<span>${label}</span>`);
    }
    expect(out.match(/<header[\s\S]*<\/header>/)![0]).not.toContain('tab-btn-');
  });

  it('has a button that collapses it', () => {
    expect(side).toMatch(/<button[^>]*aria-label="Collapse menu"[^>]*aria-expanded="true"/);
  });
});

describe('whether the sidebar starts collapsed', () => {
  const saved = (value: string | null) => () => ({ getItem: () => value });

  it('keeps the saved choice on any width', () => {
    expect(startsCollapsed(saved('yes'), false)).toBe(true);
    expect(startsCollapsed(saved('no'), true)).toBe(false);
  });

  it('is collapsed on a narrower screen with nothing saved', () => {
    expect(startsCollapsed(saved(null), true)).toBe(true);
    expect(startsCollapsed(saved(null), false)).toBe(false);
  });

  it('goes by the width when storage is blocked', () => {
    expect(startsCollapsed(() => { throw new Error('blocked'); }, false)).toBe(false);
  });
});

describe('the grouped admin menu', () => {
  const noop = () => {};
  const out = renderToStaticMarkup(createElement(AdminShell,
    { active: 'users', onTabChange: noop, onRefresh: noop, refreshing: false, onLogout: noop, children: null }));
  const text = (html: string) => [...html.matchAll(/<(?:span|h2)[^>]*>([^<]+)<\/(?:span|h2)>/g)].map(m => m[1]);
  const GROUPED = [
    'Overview', 'Analytics', 'Users',
    'Guidebook', 'Chapters', 'Content', 'Screening',
    'Outreach', 'Camps', 'Reports', 'WhatsApp',
    'Partner API', 'Partners', 'API usage',
    'Admin', 'Staff', 'Settings',
  ];

  it('keeps like items together in the sidebar', () => {
    expect(text(out.match(/<aside[\s\S]*<\/aside>/)![0])).toEqual(GROUPED);
  });

  it('gives every entry its own icon, so the collapsed sidebar can be told apart', () => {
    const nav = out.match(/<nav aria-label="Admin sections">[\s\S]*?<\/nav>/)![0];
    const icons = [...nav.matchAll(/<svg[^>]*>([\s\S]*?)<\/svg>/g)].map(m => m[1]);
    expect(icons).toHaveLength(12);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('has the same groups in the phone menu', () => {
    const menu = out.match(/<nav aria-label="Menu sections">[\s\S]*?<\/nav>/)?.[0] ?? '';
    expect(text(menu)).toEqual(GROUPED);
  });

  it('no longer repeats camps and staff in the top bar', () => {
    expect(out.match(/<header[\s\S]*<\/header>/)![0]).not.toContain('href="/camp');
  });
});
