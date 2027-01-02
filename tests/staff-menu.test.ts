import { readFileSync } from 'node:fs';
import { createElement, isValidElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ReportsPage from '@/app/camp/reports/page';
import StaffPage from '@/app/camp/staff/page';
import Reports from '@/components/camp/Reports';
import StaffShell from '@/components/StaffShell';
import type { Role } from '@/lib/staffAuth';

const signedIn = vi.hoisted(() => ({ role: 'manager' }));
vi.mock('@/lib/staffAuth', () => ({
  getStaff: async () => ({ id: 'u1', email: 'asha@x.in', role: signedIn.role, district: 'Mehsana' }),
}));
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('redirected'); }, useRouter: () => ({}) }));

const shell = (role: Role, change: { online?: boolean; current?: 'camps' | 'reports' | 'staff' } = {}) =>
  renderToStaticMarkup(createElement(StaffShell, { role, online: true, current: 'camps', ...change, children: null }));
const sidebar = (html: string) => html.match(/<aside[\s\S]*<\/aside>/)?.[0] ?? '';
const phoneMenu = (html: string) => html.match(/<nav aria-label="Menu sections">[\s\S]*?<\/nav>/)?.[0] ?? '';
const words = (html: string) => [...html.matchAll(/<(?:span|h2)[^>]*>([^<]+)<\/(?:span|h2)>/g)].map(m => m[1]);

describe('the side menu on camp screens', () => {
  it.each<[Role, string[]]>([
    ['camp_creator', ['Outreach', 'Camps', 'Reports']],
    ['manager', ['Outreach', 'Camps', 'Reports', 'Admin', 'Staff']],
    ['super_admin', [
      'Overview', 'Analytics', 'Users', 'Guidebook', 'Chapters', 'Content', 'Screening',
      'Outreach', 'Camps', 'Reports', 'WhatsApp', 'Partner API', 'Partners', 'API usage', 'Admin', 'Staff', 'Settings',
    ]],
  ])('shows a %s only what they can open', (role, entries) => {
    const html = shell(role);
    expect(words(sidebar(html))).toEqual(entries);
    expect(words(phoneMenu(html))).toEqual(entries);
  });

  it('links a super admin back to the admin sections', () => {
    expect(sidebar(shell('super_admin'))).toContain('href="/admin?tab=users"');
  });

  it('marks the screen being looked at', () => {
    expect(sidebar(shell('manager', { current: 'reports' }))).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/camp\/reports"/);
  });

  it('offers only camps without internet, the one screen kept on the device', () => {
    expect(words(sidebar(shell('super_admin', { online: false })))).toEqual(['Outreach', 'Camps']);
  });
});

describe('the reports and staff screens', () => {
  it.each<[string, () => Promise<unknown>]>([
    ['reports', () => ReportsPage({ searchParams: {} })],
    ['staff', () => StaffPage()],
  ])('%s has the side menu and a button to open it on a phone', async (_name, page) => {
    const html = renderToStaticMarkup((await page()) as Parameters<typeof renderToStaticMarkup>[0]);
    expect(words(sidebar(html))).toContain('Camps');
    expect(html.match(/<header[\s\S]*?<\/header>/)![0]).toContain('aria-label="Open menu"');
  });
});

describe('moving between a camp report and the district report', () => {
  const reports = (node: unknown): ReactElement | undefined => {
    if (Array.isArray(node)) return node.map(reports).find(Boolean);
    if (!isValidElement<{ children?: unknown }>(node)) return undefined;
    return node.type === Reports ? node : reports(node.props.children);
  };

  // The menu changes only `?camp=`, which by itself leaves the report already shown on screen
  it('starts the report screen afresh', async () => {
    const district = reports(await ReportsPage({ searchParams: {} }))!;
    const camp = reports(await ReportsPage({ searchParams: { camp: 'c1' } }))!;
    expect(district.key).not.toBe(camp.key);
  });
});

describe('the camp screen', () => {
  const source = readFileSync('components/camp/CampApp.tsx', 'utf8');

  it('has the side menu for whoever is signed in', () => {
    expect(source).toMatch(/<StaffShell\s+role=\{user\.role\}\s+online=\{online\}\s+current="camps"/);
    expect(source).toMatch(/<header[\s\S]*<MenuButton \/>[\s\S]*<\/header>/);
  });

  it('no longer repeats reports and staff in its header', () => {
    expect(source.match(/<header[\s\S]*<\/header>/)![0]).not.toContain('href="/camp/');
  });
});
