import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeDistrict, sameDistrict } from '@/lib/district';
import type { Staff } from '@/lib/staffAuth';
import { inviteStaff, listStaff, resendInvite, updateStaff } from '@/lib/staffManage';
import { fakeSupabase } from './helpers/fakeSupabase';

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined, set: () => {} }) }));
vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return { getSupabase: () => fakeSupabase.client, createAuthClient: () => fakeSupabase.authClient() };
});

const SUPER: Staff = { id: 's1', email: 'super@x.in', role: 'super_admin', district: null };
const DA: Staff = { id: 'd1', email: 'da@x.in', role: 'district_admin', district: 'Mehsana' };
const CC: Staff = { id: 'c1', email: 'cc@x.in', role: 'camp_creator', district: 'Mehsana' };
const NEW = { email: ' New@Example.com ', fullName: 'New Person', role: 'camp_creator', district: 'Mehsana' };
const profile = (id: string, email: string, role: string, district: string | null) => ({
  id, email, role, district, full_name: email, mobile: null, disabled_at: null, updated_at: '2027-01-01T00:00:00Z',
});

beforeEach(() => {
  fakeSupabase.reset();
  fakeSupabase.profiles = [
    profile('s1', 'super@x.in', 'super_admin', null),
    profile('d1', 'da@x.in', 'district_admin', 'Mehsana'),
    profile('c1', 'cc@x.in', 'camp_creator', 'Mehsana'),
    profile('c2', 'cc2@x.in', 'camp_creator', 'Patan'),
  ];
});

it('treats district spellings that differ in case and spaces as one', () => {
  expect(sameDistrict(' MEHSANA ', 'mehsana')).toBe(true);
  expect(sameDistrict('North  Gujarat', 'north gujarat')).toBe(true);
  expect(sameDistrict('Mehsana', 'Mahesana')).toBe(false);
  expect(sameDistrict(null, null)).toBe(false);
});

it('invites: confirmed account, profile with a lowercased email, audit entry', async () => {
  const row = await inviteStaff(SUPER, NEW, null);
  expect(row).toMatchObject({ email: 'new@example.com', role: 'camp_creator', district: 'Mehsana', disabled: false });
  expect(fakeSupabase.invited).toEqual(['new@example.com']);
  expect(fakeSupabase.authUsers[0]).toMatchObject({ email_confirm: true });
  expect(fakeSupabase.profiles.at(-1)).toMatchObject({ email: 'new@example.com', created_by: 's1' });
  expect(fakeSupabase.audit).toMatchObject([{ action: 'staff.invite', target_id: 'new@example.com' }]);
});

it('a district admin invites only camp creators, in their own district', async () => {
  await expect(inviteStaff(DA, { ...NEW, role: 'district_admin' }, null)).rejects.toMatchObject({ status: 403 });
  expect((await inviteStaff(DA, { ...NEW, district: 'Patan' }, null)).district).toBe('Mehsana');
});

it('a camp creator can do none of it', async () => {
  for (const call of [listStaff(CC), inviteStaff(CC, NEW, null), updateStaff(CC, 'c2', { disabled: true }, null), resendInvite(CC, 'c2', null)]) {
    await expect(call).rejects.toMatchObject({ status: 403 });
  }
});

it('a district admin sees and changes only camp creators in their district', async () => {
  expect((await listStaff(DA)).staff.map(s => s.id)).toEqual(['c1']);
  await expect(updateStaff(DA, 'c2', { disabled: true }, null)).rejects.toMatchObject({ status: 404 });
  await expect(updateStaff(DA, 's1', { disabled: true }, null)).rejects.toMatchObject({ status: 404 });
  await expect(updateStaff(DA, 'c1', { role: 'super_admin' }, null)).rejects.toMatchObject({ status: 403 });
  await expect(updateStaff(DA, 'c1', { district: 'Patan' }, null)).rejects.toMatchObject({ status: 403 });
  expect((await updateStaff(DA, 'c1', { disabled: true }, null)).disabled).toBe(true);
});

it.each([{ disabled: true }, { role: 'camp_creator', district: 'Mehsana' }])('nobody locks themselves out: %j', async change => {
  await expect(updateStaff(SUPER, 's1', change, null)).rejects.toMatchObject({ status: 403, message: "You can't change your own access." });
});

it('reports the database refusing to lose the last super admin', async () => {
  fakeSupabase.profileWriteError = { code: 'P0001', message: 'last_super_admin' };
  await expect(updateStaff(SUPER, 'c1', { disabled: true }, null)).rejects.toMatchObject({ status: 409, message: 'Keep at least one active super admin.' });
});

it('does not make a second account', async () => {
  await inviteStaff(SUPER, NEW, null);
  await expect(inviteStaff(SUPER, { ...NEW, email: 'NEW@example.com' }, null)).rejects.toMatchObject({
    status: 409,
    message: 'That email already has a staff account.',
  });
  expect(fakeSupabase.invited).toHaveLength(1);
});

it('leaves nothing half made when saving the profile fails', async () => {
  fakeSupabase.profileWriteError = { code: '500', message: 'no' };
  await expect(inviteStaff(SUPER, NEW, null)).rejects.toMatchObject({ status: 503 });
  expect(fakeSupabase.authUsers).toEqual([]);
  fakeSupabase.profileWriteError = null;
  await expect(inviteStaff(SUPER, NEW, null)).resolves.toBeTruthy();
});

it('changes nothing when the audit log cannot be written', async () => {
  fakeSupabase.auditFails = true;
  await expect(inviteStaff(SUPER, NEW, null)).rejects.toThrow();
  expect(fakeSupabase.invited).toEqual([]);
});

it.each([
  ['no email', { email: '' }],
  ['no name', { fullName: '  ' }],
  ['a name over 100 characters', { fullName: 'x'.repeat(101) }],
  ['an unknown role', { role: 'reader' }],
  ['no district for a district admin', { role: 'district_admin', district: ' ' }],
  ['a district over 60 characters', { district: 'x'.repeat(61) }],
  ['a short mobile', { mobile: '12345' }],
])('refuses %s', async (_, bad) => {
  await expect(inviteStaff(SUPER, { ...NEW, ...bad }, null)).rejects.toMatchObject({ status: 400 });
});

it.each([undefined, '', '  '])('adds a camp creator without a district (%j)', async district => {
  const row = await inviteStaff(SUPER, { ...NEW, district }, null);
  expect(row.district).toBeNull();
  expect(fakeSupabase.profiles.at(-1)).toMatchObject({ role: 'camp_creator', district: null });
});

it('lets the district of a camp creator be cleared, but not that of a district admin', async () => {
  expect((await updateStaff(SUPER, 'c1', { district: '' }, null)).district).toBeNull();
  await expect(updateStaff(SUPER, 'd1', { district: '' }, null)).rejects.toMatchObject({ status: 400 });
});

it('does not add a super admin', async () => {
  await expect(inviteStaff(SUPER, { ...NEW, role: 'super_admin' }, null)).rejects.toMatchObject({
    status: 403,
    message: "Super admins can't be added here.",
  });
  expect(fakeSupabase.invited).toEqual([]);
});

it('does not promote anyone to super admin', async () => {
  await expect(updateStaff(SUPER, 'd1', { role: 'super_admin' }, null)).rejects.toMatchObject({
    status: 403,
    message: "Super admins can't be added here.",
  });
  expect(fakeSupabase.profiles.find(p => p.id === 'd1')).toMatchObject({ role: 'district_admin' });
});

it('still edits an existing super admin', async () => {
  fakeSupabase.profiles.push(profile('s2', 'two@x.in', 'super_admin', null));
  const row = await updateStaff(SUPER, 's2', { role: 'super_admin', fullName: 'Renamed' }, null);
  expect(row).toMatchObject({ role: 'super_admin', fullName: 'Renamed' });
});

it('resends by emailing a sign-in code', async () => {
  await resendInvite(SUPER, 'c1', null);
  expect(fakeSupabase.authCalls).toEqual([{ method: 'signInWithOtp', args: { email: 'cc@x.in', options: { shouldCreateUser: false } } }]);
});

it('keeps the spelling that was typed, without extra spaces, and lists each district once', async () => {
  expect(normalizeDistrict('  North   Gujarat ')).toBe('north gujarat');
  await inviteStaff(SUPER, { ...NEW, district: '  mehsana  ' }, null);
  expect(fakeSupabase.profiles.at(-1)).toMatchObject({ district: 'mehsana' });
  expect((await listStaff(SUPER)).districts).toEqual(['Mehsana', 'Patan']);
});

// Left over from an invite that failed and could not be cleaned up, or one still being made
it('finishes an account that exists without a staff profile', async () => {
  fakeSupabase.authUsers = [{ id: 'leftover', email: 'new@example.com' }];
  expect(await inviteStaff(SUPER, NEW, null)).toMatchObject({ id: 'leftover', email: 'new@example.com' });
  expect(fakeSupabase.authUsers).toEqual([{ id: 'leftover', email: 'new@example.com', email_confirm: true }]);
  expect(fakeSupabase.profiles.at(-1)).toMatchObject({ id: 'leftover', role: 'camp_creator' });
});

it('never deletes an account it did not make', async () => {
  fakeSupabase.authUsers = [{ id: 'leftover', email: 'new@example.com' }];
  fakeSupabase.profileWriteError = { code: '500', message: 'no' };
  await expect(inviteStaff(SUPER, NEW, null)).rejects.toMatchObject({ status: 503 });
  expect(fakeSupabase.authUsers).toHaveLength(1);
});

// A double tap: the other request saved the profile first. Deleting the account here would delete theirs
it('keeps the account when the profile already exists', async () => {
  fakeSupabase.profileWriteError = { code: '23505', message: 'duplicate key' };
  await expect(inviteStaff(SUPER, NEW, null)).rejects.toMatchObject({ status: 409, message: 'That email already has a staff account.' });
  expect(fakeSupabase.authUsers).toHaveLength(1);
});

it('does not resend to a disabled account', async () => {
  await updateStaff(SUPER, 'c1', { disabled: true }, null);
  await expect(resendInvite(SUPER, 'c1', null)).rejects.toMatchObject({ status: 409 });
  expect(fakeSupabase.authCalls).toEqual([]);
});

const row = (id: string) => fakeSupabase.profiles.find(p => p.id === id)!;

describe('two changes at the same moment', () => {
  it('refuses to save over a change made while this one was being made', async () => {
    fakeSupabase.beforeProfileUpdate = () => Object.assign(row('c1'), { disabled_at: 'now', updated_at: 'later' });
    await expect(updateStaff(SUPER, 'c1', { fullName: 'Renamed' }, null)).rejects.toMatchObject({ status: 409 });
    expect(row('c1')).toMatchObject({ disabled_at: 'now', full_name: 'cc@x.in' });
  });

  it('writes only what was asked, so a change made by hand is not undone', async () => {
    fakeSupabase.beforeProfileUpdate = () => Object.assign(row('c1'), { disabled_at: 'by-hand', role: 'district_admin' });
    await updateStaff(SUPER, 'c1', { fullName: 'Renamed' }, null);
    expect(row('c1')).toMatchObject({ disabled_at: 'by-hand', role: 'district_admin', full_name: 'Renamed' });
  });
});

describe('email limits', () => {
  const person = (n: number) => ({ ...NEW, email: `p${n}@example.com` });

  it('stops one person sending more than 5 invites a minute', async () => {
    for (let n = 0; n < 5; n++) await inviteStaff(SUPER, person(n), null);
    await expect(inviteStaff(SUPER, person(5), null)).rejects.toMatchObject({ status: 429 });
    expect(fakeSupabase.invited).toHaveLength(5);
  });

  it('counts a resend against the same limit and against the limit for that address', async () => {
    for (let n = 0; n < 5; n++) await resendInvite(SUPER, 'c1', null);
    await expect(resendInvite(SUPER, 'c1', null)).rejects.toMatchObject({ status: 429 });
    expect(fakeSupabase.authCalls).toHaveLength(5);
    expect(fakeSupabase.hits['otp-to:cc@x.in']).toBe(5);
  });

  it('sends nothing when the limit cannot be checked', async () => {
    fakeSupabase.countersDown = true;
    await expect(inviteStaff(SUPER, NEW, null)).rejects.toMatchObject({ status: 503 });
    await expect(resendInvite(SUPER, 'c1', null)).rejects.toMatchObject({ status: 503 });
    expect([fakeSupabase.invited, fakeSupabase.authCalls]).toEqual([[], []]);
  });
});

// Supabase Auth deletes users under its own search_path, so the trigger must say where the table is
it('the last-super-admin trigger works whoever deletes the account', () => {
  const sql = readFileSync('supabase/migrations/0006_staff_management.sql', 'utf8');
  expect(sql).toMatch(/set search_path = public/);
});
