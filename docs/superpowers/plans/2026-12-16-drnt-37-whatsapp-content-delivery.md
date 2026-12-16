# DRNT-37 WhatsApp Content Delivery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Readers pick guide points in WhatsApp and receive one on their user type's schedule; admins can send a point now and see every send.

**Architecture:** Pure rules (due date, next point, list paging) sit apart from I/O. Consents, registrations and the plan are read from the Sheet; every send is recorded in a new Supabase table, whose unique index stops a second scheduled send. The existing webhook gains a chat step after the consent steps, and a protected endpoint runs the daily send.

**Tech Stack:** Next.js 14 App Router, TypeScript, Google Sheets, Supabase, MSG91, Vitest.

**Spec:** [../specs/2026-12-16-drnt-37-whatsapp-content-delivery-design.md](../specs/2026-12-16-drnt-37-whatsapp-content-delivery-design.md)

## Global Constraints

- Only a number with an `accepted` consent that is not opted out gets content.
- A scheduled message is never sent twice, a point is sent by Send now to a reader at most once a day, and a failed send is never retried.
- If the Sheet or Supabase cannot be read, send nothing. Never treat an unreadable history as empty.
- Content delivery is off unless MSG91, Supabase, `MSG91_CONTENT_TEMPLATE` and `CRON_SECRET` are all set. Consent keeps working as now.
- Template `program_update_v1`, languages `en`, `hi`, `gu`. Body `{{1}}` = point heading. URL button base `https://oncocare.co.in/guide/`.
- Dates are India dates (`YYYY-MM-DD`, IST). Weekly 7 days, fortnightly 14, monthly one calendar month.
- Lists: at most 10 rows (9 plus "More"), row title 24 characters, description 72, list button 20 (Meta's limits).
- Stay portable off Vercel: the schedule only calls an ordinary HTTP endpoint.
- Tests never touch real data. New `lib/` and `app/api/` files go in `tests/coverage-map.test.ts`.
- `npm run check` passes before the work is called done.

## Review Focus

1. STOP arrives while a daily run is sending: that reader gets nothing later in the run (Task 5).
2. A reader has more than 1,000 send records: all are read, none silently dropped (Task 2).
3. Re-registration gave the reader a new `user_id`, or their type is `Other: …`: they still get the right plan (Task 3).
4. A tap on an old list, for a point since hidden or removed from the plan: the chapter list again (Task 4).
5. A heading that is very long or has line breaks: lists and templates are still accepted (Tasks 4 and 5).

## Files

| File | Responsibility |
|---|---|
| `lib/whatsapp/schedule.ts` | Pure rules: due date, next point, list pages |
| `lib/whatsapp/sends.ts` | The `whatsapp_sends` table |
| `lib/whatsapp/readers.ts` | Who may receive, their type and language |
| `lib/whatsapp/library.ts` | Each type's plan with headings and links |
| `lib/whatsapp/chat.ts` | Chapter and point selection |
| `lib/whatsapp/sendDue.ts` | The daily run |
| `app/api/whatsapp/send-due/route.ts` | Protected endpoint |
| `lib/whatsapp/broadcast.ts`, `app/api/admin/whatsapp/broadcast/route.ts` | Send now |
| `lib/whatsapp/sendList.ts`, `app/api/admin/whatsapp/sends/route.ts` | The record of sends for Admin |
| `components/admin/BroadcastView.tsx`, `SendsView.tsx` | The two new views |
| `supabase/migrations/0004_whatsapp_sends.sql` | Table and index |
| `tests/whatsapp-content.test.ts`, `tests/helpers/fakeSupabase.ts` | Tests |

---

### Task 0: Start the work

- [ ] `git switch -c feat/drnt-37-whatsapp-content`, then commit the spec and this plan (`docs: design and plan WhatsApp content delivery`).
- [ ] Comment on DRNT-37 with the task list and the spec's decisions; move it Open → Triaged (transition 2) → Work in progress (transition 3).

---

### Task 1: Rules

**Files:** Create `lib/whatsapp/schedule.ts`; test `tests/whatsapp-content.test.ts`; modify `tests/coverage-map.test.ts`.

**Interfaces — Produces:**
```ts
export interface SentPoint { pointId: string; at: string } // ISO time
export function istDate(now: Date): string;
export function isDue(lastDate: string | null, frequency: Frequency, today: string): boolean;
export function nextPoint(planIds: string[], history: SentPoint[], skip?: string): string | null;
export const PAGE = 9;
export function listPage<T>(items: T[], page: number): { rows: T[]; more: boolean }; // 10 or fewer: all, no "More"
```

- [ ] **Step 1: Failing tests**
```ts
expect(istDate(new Date('2026-12-16T18:31:00Z'))).toBe('2026-12-17');
expect(isDue(null, 'weekly', '2026-12-16')).toBe(true);
expect(isDue('2026-12-10', 'weekly', '2026-12-16')).toBe(false);
expect(isDue('2026-12-09', 'weekly', '2026-12-16')).toBe(true);
expect(isDue('2026-12-03', 'fortnightly', '2026-12-16')).toBe(false);
expect(isDue('2026-01-31', 'monthly', '2026-02-27')).toBe(false);
expect(isDue('2026-01-31', 'monthly', '2026-02-28')).toBe(true);

const sent = (pointId: string, day: number) => ({ pointId, at: `2026-12-0${day}T00:00:00.000Z` });
expect(nextPoint(['a', 'b', 'c'], [sent('a', 1)])).toBe('b');
expect(nextPoint(['a', 'b', 'c'], [sent('a', 1)], 'b')).toBe('c');
// all sent: the one sent longest ago
expect(nextPoint(['a', 'b'], [sent('b', 1), sent('a', 2)])).toBe('b');
expect(nextPoint(['a', 'b'], [sent('a', 1), sent('b', 2), sent('a', 3)])).toBe('b');
expect(nextPoint(['a'], [sent('a', 1)], 'a')).toBeNull();
expect(nextPoint([], [])).toBeNull();

expect(listPage(range(10), 0)).toEqual({ rows: range(10), more: false });
expect(listPage(range(14), 0)).toEqual({ rows: range(9), more: true });
expect(listPage(range(14), 1)).toEqual({ rows: [9, 10, 11, 12, 13], more: false });
```
- [ ] **Step 2:** `npx vitest run tests/whatsapp-content.test.ts` fails: module not found.
- [ ] **Step 3:** Implement. `nextPoint` is the one product rule here: offer Deven the chance to write its body.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat: add WhatsApp schedule rules`.

---

### Task 2: Send records

**Files:** Create `supabase/migrations/0004_whatsapp_sends.sql`, `lib/whatsapp/sends.ts`, `tests/helpers/fakeSupabase.ts`.

**Interfaces — Consumes:** `SentPoint`, `getSupabase()`. **Produces:**
```ts
export type SendKind = 'scheduled' | 'selected' | 'default' | 'broadcast';
export type SendStatus = 'claimed' | 'sent' | 'failed';
export interface SendRecord { mobile: string; userId: string; userType: string; pointId: string; kind: SendKind; sendDate: string }
export function historyFor(mobile: string): Promise<{ sent: SentPoint[]; lastScheduled: string | null }>; // all statuses
export function claimSend(r: SendRecord): Promise<number | null>; // scheduled or broadcast; row id, null if already claimed
export function finishSend(id: number, status: 'sent' | 'failed'): Promise<void>;
export function recordSent(records: SendRecord[]): Promise<void>;
export interface SendRow extends SendRecord { status: SendStatus; createdAt: string }
export function listSends(f: { userType?: string; status?: SendStatus; page: number }): Promise<{ rows: SendRow[]; more: boolean }>; // newest first, 50 a page
```
Every function throws when Supabase is missing or returns an error.

Table `whatsapp_sends`: `id bigserial primary key`, `mobile text`, `user_id text`, `user_type text`, `point_id text`, `kind text check (kind in ('scheduled','selected','default','broadcast'))`, `send_date date`, `status text check (status in ('claimed','sent','failed'))`, `created_at timestamptz default now()`, `updated_at timestamptz default now()`; all `not null`. Indexes on `mobile` and `created_at desc`; `unique (mobile, send_date) where kind = 'scheduled'`; `unique (mobile, point_id, send_date) where kind = 'broadcast'`; row level security on, no policies (as `0001_partner_api.sql`).

The fake supports only the calls `sends.ts` makes (insert, update/eq, select/eq/order/range), returns at most 1,000 rows per select, enforces both unique indexes with error code `23505`, and has a `down` switch. Tests use `vi.mock('@/lib/supabase', …)`; `tests/setup.ts` is unchanged.

- [ ] **Step 1: Failing tests**
  - `claims a date once`: two scheduled `claimSend` calls for one mobile and date give a number, then `null`; the same for two broadcast calls of one point, while another point is claimed.
  - `lists newest first`: 60 records give 50 and `more`, then 10; the type and status filters apply.
  - `reads past 1000 rows`: seed 1,500; `(await historyFor(m)).sent` has length 1500.
  - `keeps a failed send in the history`: claim, `finishSend(id, 'failed')`; `lastScheduled` is that date.
  - `throws when the database cannot be read`: `down`, then `historyFor` rejects.
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Implement. Page `historyFor` with `.range()` until a short page.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat: record WhatsApp sends in Supabase`.

---

### Task 3: Readers and their library

**Files:** Create `lib/whatsapp/readers.ts`, `lib/whatsapp/library.ts`; modify `lib/whatsapp/plan.ts`.

**Interfaces — Consumes:** `listConsents`, `listOptOuts`, `readRegistrations`, `loadPlanScreen`, `getAdminContent`, `SITE_URL`.

**Produces:**
```ts
export interface Reader { mobile: string; userId: string; userType: UserType; lang: Lang }
export function listReaders(): Promise<Reader[]>; // accepted, not opted out, one per consentMobile (newest updatedAt)

export interface Item { pointId: string; chapterId: string; chapterTitle: string; heading: string; path: string; url: string }
export interface Library { itemsFor(userType: UserType, lang: Lang): Item[]; frequencyFor(userType: UserType): Frequency }
export function loadLibrary(): Promise<Library>; // items in plan order
```
`path` is `<chapterId>/<pointId>?lang=<lang>` with both ids URL-encoded; `url` is `SITE_URL + '/guide/' + path`. Headings and titles have runs of whitespace collapsed and fall back across languages. In `plan.ts`, add `loadPlanWithContent(): Promise<PlanScreen & { content: AdminContent }>` and make `loadPlanScreen` use it, so content is read once.

User type: the registration row matching `userId` and `registeredMobile`, else the last row with that mobile; a value starting with `Other` or not in `USER_TYPES` is `Other`. Language: the consent's, else `en`.

- [ ] **Step 1: Failing tests** (fake Sheet; seed `chapters`, `points`, `whatsapp_plan`, consents)
  - only the accepted, not opted-out number is listed; `sent`, `stopped` and stopped-list numbers are not
  - two accepted records for one number give one reader, the newer
  - `Other: Volunteer` gives `Other`; a changed `user_id` still finds the type by mobile
  - `itemsFor` follows plan order, leaves out a hidden point, returns the Hindi heading for `hi`, and a heading `"A\nB"` comes back as `"A B"`
  - `loadLibrary` rejects when the Sheet is down
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests pass, including `tests/whatsapp-admin.test.ts`.
- [ ] **Step 5:** Commit `feat: list WhatsApp readers and their points`.

---

### Task 4: Chat selection

**Files:** Create `lib/whatsapp/chat.ts`; modify `lib/whatsapp/text.ts`, `messenger.ts`, `msg91.ts`, `consent.ts`, `app/api/whatsapp/webhook/route.ts`.

**Interfaces — Produces:**
```ts
export interface ListRow { id: string; title: string; description: string }
// on Messenger
sendList(to: string, body: string, button: string, rows: ListRow[]): Promise<void>;
// consent.ts: true when the consent conversation (or STOP) dealt with the message
export function handleInbound(m: Messenger, msg: Inbound): Promise<boolean>;
// chat.ts
export function handleContent(m: Messenger, msg: Inbound): Promise<void>;
```
`handleInbound` returns `false` only for an unknown number and for the final "ordinary chat" case. The webhook calls `handleContent` when it returns `false` and content is on (`contentConfig()` in `messenger.ts`: `msg91Config()` plus `template` and `cronSecret`, and `getSupabase()` not null).

Row ids: `CH:<chapterId>`, `PT:<pointId>`, `MORE:CH:<page>`, `MORE:PT:<page>:<chapterId>`. `parseInbound` passes ids with these prefixes through as `button`.

`sendList` posts to `SESSION_URL` with `{recipient_number, integrated_number, content_type: 'interactive', interactive: {type: 'list', body: {text}, action: {button, sections: [{title, rows}]}}}`.

Copy, added to `text.ts` as `CONTENT: Record<Lang, …>`:

| Key | en | hi | gu |
|---|---|---|---|
| `chooseChapter` | Choose a chapter. | एक अध्याय चुनें। | એક પ્રકરણ પસંદ કરો. |
| `choosePoint` | Choose a topic. | एक विषय चुनें। | એક વિષય પસંદ કરો. |
| `listButton` | View list | सूची देखें | યાદી જુઓ |
| `more` | More | और | વધુ |
| `also` | Also for you: | आपके लिए एक और: | તમારા માટે વધુ એક: |
| `nothing` | There is nothing to share yet. | अभी भेजने के लिए कुछ नहीं है। | હમણાં મોકલવા માટે કંઈ નથી. |

`MENU_LABELS = ['Choose a topic', 'विषय चुनें', 'વિષય પસંદ કરો']`, the template's quick replies.

- [ ] **Step 1: Failing tests**
  - an accepted reader writing `hello`, or tapping each `MENU_LABELS` entry, gets one list of only the plan's chapters
  - `CH:c1` lists that chapter's planned points; 14 chapters give 9 rows plus `MORE:CH:1`, which gives the other 5
  - `PT:p1` sends one text with p1's heading and URL, then `Also for you:` with p2; records `selected` p1 and `default` p2
  - a plan holding only p1 sends no `Also for you`
  - `PT:` or `CH:` for something not in the plan sends the chapter list
  - an empty plan sends `nothing`
  - a stopped, unaccepted or unknown number gets nothing; `STOP` from an accepted reader sends no list
  - a failed send records nothing
  - row titles are at most 24 characters and descriptions 72, for a 200-character heading
  - adapter: `sendList` body matches the shape above; `parseInbound` keeps `PT:p1` from a `list_reply`
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Implement. Title is the heading cut to 24, description the heading cut to 72. Change no existing consent expectation except `handleInbound`'s return value.
- [ ] **Step 4:** `npx vitest run tests/whatsapp-content.test.ts tests/whatsapp.test.ts` passes.
- [ ] **Step 5:** Commit `feat: let readers choose points in WhatsApp`.

---

### Task 5: Scheduled send

**Files:** Create `lib/whatsapp/sendDue.ts`, `app/api/whatsapp/send-due/route.ts`; modify `msg91.ts`, `messenger.ts`, `vercel.json` (create), `.env.example`, `README.md`, `components/admin/WhatsAppPanel.tsx`.

**Interfaces — Produces:**
```ts
// on Messenger
sendUpdate(to: string, lang: Lang, heading: string, path: string): Promise<void>;
export function sendDue(m: Messenger, opts?: { now?: Date; deadline?: number }): Promise<{ sent: number; failed: number; remaining: number }>;
```
`sendUpdate` posts to `TEMPLATE_URL` like the consent template, with name `config.template`, `language.code` = `lang`, components `body_1: {type: 'text', value: heading}` and `button_1: {subtype: 'url', type: 'text', value: path}`. **`button_1` is not in MSG91's public docs: compare it with the sample code of the approved template before switching on.**

Per reader: history → skip unless `isDue` → `nextPoint` → `claimSend` → send → `finishSend`. Opt-outs are re-read when more than 30 seconds old. One reader's send failure does not stop the run; a Sheet or database read failure does.

Route: `GET` and `POST`, `maxDuration = 300`, deadline 240 s. 503 when content is off; 401 unless `Authorization: Bearer <CRON_SECRET>` (timing-safe); 200 with the counts; 500 when the run throws.

Schedule: `30 4 * * *` (UTC, 10:00 IST) on `/api/whatsapp/send-due`. Load the `vercel:vercel-schedules` skill to write the config and confirm which header it sends.

- [ ] **Step 1: Failing tests**
  - a due reader gets the plan's first point; a second run the same day sends nothing
  - seven days later a weekly reader gets the second point
  - two overlapping runs send once
  - a failed send counts as `failed`, is not resent the next day, and the next period sends the following point
  - STOP recorded after the first reader's send, with the clock moved past 30 s, skips the second reader
  - database down: rejects and sends nothing
  - deadline already passed: `sent: 0`, `remaining` = number of readers
  - route: 401 wrong secret, 503 without `CRON_SECRET`, 200 with counts
  - adapter: `sendUpdate` body has `language.code` `gu`, `body_1` and `button_1` as above
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Implement, then document `MSG91_CONTENT_TEMPLATE`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`, the migration and the endpoint in `.env.example` and `README.md`. Remove the statements that nothing is sent:
  in `WhatsAppPanel.tsx` the line becomes `Points are sent on each user type's schedule.`, and the README's
  `Nothing is sent from it yet.` is dropped.
- [ ] **Step 4:** `npm run check` passes.
- [ ] **Step 5:** Commit `feat: send WhatsApp content on schedule`.

---

### Task 6: Send now

**Files:** Create `lib/whatsapp/broadcast.ts`, `app/api/admin/whatsapp/broadcast/route.ts`, `components/admin/BroadcastView.tsx`; modify `components/admin/WhatsAppPanel.tsx`.

**Interfaces — Consumes:** `listReaders`, `loadLibrary`, `claimSend`, `finishSend`, `sendUpdate`. **Produces:**
```ts
export class BroadcastError extends Error { status: number }
export function broadcast(m: Messenger, userType: string, pointId: string, opts?: { now?: Date; deadline?: number }): Promise<{ sent: number; failed: number; skipped: number; remaining: number }>;
```
Route (admin session, as the other `admin/whatsapp` routes): `GET` returns `{ on: boolean; types: { userType: string; readers: number; points: { id: string; heading: string }[] }[] }`; `POST {userType, pointId}` returns the counts. 400 for an unknown type or a point not in that type's plan, 503 when content is off. `maxDuration = 300`, deadline 240 s.

View: third entry in `VIEWS`, label `Send now`. Choose type, then point; a confirm dialog reading `Send "<heading>" to <n> <userType> readers now?`; the button is disabled while sending and when `n` is 0. Show the counts, and when `remaining > 0`, `Send the same point again to reach the other <remaining>.`

- [ ] **Step 1: Failing tests**
  - only accepted, not-stopped readers of the type receive it, each in their language
  - a second call the same day sends nothing and counts them `skipped`
  - a failed send is counted and not retried by a second call
  - `lastScheduled` is unchanged, and the next scheduled run does not pick the broadcast point while others are unsent
  - a STOP during the run is honoured as in Task 5
  - database down: rejects and sends nothing
  - route: 401 signed out, 400 for a point outside the plan, 503 when off
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Implement. Move the per-reader send loop out of `sendDue.ts` into a helper both use.
- [ ] **Step 4:** Tests pass; check the view in the browser at 390px and desktop widths.
- [ ] **Step 5:** Commit `feat: send a WhatsApp point to a user type now`.

---

### Task 7: Sends view

**Files:** Create `lib/whatsapp/sendList.ts`, `app/api/admin/whatsapp/sends/route.ts`, `components/admin/SendsView.tsx`; modify `components/admin/WhatsAppPanel.tsx`.

**Interfaces — Consumes:** `listSends`, `listConsents`, `loadLibrary`, `maskMobile`. **Produces:**
```ts
export interface SendListRow { at: string; name: string; maskedMobile: string; userType: string; point: string; kind: SendKind; status: 'sent' | 'failed' | 'unknown' }
export function loadSendList(f: { userType?: string; status?: SendStatus; page: number }): Promise<{ rows: SendListRow[]; more: boolean }>;
```
`claimed` shows as `unknown`. `point` is the English heading, or the id if the point has gone. Name comes from the consent for that mobile; the full mobile never leaves the server.

View: fourth entry, label `Sends`, following `ConsentsView.tsx` for layout, filters, loading and retry. Kind labels: `Scheduled`, `Chosen in chat`, `Default item`, `Send now`.

- [ ] **Step 1: Failing tests:** rows carry name, masked mobile and heading; `claimed` is `unknown`; a removed point shows its id; 401 signed out; database down gives an error, not an empty list.
- [ ] **Step 2:** Run; they fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run check` passes; check the view in the browser at 390px and desktop widths.
- [ ] **Step 5:** Commit `feat: show WhatsApp sends in admin`.

---

### Task 8: Hand over

- [ ] Push and open a PR, when Deven says to. List in it the spec's "Before switching on" steps.
- [ ] Comment on DRNT-37 with what changed, the PR link and what to check; move to Pending for verification.

## Needs Deven (not code)

Run migration 0004 in Supabase; set the production variables; send the approved template's sample code; finish DRNT-35's real-phone test and add its consent rate limit before enabling WhatsApp.
