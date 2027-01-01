# Camp Person Entry and Screening (DRNT-57) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff add people to a camp with the screening questions, on a phone or computer, with or without internet.

**Architecture:** The same pattern as camps. The device checks and stores an entry in IndexedDB, then sync sends it to `/api/camp/people`, which scores it again and writes it by id to the `camp_people` tab. The screening questions are fetched once and kept on the device.

**Tech Stack:** Next.js 14.2 App Router, TypeScript, IndexedDB, Google Sheets, Vitest with `fake-indexeddb` and the fake Sheet.

**Spec:** `docs/superpowers/specs/2027-01-01-drnt-55-camp-module-design.md`

## Global Constraints

- Branch `feat/drnt-57-people`. Commit there. No merge or push without being asked.
- Every change ships with tests. `npm run check` before done. New `lib/` and `app/api/` files go in `tests/coverage-map.test.ts`.
- Screening questions, weights and bands are unchanged. No test changes their expected values.
- All questions on one screen, each preset to No. The score is shown and cannot be edited.
- Person: screening date (today, editable), name, age 1 to 120, sex Male / Female / Other, 10-digit mobile, consent tick. All required.
- Consent text: "I agree that my details and answers are recorded for this health camp and used to contact me about follow-up."
- A repeated mobile number warns and still saves. No delete.
- After sync the device keeps no answers, and only people of camps the signed-in person created.
- Later edit wins, by when it was made. Unsynced entries are never deleted.
- Health details never go into the audit log, the server log or a URL.
- Disabled accounts: device data stays readable up to 72 hours (confirmed 2027-01-01). Do not change.
- Never put real people's names or numbers in code or tests.

## Choices made here that the spec does not cover

1. **Correcting a synced person.** Name, age, sex, mobile and date can be corrected offline. Answers can be changed only online, because the device no longer has them. An update without answers keeps the stored answers and score.
2. **Follow-up columns are created but left blank.** Blank means "not set by a person", so step 4 applies the DRNT-63 rule to the score. Step 3 decides no result.
3. **A manager adding to someone else's camp** sees that camp's waiting entries only. The full list arrives with Find a person (step 5).
4. **Duplicate mobile** is checked against the people on this device, not the whole Sheet.
5. **A half-typed person is kept as a draft** on the device and restored for the same user. It is removed on save, cancel, sign-out or a change of user.

## Review Focus

- The screening questions were never loaded on this device: "Add person" is blocked with the reason, never an empty form or a score of 0.
- A question is added in the Sheet while a device is offline: the entry is saved with the device's score and `check_score` is TRUE, not refused.
- A person is added to a camp that has not synced yet: they wait for the camp and are not refused.
- The 72 hours run out, or the page reloads, while a form is half filled: the typed values come back after sign-in.
- A mobile typed with 11 digits: refused, not silently cut to the last 10.

---

### Task 1: Person fields and scoring on the device

**Files:**
- Create: `lib/personFields.ts`
- Test: `tests/camp-people.test.ts`; Modify: `tests/coverage-map.test.ts`

**Interfaces:**
- Consumes: `scoreAnswers(answers, config)` from `lib/screening.ts`, `localDate` from `lib/campFields.ts`.
- Produces:
  - `SEXES = ['male','female','other'] as const`
  - `PersonFields { id; campId; screeningDate; name; age: number; sex; mobile; answers?: Record<number, boolean> }`
  - `ScreeningSet { questions: { id: number; weight: number; text: Record<Lang,string> }[] }`
  - `cleanPerson(input: unknown): { person: PersonFields } | { error: string }`
  - `newPerson(now: Date, campId: string, set: ScreeningSet): PersonFields` (every answer `false`)
  - `scoreOf(set: ScreeningSet, answers): number | null` (null unless every question in the set is answered)

- [ ] **Step 1: Write the failing tests**
  - `it('asks for each required field by name')`: errors for a blank name, age `0`, `121` and `''`, sex `''`, mobile `'12345'`, an invalid date, ids that are not UUIDs.
  - `it('accepts a mobile written with +91, 0 or spaces, and refuses 11 other digits')`: `'+91 98765 43210'`, `'09876543210'` → `'9876543210'`; `'98765432101'` → `{ error: 'Enter a 10-digit mobile number.' }`.
  - `it('starts every question at No')`: `newPerson(...).answers` has each question id set to `false`, and `scoreOf` gives `0`.
  - `it('scores only a fully answered set')`: weights 1 and 4 both Yes → `5`; one missing → `null`.
- [ ] **Step 2:** `npx vitest run tests/camp-people.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `lib/personFields.ts`, with no server imports. Do not use `normalizeMobile`: it keeps the last 10 digits of any longer number.
- [ ] **Step 4:** Run the file and `tests/coverage-map.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: camp person fields and checks (DRNT-57)`, including the spec's 72-hour confirmation.

### Task 2: The `camp_people` tab

**Files:**
- Create: `lib/campTab.ts` (the tab reading, creating and writing now private to `lib/camps.ts`), `lib/campPeople.ts`
- Modify: `lib/camps.ts`, `lib/sheets.ts` (`campPeople: 'camp_people!A:AZ'`), `lib/apiLog.ts` (target type `camp_person`), coverage map
- Test: `tests/camp-people.test.ts`

**Interfaces:**
- Consumes: `cleanPerson`, `listCamps(actor)`, `getScreeningConfig()`.
- Produces:
  - `DevicePersonData = Omit<PersonFields,'answers'> & { score: number; checkScore: boolean; updatedAt: string }`
  - `savePeople(actor, inputs: unknown, ip): Promise<PersonResult[]>`; each input may carry `editedMsAgo`, `consentMsAgo`, `deviceScore`
  - `listOwnPeople(actor): Promise<DevicePersonData[]>` (camps the actor created)
  - `getPerson(actor, id): Promise<PersonFields & DevicePersonData>` (404 if not visible)

Columns: `person_id, camp_id, screening_date, name, age, sex, mobile, consent_at, answers, score, check_score, follow_up, via_exam, breast_exam, oral_exam, tests_status, tests_done, oncologist_opinion, final_outcome, suspected_site, remarks, created_by, created_by_email, created_at, updated_at`.

- [ ] **Step 1: Write the failing tests**
  - `it('writes a person once however often it is sent')`: two sends, one row.
  - `it('scores on the server and ignores the score the device sent')`: `deviceScore: 99`, one 4-point Yes → `score` `'4'`, `check_score` `'FALSE'`.
  - `it('keeps the device score and marks it when a question is unanswered')`: → `deviceScore`, `'TRUE'`.
  - `it('keeps answers, score and consent time when an update has no answers')`.
  - `it('refuses a new person without consent or answers')`.
  - `it('will not let a creator add to, change or read people in another creator’s camp')`: 404 `'No such camp.'`.
  - `it('lets a manager add to any camp')`, and `listOwnPeople(manager)` leaves that person out.
  - `it('keeps the later edit, not the later sync')`: 409, and the message has no answers in it.
  - `it('leaves the follow-up columns blank')` and `it('writes a name starting with = as text')`.
  - `it('puts no health detail in the audit row')`: details have only `campId`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Move** the tab code to `lib/campTab.ts`. Run `npx vitest run tests/camps.test.ts`. Expected: PASS with no test edits.
- [ ] **Step 4: Implement** `lib/campPeople.ts`.
- [ ] **Step 5:** Run both test files and the coverage map. Expected: PASS. Commit `feat: store camp people in the Sheet (DRNT-57)`.

### Task 3: Routes, and one read fewer per sync

**Files:**
- Create: `app/api/camp/people/route.ts`, `app/api/camp/screening/route.ts`
- Modify: `app/api/camp/camps/route.ts`, coverage map
- Test: `tests/camp-api.test.ts`

**Interfaces:**
- `GET /api/camp/people?as=` → `{ people }`; with `&id=` → `{ person }` including answers
- `POST /api/camp/people` `{ as, people }` → `{ results, people }`
- `POST /api/camp/camps` also returns `camps`
- `GET /api/camp/screening` → `ScreeningSet` (active questions only)

- [ ] **Step 1: Write the failing tests:** each route answers 401 signed out; `as` of another user → 409; `no-store` on every reply; screening leaves out switched-off questions; each POST returns the list after the save, reading its tab once.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.** The old `GET` routes stay: a device may still be running the previous screen.
- [ ] **Step 4:** Run. Expected: PASS. Commit `feat: camp people and screening APIs (DRNT-57)`.

### Task 4: People on the device, and sync

**Files:**
- Modify: `lib/campDevice.ts`, `lib/campSync.ts`
- Test: `tests/camp-device.test.ts`, `tests/camp-sync.test.ts`

**Interfaces:**
- IndexedDB `camp` version 2 adds the store `people`.
- `DevicePerson { id; person: PersonFields & Partial<DevicePersonData>; state; savedBy; savedByEmail; changedAt; consentAt?: number; reason? }`
- `DeviceStore`: `people()`, `savePerson`, `swapPerson`, `replaceSyncedPeople`, and meta keys `screening` and `draft`
- `saveOnDevicePerson(store, userId, fields, consent: boolean, now)`

- [ ] **Step 1: Write the failing tests**
  - `it('upgrades a version 1 database without losing waiting camps')`.
  - `it('drops synced people and the draft at sign-out, keeping unsynced people')`, and the same on a change of user.
  - `it('sends camps before people, and holds people whose camp has not synced')`.
  - `it('keeps no answers once a person has synced')`.
  - `it('keeps answers on a refused person')`.
  - `it('asks for the list only when nothing was posted')`.
  - `it('stores the screening questions, and keeps the old copy when the fetch fails')`.
  - `it('needs consent for a new person')`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.** Reuse the camp sign-in and sign-out rules. The existing tests for them must pass unchanged, except where a fake server now needs the new paths.
- [ ] **Step 4:** Run the whole suite. Expected: PASS. Commit `feat: keep and sync camp people on the device (DRNT-57)`.

### Task 5: Screens

**Files:**
- Create: `components/camp/PersonForm.tsx`, `components/camp/PeopleList.tsx`
- Modify: `components/camp/CampApp.tsx`, `CampList.tsx`, `SyncStatus.tsx`, `StaffPanel.module.css`
- Test: `tests/camp-screens.test.ts`

Behaviour:
- Each camp gets **People**, showing its people (name, age, sex, mobile, score, Waiting or Refused) and **Add person**.
- The form has a question language switch (English, Hindi, Gujarati), a live score, the consent tick, **Save** and **Save and add next** (keeps the camp and screening date).
- A repeated mobile shows "This mobile number is already used by NAME." and does not block.
- A synced person's answers load when online; offline the form says "Answers can be changed when online."
- The draft is saved as the form changes and reopens for the same user.
- Sync counts include people. Sign-out warns with the total.
- The status line shows **Ready for offline use** only when the page is cached and the questions are stored; otherwise **Not ready for offline use yet**.

- [ ] **Step 1: Write the failing tests** for each bullet, in the style of the existing screen tests.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run. Expected: PASS. Commit `feat: add and screen people in a camp (DRNT-57)`.
- [ ] **Step 5: Check in a browser** on a production build with faked API replies: add online, add offline then reconnect, reload mid-form, 375 px and 1280 px with no sideways scroll.

### Task 6: Documents and full check

**Files:** `README.md`, the spec.

- [ ] **Step 1:** README: the `camp_people` tab, what the device keeps, and who to share the Sheet with. Spec: mark step 3 built and record the five choices above.
- [ ] **Step 2:** `npm run check` (build in a scratch copy if `npm run dev` is running). Expected: all pass. Commit `docs: camp people (DRNT-57)`.

## After merge: checks on a real Android phone

These write to the real Sheet. Use a test camp and made-up people, then delete their rows.

1. Open `/camp` online until it shows **Ready for offline use**.
2. Turn on airplane mode, reload, add a person with two Yes answers. The score matches the weights.
3. Turn airplane mode off. One row appears in `camp_people` with the same score.
4. Correct the person's age. The same row changes and the answers stay.
