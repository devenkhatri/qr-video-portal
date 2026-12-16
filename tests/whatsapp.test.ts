import { describe, expect, it, vi } from 'vitest';
import { BUTTONS, consentText, LANGUAGE_BUTTONS, parseTypedMobile } from '@/lib/whatsapp/text';
import { isVerified, listConsents, saveConsent, setVerified, type ConsentRow } from '@/lib/whatsapp/store';
import { fakeSheet } from './helpers/fakeSheets';
import { ASHA, seedRegistrations } from './helpers/fixtures';

describe('a mobile number typed in the chat', () => {
  it.each(['9812345678', '+91 98123 45678', '098123-45678', '919812345678'])('accepts %s', v => {
    expect(parseTypedMobile(v)).toBe('9812345678');
  });

  it('keeps a number that itself starts with 91', () => {
    expect(parseTypedMobile('9123456789')).toBe('9123456789');
  });

  it.each(['98123456789', '1234567890', 'call me 9812345678', '98123', ''])('rejects "%s"', v => {
    expect(parseTypedMobile(v)).toBeNull();
  });
});

describe('message wording', () => {
  it('records the consent text as sent, with name, number and footer', () => {
    const t = consentText('Ravi', '9900011111');
    expect(t).toContain('Thank you, Ravi, for registering your mobile number 9900011111 for the Cancer Education & Support Program by oncocare.co.in.');
    expect(t).toContain('We do not store any of your disease or treatment data.');
    expect(t.endsWith('Reply STOP to stop these messages.')).toBe(true);
  });

  // The labels must equal the ones in the approved template, or taps are not recognised
  it('uses the approved button labels', () => {
    expect([BUTTONS.same.label, BUTTONS.other.label]).toEqual(['Confirm this number', 'Other number']);
    expect(LANGUAGE_BUTTONS.map(b => b.label)).toEqual(['English', 'हिन्दी', 'ગુજરાતી']);
  });
});

const HEADERS = ['user_id', 'name', 'registered_mobile', 'consent_mobile', 'status', 'consent_text', 'sent_at', 'accepted_at', 'language', 'language_at', 'invalid_tries', 'numbers_tried', 'repeats', 'updated_at'];

const row = (over: Partial<ConsentRow> = {}): ConsentRow => ({
  userId: 'u1', name: 'Ravi', registeredMobile: '9900011111', consentMobile: '9900011111', status: 'sent',
  consentText: 'text', sentAt: '2026-12-16T00:00:00.000Z', acceptedAt: '', language: '', languageAt: '',
  invalidTries: 0, numbersTried: 0, repeats: 0, updatedAt: '', ...over,
});

describe('the consent tab', () => {
  it('is created with its headers on the first save', async () => {
    expect(await listConsents()).toEqual([]);
    await saveConsent(row());
    expect(fakeSheet.rows('whatsapp_consent')[0]).toEqual(HEADERS);
    expect(await listConsents()).toEqual([row({ updatedAt: expect.any(String) })]);
  });

  it('keeps one row per user', async () => {
    await saveConsent(row());
    await saveConsent(row({ status: 'accepted', repeats: 2 }));
    expect(fakeSheet.rows('whatsapp_consent')).toHaveLength(2);
    expect((await listConsents())[0]).toMatchObject({ status: 'accepted', repeats: 2 });
  });

  it('writes a name as text, never as a formula', async () => {
    const append = vi.spyOn(fakeSheet.client.spreadsheets.values, 'append');
    const update = vi.spyOn(fakeSheet.client.spreadsheets.values, 'update');
    await saveConsent(row({ name: '=HYPERLINK("x")' }));
    await saveConsent(row({ name: '=1+1' }));
    const calls = [...append.mock.calls, ...update.mock.calls].map(c => (c[0] as { valueInputOption?: string }).valueInputOption);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every(o => o === 'RAW')).toBe(true);
    expect((await listConsents())[0].name).toBe('=1+1');
  });
});

describe('the verified column', () => {
  it('is written to column R only', async () => {
    seedRegistrations(ASHA);
    const before = fakeSheet.rows('registrations')[1];
    expect(await isVerified('u-asha')).toBe(false);
    await setVerified('u-asha', 'Yes');
    const rows = fakeSheet.rows('registrations');
    expect(rows[0][17]).toBe('verified');
    expect(rows[1][17]).toBe('Yes');
    expect(rows[1].slice(0, before.length)).toEqual(before);
    expect(await isVerified('u-asha')).toBe(true);
  });
});
