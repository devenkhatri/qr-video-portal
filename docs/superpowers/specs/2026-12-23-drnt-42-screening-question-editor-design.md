# DRNT-42: edit screening questions from admin

## Intent
Nobody should need edit access to the Google Sheet to change screening questions. The questions and weights
are medical content, so every change is shown before saving and recorded.

## Goals
- Admin lists all questions in the order asked; adds, edits, turns off and on.
- Every column of `screening_questions` can be viewed and changed.
- Each change is written to `admin_audit` with time, IP, before and after.

## Not doing
- Result bands, recommended tests, screening settings (other tickets). Image upload (DRNT-40).
- Deleting questions. Re-scoring past results.
- Reordering (removed for now, 2026-12-23): questions are asked in Sheet row order; new ones go at the end.

## Approaches
- **A, chosen:** save one question at a time to the existing tab; all Sheet access in one module that DRNT-40 replaces.
- B, rewrite the whole tab on save: less code, but one bad save damages every question and two admins overwrite each other.
- C, wait for DRNT-40: no rework, but this High ticket waits.

## Who may edit
Any admin. Dr. Nirav still has to confirm; the ticket is not done until then. A named clinical admin would need
a second password or user accounts, which is not in this design. The one shared password also means the
audit record cannot say which person made a change.

## Design

### Data (`lib/screeningAdmin.ts`)
- One new column, `active`, added to the header row on first save. Blank means on, so the tab works unchanged
  today.
- A new id is one above the highest id in the tab or the built-in set. Ids are never edited or reused.
- Writes use RAW. Columns the editor does not know are kept.
- A save carries the question as the admin last saw it. If the row has changed since, it is refused.
- The last question that is on cannot be turned off (readers would get the built-in 13 back).
- Rows the reader-side parser would skip are listed with the reason, so they can be fixed here.
  Rows sharing an id are shown but cannot be edited.
- If the tab is missing or empty, or Google is not configured, the editor is read-only and says why.

### Validation
Whole-number weight above 0; text in at least one language; `point_id` empty or an existing point, picked from
a list; video links must be YouTube; image links http(s), no spaces or commas, at most 20 per language.

### Audit
The audit entry is written **before** the Sheet. If it cannot be written, nothing is saved. Screening entries
are kept out of the audit list on the Partners screen.

### Readers
- Questions that are off are not asked or scored. The 60-second server cache is cleared after a save
  (other server instances follow within 60 seconds).
- "13" in the intro and banner becomes the live number of questions, in all three languages.
- Admin results label answers using all questions, including ones now off.
- Admin results show Yes/No without per-answer points, since a later weight change would show the wrong
  points. The saved total score is unchanged.

### Screen
Screening tab gets two views: **Results** (as now) and **Questions**. Each question has edit and
on/off. Any change, including on/off, opens a confirm step listing old and new values.

## Tests
New `tests/screening-admin.test.ts` (fake Sheet and fake Supabase): validation, ids, on/off, stale save,
audit written and audit failure blocks the save. Reader side: off questions not asked, results still labelled,
live count. `tests/coverage-map.test.ts` updated; `npm run check` passes.

## Left to the builder
Component layout and styling, route shape, function names.
