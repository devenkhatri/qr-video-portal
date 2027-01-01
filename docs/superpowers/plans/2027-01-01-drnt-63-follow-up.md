# Camp follow-up and final outcome Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Camp staff can record exams, tests, oncologist opinion and final outcome for a person, with or without internet (DRNT-63, 58, 59, 60).

**Architecture:** What was recorded is a `FollowUp` of short strings, blank meaning "not set, the score decides". The device queues only the fields it changed, in a new store, and the server merges them into the person's row, so two phones recording different exams do not undo each other. The existing person entry and its sync stay as they are.

**Tech Stack:** Next.js 14.2 App Router, TypeScript, Google Sheets, IndexedDB, Vitest (node), fake-indexeddb.

**Spec:** `docs/superpowers/specs/2027-01-01-drnt-55-camp-module-design.md` (Follow-up, Data, Offline and sync)

## Global Constraints

- Score 0 pre-selects "No follow-up, final outcome Normal"; score 1 or more pre-selects "Follow-up needed, final outcome Pending". The camp person can change either. The rule itself does not change.
- Each exam, the tests and the oncologist opinion are Pending (default), Not done, Abnormal or Normal.
- Exams: VIA (women only), breast, oral. Final outcome: Pending, Normal, Pre-Cancer, Cancer.
- Suspected site and remarks: optional free text. Tests: one status and one text field.
- A result the camp person changed is kept when answers are corrected; the screen says the score now suggests something else.
- Follow-up works offline. The later edit wins, by when it was made.
- Health details never go into the audit log, the server log, an address or a refusal message.
- Every behaviour change has a test; new `lib/` and `app/api/` files go in `tests/coverage-map.test.ts`; tests never touch real data; `npm run check` before done.
- Do not run `npm run check` while `npm run dev` is running; build in a copy.

## Choices made in this plan (please check)

1. **A score of 1 or more is never marked Normal by itself.** If the camp person chooses "No follow-up" for such a person, the outcome stays Pending until they choose one. Only score 0 with no follow-up is pre-set to Normal.
2. **"No follow-up" is refused while an exam, test or opinion has a result.** Set it back to Pending first. Nothing recorded is hidden or deleted silently.
3. **Recording any result makes the person "Follow-up needed"**, whatever the score, so later answer corrections cannot hide it.
4. **VIA is shown for Female only** (also for anyone who already has a VIA result). Not shown for Male or Other.
5. **Follow-up is its own screen**, opened from the person's line. Saving a new person does not open it, so "Save and add next" stays quick.
6. **A manager or super admin can follow up only the people on their device** (camps they created) until step 5 adds Find a person.
7. **No draft is kept for the follow-up screen.** It is a few taps; a reload loses what was not saved.

## Review Focus

- Two phones record different exams for one person offline: both results end up in the row. (Task 2)
- A follow-up recorded for a person who has not synced yet, or whose camp has not: it waits, then sends after them; it is never refused as "No such person". (Task 4)
- The person's details are corrected on one phone after a follow-up was saved on another: the correction is not refused as "a newer change". (Task 2)
- Answers corrected after follow-up: recorded results and changed choices stay; the "score now suggests" note appears. (Tasks 1, 5)
- An older database (version 2) with waiting people upgrades to version 3 without losing them. (Task 3)

---

### Task 1: The follow-up rules

**Files:**
- Create: `lib/followUp.ts` (no server imports)
- Test: `tests/follow-up.test.ts`
- Modify: `tests/coverage-map.test.ts`

**Interfaces:**
- Produces:
  - `FOLLOW_FIELDS = ['followUp','via','breast','oral','tests','testsDone','opinion','outcome','site','remarks'] as const`; `type FollowField`
  - `type FollowUp = Record<FollowField, string>`; `NO_FOLLOW_UP: FollowUp` (all `''`)
  - `followUp`: `'' | 'yes' | 'no'`; `via|breast|oral|tests|opinion`: `'' | 'not_done' | 'abnormal' | 'normal'` (`''` is Pending); `outcome`: `'' | 'pending' | 'normal' | 'pre_cancer' | 'cancer'`; `testsDone|site` up to 200 characters, `remarks` up to 500
  - `needsFollowUp(f: FollowUp, score: number): boolean`
  - `outcomeOf(f: FollowUp, score: number): 'pending' | 'normal' | 'pre_cancer' | 'cancer'`
  - `overrides(chosen: FollowUp, score: number): FollowUp`: blanks `followUp` and `outcome` where they equal what the score suggests; sets `followUp: 'yes'` when any result is recorded
  - `scoreDisagrees(f: FollowUp, score: number): boolean`
  - `hasResult(f: FollowUp): boolean`
  - `cleanChanges(input: unknown): { changes: Partial<FollowUp> } | { error: string }`
  - `FIELD_NAMES: Record<FollowField, string>` ('Follow-up', 'VIA exam', 'Breast exam', 'Oral exam', 'Tests', 'Tests done', 'Oncologist opinion', 'Final outcome', 'Suspected site', 'Remarks')

- [ ] **Step 1: Write the failing tests**

```ts
const f = (x: Partial<FollowUp>) => ({ ...NO_FOLLOW_UP, ...x });

it('score 0 suggests no follow-up and Normal; 1 or more suggests follow-up and Pending', () => {
  expect([needsFollowUp(NO_FOLLOW_UP, 0), outcomeOf(NO_FOLLOW_UP, 0)]).toEqual([false, 'normal']);
  expect([needsFollowUp(NO_FOLLOW_UP, 1), outcomeOf(NO_FOLLOW_UP, 1)]).toEqual([true, 'pending']);
});
it('never marks a score of 1 or more Normal by itself', () => {
  expect(outcomeOf(f({ followUp: 'no' }), 3)).toBe('pending');
});
it('keeps only what differs from the suggestion', () => {
  expect(overrides(f({ followUp: 'yes', outcome: 'pending' }), 2)).toEqual(NO_FOLLOW_UP);
  expect(overrides(f({ followUp: 'yes' }), 0).followUp).toBe('yes');
});
it('a recorded result means follow-up, even if the score later says none', () => {
  expect(overrides(f({ breast: 'normal' }), 2).followUp).toBe('yes');
});
it('says when the score now suggests something else', () => {
  expect(scoreDisagrees(f({ followUp: 'yes' }), 0)).toBe(true);
  expect(scoreDisagrees(NO_FOLLOW_UP, 0)).toBe(false);
});
it('refuses an unknown value and over-long text, and ignores unknown names', () => {
  expect(cleanChanges({ via: 'maybe' })).toHaveProperty('error');
  expect(cleanChanges({ remarks: 'x'.repeat(501) })).toHaveProperty('error');
  expect(cleanChanges({ score: '9', via: 'abnormal' })).toEqual({ changes: { via: 'abnormal' } });
});
```

- [ ] **Step 2: Run `npx vitest run tests/follow-up.test.ts`.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement `lib/followUp.ts` and add it to the coverage map.**
- [ ] **Step 4: Run `npx vitest run tests/follow-up.test.ts tests/coverage-map.test.ts`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: follow-up rules for camp people (DRNT-63)`

---

### Task 2: Server saves follow-up

**Files:**
- Modify: `lib/campPeople.ts`, `lib/apiLog.ts` (only if the action name needs adding to a type)
- Create: `app/api/camp/follow-ups/route.ts`
- Test: `tests/camp-people.test.ts`, `tests/camp-api.test.ts`, `tests/coverage-map.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `DevicePersonData` gains `followUp: FollowUp`, read from `follow_up, via_exam, breast_exam, oral_exam, tests_status, tests_done, oncologist_opinion, final_outcome, suspected_site, remarks`.
  - New columns `details_at` (when name, age, sex, mobile, date or answers last changed; falls back to `updated_at`) and `follow_up_times` (JSON `{field: ISO time}`).
  - `saveFollowUpsAndList(actor: Staff, inputs: unknown, ip: string | null): Promise<{ results: PersonResult[]; people: DevicePersonData[] }>`; each input is `{ id, campId, changes: { [field]: { value, msAgo } } }`, up to `MAX_BATCH`.
  - `POST /api/camp/follow-ups` body `{ as, followUps }`, answering as the people POST does.

Rules: camp must be visible and match the row, else 404 'No such person.'. A field is refused (409) when `follow_up_times[field]` is later than this edit and the stored value differs; the message is `Someone saved a newer <field names> for this person. Open them, check and save again.` and the entry writes nothing. After merging: `followUp: 'no'` sent while any result is recorded is refused (400, `Set the exams, tests and opinion back to Pending to choose no follow-up.`); a recorded result with blank `follow_up` writes `yes`. `updated_at` never goes backwards. The person conflict check in `savePeopleAndList` compares with `details_at || updated_at`. Audit `camp_person.follow_up`, details `{campId}` only, written before the row.

- [ ] **Step 1: Write the failing tests** (names; each asserts the row in the fake Sheet or the result)
  - `merges different exams from two devices, whatever order they arrive in`
  - `refuses an older change to the same field and names the field, not the value` (assert error does not contain 'abnormal' or 'normal')
  - `takes the newer change to a field`
  - `sending the same follow-up twice changes nothing`
  - `a correction to details made before a follow-up is still accepted`
  - `recording a result writes follow_up yes`
  - `refuses no follow-up while a result is recorded`
  - `a creator cannot follow up another creator's person; a manager can` (404 'No such person.')
  - `lists follow-up with each person, blank where never set`
  - `audits the change without health details`
  - in `camp-api`: 401 signed out, 409 when `as` is someone else, and `gets no details in the server log when saving a follow-up fails` (remarks text and 'abnormal' absent from `console.error` arguments)
- [ ] **Step 2: Run `npx vitest run tests/camp-people.test.ts tests/camp-api.test.ts`.** Expected: the new tests FAIL, the rest pass. Existing expectations of `DevicePersonData` gain `followUp`; list each one changed in the commit message.
- [ ] **Step 3: Implement.** Follow `savePeopleAndList`: one read of each tab, audit, then `writeRows`.
- [ ] **Step 4: Run `npx vitest run tests/camp-people.test.ts tests/camp-api.test.ts tests/coverage-map.test.ts`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: save camp follow-up field by field (DRNT-63)`

---

### Task 3: The device's follow-up queue

**Files:**
- Modify: `lib/campDevice.ts`
- Test: `tests/camp-device.test.ts`

**Interfaces:**
- Consumes: `FollowField` from Task 1.
- Produces:
  - `interface DeviceFollowUp extends Entry { campId: string; changes: Partial<Record<FollowField, { value: string; at: number }>> }`, `id` being the person's id.
  - `DeviceStore.followUps()`, `saveFollowUp(userId, id, build): Promise<SaveOutcome>`, `swapFollowUp(userId, entry, ifChangedAt)`, `dropSyncedFollowUps(userId)`.
  - Database version 3, new store `followUps`.

- [ ] **Step 1: Write the failing tests**
  - `upgrading from version 2 keeps waiting camps and people`
  - `keeps a waiting follow-up through sign-out and a change of user`
  - `does not replace another user's unsent follow-up` (outcome `'theirs'`)
- [ ] **Step 2: Run `npx vitest run tests/camp-device.test.ts`.** Expected: new tests FAIL.
- [ ] **Step 3: Implement.** The upgrade creates each store only below the version that introduced it (`if (event.oldVersion < 2)` for `people`, `< 3` for `followUps`).
- [ ] **Step 4: Run the file again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: keep follow-up changes on the device (DRNT-63)`

---

### Task 4: Recording and syncing offline

**Files:**
- Modify: `lib/campSync.ts`
- Test: `tests/camp-sync.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 3.
- Produces:
  - `saveFollowUpOnDevice(store, userId: string, personId: string, chosen: FollowUp, shown: FollowUp, now: number): Promise<{ ok: true } | { ok: false; error: string }>`; queues the fields where `overrides(chosen, score)` differs from `shown`, on top of any already waiting; saves nothing when none differ.
  - `followUpOf(person: DevicePerson, waiting?: DeviceFollowUp): FollowUp`: the server's values with the waiting changes over them.

Sync order: camps, people, then follow-ups. A follow-up is sent only when its person has `person.updatedAt` (is on the server). The POST reply's list replaces the synced people, then synced follow-up entries are dropped. Refused entries stay with their reason.

- [ ] **Step 1: Write the failing tests**
  - `queues only the fields that were changed`
  - `a second change before syncing keeps the first`
  - `holds a follow-up until its person has reached the server, then sends both in one sync`
  - `sends how long ago each field was changed`
  - `drops a follow-up once synced and shows the server's values`
  - `keeps a refused follow-up with its reason`
  - `offline leaves it waiting`
  - `refuses after the 72 hours, as person entry does`
- [ ] **Step 2: Run `npx vitest run tests/camp-sync.test.ts`.** Expected: new tests FAIL.
- [ ] **Step 3: Implement**, widening `Kind.field` to include `'followUps'` with path `/api/camp/follow-ups`. Skip the follow-up request altogether when none are waiting.
- [ ] **Step 4: Run the file again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: record and sync camp follow-up (DRNT-63)`

---

### Task 5: Screens

**Files:**
- Create: `components/camp/FollowUpForm.tsx`
- Modify: `components/camp/PeopleList.tsx`, `components/camp/CampApp.tsx`, `components/camp/StaffPanel.module.css`
- Test: `tests/camp-screens.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 4.
- Produces: `FollowUpForm` props `{ name, sex, score, checkScore, initial: FollowUp, onSave(chosen: FollowUp): Promise<string | null>, onClose() }`; `PeopleList` gains `followUps: DeviceFollowUp[]` and `onFollowUp(entry)`.

Behaviour:
- Each person's line shows "Follow-up pending", "Outcome: Normal | Pre-Cancer | Cancer", or "No follow-up"; "Check score" where set; a Follow-up button.
- Two buttons above the list, "All" and "Needs follow-up (N)": needed and outcome Pending.
- The form shows score, Follow-up (Needed / Not needed) with the suggestion pre-selected, the exams, tests with its text field, and opinion only when needed; then final outcome, suspected site, remarks.
- After a save that recorded a result while the outcome is Pending, the form stays and asks "Final outcome?" with Normal, Pre-Cancer, Cancer, Leave pending. The results are already saved by then.
- A follow-up refusal shows on the person's line like a person refusal.
- Waiting and refused counts, the sign-in screen count and the sign-out warning include follow-ups.

- [ ] **Step 1: Write the failing tests** (`renderToStaticMarkup`)
  - `pre-selects follow-up by score` (0 and 3)
  - `shows VIA to a woman, not to a man or other; shows a recorded VIA anyway`
  - `hides exams when no follow-up is needed`
  - `says when the score now suggests something else`
  - `lists each person's follow-up state and counts those needing it`
  - `marks a score that needs checking`
- [ ] **Step 2: Run `npx vitest run tests/camp-screens.test.ts`.** Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Choices are `aria-pressed` buttons like the screening Yes/No.
- [ ] **Step 4: Run the file again.** Expected: PASS.
- [ ] **Step 5: Check in a browser** at 375 and 1280 wide, production build with faked APIs: record offline, outcome question, reload, reconnect and sync, no sideways scrolling, no page errors.
- [ ] **Step 6: Commit** `feat: camp follow-up screens (DRNT-58, 59, 60)`

---

### Task 6: Documents and full check

**Files:**
- Modify: `README.md` (People in a camp), the spec (step 4 built; choices 1 to 7 under "Settled while building step 4"; `details_at` and `follow_up_times` under Data)

- [ ] **Step 1: Update both.** End this plan with the Android phone checks: record a follow-up in flight mode, close the app, reopen, reconnect; record VIA on one phone and breast on another, then sync both and see both in the Sheet.
- [ ] **Step 2: Run `npm run check`.** Expected: lint clean, all tests pass, build succeeds.
- [ ] **Step 3: Commit** `docs: camp follow-up (DRNT-63)`

## Phone checks (Android, after deployment)

1. In flight mode, record a follow-up, close the app, reopen it, then reconnect: it syncs and appears in the Sheet.
2. Record VIA on one phone and breast on another for the same person, then sync both: the Sheet row has both.
3. For a score 0 person, choose "Needed", record a Normal exam and pick a final outcome.
