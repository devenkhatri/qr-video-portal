# DRNT-43 Recommended Tests Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The admin can add, edit, remove and reorder the recommended screening tests.

**Architecture:** The admin edits a draft of the whole list and saves it in one audited write. All Sheet access for
this sits in one file, so DRNT-40 can swap it for Supabase. The reader side changes only in how blank languages read.

**Tech Stack:** Next.js App Router, TypeScript, Google Sheets API, Supabase audit log, Vitest with the fake Sheet.

**Spec:** `docs/superpowers/specs/2026-12-24-drnt-43-recommended-tests-editor-design.md`

## Global Constraints

- At least one language per test; 500 characters at most per language.
- Blank language: first filled of Gujarati, Hindi, English (the `LANGUAGES` order).
- Writes use `valueInputOption: 'RAW'`; clear the screening config cache after a save.
- Audit action `screening_tests.update`, written before the Sheet; if it fails, nothing is saved.
- Empty list: readers see the built-in tests in `lib/screening.ts`. Do not edit those values.
- The "who" line (`who_*`) is DRNT-44 and is not touched.
- Work on branch `feat/drnt-43-recommended-tests`. No push or PR without the user asking.

## Review Focus

1. A Sheet row with only a note in an extra column and no test text: a save must not destroy it.
2. A shorter list, or a Sheet with blank rows in the middle: no old test may linger below the new list.
3. Text starting with `=`: stored as typed, not as a formula.
4. Audit log unavailable: nothing is written to the Sheet.
5. A tab with only `test_en`: saving adds `test_gu` and `test_hi` without moving existing columns.

---

### Task 0: Start the ticket

- [ ] **Step 1:** `git checkout -b feat/drnt-43-recommended-tests` and commit the spec and this plan.
- [ ] **Step 2:** Comment on DRNT-43 with the task list (Tasks 1 to 3) and these assumptions: whole-list save,
  blank-language fallback (changes what readers see for existing blank cells), 409 on a stale save.
- [ ] **Step 3:** Move DRNT-43 Open → Triaged (transition 2) → Work in progress (transition 3).

---

### Task 1: Readers see every test in every language

**Files:**
- Modify: `lib/screeningConfig.ts` (`parseTests`, header comment)
- Test: `tests/screening.test.ts`

**Interfaces:**
- Produces: `parseTests(values, settings): RecommendedTestsByLang`, signature unchanged.

- [ ] **Step 1: Replace the test "reads the tests per language, skipping blank cells…"**

```ts
it('lists every test in every language, borrowing Gujarati, then Hindi, then English for a blank cell', () => {
  const tests = parseTests(
    [['test_gu', 'test_hi', 'test_en'], ['g1', '', 'e1'], ['', '', ''], ['', 'h2', 'e2'], ['', '', 'e3']],
    { who_en: 'Everyone over 40' },
  );
  expect(tests.gu).toEqual({ who: C.tests.gu.who, tests: ['g1', 'h2', 'e3'] });
  expect(tests.hi).toEqual({ who: C.tests.hi.who, tests: ['g1', 'h2', 'e3'] });
  expect(tests.en).toEqual({ who: 'Everyone over 40', tests: ['e1', 'e2', 'e3'] });
});

it('keeps the built-in tests when the tab has none', () => {
  expect(parseTests([['test_gu', 'test_hi', 'test_en']], {})).toEqual(C.tests);
});
```

- [ ] **Step 2:** `npx vitest run tests/screening.test.ts` → the first new test FAILS.
- [ ] **Step 3:** In `parseTests`, keep rows with text in any language, then map each language over those rows
  with the fallback. Update the file's header comment for `screening_tests`.
- [ ] **Step 4:** Run the same command → all PASS.
- [ ] **Step 5:** Commit `feat: show every recommended test in every language (DRNT-43)`.

---

### Task 2: Admin data layer and route

**Files:**
- Create: `lib/screeningTestsAdmin.ts`, `app/api/admin/screening/tests/route.ts`
- Modify: `types/screeningAdmin.ts`, `tests/coverage-map.test.ts`
- Test: `tests/screening-tests-admin.test.ts`

**Interfaces:**
- Produces:
  - `interface AdminTest { text: Record<Lang, string>; source?: number }` in `types/screeningAdmin.ts`.
    `source` is the test's 0-based position in the loaded list; new tests have none.
  - `listRecommendedTests(): Promise<{ tests: AdminTest[]; readOnlyReason?: string }>` (each with `source`)
  - `cleanTestList(value: unknown): AdminTest[]` (throws `ContentError`)
  - `saveRecommendedTests(tests: AdminTest[], expected: unknown, ip: string | null): Promise<void>`
  - Route `/api/admin/screening/tests`: `GET` returns the list result; `PUT` body `{ tests, expected }`
    returns `{ success: true }`.

- [ ] **Step 1: Write the failing tests.** Copy the mocks, `beforeEach` reset and `request` use from
  `tests/screening-admin.test.ts`. Seed and helpers:

```ts
const TAB = 'screening_tests';
const HEADER = ['test_gu', 'test_hi', 'test_en', 'note'];
beforeEach(() => fakeSheet.seed(TAB, [HEADER, ['g1', 'h1', 'e1', 'n1'], ['g2', '', 'e2', 'n2']]));
const list = async () => (await (await GET()).json()) as { tests: AdminTest[]; readOnlyReason?: string };
const save = async (tests: unknown, expected?: unknown) => {
  const res = await PUT(request('/api/admin/screening/tests', {
    method: 'PUT', body: { tests, expected: expected ?? (await list()).tests }, headers: { 'x-forwarded-for': '1.2.3.4' },
  }));
  return { status: res.status, body: await res.json() };
};
const t = (en: string, source?: number) => ({ text: { gu: '', hi: '', en }, ...(source === undefined ? {} : { source }) });
```

  Cases and assertions:
  - `lists tests in Sheet order with blank cells left blank`: second test is `{ gu: 'g2', hi: '', en: 'e2' }`, `source: 1`.
  - `rejects %s without writing or auditing` (`it.each`): text blank in all languages; 501 characters;
    `tests` not an array; `source` 9; the same `source` twice. Each is 400, `fakeSheet.writes` and
    `fakeSupabase.audit` are empty.
  - `reorders, edits, adds and removes in one write, keeping extra columns with their row`: from
    `[a, b]` save `[b, { ...a, text: { ...a.text, en: 'changed' } }, t('new')]` → rows are
    `['g2','','e2','n2']`, `['g1','h1','changed','n1']`, `['','','new','']`; one write; readers'
    `config.tests.hi.tests` equals `['g2', 'h1', 'new']`.
  - `leaves nothing behind when the list gets shorter`: seed with a blank row between two tests, save one →
    `fakeSheet.client` read of `screening_tests!A:Z` has exactly 2 rows.
  - `keeps a row that only has a note`: seed adds `['', '', '', 'remember']`; after a save it is the last row.
  - `saves an empty list, and readers get the built-in tests`: `config.tests` equals `DEFAULT_SCREENING_CONFIG.tests`.
  - `stores text starting with = as typed`: cell is `'=1+1'`.
  - `adds the missing language columns`: seed `[['test_en'], ['e1']]` → header `['test_en','test_gu','test_hi']`.
  - `refuses a save over a list that changed`: stale `expected` → 409, no new writes.
  - `rejects an unchanged list`: 400, no audit.
  - `records before and after`: audit entry has `action: 'screening_tests.update'`, `ip: '1.2.3.4'`,
    `details.before` and `details.after` as arrays of `{ gu, hi, en }`.
  - `writes nothing when the audit log fails` → 503, `fakeSheet.writes` empty.
  - `is read-only when %s` (`it.each`): tab missing; no `test_*` header; Supabase unconfigured. `GET` has
    `readOnlyReason`, `PUT` is 503, no writes.
  - `is editable with headers and no rows`: no `readOnlyReason`, saving `[t('first')]` is 200.
  - `needs an admin`: with `isAdminRequest` false, `GET` and `PUT` are 401 (make the mock switchable).

- [ ] **Step 2:** `npx vitest run tests/screening-tests-admin.test.ts` → FAIL, module not found.
- [ ] **Step 3:** Implement the two files, following `lib/screeningAdmin.ts` and the questions route.
  One `values.update` from `A2`, padded with blank rows and cells to the size of what was there, so leftovers
  are cleared in the same write. Append missing headers as `ensureHeaders` does. Compare `expected` by text only.
  Audit: `targetType: 'screening_tests'`, `targetId: TAB`.
- [ ] **Step 4:** In `tests/coverage-map.test.ts` map both new files to `'screening-tests-admin.test.ts'`.
- [ ] **Step 5:** `npx vitest run` → all PASS.
- [ ] **Step 6:** Commit `feat: admin route to save the recommended tests (DRNT-43)`.

---

### Task 3: Tests view in Admin → Screening

**Files:**
- Create: `components/admin/ScreeningTests.tsx`
- Modify: `lib/screeningDiff.ts`, `components/admin/ConfirmChange.tsx`, `components/admin/ScreeningQuestions.tsx`,
  `components/admin/ScreeningPanel.tsx`, `components/admin/ScreeningQuestions.module.css` (if needed)
- Test: `tests/screening-tests-admin.test.ts`

**Interfaces:**
- Consumes: the route and `AdminTest` from Task 2.
- Produces: `diffTests(before: AdminTest[], after: AdminTest[]): ChangeRow[]`;
  `PendingChange` gains `url: string` and optional `hint: string` (the questions screen passes its current
  URL and hint text).

- [ ] **Step 1: Write the failing tests**

```ts
it('shows the old and new numbered list for each language that changed', () => {
  const a = { text: { gu: 'g1', hi: '', en: 'e1' } };
  const b = { text: { gu: 'g2', hi: '', en: 'e2' } };
  expect(diffTests([a, b], [b, a])).toEqual([
    { label: 'Tests (Gujarati)', before: '1. g1\n2. g2', after: '1. g2\n2. g1' },
    { label: 'Tests (English)', before: '1. e1\n2. e2', after: '1. e2\n2. e1' },
  ]);
});
it('shows an emptied list as empty', () => {
  expect(diffTests([{ text: { gu: '', hi: '', en: 'e1' } }], [])).toEqual([{ label: 'Tests (English)', before: '1. e1', after: '' }]);
});
```

  A language blank in every test of both lists gives no row; a blank among filled ones shows as `2. —`.

- [ ] **Step 2:** `npx vitest run tests/screening-tests-admin.test.ts` → FAIL, `diffTests` is not exported.
- [ ] **Step 3:** Implement `diffTests`. Run again → PASS.
- [ ] **Step 4:** Build `ScreeningTests` (same props as `ScreeningQuestions`): numbered list with up, down,
  edit and remove buttons with `aria-label`s; **Add test**; an inline three-language form; **Discard** and
  **Review & save**, disabled until something changes. A refresh must not silently drop a draft: ask first.
  Always shown: "If this list is empty, readers see the built-in tests. The section is not hidden."
  Warning in the review when empty: "The list is empty. Readers will see the built-in tests."
- [ ] **Step 5:** Add the `tests` segment between Questions and Results in `ScreeningPanel`.
- [ ] **Step 6:** `npm run check` → lint, tests and build pass (run in a copy if `npm run dev` is running).
- [ ] **Step 7:** Look at the view in a browser, desktop and phone width, if admin login works locally; if not,
  say so in the hand-off.
- [ ] **Step 8:** Commit `feat: edit recommended tests from the admin panel (DRNT-43)`.
