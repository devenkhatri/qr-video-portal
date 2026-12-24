# DRNT-43: edit the recommended tests from the admin

## Intent
Nobody should need direct access to the Google Sheet. The admin must manage the whole `screening_tests` tab.
This is medical advice shown to readers, so every change is confirmed and audited.

## Goals
- Admin → Screening gets a **Tests** view: the list in reader order; add, edit, remove, reorder.
- Each test has Gujarati, Hindi and English text; at least one is required (500 characters at most).
- A blank language shows another language's text (first filled of Gujarati, Hindi, English), as questions do.

## Non-goals
- The "who should get tested" line and other screening settings (DRNT-44).
- Result bands, and the Supabase move itself (DRNT-40).
- An id column in the Sheet.

## Approaches
- **A. Save the whole list at once (picked).** Edit a draft, review before and after, confirm. One write and
  one audit entry, easy reordering, no new column. Unsaved edits are not live, and a stale draft must be redone.
- **B. Save each action, like questions.** Familiar, but needs an id column and confirms every arrow click.

## Design

### Reading (`lib/screeningConfig.ts`, `parseTests`)
- A row with text in any language is a test. Every language lists every test, borrowing text where blank.
- No tests at all: every language keeps the built-in list (`lib/screening.ts`), as today.
- **Behaviour change:** today a blank cell is skipped, and a language with no cells gets the built-in list.
  The test "reads the tests per language, skipping blank cells…" in `tests/screening.test.ts` changes to match.

### Admin data (`lib/screeningTestsAdmin.ts`, the only file that touches the Sheet)
- List returns the tests in Sheet order, with blank cells left blank.
- Save takes the new list and the list the admin loaded. If the Sheet differs from the loaded list: 409.
- Unknown columns stay with their row. Entirely blank rows are dropped.
- Audit `screening_tests.update` with the before and after lists is written first; if it fails, nothing is saved.
- One RAW write covers the old and new rows (leftovers blanked), then the screening config cache is cleared.
- An unchanged list is rejected.
- Read-only, with a reason, when Sheets or Supabase is not configured or the tab or its `test_*` headers are
  missing. A tab with headers and no rows is editable.

### Route (`app/api/admin/screening/tests/route.ts`)
- `GET` and `PUT`, admin only, with the same error responses as the questions route.

### Screen
- Third segment in `ScreeningPanel`: Questions | Tests | Results.
- Numbered list with up, down, edit and remove; **Add test**; **Discard** and **Review & save**.
- The list always says that an empty list shows readers the built-in tests and does not hide the section.
- Review reuses `ConfirmChange` (which takes the save URL), showing the old and new numbered list for each
  language that changes, with a warning when the new list is empty.

## Testing
Route and validation tests against the fake Sheet, updated `parseTests` expectations, both new files in
`tests/coverage-map.test.ts`, and `npm run check`.

## Left to the builder
Component layout and styling, and how the edit form opens.
