# DRNT-35 WhatsApp Consent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ask each registered user on WhatsApp to confirm a mobile number and language, and record their consent in the Google Sheet.

**Architecture:** A `Messenger` interface hides MSG91. A consent service holds the conversation rules and stores one row per user in a new `whatsapp_consent` tab, and marks `Verified` on the user's row in `registrations`. Login, registration and an inbound webhook are thin callers of that service.

**Tech Stack:** Next.js 14 app router, TypeScript, Google Sheets API, MSG91 WhatsApp API, Vitest.

**Spec:** Jira DRNT-35 (https://devengoratela.atlassian.net/browse/DRNT-35), description dated 2026-12-16.

## Global Constraints

- The consent message is sent in English. After confirmation, the language defaults to `en`.
- Template name: `program_consent_v1`. Quick replies: `Confirm this number` (payload `CONSENT_SAME`), `Other number` (payload `CONSENT_OTHER`). Footer: `Reply STOP to stop these messages.`
- Consent record holds: the exact text sent, the consented number, the date and time of acceptance (ISO 8601).
- No reminders and no scheduled job.
- `registrations` column R, header `verified`: `Yes` once consent is accepted or rejected (`STOP`), otherwise `No` or blank.
- At each login (mobile number entered) or registration, a user who is not `Yes` is sent the consent message, with at most 3 repeats after the first send.
- At most 3 "Other" numbers per user.
- Invalid typed number: ask once more, then stop asking.
- `STOP` turns messages off.
- An "Other" number never changes the registered mobile.
- Website access never depends on WhatsApp, and a WhatsApp or consent-tab failure never fails a login or registration.
- With any MSG91 variable unset, nothing is sent and nothing is written.
- No new npm dependencies. No real network or Sheet in tests.
- Run `npm run check` before calling work done. New `lib/` and `app/api/` files go in `tests/coverage-map.test.ts` in the task that creates them, mapped to `whatsapp.test.ts`.

## Review Focus

1. The webhook delivers the same event twice (MSG91 retries): no second consent time, no duplicate thank-you.
2. Two users share one content number: a reply updates the most recently messaged user only.
3. A user mistypes the "Other" number: they can tap "Other" again from their registered phone and correct it, up to 3 numbers in all.
4. A name such as `=HYPERLINK(...)` is stored as text, never as a formula (`valueInputOption: 'RAW'`).
5. The consent tab is unreadable during login or registration: the user still gets in.

## File Structure

| File | Responsibility |
|---|---|
| `lib/whatsapp/text.ts` | Message wording, button ids, typed-number parser. Pure |
| `lib/whatsapp/messenger.ts` | `Messenger` interface and config from env |
| `lib/whatsapp/store.ts` | The `whatsapp_consent` tab |
| `lib/whatsapp/consent.ts` | Conversation rules |
| `lib/whatsapp/msg91.ts` | MSG91 request bodies and inbound parsing |
| `app/api/whatsapp/webhook/route.ts` | Inbound replies |
| `tests/whatsapp.test.ts` | All tests for the above |

Before Task 1: branch `feat/drnt-35-whatsapp-consent`, post the task list and the decisions below on DRNT-35 as an internal note, move it to "Work in progress".

## Decisions made in this plan (not in the ticket)

- "Login" means entering a mobile number. A device that is already remembered does not trigger the message (chosen by the user).
- A repeat is a login send after one that succeeded. The limit of 3 is per user, not per number; a first send to a new "Other" number is not a repeat.
- The registered phone can still answer after an "Other" number is given.
- The repeat goes to the number last being talked to: the "Other" number if one was given.
- Rejecting means replying `STOP`; the template has no reject button.
- Confirming after `STOP` or after two invalid numbers counts as a fresh opt-in.
- The webhook answers 200 even when processing fails, because MSG91 can pause a webhook that returns errors. The user can tap again.

---

### Task 1: Wording and number parsing

**Files:** Create `lib/whatsapp/text.ts`, `tests/whatsapp.test.ts`. Modify `tests/coverage-map.test.ts`.

**Interfaces — Produces:**
- `parseTypedMobile(input: string): string | null` (10 digits)
- `consentText(name: string, mobile: string): string`
- `BUTTONS = { same: { id: 'CONSENT_SAME', label: 'Confirm this number' }, other: { id: 'CONSENT_OTHER', label: 'Other number' } }`
- `LANGUAGE_BUTTONS`: `LANG_EN`/`English`, `LANG_HI`/`हिन्दी`, `LANG_GU`/`ગુજરાતી`
- `REPLIES = { askNumber, askNumberAgain, askLanguage: string; languageSaved: Record<Lang, string> }`

- [ ] **Step 1: Write the failing tests**

```ts
it.each(['9812345678', '+91 98123 45678', '098123-45678', '919812345678'])('accepts %s', v => {
  expect(parseTypedMobile(v)).toBe('9812345678');
});
it('keeps a number that itself starts with 91', () => {
  expect(parseTypedMobile('9123456789')).toBe('9123456789');
});
it.each(['98123456789', '1234567890', 'call me 9812345678', '98123', ''])('rejects %s', v => {
  expect(parseTypedMobile(v)).toBeNull();
});
it('builds the consent text with name and number', () => {
  const t = consentText('Ravi', '9900011111');
  expect(t).toContain('Thank you, Ravi, for registering your mobile number 9900011111 for the Cancer Education & Support Program by oncocare.co.in.');
  expect(t).toContain('We do not store any of your disease or treatment data.');
  expect(t.endsWith('Reply STOP to stop these messages.')).toBe(true);
});
```

- [ ] **Step 2:** `npx vitest run tests/whatsapp.test.ts` fails: module not found.
- [ ] **Step 3:** Implement. Do not reuse `normalizeMobile` for typed input: it trims an 11-digit typo into someone else's number. `consentText` is the approved template body:

```
Thank you, {name}, for registering your mobile number {mobile} for the Cancer Education & Support Program by oncocare.co.in.

We will send you regular educational content to support you throughout your treatment journey. We do not store any of your disease or treatment data. We only send you content to help improve your knowledge.

Please confirm the mobile number on which you would like to receive this content.

Then select your preferred language. All further messages will be sent in that language.
```

Append the footer as a last line, `Reply STOP to stop these messages.`, so the record matches what the user saw.

Reply wording (Hindi and Gujarati need review by a native reader):

| Key | Text |
|---|---|
| `askNumber` | Please type the 10-digit mobile number on which you would like to receive the content. |
| `askNumberAgain` | That does not look like a mobile number. Please type the 10 digits again. |
| `askLanguage` | Please select your preferred language. |
| `languageSaved.en` | Thank you. We will send your messages in English. |
| `languageSaved.hi` | धन्यवाद। आपके संदेश हिन्दी में भेजे जाएँगे। |
| `languageSaved.gu` | આભાર. તમારા સંદેશા ગુજરાતીમાં મોકલવામાં આવશે. |

- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat: add WhatsApp consent wording and number parser`.

### Task 2: Consent store and Verified column

**Files:** Create `lib/whatsapp/store.ts`. Modify `lib/sheets.ts` (add `whatsappConsent: 'whatsapp_consent!A:N'` to `RANGES`; widen `registrations` to `A:R`), tests.

**Interfaces — Produces:**

```ts
type ConsentStatus = 'send_failed' | 'sent' | 'awaiting_number' | 'accepted' | 'stopped' | 'invalid';
interface ConsentRow {
  userId: string; name: string; registeredMobile: string;
  consentMobile: string;          // the number currently being talked to
  status: ConsentStatus;
  consentText: string; sentAt: string; acceptedAt: string;
  language: string; languageAt: string;
  invalidTries: number; numbersTried: number; repeats: number; updatedAt: string;
}
listConsents(): Promise<ConsentRow[]>   // [] when the tab is missing
saveConsent(row: ConsentRow): Promise<void>   // upsert by userId; creates tab and header
setVerified(userId: string, value: 'Yes' | 'No'): Promise<void>  // column R of every registrations row with that userId; writes the R1 header if empty
```

Headers, in this order: `user_id, name, registered_mobile, consent_mobile, status, consent_text, sent_at, accepted_at, language, language_at, invalid_tries, numbers_tried, repeats, updated_at`.

- [ ] **Step 1: Failing tests:** `creates the tab with headers on first save` (header row equals the list above); `updates the same user in place` (two saves, one data row); `writes names as text` (a `=1+1` name is stored unchanged and every write uses `RAW`; capture it with a spy on `fakeSheet.client.spreadsheets.values.append`); `lists nothing when the tab is missing`; `marks Verified in column R only` (header `verified` added, columns A to Q unchanged).
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Implement, following `lib/settings.ts` (`readRows` returns null on "Unable to parse range"; `addSheet` when missing). `saveConsent` sets `updatedAt`.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat: store WhatsApp consent in its own sheet tab`.

### Task 3: Conversation rules

**Files:** Create `lib/whatsapp/messenger.ts`, `lib/whatsapp/consent.ts`. Modify tests.

**Interfaces**
- Consumes: Tasks 1 and 2.
- Produces:

```ts
interface Messenger {
  sendConsentTemplate(to: string, name: string): Promise<void>;  // `to` also fills {{2}}
  sendText(to: string, text: string): Promise<void>;
  sendButtons(to: string, text: string, buttons: readonly { id: string; label: string }[]): Promise<void>;
}
interface Msg91Config { authKey: string; number: string; template: string; namespace: string; webhookSecret: string }
msg91Config(): Msg91Config | null   // null if any field is empty
interface Inbound { from: string; text: string; button: string }  // from: 10 digits; button: payload or label

requestConsent(m: Messenger, user: { userId: string; name: string; mobile: string }): Promise<'sent' | 'skipped' | 'failed'>
handleInbound(m: Messenger, msg: Inbound): Promise<void>
```

Rules:

| Current row (matched on `consentMobile`, newest `updatedAt`) | Input | Result |
|---|---|---|
| none for user | `requestConsent` | save row, `Verified` `No`, send template to `mobile`, `sent`; on send error `send_failed` |
| `send_failed` | `requestConsent` | send to `consentMobile`, `sent`; `repeats` unchanged |
| `sent`, `awaiting_number`, `invalid`, `repeats` < 3 | `requestConsent` | send again to `consentMobile`, `sent`, `invalidTries` 0, `repeats` + 1 |
| `sent`, `awaiting_number`, `invalid`, `repeats` 3 | `requestConsent` | nothing, `skipped` |
| `accepted`, `stopped` | `requestConsent` | send nothing, set `Verified` `Yes`, `skipped` |
| any | `STOP` (any case, trimmed) | every row with that number becomes `stopped`, `Verified` `Yes` |
| not `accepted` | button same | `accepted`, `acceptedAt` now, `language` `en`, `Verified` `Yes`; send `askLanguage` with `LANGUAGE_BUTTONS` |
| `accepted` | button same | nothing |
| `sent` or `invalid`, `numbersTried` < 3 | button other | `awaiting_number`, send `askNumber` |
| `numbersTried` 3 | button other | nothing |
| `awaiting_number` | valid number | `consentMobile` = it, `numbersTried` + 1, `invalidTries` 0, new `consentText`, send template, `sent` |
| `awaiting_number` | invalid, first time | `invalidTries` 1, send `askNumberAgain` |
| `awaiting_number` | invalid, second | `invalid`, send nothing |
| `accepted` | language button, not already chosen | save `language`, `languageAt`; send `languageSaved[lang]` |
| unknown number or other text | | nothing |

If no row has the sender as `consentMobile`, match on `registeredMobile`. A confirm from the registered phone sets `consentMobile` back to it, with `consentText` rebuilt for that number.

A button matches on its id or its label. `requestConsent` skips a mobile that `parseTypedMobile` rejects.

- [ ] **Step 1: Failing tests**, using a fake `Messenger` that records calls. One test per table row, plus:
  - `records text, number and time on confirm`: `consentText === consentText('Ravi','9900011111')`, `consentMobile === '9900011111'`, `acceptedAt` is the faked time.
  - `ignores a repeated confirm and a repeated language tap` (one message each).
  - `updates only the most recently messaged user when a number is shared`.
  - `allows three other numbers, not a fourth`.
  - `repeats at most three times after the first send`.
  - `lets the registered phone correct a mistyped number`.
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Implement. Save the row before sending, so every message sent has its text on record.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat: add WhatsApp consent conversation rules`.

### Task 4: MSG91 adapter

The three request formats below come from the user's template sample and docs.msg91.com (read 2026-12-16). The API's error body is not documented: treat a non-2xx status, `hasError: true` or `status: 'fail'` as failure, and check that against a real response before go-live.

**Files:** Create `lib/whatsapp/msg91.ts`. Modify tests.

**Interfaces**
- Consumes: `Messenger`, `Msg91Config`, `Inbound`.
- Produces: `msg91Messenger(config: Msg91Config): Messenger`; `parseInbound(payload: unknown, ourNumber: string): Inbound | null`.

All requests send header `authkey`. `n(x)` is `'91' + x`.

**Template** (`sendConsentTemplate(to, name)`): `POST https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/`

```json
{"integrated_number":"<config.number>","content_type":"template","payload":{"messaging_product":"whatsapp","type":"template","template":{"name":"<config.template>","language":{"code":"en","policy":"deterministic"},"namespace":"<config.namespace>","to_and_components":[{"to":["<n(to)>"],"components":{"body_1":{"type":"text","value":"<name>"},"body_2":{"type":"text","value":"<to>"}}}]}}}
```

No button components: the quick replies are fixed in the template, so replies are matched by label.

**Text** (`sendText`): `POST https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message` with query parameters `integrated_number`, `recipient_number=n(to)`, `content_type=text`, `text`, built with `URLSearchParams`. No body.

**Buttons** (`sendButtons`): `POST` to the same URL, JSON body:

```json
{"recipient_number":"<n(to)>","integrated_number":"<config.number>","content_type":"interactive","interactive":{"type":"button","body":{"text":"<text>"},"action":{"buttons":[{"type":"reply","reply":{"id":"<id>","title":"<label>"}}]}}}
```

Inbound fields: `customerNumber` (`"91…"`), `integratedNumber`, `text`, `button` (a JSON **string** holding `payload` and `text`), `interactive` (string; take the reply's `id` or `title`).

`Msg91Config` gains `namespace`, from env `MSG91_TEMPLATE_NAMESPACE`; `msg91Config()` returns null without it.

- [ ] **Step 1: Failing tests** with a stubbed `fetch`: each send method produces the URL and body above; a non-2xx response throws; the request is aborted after 5 seconds. `parseInbound`:

```ts
expect(parseInbound({ customerNumber: '919900011111', integratedNumber: OURS, text: '', button: '{"payload":"CONSENT_SAME","text":"Confirm this number"}' }, OURS))
  .toEqual({ from: '9900011111', text: '', button: 'CONSENT_SAME' });
expect(parseInbound({ customerNumber: '919900011111', integratedNumber: '910000000000', text: 'hi' }, OURS)).toBeNull();
expect(parseInbound(null, OURS)).toBeNull();
expect(parseInbound({ button: '{bad' }, OURS)).toBeNull();
```

- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Implement. If the payload MSG91 returns is not our id, `button` falls back to the label. Add `MSG91_TEMPLATE_NAMESPACE` to `.env.example`.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat: add MSG91 WhatsApp adapter`.

### Task 5: Webhook, login and registration

**Files:** Create `app/api/whatsapp/webhook/route.ts`. Modify `app/api/register/route.ts` (after the Sheet write succeeds) and `app/api/check-user/route.ts` (when a match is found), tests.

**Interfaces — Consumes:** `msg91Config`, `msg91Messenger`, `parseInbound`, `handleInbound`, `requestConsent`.

Webhook: `POST`, header `x-webhook-secret` compared with `timingSafeEqual`. 503 when unconfigured, 401 on a wrong secret, otherwise 200 even if handling throws (log without the phone number).

- [ ] **Step 1: Failing tests:** wrong secret gives 401 and no writes; a confirm payload marks the row `accepted`; a Sheet outage still returns 200; a new registration sends one template; login by a user with blank or `No` in column R sends one; login or re-registration by a `Yes` user sends none; with MSG91 env unset, registering writes no consent tab; registering and login succeed when the send throws; both succeed when only the consent tab fails to read (spy on `values.get` to reject that range).
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Implement. In both routes, when column R (index 17) is not `Yes`, `await requestConsent` inside its own `try/catch`; the register route passes `effectiveUserId`.
- [ ] **Step 4:** Tests pass, including existing `tests/registration.test.ts` and `tests/screening.test.ts` unchanged.
- [ ] **Step 5:** Commit `feat: send consent at login and handle WhatsApp replies`.

### Task 6: Privacy line, README and hand-off

**Files:** Modify `lib/registrationStrings.ts:77,144,211` (`privacy` only; `privacy2` is deferred by the user), `.env.example`, `README.md`, tests.

- [ ] **Step 1: Failing test:** the English `privacy` string mentions `WhatsApp`.
- [ ] **Step 2:** Run; it fails.
- [ ] **Step 3:** Replace the text:

| Lang | `privacy` |
|---|---|
| en | Your mobile number is used to recognise you and to send you educational messages on WhatsApp. No password or OTP needed. |
| hi | आपका मोबाइल नंबर आपकी पहचान और WhatsApp पर शैक्षिक संदेश भेजने के लिए उपयोग होता है। कोई पासवर्ड या OTP नहीं चाहिए। |
| gu | તમારો મોબાઇલ નંબર તમારી ઓળખ માટે અને WhatsApp પર શૈક્ષણિક સંદેશા મોકલવા માટે વપરાય છે. કોઈ પાસવર્ડ કે OTP જરૂરી નથી. |

In `.env.example`, move the comment on the `MSG91_WEBHOOK_SECRET` line to its own line. README: the new tab, the `verified` column, the env variables, the webhook URL with its header.

- [ ] **Step 4:** `npm run check` passes.
- [ ] **Step 5:** Commit `feat: tell readers about WhatsApp messages; document setup`.

## Go-live (needs the user)

1. Template approved.
2. All variables in Vercel, then deploy. Check the webhook secret value in Vercel has no trailing comment.
3. In MSG91, create the inbound webhook to `https://<domain>/api/whatsapp/webhook` with header `x-webhook-secret`.
4. Test with a real phone: confirm, other number, invalid number, language, STOP, and a second login before and after confirming.
5. Comment on DRNT-35 with what to check, then move it to "Pending for verification".
