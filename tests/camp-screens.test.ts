import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CampPage from '@/app/camp/page';
import CampList from '@/components/camp/CampList';
import SyncStatus, { type SyncStatusProps } from '@/components/camp/SyncStatus';
import type { DeviceCamp } from '@/lib/campDevice';

const status = (change: Partial<SyncStatusProps> = {}) =>
  renderToStaticMarkup(
    createElement(SyncStatus, {
      online: true, syncing: false, failed: false, waiting: 0, refused: 0, lastSyncAt: null, signInNeeded: false, onSync: () => {}, ...change,
    })
  );

const entry = (id: string, change: Partial<DeviceCamp> = {}): DeviceCamp => ({
  id, state: 'synced', savedBy: 'u1', savedByEmail: 'asha@x.in', changedAt: 0,
  camp: { id, date: '2027-01-02', country: 'India', state: 'Gujarat', district: 'Mehsana', taluka: id,
    phc: 'Jagudan', village: '', campType: 'all', organiser: '', supporter: '' },
  ...change,
});
const list = (camps: DeviceCamp[]) =>
  renderToStaticMarkup(createElement(CampList, { camps, userId: 'u1', onOpen: () => {} }));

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
