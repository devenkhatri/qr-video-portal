# Find a person and camp reports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff can find any person they may see and follow them up, and can produce camp and district reports with a named list (DRNT-55, step 5).

**Architecture:** The hierarchy is filters on the camp list the device already holds. Another creator's people and name or mobile searches are fetched online and never stored on the device. A report is one server answer (camps, people, band limits); the counting is pure functions in the browser, so every number carries the ids behind it and tapping it needs no further request.

**Tech Stack:** Next.js 14.2 App Router, TypeScript, Google Sheets, IndexedDB, Vitest (node).

**Spec:** `docs/superpowers/specs/2027-01-01-drnt-55-camp-module-design.md` (Screens: Find a person; Reports; Audit)

## Global Constraints

- Camp creators see their own camps; managers and super admins see all.
- Per camp, and per district for a date range with totals by taluka and PHC.
- Registered, by sex and age group (under 30, 30-44, 45-59, 60 and over); score bands from the Sheet's limits (0, 1-3, 4 and above); VIA, breast and oral: examined, positive (Abnormal), negative (Normal), pending, not done; tests and opinion by status for those needing follow-up; final outcomes including Pending.
- Named list: serial number, screening date, taluka, village, name, VIA, breast, oral; heading with camp type, date, organiser and supporter. No age, sex or mobile.
- Tapping a number lists those people. Counts and named list download as CSV and print. Each download is recorded. Reports need internet.
- No name, mobile or health detail in an address, the server log or the audit log.
- Every behaviour change has a test; new `lib/` and `app/api/` files go in `tests/coverage-map.test.ts`; tests never touch real data; `npm run check` before done, not while `npm run dev` runs.

## Choices made in this plan (please check)

1. **A date range goes by camp date**, so one camp is never split between two reports.
2. **Exam "pending" and "not done" count only people needing follow-up.** "Examined", "positive" and "negative" count anyone with a result. VIA counts women only (and anyone who has a VIA result).
3. **The named list is per camp** and holds everyone registered in it. A pending exam is blank; VIA shows "—" where it does not apply.
4. **District → Taluka → PHC are filters on the camp list.** Search by name or mobile needs internet; offline it searches only the people on the device.
5. **Another creator's people are fetched online and not kept on the device.** They can be edited and followed up; changes queue as usual.
6. **The server records a download or print before the file is made.** If it cannot record, nothing downloads.
7. **Two small leftovers from step 4 are included:** the phone-storage upgrade guard, and "Tests done" text staying visible under "Not needed".
8. **Reports count camp entries, not reader accounts.** Someone screened at two camps counts twice in a district report. Accounts are shared by mobile number, so counting them would merge relatives.

## Review Focus

- A name starting with `=`, `+`, `-` or `@` opens in Excel as text, not a formula. (Task 2)
- District, taluka and PHC typed with different capitals or spaces count as one place. (Tasks 2, 5)
- A camp creator asking for another creator's camp, by id, search or district report, gets nothing of it. (Task 1)
- A fetched person's follow-up saved, synced, then reopened shows the new values, not the list fetched before. (Task 4)
- A camp or range with no people shows zeros and an empty list, and downloads without error. (Tasks 2, 6)

---

### Task 1: Server reads, search and download record

**Files:**
- Modify: `lib/campPeople.ts`, `app/api/camp/people/route.ts`
- Create: `app/api/camp/people/search/route.ts`, `app/api/camp/reports/route.ts`, `app/api/camp/reports/download/route.ts`, `lib/campReportData.ts`
- Test: `tests/camp-people.test.ts`, `tests/camp-api.test.ts`, `tests/coverage-map.test.ts`

**Interfaces:**
- Produces:
  - `listCampPeople(actor, campId): Promise<DevicePersonData[]>` (404 'No such camp.'); `GET /api/camp/people?as=&camp=` → `{ people }`
  - `searchPeople(actor, query: unknown): Promise<DevicePersonData[]>`: at least 3 characters (400 'Type at least 3 letters or digits.'), name contains (ignoring case) or mobile contains, up to 50; `POST /api/camp/people/search` `{ as, q }` → `{ people }`
  - `type ReportScope = { campId: string } | { district: string; from: string; to: string }`
  - `reportData(actor, scope): Promise<{ camps: Camp[]; people: DevicePersonData[]; bands: { screen: number; doctor: number } }>`; `POST /api/camp/reports` `{ as, scope }`
  - `recordDownload(actor, scope, kind: 'counts' | 'names', ip)`: audit `camp_report.counts` / `camp_report.names`, details `{ scope }` with ids, district and dates only; `POST /api/camp/reports/download` `{ as, scope, kind }` → `{ ok: true }`

- [ ] **Step 1: Write the failing tests:** `lists one camp's people to whoever may see it`, `a creator gets nothing of another's camp by id, search or district`, `searches by part of a name or mobile`, `refuses a search of fewer than 3 characters`, `a district report takes camps by date, ignoring capitals`, `a report holds no answers`, `records a download before answering, and refuses if it cannot`, `keeps the search text out of the server log and the audit log`; in `camp-api`, 401 and wrong `as` for the new routes.
- [ ] **Step 2: Run `npx vitest run tests/camp-people.test.ts tests/camp-api.test.ts`.** Expected: new tests FAIL.
- [ ] **Step 3: Implement.** One read of each tab per request.
- [ ] **Step 4: Run those plus `tests/coverage-map.test.ts`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: read camp people for finding and reports (DRNT-55)`

---

### Task 2: Counting and files

**Files:**
- Create: `lib/campReport.ts` (no server imports)
- Modify: `lib/followUp.ts` (export `effective(f: FollowUp): FollowUp`, now repeated in the form and list), `components/camp/FollowUpForm.tsx`, `components/camp/PeopleList.tsx`
- Test: `tests/camp-report.test.ts`, `tests/coverage-map.test.ts`

**Interfaces:**
- Produces:
  - `interface Count { label: string; ids: string[] }`, `interface Section { title: string; counts: Count[] }`
  - `summarise(people, bands): Section[]`: titles 'Registered', 'Sex', 'Age', 'Score', 'VIA exam', 'Breast exam', 'Oral exam', 'Tests', 'Oncologist opinion', 'Final outcome'
  - `byPlace(camps, people): { taluka: string; phc: string; ids: string[] }[]`
  - `namedRows(camp, people): string[][]` (header row first), sorted by screening date then name
  - `toCsv(rows: string[][]): string`: UTF-8 BOM, CRLF, quoted, and a leading `'` before a cell starting `= + - @`, tab or CR

- [ ] **Step 1: Write the failing tests:** one fixture of invented people covering `counts by sex and age at the boundaries 29/30, 44/45, 59/60`, `bands the score by the Sheet's limits`, `counts pending only among those needing follow-up`, `counts a result for someone whose score says none`, `counts VIA for women and anyone with a VIA result`, `counts pending outcomes`, `one place typed two ways is one row`, `names no age, sex or mobile in the named list`, `writes a formula-like name as text`, `gives zeros and a header only for nobody`.
- [ ] **Step 2: Run `npx vitest run tests/camp-report.test.ts`.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run it with `tests/coverage-map.test.ts` and `tests/camp-screens.test.ts`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: camp report counts and files (DRNT-55)`

---

### Task 3: Step 4 leftovers

**Files:** `lib/campDevice.ts`, `components/camp/FollowUpForm.tsx`; tests `tests/camp-screens.test.ts`

- [ ] **Step 1: Write the failing test** `keeps Tests done on screen while it has text`.
- [ ] **Step 2: Run `npx vitest run tests/camp-screens.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement**, and create `followUps` only `if (event.oldVersion < 3)` (no test can fail for this today; the existing upgrade tests must stay green).
- [ ] **Step 4: Run with `tests/camp-device.test.ts`.** Expected: PASS.
- [ ] **Step 5: Commit** `fix: camp follow-up leftovers (DRNT-63)`

---

### Task 4: Open another creator's camp

**Files:** `components/camp/CampApp.tsx`, `components/camp/PeopleList.tsx`, `lib/campSync.ts`; tests `tests/camp-sync.test.ts`, `tests/camp-screens.test.ts`

**Interfaces:**
- Produces: `fetchCampPeople(send, userId, campId): Promise<DevicePersonData[] | null>`; `withFetched(device: DevicePerson[], fetched: DevicePersonData[] | null): DevicePerson[]` (a device entry wins over the fetched one of the same id).

- [ ] **Step 1: Write the failing tests:** `fetches a camp's people without storing them`, `answers null when offline`, `an unsent entry on the device wins over the fetched one`, `says the list needs internet when it could not be fetched`.
- [ ] **Step 2: Run both files.** Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Fetch when a camp not created by this user is opened, and again after each sync while it is open.
- [ ] **Step 4: Run both files.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: follow up people in any camp you may see (DRNT-55)`

---

### Task 5: Find a person

**Files:** Create `components/camp/FindPerson.tsx`; modify `components/camp/CampList.tsx`, `CampApp.tsx`, `StaffPanel.module.css`; tests `tests/camp-screens.test.ts`, `tests/camp-sync.test.ts`

**Interfaces:**
- Produces: `filterCamps(camps, { district, taluka, phc }): DeviceCamp[]` and `placeOptions(camps, choice)` in `lib/campReport.ts`; `findPeople(send, userId, query, device): Promise<{ people: DevicePersonData[]; onlyDevice: boolean }>` in `lib/campSync.ts`.

Behaviour: District, Taluka and PHC selects above the camp list, each narrowing the next. A search box for name or mobile; results show name, mobile, camp date and PHC; tapping opens that camp with that person first.

- [ ] **Step 1: Write the failing tests:** `narrows camps by district, taluka and PHC, ignoring capitals`, `offers only places inside the one chosen`, `searches the server`, `searches the device when offline and says so`, `lists results with their camp`.
- [ ] **Step 2: Run the files.** Expected: new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: find a camp person (DRNT-55)`

---

### Task 6: Report screens

**Files:** Create `app/camp/reports/page.tsx`, `components/camp/Reports.tsx`, `ReportView.tsx`, `Reports.module.css`; modify `CampList.tsx` (Report link on synced camps, when online), `CampApp.tsx` (Reports link); test `tests/camp-screens.test.ts`

**Interfaces:** Consumes Tasks 1 and 2. `ReportView` props `{ scope, camps, people, bands, onRecord(kind): Promise<string | null> }`.

Behaviour: `/camp/reports` asks for district and dates, or opens a camp's report from `?camp=<id>`. Numbers are buttons that list those people (name, mobile, camp). "Download counts", "Download names" (camp only) and "Print" record first, then make the file or open the print window. Print shows the heading and tables without buttons. Signed out goes to sign-in, as the Staff page does.

- [ ] **Step 1: Write the failing tests:** `shows each section with its numbers`, `heads the named list with camp type, date, organiser and supporter`, `shows zeros for a camp with nobody`, `offers the named list for a camp only`.
- [ ] **Step 2: Run the file.** Expected: new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run it.** Expected: PASS.
- [ ] **Step 5: Check in a browser** at 375 and 1280 wide with faked APIs: filter, search, open another creator's camp and record a follow-up, camp and district report, tap a number, download both files, print preview.
- [ ] **Step 6: Commit** `feat: camp and district reports (DRNT-55)`

---

### Task 7: Documents and full check

- [ ] **Step 1:** README (Find a person, Reports) and the spec (step 5 built; choices under "Settled while building step 5"; remove "until step 5" notes). End this plan with phone checks.
- [ ] **Step 2:** `npm run check`. Expected: lint clean, tests pass, build succeeds.
- [ ] **Step 3:** Commit `docs: camp search and reports (DRNT-55)`

---

## Check on a real phone and the live site

Needs two staff accounts: a camp creator, and a manager or super admin.

- [ ] As manager, filter by taluka, then search a test person by part of their name and by mobile.
- [ ] Open a camp the creator made, record a follow-up, and reopen it: the new values show.
- [ ] Turn internet off: the search says it covered only this device.
- [ ] Open a camp report, tap a number, download both files and open them in Excel (Gujarati names readable).
- [ ] Print to PDF from the Print button: black on white, with the named list.
- [ ] Open a district report for a month and compare the total with the camps in it.
- [ ] As camp creator, the district report holds only their own camps.
