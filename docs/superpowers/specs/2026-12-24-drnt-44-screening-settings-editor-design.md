# DRNT-44: edit the screening settings from the admin

## Intent
Nobody should need direct access to the Google Sheet. The admin must view and change every key in
`screening_settings`. Changes affect who is asked to screen and what they see, so each is confirmed and audited.

## Goals
- Admin → Screening gets a **Settings** view: Questions | Tests | Settings | Results.
- One form: the "who should get tested" line (Gujarati, Hindi, English, 500 characters at most), an intro point
  picker for men and for women, and tick boxes for the registration user types. **Review & save** shows old and new.

## Non-goals
- Changing the built-in values, result bands, or the Supabase move (DRNT-40).

## Approaches
- **A. Save the whole form at once (picked).** One review step and one audit entry; matches the Tests view.
- **B. Save each field.** Smaller changes, but six separate confirm steps.

## Design
- A blank "who" line stores nothing, so readers see the built-in text. The form shows the text in use.
- With no role ticked, the two built-in roles apply.
- Ticking **Other** includes every "Other: …" registration (today roles match exactly, so it would match none).
- A role already in the Sheet that is not a registration user type is shown, and is removed on the next save.
- The point picker shows titles and marks points with no video. A saved point that is hidden or deleted is flagged.
- A save writes only the changed keys (RAW). Other rows and columns in the tab are left alone.
- The save carries the values the admin loaded. If the Sheet differs: 409.
- `admin_audit` gets `screening_settings.update` with before and after, written first; if it fails, nothing is saved.
- The screening config cache is cleared after a save. A role change shows a note before saving.
- Read-only, with a reason, when Sheets or Supabase is not configured or the tab or its `key`/`value` headers are missing.
- The Results view's fixed "Normal Person / Relative users" text lists the roles in use.
- All Sheet access is in `lib/screeningSettingsAdmin.ts`, so DRNT-40 replaces only that file.

## Testing
Route and validation tests against the fake Sheet, both new files in `tests/coverage-map.test.ts`, `npm run check`.

## Left to the builder
Component layout and styling.
