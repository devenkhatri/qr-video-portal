# DRNT-42 Screening Question Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Admins add, edit, reorder and turn off screening questions without opening the Google Sheet.

**Architecture:** One server module (`lib/screeningAdmin.ts`) owns all writes to `screening_questions`; DRNT-40 replaces it. The reader-side loader learns `order` and `active`. The admin UI is a second view in the Screening tab.

**Tech Stack:** Next.js App Router, Google Sheets API, Supabase (`admin_audit`), vitest.

**Spec:** docs/superpowers/specs/2026-12-23-drnt-42-screening-question-editor-design.md

**Change, 2026-12-23:** reordering was removed after it was built. Ignore the `order` column, `moveScreeningQuestion` and the up/down buttons below; the spec is current.

## Global Constraints
- Writes use `valueInputOption: 'RAW'`; unknown columns are kept.
- Ids are never edited or reused: new id = 1 + highest of tab ids and built-in ids.
- The audit entry is written before the Sheet; if it cannot be written, nothing is saved.
- No change to built-in questions, weights or bands.
- Tests use the fake Sheet and fake Supabase only.
- Not committed until the user asks.

## Review Focus
- Turning off (or an all-off tab): the last question that is on must stay on.
- A reader part way through when a question is added: the page reloads and resumes, not a dead-end error.
- A device holding the old client config (no `questionCount`): banner shows a number, never `{count}`.
- A tab with no `order`/`active` columns: same questions, same order as today.
- A hand-typed bad row: listed with its reason, never dropped from the editor.

---

### Task 1: Reader side understands order and off
**Files:** Modify `lib/screeningConfig.ts`, `lib/screening.ts`, `app/api/admin/screening/route.ts`; Test `tests/screening.test.ts`

**Interfaces — Produces:** `parseQuestions(values, opts?: { includeOff?: boolean }): ScreeningQuestion[]`; `ScreeningConfig.allQuestions: ScreeningQuestion[]`.

- [ ] Tests: `parseQuestions` sorts by `order` (blank = row position); `active: FALSE` rows are excluded, and included with `includeOff`; a tab without those columns keeps row order; admin results label an answer to an off question.
- [ ] Run `npx vitest run tests/screening.test.ts`: FAIL.
- [ ] Implement; admin results route uses `config.allQuestions`.
- [ ] Run again: PASS.

### Task 2: Strict audit
**Files:** Modify `lib/apiLog.ts`, `tests/helpers/fakeSupabase.ts`; Test `tests/screening-admin.test.ts` (new)

**Interfaces — Produces:** `writeRequiredAudit(entry): Promise<void>` (throws `LogStoreError` when Supabase is missing or errors); `logAdminAudit` target types include `'screening_question'`. `getRecentAudit` excludes `screening_question`. `fakeSupabase.audit: Row[]`.

- [ ] Tests (through Task 3's functions): an entry carries `before` and `after`; `fakeSupabase.down` means the save rejects and `fakeSheet.writes` is `[]`.

### Task 3: Data module and route
**Files:** Create `types/screeningAdmin.ts`, `lib/screeningAdmin.ts`, `app/api/admin/screening/questions/route.ts`; Modify `tests/coverage-map.test.ts`; Test `tests/screening-admin.test.ts`

**Interfaces — Produces:**
```ts
interface AdminScreeningQuestion { id: number; order: number; active: boolean; weight: string; text: LangStrings;
  pointId: string; imagesOnly: boolean; imageUrls: LangImages; videoUrls: LangStrings; problem?: string; locked?: boolean }
interface QuestionInput { weight: number; text: LangStrings; pointId: string; imagesOnly: boolean; imageUrls: LangImages; videoUrls: LangStrings }

listScreeningQuestions(): Promise<{ questions: AdminScreeningQuestion[]; readOnlyReason?: string }>
cleanQuestionInput(body: unknown, pointIds: Set<string>): QuestionInput
createScreeningQuestion(input, ip): Promise<number>
updateScreeningQuestion(id, input, expected: AdminScreeningQuestion, ip): Promise<void>
setScreeningQuestionActive(id, active: boolean, expected, ip): Promise<void>
moveScreeningQuestion(id, direction: 'up' | 'down', expectedIds: number[], ip): Promise<void>
```
Errors are `ContentError` (400 invalid, 404 unknown, 409 stale or last-on, 503 read-only).
Route: GET `{questions, points: {id, label}[], readOnlyReason?}`; POST `{data}`; PUT `{id, data, expected}`; PATCH `{id, active, expected}` or `{id, direction, expectedIds}`.
Audit actions: `screening_question.create|update|on|off|move`.

- [ ] Tests: validation rejects weight `0`/`1.5`, no text, unknown `pointId`, non-YouTube video, image link with a space; new id is 14 after built-ins and is not reused after turning 14 off; missing `order`/`active` headers are added; a `=1+1` text is stored as typed; stale `expected` gives 409 with no write; last-on cannot be turned off; move renumbers 1..n; bad and duplicate rows are listed with `problem`; missing tab gives `readOnlyReason`; readers see a save at once.
- [ ] Run: FAIL. Implement. Run `npx vitest run`: PASS.

### Task 4: Live question count
**Files:** Modify `lib/screening.ts` (`{count}` in `intro`, `bannerText`, gu/hi/en), `lib/screeningClientConfig.ts`, `app/api/screening/config/route.ts`, `components/ScreeningBanner.tsx`, `app/screening/ScreeningClient.tsx`; Test `tests/screening.test.ts`

**Interfaces — Produces:** `ClientScreeningConfig.questionCount: number`; `withCount(text: string, count: number): string` in `lib/screening.ts`.

- [ ] Tests: config route returns the number of questions that are on; a stored config without `questionCount` reads as 13; `withCount` leaves no `{count}` in any language.
- [ ] Run: FAIL. Implement; a 400 on submit reloads the page. Run: PASS.

### Task 5: Admin screen
**Files:** Create `lib/screeningDiff.ts`, `components/admin/ScreeningQuestions.tsx`, `components/admin/ScreeningQuestionEditor.tsx`, `components/admin/ConfirmChange.tsx`; Modify `components/admin/ScreeningPanel.tsx`, `tests/coverage-map.test.ts`; Test `tests/screening-admin.test.ts`

**Interfaces — Produces:** `diffQuestion(before: QuestionInput | null, after: QuestionInput): { label: string; before: string; after: string }[]`; `changeWarnings(before, after): string[]` (returns `[]`; extra confirm-step warnings go here).

- [ ] Tests: `diffQuestion` lists only changed fields, per language; a new question lists every filled field.
- [ ] Run: FAIL. Implement the diff, then the screen: Results | Questions views; edit, up, down, on/off; confirm step before every change; read-only notice. Results show Yes/No without points and only the questions that were answered.

### Task 6: Verify
- [ ] `npm run check`: lint, tests, build pass.
- [ ] Update `README.md` where it describes editing screening questions.
