# DRNT-36 WhatsApp Content Plan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An admin **WhatsApp** tab where points and a frequency are set per user type, and every user's WhatsApp consent is listed.

**Architecture:** Plans are stored one row per user type in a new `whatsapp_plan` Sheet tab. Two admin routes read it and the existing consent tabs. One panel with two views renders them. Nothing is sent.

**Tech Stack:** Next.js 14 App Router, React 18, CSS modules, Google Sheets API, iron-session, Vitest 3.

**Spec:** `docs/superpowers/specs/2026-12-16-drnt-36-whatsapp-content-plan-design.md`

## Global Constraints

- Branch `feat/drnt-36-whatsapp-content-plan`, from `main`. The spec and this plan go in the first commit.
- User types are `USER_TYPES` from `lib/registrationStrings.ts`; no others.
- Frequencies: `weekly` (default), `fortnightly`, `monthly`.
- Sheet tab `whatsapp_plan`, header `user_type, frequency, point_ids, updated_at`; `point_ids` is a JSON array in send order.
- Every Sheet write uses `valueInputOption: 'RAW'`.
- Read guide content with `getAdminContent()` (`lib/guideAdmin.ts`), never `lib/guide.ts`: the latter returns sample content when the Sheet cannot be read.
- Every new `app/api/` and `lib/` file is added to `tests/coverage-map.test.ts` in the task that creates it, mapped to `whatsapp-admin.test.ts`.
- Tests use the fake Sheet only. No new dependencies.
- Screening code is not touched.
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. The Sheet cannot be read: both routes return an error, and save writes nothing. (Tasks 2, 3)
2. A point is hidden while the admin is editing: save succeeds and drops it. (Task 1)
3. A `point_ids` cell damaged by hand: an error naming the user type, never an empty plan. (Task 1)
4. One person registered twice (two user ids, same mobile): one consent row, with the answer given under either id. (Task 3)
5. A status typed by hand that the app does not know: listed as Unknown, no crash. (Task 3)

---

### Task 1: Plan storage

**Files:**
- Create: `lib/whatsapp/planKeys.ts` (shared with the browser, no server imports), `lib/whatsapp/plan.ts`, `tests/whatsapp-admin.test.ts`
- Modify: `tests/coverage-map.test.ts`

**Interfaces:**
- Produces, `planKeys.ts`:
  - `FREQUENCIES = ['weekly','fortnightly','monthly'] as const`; `type Frequency`
  - `interface Plan { frequency: Frequency; pointIds: string[] }`
  - `togglePoint(ids: string[], id: string): string[]` (adds at the end, or removes)
  - `movePoint(ids: string[], id: string, by: -1 | 1): string[]` (no change past either end)
- Produces, `plan.ts`:
  - `class PlanError extends Error { status: number }`
  - `interface PlanScreen { chapters: { id: string; title: string; points: { id: string; heading: string }[] }[]; plans: Record<UserType, Plan> }`
  - `loadPlanScreen(): Promise<PlanScreen>`
  - `savePlan(input: unknown): Promise<Plan>`; input `{ userType, frequency, pointIds }`

- [ ] **Step 1: Write the failing tests**

```ts
import { beforeEach, describe, expect, it } from 'vitest';
import { loadPlanScreen, savePlan } from '@/lib/whatsapp/plan';
import { movePoint, togglePoint } from '@/lib/whatsapp/planKeys';
import { fakeSheet } from './helpers/fakeSheets';
import { seedGuide } from './helpers/fixtures';

const HEADER = ['user_type', 'frequency', 'point_ids', 'updated_at'];

describe('content plan', () => {
  beforeEach(() => seedGuide());

  it('starts empty and weekly, without creating the tab', async () => {
    const { plans, chapters } = await loadPlanScreen();
    expect(Object.keys(plans)).toHaveLength(9);
    expect(plans.ASHA).toEqual({ frequency: 'weekly', pointIds: [] });
    expect(chapters.map(c => c.id)).toEqual(['first', 'second']); // hidden chapter left out
    expect(chapters[0].points.map(p => p.id)).toEqual(['p1', 'p2']); // hidden p3 left out
    expect(fakeSheet.writes).toEqual([]);
  });

  it('saves one user type in the given order and leaves the others alone', async () => {
    await savePlan({ userType: 'ASHA', frequency: 'monthly', pointIds: ['s1', 'p1', 's1'] });
    await savePlan({ userType: 'CHO', frequency: 'weekly', pointIds: ['p2'] });
    await savePlan({ userType: 'ASHA', frequency: 'fortnightly', pointIds: ['p1', 's1'] });
    expect(fakeSheet.rows('whatsapp_plan')).toHaveLength(3);
    const { plans } = await loadPlanScreen();
    expect(plans.ASHA).toEqual({ frequency: 'fortnightly', pointIds: ['p1', 's1'] });
    expect(plans.CHO.pointIds).toEqual(['p2']);
  });

  it('drops hidden points on read and on save', async () => {
    fakeSheet.seed('whatsapp_plan', [HEADER, ['ASHA', 'weekly', '["p3","p1","gone"]', '']]);
    expect((await loadPlanScreen()).plans.ASHA.pointIds).toEqual(['p1']);
    expect((await savePlan({ userType: 'ASHA', frequency: 'weekly', pointIds: ['p3', 'p2'] })).pointIds).toEqual(['p2']);
  });

  it.each([
    [{ userType: 'Alien', frequency: 'weekly', pointIds: [] }],
    [{ userType: 'ASHA', frequency: 'daily', pointIds: [] }],
    [{ userType: 'ASHA', frequency: 'weekly', pointIds: ['nope'] }],
    [{ userType: 'ASHA', frequency: 'weekly', pointIds: 'p1' }],
    [null],
  ])('rejects %j without writing', async input => {
    await expect(savePlan(input)).rejects.toMatchObject({ status: 400 });
    expect(fakeSheet.writes).toEqual([]);
  });

  it('reports a damaged cell and falls back to weekly for an unknown frequency', async () => {
    fakeSheet.seed('whatsapp_plan', [HEADER, ['ASHA', 'sometimes', '["p1"]', '']]);
    expect((await loadPlanScreen()).plans.ASHA.frequency).toBe('weekly');
    fakeSheet.seed('whatsapp_plan', [HEADER, ['ASHA', 'weekly', 'p1, p2', '']]);
    await expect(loadPlanScreen()).rejects.toThrow(/ASHA/);
  });

  it('adds and reorders ticked points', () => {
    expect(togglePoint(['a'], 'b')).toEqual(['a', 'b']);
    expect(togglePoint(['a', 'b'], 'a')).toEqual(['b']);
    expect(movePoint(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(movePoint(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
  });
});
```

- [ ] **Step 2: Run** `npx vitest run tests/whatsapp-admin.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement both files.** Follow `lib/settings.ts` for reading a possibly missing tab (`Unable to parse range`), creating it on first save, and writing the header. Range `whatsapp_plan!A:D`. A save updates the first row for that user type, else appends; rows for unknown user types are left as they are. A point is visible when it and its chapter are active; heading and title are the English value, else the first non-empty language. In `savePlan`, an id that exists but is hidden is dropped; an id not in the Sheet is a 400. In demo mode (`isDemoMode()`), loading returns default plans and saving throws a 503 `PlanError`.

- [ ] **Step 4: Add** `lib/whatsapp/planKeys.ts` and `lib/whatsapp/plan.ts` to the coverage map. Run `npx vitest run tests/whatsapp-admin.test.ts tests/coverage-map.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit** spec, plan and code: `feat: store a WhatsApp content plan per user type`.

---

### Task 2: Plan route

**Files:**
- Create: `app/api/admin/whatsapp/plan/route.ts`
- Modify: `tests/whatsapp-admin.test.ts`, `tests/coverage-map.test.ts`

**Interfaces:**
- Consumes: `loadPlanScreen`, `savePlan`, `PlanError` (Task 1); `isAdminRequest` (`lib/adminAuth.ts`).
- Produces: `GET` → `PlanScreen & { isDemoData: boolean }`; `PUT` body `{ userType, frequency, pointIds }` → `{ success: true, plan: Plan }`; errors `{ error: string }`.

- [ ] **Step 1: Write the failing tests.** At the top of the file, mock `@/lib/adminAuth` so the route tests run signed in (`tests/admin.test.ts` already checks every admin route refuses visitors):

```ts
vi.mock('@/lib/adminAuth', () => ({ isAdminRequest: async () => true }));

describe('plan route', () => {
  beforeEach(() => seedGuide());
  const put = (body: unknown) => PUT(request('/api/admin/whatsapp/plan', { method: 'PUT', body }));

  it('saves and returns the plan', async () => {
    const res = await put({ userType: 'ASHA', frequency: 'weekly', pointIds: ['p1'] });
    expect(await res.json()).toEqual({ success: true, plan: { frequency: 'weekly', pointIds: ['p1'] } });
    expect((await (await GET()).json()).plans.ASHA.pointIds).toEqual(['p1']);
  });

  it('answers 400 for bad input', async () => {
    expect((await put({ userType: 'Alien' })).status).toBe(400);
  });

  it('answers 500 and writes nothing when the Sheet is down', async () => {
    fakeSheet.down = true;
    expect((await GET()).status).toBe(500);
    expect((await put({ userType: 'ASHA', frequency: 'weekly', pointIds: [] })).status).toBe(500);
    expect(fakeSheet.writes).toEqual([]);
  });
});
```

- [ ] **Step 2: Run** the test file. Expected: FAIL, route not found.
- [ ] **Step 3: Implement** the route, shaped like `app/api/admin/content/route.ts`: `dynamic = 'force-dynamic'`, 401 first, `PlanError` passes its message and status, anything else is logged and returns 500. `Cache-Control: no-store` on GET.
- [ ] **Step 4: Add** the route to the coverage map. Run `npx vitest run`. Expected: PASS, including `admin.test.ts`.
- [ ] **Step 5: Commit** `feat: add the admin content plan API`.

---

### Task 3: Consent list

**Files:**
- Create: `lib/whatsapp/consentList.ts`, `app/api/admin/whatsapp/consents/route.ts`
- Modify: `lib/whatsapp/store.ts`, `tests/whatsapp-admin.test.ts`, `tests/coverage-map.test.ts`

**Interfaces:**
- Consumes: `listConsents`, `readRegistrations`, `ConsentRow` (`store.ts`); `maskMobile`, `userTypeGroup` (`lib/userAnalytics.ts`); `normalizeMobile` (`lib/mobile.ts`).
- Produces:
  - `store.ts`: `listOptOuts(): Promise<Set<string>>`, numbers whose `stopped_at` is non-empty; empty set if the tab is missing.
  - `consentList.ts`:
    - `type ListStatus = ConsentStatus | 'not_asked' | 'verified_sheet' | 'unknown'`
    - `consentStatusOf(row: ConsentRow | undefined, optedOut: boolean, verifiedInSheet: boolean): ListStatus`
    - `interface ConsentSummary { userId; name; userType; maskedMobile; status: ListStatus; acceptedAt: string }`
    - `interface ConsentDetail extends ConsentSummary { registeredMobile; consentMobile; consentText; sentAt; language }` (all strings)
    - `loadConsentList(): Promise<ConsentDetail[]>`, newest registration first
  - Route `GET` → `{ users: ConsentSummary[], isDemoData: boolean }`; `GET ?userId=` → `{ user: ConsentDetail }`, or 404.

- [ ] **Step 1: Write the failing tests**

```ts
const consent = (over: Partial<Record<string, string>>) => {
  const c = { user_id: 'u-asha', name: 'Asha', registered_mobile: '9812345678', consent_mobile: '9812345678', status: 'sent',
    consent_text: 'text', sent_at: '2026-12-16T00:00:00.000Z', accepted_at: '', language: '', language_at: '',
    invalid_tries: '0', numbers_tried: '0', repeats: '0', updated_at: '2026-12-16T00:00:00.000Z', ...over };
  return Object.values(c) as string[];
};
const seedConsents = (...rows: string[][]) =>
  fakeSheet.seed('whatsapp_consent', [Object.keys({ user_id: 0, name: 0, registered_mobile: 0, consent_mobile: 0, status: 0, consent_text: 0,
    sent_at: 0, accepted_at: 0, language: 0, language_at: 0, invalid_tries: 0, numbers_tried: 0, repeats: 0, updated_at: 0 }), ...rows]);
const list = async () => (await (await consents(request('/api/admin/whatsapp/consents'))).json()).users;
const verified = (row: string[]) => { const r = [...row]; while (r.length < 17) r.push(''); r[17] = 'Yes'; return r; };

describe('consent list', () => {
  beforeEach(() => seedRegistrations(ASHA));

  it('shows a user who was never asked', async () => {
    expect(await list()).toEqual([{ userId: 'u-asha', name: 'Asha', userType: 'Normal Person',
      maskedMobile: maskMobile('9812345678'), status: 'not_asked', acceptedAt: '' }]);
  });

  it.each(['send_failed', 'sent', 'awaiting_number', 'accepted', 'stopped', 'invalid'])('shows %s', async status => {
    seedConsents(consent({ status }));
    expect((await list())[0].status).toBe(status);
  });

  it('shows Stopped for an opted-out number, whatever the record says', async () => {
    seedConsents(consent({ status: 'accepted', consent_mobile: '9900000000' }));
    fakeSheet.seed('whatsapp_optout', [['mobile', 'stopped_at'], ['9900000000', '2026-12-16T01:00:00.000Z']]);
    expect((await list())[0].status).toBe('stopped');
  });

  it('shows a hand-marked user as verified in the Sheet', async () => {
    seedRegistrations(verified(ASHA));
    expect((await list())[0].status).toBe('verified_sheet');
  });

  it('shows an unrecognised status as unknown', async () => {
    seedConsents(consent({ status: 'maybe' }));
    expect((await list())[0].status).toBe('unknown');
  });

  it('merges two registrations of one mobile, keeping the answer', async () => {
    seedRegistrations(ASHA, ['u-new', ...ASHA.slice(1, 10), '2026-02-01T00:00:00.000Z']);
    seedConsents(consent({ status: 'accepted' }));
    expect(await list()).toMatchObject([{ userId: 'u-new', status: 'accepted' }]);
  });

  it('gives full numbers only for one opened user', async () => {
    seedConsents(consent({ status: 'accepted', consent_mobile: '9900000000', language: 'gu' }));
    expect(JSON.stringify(await list())).not.toContain('9900000000');
    const res = await consents(request('/api/admin/whatsapp/consents?userId=u-asha'));
    expect((await res.json()).user).toMatchObject({ registeredMobile: '9812345678', consentMobile: '9900000000', consentText: 'text', language: 'gu' });
    expect((await consents(request('/api/admin/whatsapp/consents?userId=nobody'))).status).toBe(404);
  });

  it('errors instead of listing everyone as not asked when the Sheet is down', async () => {
    fakeSheet.down = true;
    expect((await consents(request('/api/admin/whatsapp/consents'))).status).toBe(500);
  });
});
```

- [ ] **Step 2: Run** the test file. Expected: FAIL.
- [ ] **Step 3: Implement.** One person per normalised mobile: the latest registration row supplies name and type, every old user id counts. Their record is the most recently updated consent row matching any of those ids. The opt-out check uses the record's `consentMobile`, else the registered mobile. Verified means column R (index 17) is `yes` on any of their rows. `userType` goes through `userTypeGroup`. Demo mode returns an empty list.
  - `consentStatusOf` holds the precedence (opt-out, then record, then Sheet mark, then not asked). Under the learning style, offer the human partner the chance to write this body; the tests above define it.
- [ ] **Step 4: Add** both new files to the coverage map. Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: add the admin WhatsApp consent list API`.

---

### Task 4: WhatsApp tab and Content plan view

**Files:**
- Create: `components/admin/WhatsAppPanel.tsx`, `components/admin/ContentPlanView.tsx`, `components/admin/WhatsAppPanel.module.css`
- Modify: `components/admin/AdminShell.tsx` (tab `{ id: 'whatsapp', label: 'WhatsApp' }` after `content`), `components/admin/AdminDashboard.tsx`, `components/admin/icons.tsx` (`IconChat`)

**Interfaces:**
- Consumes: the plan route (Task 2); `togglePoint`, `movePoint`, `FREQUENCIES` (Task 1).
- Produces: `WhatsAppPanel({ refreshKey, onFetchingChange })`; `ContentPlanView({ refreshKey, onFetchingChange, onDirtyChange(dirty: boolean) })`.

- [ ] **Step 1: Implement `WhatsAppPanel`:** heading "WhatsApp", subtitle "Nothing is sent yet.", two buttons "Content plan" and "Consents" with `aria-pressed`. Leaving Content plan with unsaved changes asks `confirm('Discard your unsaved changes?')`.
- [ ] **Step 2: Implement `ContentPlanView`:** load, skeleton, error with "Try again" and demo notice as in `UsersPanel.tsx`. Controls: user type select (first is `USER_TYPES[0]`), frequency select (Every week / Every two weeks / Every month). "Send order" list of ticked points with up and down buttons (`aria-label="Move up"` / `"Move down"`). Below, one `<details>` per chapter with "n of m selected" and a checkbox per point. Save button, disabled when unchanged or saving; a failed save keeps the edits and shows the server's message; 401 says "Please sign in again." Changing user type while unsaved asks the same confirm. The Refresh button must not overwrite unsaved edits.
- [ ] **Step 3: Verify.** Run `npm run check`. Expected: lint, tests and build pass.
- [ ] **Step 4: Verify in a browser** with the Sheet variables blank (demo data): `GOOGLE_SHEET_ID= GOOGLE_SERVICE_ACCOUNT_EMAIL= ADMIN_PASSWORD=local-test npm run dev`. At 390px and 1280px wide: tick, reorder, switch type and see the confirm; Save shows the "not connected" message. No console errors.
- [ ] **Step 5: Commit** `feat: add the WhatsApp content plan screen`.

---

### Task 5: Consents view

**Files:**
- Create: `components/admin/ConsentsView.tsx`
- Modify: `components/admin/WhatsAppPanel.tsx`, `components/admin/WhatsAppPanel.module.css`, `README.md`

**Interfaces:**
- Consumes: the consents route (Task 3).
- Produces: `ConsentsView({ refreshKey, onFetchingChange })`.

- [ ] **Step 1: Implement.** Follow `UsersPanel.tsx`: search (name, last 4 digits), status and user type filters, cards on phones and a table from tablet up (Name, Type, Mobile, Status, Accepted), 25 per page, and a drawer for the opened user with registered number, confirmed number, consent text, sent and accepted dates, and language. Labels: Not asked, Sent (awaiting reply), Awaiting new number, Accepted, Stopped, Invalid number, Send failed, Verified in Sheet, Unknown. Reuse classes from `UsersPanel.module.css`.
- [ ] **Step 2: Document** the `whatsapp_plan` tab next to the other Sheet tabs in `README.md`.
- [ ] **Step 3: Verify.** `npm run check` passes; in the browser the Consents view shows its empty state in demo mode and filters do not error.
- [ ] **Step 4: Commit** `feat: list WhatsApp consents in admin`.
