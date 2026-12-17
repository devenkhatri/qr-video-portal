import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUTTONS, consentText, LANGUAGE_BUTTONS, parseTypedMobile, REPLIES } from '@/lib/whatsapp/text';
import { isOptedOut, isVerified, listConsents, readRegistrations, saveConsent, setVerified, type ConsentRow } from '@/lib/whatsapp/store';
import { POST as checkUser } from '@/app/api/check-user/route';
import { POST as register } from '@/app/api/register/route';
import { POST as webhook } from '@/app/api/whatsapp/webhook/route';
import { REG } from '@/lib/registrationStrings';
import { handleInbound, requestConsent } from '@/lib/whatsapp/consent';
import { msg91Config, type Messenger } from '@/lib/whatsapp/messenger';
import { msg91Messenger, parseInbound } from '@/lib/whatsapp/msg91';
import { fakeSheet } from './helpers/fakeSheets';
import { ASHA, seedRegistrations } from './helpers/fixtures';
import { request } from './helpers/http';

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
    expect(isVerified(await readRegistrations(), 'u-asha', '9812345678')).toBe(false);
    await setVerified('u-asha', '9812345678', 'Yes');
    const rows = fakeSheet.rows('registrations');
    expect(rows[0][17]).toBe('verified');
    expect(rows[1][17]).toBe('Yes');
    expect(rows[1].slice(0, before.length)).toEqual(before);
    expect(isVerified(await readRegistrations(), 'u-asha', '9812345678')).toBe(true);
  });
});

function fakeMessenger(fail = false) {
  const sent: string[][] = [];
  const record = async (...call: string[]) => {
    if (fail) throw new Error('MSG91 is down');
    sent.push(call);
  };
  const m: Messenger = {
    sendConsentTemplate: (to, name) => record('template', to, name),
    sendText: (to, text) => record('text', to, text),
    sendButtons: (to, text, buttons) => record('buttons', to, text, buttons.map(b => b.id).join()),
    sendList: (to, text) => record('list', to, text),
    sendUpdate: to => record('update', to),
  };
  return { m, sent };
}

const RAVI = { userId: 'u-ravi', name: 'Ravi', mobile: '9900011111' };
const MINE = '9900011111';
const OTHER = '9900022222';
const reader = (id: string, mobile: string) => ['u-' + id, id, '40', 'Male', mobile];

describe('the consent conversation', () => {
  // Some tests make the fake Sheet fail: put it back afterwards
  afterEach(() => vi.restoreAllMocks());

  let chat: ReturnType<typeof fakeMessenger>;
  let clock = Date.parse('2026-12-16T10:00:00.000Z');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(clock);
    seedRegistrations(reader('ravi', MINE), reader('mina', '9900033333'));
    chat = fakeMessenger();
  });
  afterEach(() => vi.useRealTimers());

  const tick = () => vi.setSystemTime((clock += 1000));
  const ask = (user = RAVI, m = chat.m) => (tick(), requestConsent(m, user));
  const say = (from: string, text: string) => (tick(), handleInbound(chat.m, { from, text, button: '' }));
  const tap = (from: string, button: string) => (tick(), handleInbound(chat.m, { from, text: '', button }));
  const consent = async (userId = 'u-ravi') => (await listConsents()).find(c => c.userId === userId)!;
  const verified = (i = 1) => fakeSheet.rows('registrations')[i][17];
  const templatesTo = () => chat.sent.filter(c => c[0] === 'template').map(c => c[1]);

  it('sends the template and marks the user not verified', async () => {
    expect(await ask()).toBe('sent');
    expect(chat.sent).toEqual([['template', MINE, 'Ravi']]);
    expect(await consent()).toMatchObject({ status: 'sent', consentMobile: MINE, repeats: 0 });
    expect(verified()).toBe('No');
  });

  it('skips a number that is not an Indian mobile', async () => {
    expect(await ask({ ...RAVI, mobile: '12345' })).toBe('skipped');
    expect(chat.sent).toEqual([]);
  });

  it('records text, number and time on confirm, and asks for the language', async () => {
    await ask();
    await tap(MINE, 'Confirm this number');
    expect(await consent()).toMatchObject({
      status: 'accepted', consentMobile: MINE, consentText: consentText('Ravi', MINE),
      acceptedAt: new Date(clock).toISOString(), language: 'en',
    });
    expect(verified()).toBe('Yes');
    expect(chat.sent[1]).toEqual(['buttons', MINE, 'Please select your preferred language.', 'LANG_EN,LANG_HI,LANG_GU']);
  });

  it('saves the chosen language once and replies in it', async () => {
    await ask();
    await tap(MINE, 'CONSENT_SAME');
    await tap(MINE, 'LANG_HI');
    await tap(MINE, 'हिन्दी');
    expect((await consent()).language).toBe('hi');
    expect(chat.sent.slice(2)).toEqual([['text', MINE, 'धन्यवाद। आपके संदेश हिन्दी में भेजे जाएँगे।']]);
  });

  it('takes a language tap that MSG91 delivers as plain text', async () => {
    await ask();
    await tap(MINE, 'CONSENT_SAME');
    // Seen in production: the reply to our button message arrives as text "English", with no button
    expect(await say(MINE, 'English')).toBe(true);
    expect(await say(MINE, 'ગુજરાતી')).toBe(true);
    expect((await consent()).language).toBe('gu');
    expect(chat.sent.slice(2)).toEqual([
      ['text', MINE, 'Thank you. We will send your messages in English.'],
      ['text', MINE, 'આભાર. તમારા સંદેશા ગુજરાતીમાં મોકલવામાં આવશે.'],
    ]);
  });

  it('ignores a repeated confirm', async () => {
    await ask();
    await tap(MINE, 'CONSENT_SAME');
    const first = (await consent()).acceptedAt;
    await tap(MINE, 'CONSENT_SAME');
    expect((await consent()).acceptedAt).toBe(first);
    expect(chat.sent).toHaveLength(2);
  });

  it('repeats at most three times after the first send', async () => {
    for (let i = 0; i < 4; i++) expect(await ask()).toBe('sent');
    expect(await ask()).toBe('skipped');
    expect(templatesTo()).toHaveLength(4);
    expect((await consent()).repeats).toBe(3);
  });

  it('does not count a failed send as a repeat, and can retry it', async () => {
    expect(await ask(RAVI, fakeMessenger(true).m)).toBe('failed');
    expect((await consent()).status).toBe('send_failed');
    expect(await ask()).toBe('sent');
    expect((await consent()).repeats).toBe(0);
  });

  it('sends nothing to an accepted user, even if the verified cell was cleared', async () => {
    await ask();
    await tap(MINE, 'CONSENT_SAME');
    await setVerified('u-ravi', MINE, 'No');
    expect(await ask()).toBe('skipped');
    expect(templatesTo()).toHaveLength(1);
    expect(verified()).toBe('Yes');
  });

  it('sends nothing to a user marked Yes in the sheet', async () => {
    await setVerified('u-ravi', MINE, 'Yes');
    expect(await ask()).toBe('skipped');
    expect(chat.sent).toEqual([]);
  });

  it('treats STOP as a rejection', async () => {
    await ask();
    await say(MINE, ' Stop ');
    expect((await consent()).status).toBe('stopped');
    expect(verified()).toBe('Yes');
    expect(await ask()).toBe('skipped');
  });

  it('tells the sender their STOP was recorded, once per STOP', async () => {
    await ask();
    chat.sent.length = 0;
    await say(MINE, 'STOP');
    expect(chat.sent).toEqual([['text', MINE, REPLIES.stopped]]);
    await say(MINE, 'stop');
    expect(chat.sent).toHaveLength(2);
  });

  it('tells a number we have no record of that its STOP was recorded', async () => {
    await say('9900099999', 'STOP');
    expect(chat.sent).toEqual([['text', '9900099999', REPLIES.stopped]]);
  });

  it('confirms to the phone that sent STOP, not to the number content goes to', async () => {
    await ask();
    await tap(MINE, 'CONSENT_OTHER');
    await say(MINE, OTHER);
    chat.sent.length = 0;
    await say(MINE, 'STOP');
    expect(chat.sent).toEqual([['text', MINE, REPLIES.stopped]]);
  });

  it('still records the STOP when the confirmation cannot be sent', async () => {
    await ask();
    const broken: Messenger = { ...chat.m, sendText: () => Promise.reject(new Error('MSG91')) };
    await expect(handleInbound(broken, { from: MINE, text: 'STOP', button: '' })).resolves.toBe(true);
    expect((await consent()).status).toBe('stopped');
  });

  describe('START and RESUME', () => {
    const accepted = async (language = 'LANG_HI') => {
      await ask();
      await tap(MINE, 'CONSENT_SAME');
      await tap(MINE, language);
    };

    it.each(['START', 'resume', ' Start '])('puts back a stopped reader who had confirmed, keeping their language (%s)', async word => {
      await accepted();
      const { acceptedAt } = await consent();
      await say(MINE, 'STOP');
      expect(await isOptedOut(MINE)).toBe(true);
      chat.sent.length = 0;
      expect(await say(MINE, word)).toBe(true);
      expect(await consent()).toMatchObject({ status: 'accepted', language: 'hi', acceptedAt });
      expect(await isOptedOut(MINE)).toBe(false);
      expect(verified()).toBe('Yes');
      expect(chat.sent).toEqual([['text', MINE, REPLIES.resumed]]);
    });

    it('asks for the confirmation again from a reader who stopped before confirming', async () => {
      await ask();
      await say(MINE, 'STOP');
      chat.sent.length = 0;
      await say(MINE, 'START');
      // Consent is never made up for someone who did not give it: they confirm on the new message
      expect(await consent()).toMatchObject({ status: 'sent', acceptedAt: '' });
      expect(chat.sent).toEqual([['text', MINE, REPLIES.resumedPending], ['template', MINE, 'Ravi']]);
      expect(verified()).toBe('No');
      expect(await isOptedOut(MINE)).toBe(false);
    });

    it('lets the registered phone resume content that goes to another number', async () => {
      await ask();
      await tap(MINE, 'CONSENT_OTHER');
      await say(MINE, OTHER);
      await tap(OTHER, 'CONSENT_SAME');
      await say(MINE, 'STOP');
      expect((await consent()).status).toBe('stopped');
      await say(MINE, 'START');
      expect(await consent()).toMatchObject({ status: 'accepted', consentMobile: OTHER, registeredMobile: MINE });
    });

    it('leaves a reader who is not stopped to the content chat', async () => {
      await accepted();
      chat.sent.length = 0;
      expect(await say(MINE, 'START')).toBe(false);
      expect(chat.sent).toEqual([]);
      expect((await consent()).status).toBe('accepted');
    });

    it('does nothing for a number we have no record of, and clears its own STOP', async () => {
      await say('9900099999', 'STOP');
      chat.sent.length = 0;
      expect(await say('9900099999', 'START')).toBe(false);
      expect(await isOptedOut('9900099999')).toBe(false);
      expect(chat.sent).toEqual([]);
    });
  });

  it('lets a stopped user opt in again by confirming', async () => {
    await ask();
    await say(MINE, 'STOP');
    await tap(MINE, 'CONSENT_SAME');
    expect((await consent()).status).toBe('accepted');
  });

  it('moves the consent to another number without changing the registration', async () => {
    await ask();
    await tap(MINE, 'Other number');
    expect(chat.sent[1][0]).toBe('text');
    await say(MINE, '+91 99000 22222');
    expect(templatesTo()).toEqual([MINE, OTHER]);
    // The chat the number was typed in is told where the confirmation went, after the send succeeded
    expect(chat.sent.slice(2).map(c => [c[0], c[1]])).toEqual([['template', OTHER], ['text', MINE]]);
    expect(chat.sent[3][2]).toBe(REPLIES.numberSent);
    expect(await consent()).toMatchObject({ consentMobile: OTHER, registeredMobile: MINE, numbersTried: 1, consentText: consentText('Ravi', OTHER) });
    expect(fakeSheet.rows('registrations')[1][4]).toBe(MINE);
    await tap(OTHER, 'CONSENT_SAME');
    expect(await consent()).toMatchObject({ status: 'accepted', consentMobile: OTHER });
  });

  it('asks once more for a bad number, then stops asking', async () => {
    await ask();
    await tap(MINE, 'CONSENT_OTHER');
    await say(MINE, '123');
    await say(MINE, 'abc');
    await say(MINE, OTHER);
    expect(chat.sent.map(c => c[0])).toEqual(['template', 'text', 'text']);
    expect((await consent()).status).toBe('invalid');
  });

  it('lets the registered phone correct a mistyped number, three numbers at most', async () => {
    await ask();
    for (const n of ['9900022221', '9900022222', '9900022223']) {
      await tap(MINE, 'CONSENT_OTHER');
      await say(MINE, n);
    }
    await tap(MINE, 'CONSENT_OTHER');
    await say(MINE, '9900022224');
    expect(templatesTo()).toEqual([MINE, '9900022221', '9900022222', '9900022223']);
    expect((await consent()).numbersTried).toBe(3);
  });

  it('accepts a confirm from the registered phone after another number was given', async () => {
    await ask();
    await tap(MINE, 'CONSENT_OTHER');
    await say(MINE, OTHER);
    await tap(MINE, 'CONSENT_SAME');
    expect(await consent()).toMatchObject({ status: 'accepted', consentMobile: MINE, consentText: consentText('Ravi', MINE) });
  });

  it('updates only the most recently messaged user when a number is shared', async () => {
    await ask();
    await ask({ userId: 'u-mina', name: 'Mina', mobile: '9900033333' });
    await tap('9900033333', 'CONSENT_OTHER');
    await say('9900033333', MINE);
    await tap(MINE, 'CONSENT_SAME');
    expect((await consent('u-mina')).status).toBe('accepted');
    expect((await consent('u-ravi')).status).toBe('sent');
  });

  // The registration request supplies the user id, so a second registration can carry someone else's
  it('keeps two registrations that share a user id apart', async () => {
    seedRegistrations(reader('ravi', MINE), reader('ravi', '9900044444'));
    await ask({ ...RAVI, mobile: '9900044444' });
    await tap('9900044444', 'CONSENT_SAME');
    expect(verified(2)).toBe('Yes');
    expect(verified(1)).toBeUndefined();
    expect(await ask()).toBe('sent');
    expect(await listConsents()).toHaveLength(2);
  });

  it('keeps a STOP that arrives while the message is being sent', async () => {
    const slow: Messenger = { ...chat.m, sendConsentTemplate: async () => void (await say(MINE, 'STOP')) };
    await ask(RAVI, slow);
    expect((await consent()).status).toBe('stopped');
    expect(verified()).toBe('Yes');
  });

  it('never messages a number that sent STOP, even for another user', async () => {
    await ask();
    await say(MINE, 'STOP');
    await ask({ userId: 'u-mina', name: 'Mina', mobile: '9900033333' });
    await tap('9900033333', 'CONSENT_OTHER');
    await say('9900033333', MINE);
    expect(templatesTo()).toEqual([MINE, '9900033333']);
  });

  it('honours STOP from a number that is no longer the one being talked to', async () => {
    await ask();
    await tap(MINE, 'CONSENT_OTHER');
    await say(MINE, OTHER);
    await tap(MINE, 'CONSENT_OTHER');
    await say(MINE, '9900022223');
    await say(OTHER, 'STOP');
    await tap(MINE, 'CONSENT_OTHER');
    await say(MINE, OTHER);
    expect(templatesTo()).toEqual([MINE, OTHER, '9900022223']);
  });

  it('records a STOP from an unknown number, and does not message it later', async () => {
    await say(MINE, 'stop');
    expect(await ask()).toBe('skipped');
    // Only the confirmation of the STOP itself: no consent template follows
    expect(chat.sent).toEqual([['text', MINE, REPLIES.stopped]]);
    expect(verified()).toBe('Yes');
  });

  it.each([
    ['Win a prize: http://evil.example/x now', 'Win a prize http evil. example x now'],
    ['Call\n\n9999999999', 'Call'],
    ['K.Patel', 'K. Patel'],
    ["Mary-Ann D'Souza", "Mary-Ann D'Souza"],
    ['રવિ પટેલ', 'રવિ પટેલ'],
    ['12345', 'there'],
    ['A'.repeat(60), 'A'.repeat(40)],
  ])('cleans the name %j before it goes into the message', async (name, expected) => {
    await ask({ ...RAVI, name });
    expect(chat.sent[0][2]).toBe(expected);
    expect((await consent()).consentText).toBe(consentText(expected, MINE));
  });

  it('sends once when the same user logs in several times at the same moment', async () => {
    await Promise.all([ask(), ask(), ask(), ask(), ask()]);
    expect(templatesTo()).toEqual([MINE]);
  });

  it('still honours STOP and keeps records when a tab was left without its header', async () => {
    fakeSheet.seed('whatsapp_optout', []);
    fakeSheet.seed('whatsapp_consent', []);
    await say(MINE, 'STOP');
    expect(await ask()).toBe('skipped');
    await ask({ userId: 'u-mina', name: 'Mina', mobile: '9900033333' });
    expect(await listConsents()).toHaveLength(1);
  });

  it('carries on when another request has just created the tab', async () => {
    fakeSheet.seed('whatsapp_optout', []);
    const get = fakeSheet.client.spreadsheets.values.get;
    let first = true;
    vi.spyOn(fakeSheet.client.spreadsheets.values, 'get').mockImplementation(args => {
      if (!first || !args.range.startsWith('whatsapp_optout')) return get(args);
      first = false;
      return Promise.reject(new Error(`Unable to parse range: ${args.range}`));
    });
    vi.spyOn(fakeSheet.client.spreadsheets, 'batchUpdate').mockRejectedValueOnce(new Error('A sheet with that name already exists'));
    await say(MINE, 'STOP');
    expect(await ask()).toBe('skipped');
  });

  it('marks the user stopped even if the stop list cannot be written', async () => {
    await ask();
    const get = fakeSheet.client.spreadsheets.values.get;
    vi.spyOn(fakeSheet.client.spreadsheets.values, 'get').mockImplementation(args =>
      args.range.startsWith('whatsapp_optout') ? Promise.reject(new Error('quota')) : get(args));
    await say(MINE, 'STOP');
    expect((await consent()).status).toBe('stopped');
    expect(verified()).toBe('Yes');
  });

  it('does not take a reply for a user whose message to that number never arrived', async () => {
    await ask();
    await ask({ userId: 'u-mina', name: 'Mina', mobile: '9900033333' });
    await tap('9900033333', 'CONSENT_OTHER');
    tick();
    await handleInbound(fakeMessenger(true).m, { from: '9900033333', text: MINE, button: '' });
    await tap(MINE, 'CONSENT_SAME');
    expect((await consent('u-ravi')).status).toBe('accepted');
    expect((await consent('u-mina')).status).not.toBe('accepted');
  });

  // Login waits for these calls, and the Sheets API has a per-minute limit
  it('keeps the Sheet reads at login and registration low', async () => {
    const get = vi.spyOn(fakeSheet.client.spreadsheets.values, 'get');
    const reads = async () => {
      get.mockClear();
      await ask();
      return get.mock.calls.length;
    };
    await saveConsent(row({ userId: 'someone-else', registeredMobile: '9900099999', consentMobile: '9900099999' }));
    await say('9111111111', 'STOP');
    expect(await reads()).toBeLessThanOrEqual(5); // first send
    for (let i = 0; i < 3; i++) await ask();
    expect(await reads()).toBeLessThanOrEqual(2); // repeats used up
    await setVerified('u-ravi', MINE, 'Yes');
    expect(await reads()).toBe(1); // verified
  });

  it('ignores an unknown number and ordinary chat', async () => {
    await ask();
    await say('9111111111', 'hello');
    await say(MINE, 'hello');
    expect(chat.sent).toHaveLength(1);
  });
});

describe('MSG91 settings', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('are off until every variable is set', () => {
    const vars = ['MSG91_AUTH_KEY', 'MSG91_WHATSAPP_NUMBER', 'MSG91_CONSENT_TEMPLATE', 'MSG91_TEMPLATE_NAMESPACE', 'MSG91_WEBHOOK_SECRET'];
    for (const v of vars) vi.stubEnv(v, 'x');
    expect(msg91Config()).toEqual({ authKey: 'x', number: 'x', template: 'x', namespace: 'x', webhookSecret: 'x' });
    for (const v of vars) {
      vi.stubEnv(v, '');
      expect(msg91Config()).toBeNull();
      vi.stubEnv(v, 'x');
    }
  });
});

const CONFIG = { authKey: 'key', number: '919000000000', template: 'program_consent_v1', namespace: 'ns', webhookSecret: 's' };

describe('MSG91 requests', () => {
  const calls: { url: URL; init: RequestInit }[] = [];
  const reply = (body: string, status = 200) =>
    vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
      calls.push({ url: new URL(url), init });
      return new Response(body, { status });
    });
  const sent = () => JSON.parse(String(calls[0].init.body));

  beforeEach(() => {
    calls.length = 0;
    reply('{"status":"success","hasError":false}');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends the template with the name and number', async () => {
    await msg91Messenger(CONFIG).sendConsentTemplate('9900011111', 'Ravi');
    expect(calls[0].url.href).toBe('https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.headers).toMatchObject({ authkey: 'key', 'content-type': 'application/json' });
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    expect(sent()).toEqual({
      integrated_number: '919000000000',
      content_type: 'template',
      payload: {
        messaging_product: 'whatsapp',
        type: 'template',
        template: {
          name: 'program_consent_v1',
          language: { code: 'en', policy: 'deterministic' },
          namespace: 'ns',
          to_and_components: [{ to: ['919900011111'], components: { body_1: { type: 'text', value: 'Ravi' }, body_2: { type: 'text', value: '9900011111' } } }],
        },
      },
    });
  });

  it('sends text in the address, encoded', async () => {
    await msg91Messenger(CONFIG).sendText('9900011111', 'धन्यवाद & more');
    expect(calls[0].url.origin + calls[0].url.pathname).toBe('https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/');
    expect(Object.fromEntries(calls[0].url.searchParams)).toEqual({
      integrated_number: '919000000000', recipient_number: '919900011111', content_type: 'text', text: 'धन्यवाद & more',
    });
    expect(calls[0].init.body).toBeUndefined();
  });

  it('sends reply buttons with their ids', async () => {
    await msg91Messenger(CONFIG).sendButtons('9900011111', 'Pick', [{ id: 'LANG_EN', label: 'English' }]);
    // MSG91 answers HTTP 308 to the address without its trailing slash, and the message is never sent
    expect(calls[0].url.href).toBe('https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/');
    expect(sent()).toEqual({
      recipient_number: '919900011111',
      integrated_number: '919000000000',
      content_type: 'interactive',
      interactive: { type: 'button', body: { text: 'Pick' }, action: { buttons: [{ type: 'reply', reply: { id: 'LANG_EN', title: 'English' } }] } },
    });
  });

  it.each([
    ['an error status', '{}', 401],
    ['hasError', '{"hasError":true}', 200],
    ['status fail', '{"status":"fail"}', 200],
  ])('throws on %s', async (_, body, status) => {
    reply(body, status);
    await expect(msg91Messenger(CONFIG).sendText('9900011111', 'x')).rejects.toThrow('MSG91');
  });
});

describe('an MSG91 webhook call', () => {
  const OURS = '919000000000';
  const inbound = (over: Record<string, unknown>) => parseInbound({ customerNumber: '919900011111', integratedNumber: OURS, ...over }, OURS);

  it('reads a template button tap', () => {
    expect(inbound({ text: '', button: '{"payload":"CONSENT_SAME","text":"Confirm this number"}' }))
      .toEqual({ from: '9900011111', text: '', button: 'CONSENT_SAME' });
  });

  it('falls back to the label when the payload is not one of ours', () => {
    expect(inbound({ button: '{"payload":"abc123","text":"Other number"}' })?.button).toBe('Other number');
  });

  it('reads a language button tap', () => {
    expect(inbound({ interactive: '{"type":"button_reply","button_reply":{"id":"LANG_HI","title":"हिन्दी"}}' })?.button).toBe('LANG_HI');
  });

  it('reads typed text', () => {
    expect(inbound({ text: '9900022222' })).toEqual({ from: '9900011111', text: '9900022222', button: '' });
  });

  it('recognises our number however it is written', () => {
    for (const integratedNumber of ['+91 90000 00000', '9000000000']) {
      expect(inbound({ integratedNumber, text: 'hi' })?.from).toBe('9900011111');
    }
  });

  it('ignores other numbers, delivery reports and junk', () => {
    expect(inbound({ integratedNumber: '910000000000', text: 'hi' })).toBeNull();
    expect(inbound({ direction: '1', text: 'hi' })).toBeNull();
    expect(inbound({ button: '{bad' })).toBeNull();
    expect(parseInbound(null, OURS)).toBeNull();
    expect(parseInbound({ text: 'hi' }, OURS)).toBeNull();
  });
});

describe('the app and WhatsApp', () => {
  const OURS = '919000000000';
  let posts: string[];
  let status: number;

  beforeEach(() => {
    const env = { MSG91_AUTH_KEY: 'key', MSG91_WHATSAPP_NUMBER: OURS, MSG91_CONSENT_TEMPLATE: 't', MSG91_TEMPLATE_NAMESPACE: 'ns', MSG91_WEBHOOK_SECRET: 'hook-secret' };
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    posts = [];
    status = 200;
    vi.stubGlobal('fetch', async (url: string) => {
      posts.push(String(url));
      return new Response('{}', { status });
    });
    seedRegistrations(ASHA);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const form = { userId: 'u-new', name: 'Ravi', mobile: '9900011111', userType: 'Normal Person' };
  const doRegister = () => register(request('/api/register', { body: form }));
  const login = () => checkUser(request('/api/check-user', { body: { mobile: '9812345678' } }));
  const hook = (body: unknown, secret = 'hook-secret') =>
    webhook(request('/api/whatsapp/webhook', { body, headers: { 'x-webhook-secret': secret } }));
  const confirm = { customerNumber: '919812345678', integratedNumber: OURS, button: '{"payload":"x","text":"Confirm this number"}' };

  it('sends the consent message on registration', async () => {
    expect((await doRegister()).status).toBe(200);
    expect(posts).toHaveLength(1);
    expect(await listConsents()).toMatchObject([{ userId: 'u-new', status: 'sent' }]);
  });

  it('sends it at login while the user is not verified, and not after', async () => {
    expect((await login()).status).toBe(200);
    expect(posts).toHaveLength(1);
    expect((await hook(confirm)).status).toBe(200);
    expect((await listConsents())[0].status).toBe('accepted');
    expect(fakeSheet.rows('registrations')[1][17]).toBe('Yes');
    posts.length = 0;
    await login();
    expect(posts).toEqual([]);
  });

  it('refuses a webhook call with the wrong secret', async () => {
    await login();
    for (const secret of ['nope', '']) expect((await hook(confirm, secret)).status).toBe(401);
    expect((await listConsents())[0].status).toBe('sent');
  });

  it('logs how a reply was read, without the phone number or the typed text', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await login();
    await hook(confirm);
    const line = log.mock.calls.map(c => c.join(' ')).find(l => l.startsWith('[whatsapp] inbound'));
    expect(line).toContain('"button":"Confirm this number"');
    expect(line).toContain('"consentHandled":true');
    expect(line).not.toContain('9812345678');
    log.mockRestore();
  });

  const textsSent = () => posts.map(u => new URL(u).searchParams.get('text')).filter(Boolean);
  const tokenError = () => new Error('invalid_grant: Invalid grant: account not found');
  const failSheetReads = (error: () => Error) => {
    const spy = vi.spyOn(fakeSheet.client.spreadsheets.values, 'get').mockImplementation(() => Promise.reject(error()));
    return { calls: () => spy.mock.calls.length };
  };

  it('tries a reply again when Google refuses a sign-in token once', async () => {
    await login();
    posts.length = 0;
    const get = fakeSheet.client.spreadsheets.values.get;
    let failed = 0;
    vi.spyOn(fakeSheet.client.spreadsheets.values, 'get').mockImplementation(args =>
      failed++ === 0 ? Promise.reject(tokenError()) : get(args));
    expect((await hook(confirm)).status).toBe(200);
    expect((await listConsents())[0].status).toBe('accepted');
    // One language question, not two
    expect(posts).toHaveLength(1);
    expect(textsSent()).toEqual([]);
  });

  it('apologises when a reply still cannot be handled, after one more try for a token error', async () => {
    await login();
    posts.length = 0;
    const reads = failSheetReads(tokenError);
    expect((await hook(confirm)).status).toBe(200);
    expect(reads.calls()).toBe(2);
    expect(textsSent()).toEqual([REPLIES.tryAgain]);
  });

  it('does not try another kind of failure again', async () => {
    await login();
    posts.length = 0;
    const reads = failSheetReads(() => new Error('quota'));
    expect((await hook(confirm)).status).toBe(200);
    expect(reads.calls()).toBe(1);
    expect(textsSent()).toEqual([REPLIES.tryAgain]);
  });

  it.each([
    ['STOP', REPLIES.stopFailed],
    ['start', REPLIES.startFailed],
    ['Resume', REPLIES.startFailed],
  ])('says so when a %s could not be recorded, so the reader sends it again', async (word, expected) => {
    await login();
    posts.length = 0;
    fakeSheet.down = true;
    expect((await hook({ ...confirm, button: '', text: word })).status).toBe(200);
    expect(textsSent()).toEqual([expected]);
  });

  it('still answers 200 when the apology cannot be sent either', async () => {
    await login();
    fakeSheet.down = true;
    status = 500;
    expect((await hook(confirm)).status).toBe(200);
  });

  it('answers 200 even when the reply cannot be handled', async () => {
    fakeSheet.down = true;
    expect((await hook(confirm)).status).toBe(200);
  });

  it('is off without the MSG91 settings', async () => {
    vi.stubEnv('MSG91_AUTH_KEY', '');
    await doRegister();
    await login();
    expect(posts).toEqual([]);
    expect(fakeSheet.rows('whatsapp_consent')).toEqual([]);
    expect((await hook(confirm)).status).toBe(503);
  });

  it('lets the user in when the send fails', async () => {
    status = 500;
    expect((await doRegister()).status).toBe(200);
    expect((await (await login()).json()).exists).toBe(true);
  });

  it('lets the user in when the consent tab cannot be read', async () => {
    const get = fakeSheet.client.spreadsheets.values.get;
    vi.spyOn(fakeSheet.client.spreadsheets.values, 'get').mockImplementation(args =>
      args.range.startsWith('whatsapp_consent') ? Promise.reject(new Error('quota')) : get(args));
    expect((await doRegister()).status).toBe(200);
    expect((await (await login()).json()).exists).toBe(true);
    expect(posts).toEqual([]);
  });
});

describe('the registration screen', () => {
  it.each(['gu', 'hi', 'en'] as const)('says the number is used for WhatsApp messages (%s)', lang => {
    expect(REG[lang].privacy).toContain('WhatsApp');
  });
});
