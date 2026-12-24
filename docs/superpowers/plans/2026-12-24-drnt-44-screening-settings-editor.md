# Screening Settings Editor (DRNT-44) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native). Steps use checkboxes.

**Goal:** View and change every key of the `screening_settings` tab from Admin → Screening.

**Architecture:** Mirrors DRNT-43: one data file owns the Sheet access, a thin admin route, a draft form reviewed in `ConfirmChange`.

**Tech Stack:** Next.js 14 app router, Google Sheets API, Supabase audit, Vitest with the fake Sheet.

**Spec:** docs/superpowers/specs/2026-12-24-drnt-44-screening-settings-editor-design.md

## Global Constraints
- Keys: `who_gu`, `who_hi`, `who_en` (500 characters at most), `intro_point_male`, `intro_point_female`, `roles` (comma-separated).
- A blank value means the built-in default. Writes use RAW and touch only changed keys.
- Audit action `screening_settings.update` is written before the Sheet; if it fails, nothing is saved.
- Stale save: 409. Not configured / tab or `key`,`value` headers missing: read-only, 503.

## Review Focus
1. A stored intro point that is now hidden: other fields can still be saved.
2. The same key on two rows: both are updated, so the reader parser cannot pick the old one.
3. A key with no row yet: it is appended.
4. Roles re-saved in a different order: "Nothing to change".
5. `Other: <text>` registrations when **Other** is ticked: they are asked to screen.

---

### Task 1: Data layer and route
**Files:** Create `lib/screeningSettingsAdmin.ts`, `app/api/admin/screening/settings/route.ts`, `tests/screening-settings-admin.test.ts`. Modify `types/screeningAdmin.ts`, `tests/coverage-map.test.ts`.

**Produces:**
- `AdminSettings = { who: LangStrings; introPoints: IntroPoints; roles: string[] }` (who and points as stored, `''` when blank; roles as in use)
- `SettingsPoint = { id: string; label: string; hasVideo: boolean }`
- `listScreeningSettings(): Promise<{ settings: AdminSettings; points: SettingsPoint[]; readOnlyReason?: string }>`
- `cleanSettings(value: unknown): AdminSettings` (roles only from `USER_TYPES`, returned in that order)
- `saveScreeningSettings(next: AdminSettings, expected: unknown, ip: string | null): Promise<void>`
- `GET` / `PUT { settings, expected }`, same errors as the tests route.

- [ ] Write tests: list; 401; rejects long text, unknown role, unknown point, unchanged; writes only changed cells; duplicate and missing keys; hidden stored point does not block; no roles ticked stores `''`; 409; audit before/after; audit failure writes nothing; read-only cases; reader config reflects the save (cache cleared).
- [ ] Run `npx vitest run tests/screening-settings-admin.test.ts`: FAIL (module missing).
- [ ] Implement. A point id is accepted if it is `''`, an active point, or the value already stored.
- [ ] Run again: PASS. Add both files to the coverage map. Commit.

### Task 2: Screen
**Files:** Create `components/admin/ScreeningSettings.tsx`. Modify `components/admin/ScreeningPanel.tsx` (4th segment, generic unsaved message), `lib/screeningDiff.ts`, `app/api/admin/screening/route.ts` (`ScreeningSummary.roles: string[]`), tests.

**Produces:** `diffSettings(before: AdminSettings, after: AdminSettings, points: SettingsPoint[]): ChangeRow[]`

- [ ] Test `diffSettings` (changed rows only; blank shown as "Built-in"; role order ignored) and the summary's `roles`. Run: FAIL.
- [ ] Implement both, then the form: same props, load/unsaved/discard pattern as `ScreeningTests`; built-in text shown under blank "who" fields; warning on a flagged point; role-change warning in the review.
- [ ] Results subtitle uses `data.roles.join(' / ')`.
- [ ] Run tests: PASS. Commit.

### Task 3: "Other" role matching
**Files:** Modify `lib/screening.ts` (`needsScreening`), `tests/screening.test.ts`.
- [ ] Test: `needsScreening('Other: Driver', ['Other'])` is true; `needsScreening('Other: Driver', ['Normal Person'])` is false. Run: FAIL.
- [ ] Implement (learning mode: the user writes this body). Run: PASS.
- [ ] `npm run check` (in a copy if `npm run dev` is running). Commit, push, PR.
