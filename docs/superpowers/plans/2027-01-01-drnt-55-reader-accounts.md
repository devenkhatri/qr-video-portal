# Camp people as reader accounts: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Every new camp person is linked to a `registrations` user, so they can sign in, and the
admin Users screen shows their camp results.

**Architecture:** The server links at sync time. A new module owns the camp's reads and writes of
`registrations`; `lib/campPeople.ts` calls it and stores `user_id` on the camp row. The admin screen
joins camp rows to users by any of their user ids. Nothing changes on the device but the consent line.

**Tech Stack:** Next.js 14 App Router, TypeScript, Google Sheets, Vitest with `fakeSheet`.

**Spec:** `docs/superpowers/specs/2027-01-01-drnt-55-camp-module-design.md`, "Reader accounts".

## Global Constraints

- One user per mobile number. Where several rows share it, use the latest.
- Never change columns A to M of an existing registration row. Never delete a row.
- All camp writes to `registrations` are `RAW`. New rows use `insertDataOption: 'INSERT_ROWS'`.
- Screening copy (N to Q): only when all four are empty, the name matches (ignoring capitals and extra
  spaces) and `check_score` is not `TRUE`. `screening_at` is `<screeningDate>T06:30:00.000Z`.
- New row: source is the camp id (the bare id, no prefix), userType `Normal Person`, sex as `Male` / `Female` / `Other`, assistance `No`.
- Camp rows that already exist without a `user_id` stay unlinked.
- Health details never reach the audit log, server log, addresses or refusal messages.
- No WhatsApp message is sent when an account is made.
- Tests never use real names or numbers.

## Review Focus

1. Two new people with one number in a single sync: one user, not two.
2. The camp write fails after the registration write: resending makes no second user.
3. A mistyped mobile is corrected: no screening result is left on the wrong number.
4. A user who screened themselves is then screened at a camp: their own result stays.
5. A name typed as `=1+1`: written as text.

## Choices to check before approving

1. **Consent line** becomes: "I agree that my details and answers are recorded for this health camp,
   used to contact me about follow-up, and used to create my account on this website, which is opened
   with my mobile number."
2. **New accounts are type "Normal Person"**, so the site treats them as someone who takes the
   screening.
3. **Corrected answers update the copy** this entry made. A result the user got themselves is never
   replaced.
4. **Corrected mobile number:** the old number's row stays, but a result copied there is removed.
5. **CSV export** gains a count of camps attended, and no health details. Its source column holds the
   camp id as stored.
6. **Entries waiting unsynced on a device at release** are linked, though consented under the old
   line. Sync devices before release to avoid this.

---

### Task 1: The camp's side of `registrations`

**Files:**
- Create: `lib/campRegistration.ts`
- Create: `tests/camp-registration.test.ts`
- Modify: `tests/coverage-map.test.ts` (add `'lib/campRegistration.ts': 'camp-registration.test.ts'`)

**Interfaces:**
- Consumes: `getSheetsClient`, `SHEET_ID`, `RANGES.registrations`, `normalizeMobile`, `COL` from `lib/screeningSheet`.
- Produces:

```ts
export interface Registrant { name: string; age: number; sex: Sex; mobile: string; country: string; state: string; district: string; campId: string }
export interface ScreeningCopy { score: number; band: Band; at: string; answers: string }
export interface Registrations {
  /** The user id for this number, adding a row when there is none */
  link(person: Registrant): string;
  /** Fills N:Q when empty, or replaces them when they hold exactly `previous` (score, at, answers) */
  screen(userId: string, name: string, copy: ScreeningCopy | null, previous: ScreeningCopy | null): void;
  /** Empties N:Q when they hold exactly `copy` */
  clear(userId: string, copy: ScreeningCopy): void;
  write(): Promise<void>;
}
export async function openRegistrations(now: number): Promise<Registrations>
```

- [ ] **Step 1: Write the failing tests.** Seed `registrations` with the 18 live headers (A to R).

| Test | Assertion |
|---|---|
| adds a row for a new number | A to M equal id, `Test Person`, `40`, `Female`, `9000000001`, ``, `India`, `Gujarat`, `Mehsana`, `Normal Person`, now as ISO, the camp id, `No`; returns that id |
| links an existing number, whatever the name | returns the existing id; A to M unchanged; no new row |
| uses the latest of several rows, and reads `+91` numbers | returns the last row's id |
| gives two people on one new number one user | same id from both `link` calls; one row added |
| fills empty screening when the name matches | `screen(id, '  test   PERSON ', copy, null)` writes the four values to N:Q |
| leaves screening alone for another name | N to Q empty |
| leaves a user's own result alone | N to Q unchanged with `previous` null or different |
| replaces its own earlier copy | `screen(id, name, next, previous)` writes `next` |
| clears only its own copy | `clear` empties a matching row and leaves a different one |
| writes with RAW and keeps column R | a name `=1+1` is stored as typed; an existing `verified` value stays |

- [ ] **Step 2:** `npx vitest run tests/camp-registration.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Read the range once on open; hold changes in memory; `write()` appends new
  rows in one call and updates `registrations!N{row}:Q{row}` in one `batchUpdate`. A row added in this
  batch is filled before it is appended. New ids are `crypto.randomUUID()`.
- [ ] **Step 4:** Run the test and `tests/coverage-map.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: open reader accounts for camp people (DRNT-55)`

### Task 2: Link camp people when they sync

**Files:**
- Modify: `lib/campPeople.ts` (`SPEC.columns` gains `user_id` last; `savePeopleAndList`)
- Modify: `components/camp/PersonForm.tsx` (`CONSENT`)
- Modify: `tests/camp-people.test.ts`, `tests/camp-api.test.ts`, `tests/camp-two-devices.test.ts`, `tests/camp-screens.test.ts`

**Interfaces:**
- Consumes: Task 1. Camp country, state and district come from the `listCamps` result.
- Produces: `camp_people.user_id`.

Existing camp tests gain a seeded `registrations` tab in their setup, because saving a person now reads
it. No existing expectation changes.

- [ ] **Step 1: Write the failing tests** in `tests/camp-people.test.ts`.

| Test | Assertion |
|---|---|
| links a new person and copies the result | `user_id` equals the new row's id; its source is the camp id; N to Q are `4`, `doctor`, `2027-01-02T06:30:00.000Z`, the camp row's `answers` |
| puts one user across two camps | both camp rows hold one `user_id`; one registration row, source still the first camp |
| leaves a person saved before this change unlinked | an edit to a row with no `user_id` adds no registration |
| copies nothing for a score to check | N to Q empty when `check_score` is `TRUE` |
| updates its copy when answers are corrected | N and Q hold the new values |
| moves the link when the mobile is corrected | new `user_id`; old row's N to Q empty; old row still there |
| makes no second user when a save is resent | after a failed camp write, one registration row |
| writes nothing for a refused person | no registration row without consent |
| refusal and audit carry no health detail | audit details keys stay `['campId']` |

In `tests/camp-screens.test.ts`: the new person form contains "create my account on this website".
In `tests/camp-api.test.ts`: after a camp sync, `POST /api/check-user` with that number returns the
name and `screening` `{ score: 4, band: 'doctor' }`.

- [ ] **Step 2:** `npx vitest run tests/camp-people.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Open registrations once per batch, only after a person passes the checks.
  Link when there is no current row; for a current row with a `user_id`, `screen` it, or `clear` and
  `link` when the mobile changed; skip rows without a `user_id`. Build the copy from the row's `score`,
  `check_score`, `answers`, `screening_date` and `bandFor(score, config.thresholds)`. Order: audit,
  registrations, camp rows.
- [ ] **Step 4:** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: link camp people to reader accounts (DRNT-55)`

### Task 3: Camp details on the admin Users screen

**Files:**
- Modify: `lib/campPeople.ts` (two reads)
- Modify: `lib/userAnalytics.ts` (`buildUserRows`, `buildUserDetail`, `buildUsersCsv`)
- Modify: `app/api/admin/users/route.ts`, `app/api/admin/users/[id]/route.ts`
- Create: `components/admin/CampVisits.tsx`
- Modify: `components/admin/UsersPanel.tsx`, `components/admin/UsersPanel.module.css`
- Create: `tests/admin-camp-users.test.ts`
- Modify: `tests/coverage-map.test.ts` if it lists components

**Interfaces:**
- Produces:

```ts
export interface CampVisit {
  userId: string; personId: string; screeningDate: string; name: string; score: number; checkScore: boolean;
  campDate: string; phc: string; taluka: string; district: string; followUp: FollowUp;
}
/** Every linked camp entry, newest screening date first. Empty when there is no camp tab. */
export async function listCampVisits(actor: Staff): Promise<CampVisit[]>
// userAnalytics: UserRow.camps: number; UserDetail.camps: CampVisit[]
buildUserRows(data, guide, visits: CampVisit[] = [])
buildUserDetail(data, guide, userId, visits: CampVisit[] = [])
buildUsersCsv(data, guide, visits: CampVisit[] = [])
export default function CampVisits({ visits }: { visits: CampVisit[] })
```

- [ ] **Step 1: Write the failing tests.**

| Test | Assertion |
|---|---|
| counts visits through every user id of a number | `camps` is 2 for a user with one visit on each of two ids |
| gives a user's visits in the detail | name entered, PHC, score and follow-up values present |
| names the camp a user joined through | "Joined via" reads the PHC and date when `source` is a visited camp's id; other sources unchanged |
| exports a count and no health detail | CSV header ends `camps_attended`; no `score`, outcome or remarks |
| admin routes | super admin gets `camps`; manager, camp creator and signed-out get 401 |
| shows a visit | `renderToStaticMarkup` shows date, place, name, score, `VIA`, `Abnormal`, `Pre-Cancer` |
| shows nothing without visits | empty markup |

- [ ] **Step 2:** `npx vitest run tests/admin-camp-users.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Labels come from `FIELD_NAMES`, `RESULT_NAMES` and `OUTCOME_NAMES` in
  `lib/followUp`; outcome through `outcomeOf`, follow-up through `needsFollowUp`. `CampVisits` is a
  "Camps" section in the drawer, one card per entry. The list shows a "Camp" tag, with the number when
  above 1, on phone cards and table rows. `buildUserRows` and `buildUserDetail` give a
  camp-id `source` as `Camp: <PHC>, <date>`; the CSV keeps the id. The list route answers with visits read as the signed-in
  super admin (`getStaff()`).
- [ ] **Step 4:** `npm run check` (in a copy if `pgrep -f "next dev"` finds a server). Expected: PASS.
- [ ] **Step 5:** Browser check with faked APIs at 375px and 1280px: tag, drawer section, no sideways
  scrolling, no page errors.
- [ ] **Step 6: Commit** `feat: show camp results on the admin Users screen (DRNT-55)`

## After the build

Manual check on the real site with a test number: add a person at a camp, sync, confirm the
`registrations` row, sign in on another browser with the number, and open the user in Admin.
