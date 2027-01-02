# DRNT-65 Staff Light Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native execution is this repo's default; use subagents only if the user asks). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a light theme with a switch, a phone side menu and phone-first layouts to the admin and camp screens.

**Architecture:** Typed colours become CSS variables whose dark values equal today's. A light block, limited to pages that contain `data-staff`, overrides them. A small inline script sets `data-theme` on `<html>` before first paint.

**Tech Stack:** Next.js 14.2 App Router, React 18, CSS modules, chart.js 4, vitest 3 (node environment, no DOM).

**Spec:** `docs/superpowers/specs/2027-01-02-drnt-65-staff-light-theme-design.md`

## Global Constraints

- Public pages must look exactly as today. The dark theme must look exactly as today.
- No wording changes. The only new strings are labels for the switch and menu. Screening content untouched.
- `public/camp.webmanifest` stays dark. The theme is saved per device only, in `localStorage` key `theme`.
- Tap targets at least 44px. Light text contrast at least 4.5:1. No sideways page scroll at 360, 390, 768, 1280px.
- New or rewritten CSS is phone-first (`min-width` queries). No new npm dependencies.
- `npm run check` before a stage is called done; run it in a copy of the repo if `npm run dev` is running.
- Never delete or weaken a test to pass it. Tests and screenshots use no real data.
- A new file in `lib/` is listed in `tests/coverage-map.test.ts`.
- Push and open a pull request only when the user asks.

## Review Focus

1. Side menu open, then the screen widens past 768px (rotate a phone or tablet): the menu closes and the page stays clickable. (Task 6)
2. Storage blocked or throwing: the switch still works for the visit, and the page does not crash. (Tasks 3, 5)
3. A saved value that is neither `light` nor `dark`: follow the phone. (Task 3)
4. Moving from a light staff screen to a public page in the same tab: the public page is dark. (Task 4)
5. A phone holding the old offline camp page: after the update it still opens without internet, and shows the switch from the second online visit. (Task 5)

## Task 0: Start the ticket

- [ ] Post a comment on DRNT-65 listing Tasks 1 to 7 and these assumptions: desktop navigation unchanged; sign-in page has no switch; installed app splash stays dark.
- [ ] Move DRNT-65 Open → Triaged (transition 2) → Work in progress (transition 3). Check with `listJiraIssueTransitions` first; DRNT-65 is a New Feature.
- [ ] `git checkout -b feat/drnt-65-theme-colours`, then commit the spec and this plan.

Stage 1 is Tasks 1-2, Stage 2 is Tasks 3-5 (branch `feat/drnt-65-light-theme`), Stage 3 is Tasks 6-7 (branch `feat/drnt-65-side-menu`). Each branch starts from the one before.

---

## Stage 1: convert colours, no visible change

### Task 1: Stylesheet colours

**Files:**
- Create: `tests/helpers/colours.ts`, `tests/theme-colours.test.ts`
- Modify: `app/globals.css`, and the CSS list `STAFF_CSS` below

**Interfaces:**
- Produces: `STAFF_CSS: string[]`; `rootTokens(css: string): Record<string,string>` (first `:root` block); `resolvedColours(css: string, tokens): string[]` (every colour in source order as `r,g,b,a`, after substituting `var()` recursively and evaluating `calc(a * b)`); `typedColours(css: string): string[]` (literals left outside comments and `@media print`).
- `STAFF_CSS` = `components/ui.module.css`, `components/QrModal.module.css`, `components/FloatingActions.module.css`, `app/admin/login/login.module.css`, `app/camp/camp.module.css`, and every `.module.css` in `components/admin/` and `components/camp/` (read the two folders, so new files are covered).

- [ ] **Step 1: Write the helper and the "nothing changed" tests, before touching any CSS**

```ts
const tokens = () => rootTokens(read('app/globals.css'));

it.each(STAFF_CSS)('%s keeps its dark colours', file => {
  expect(resolvedColours(read(file), tokens())).toMatchSnapshot();
});

// Public pages use these too
it('keeps the existing shared settings', () => {
  const t = tokens();
  expect(Object.fromEntries(EXISTING.map(n => [n, resolvedColours(t[n], t)]))).toMatchSnapshot();
});
```

`EXISTING` is the list of `--color-*`, `--gradient-*` and `--shadow-*` names in `:root` today, typed out in the test. Also unit-test the helper: `#fff` → `255,255,255,1`; `rgb(var(--a) / calc(0.5 * var(--k)))` with `--a: 1 2 3`, `--k: 1` → `1,2,3,0.5`.

- [ ] **Step 2: Record the snapshot on the unchanged CSS**

Run: `npx vitest run tests/theme-colours.test.ts`. Expected: PASS, snapshot written. Commit test and snapshot now.

- [ ] **Step 3: Add the failing guard test**

```ts
it.each(STAFF_CSS)('%s has no typed colours', file => {
  expect(typedColours(read(file))).toEqual([]);
});
```

Run again. Expected: FAIL, listing literals.

- [ ] **Step 4: Add the settings to `:root` in `app/globals.css` and replace every literal**

Channel settings (space-separated, used as `rgb(var(--rgb-primary) / 0.35)`):

| Setting | Dark | Setting | Dark |
|---|---|---|---|
| `--rgb-bg` | `10 15 30` | `--rgb-accent` | `155 89 182` |
| `--rgb-surface` | `17 24 39` | `--rgb-success` | `46 204 113` |
| `--rgb-surface-2` | `26 34 54` | `--rgb-error` | `231 76 60` |
| `--rgb-bar` | `14 20 36` | `--rgb-warning` | `243 156 18` |
| `--rgb-primary` | `79 156 249` | `--rgb-overlay` (white washes) | `255 255 255` |
| `--rgb-primary-dark` | `43 126 232` | `--rgb-shadow` (black shadows) | `0 0 0` |
| `--rgb-scrim` (pop-up backdrops) | `3 6 14` | | |

Black backdrops that are not `3,6,14` use `--rgb-shadow`. Existing `--color-*`, `--gradient-*` and `--shadow-*` settings are rewritten on top of the channels.

Strength multipliers, both `1` in dark: `--glow-k` (coloured glows: `calc(0.35 * var(--glow-k))`) and `--shadow-k` (black drop shadows).

Solid settings:

| Literal | Setting |
|---|---|
| `#fff` text on a coloured button | `--color-on-primary` |
| `#f9fafb` / `#9ca3af` / `#6b7280` | existing `--color-text` / `-muted` / `-dim` |
| `#d1d5db` | `--color-text-soft` |
| `#58d68d` / `#f5b041` / `#ff9d92` | `--color-success-text` / `--color-warning-text` / `--color-error-text` |
| `#7fe0a8` / `#f8c471` / `#ff7b6e` / `#b9d6fb` | `--color-success-soft` / `--color-warning-soft` / `--color-error-strong` / `--color-primary-soft` |
| `#0d1628` / `#2a3140` / `#8a8f98` | `--color-bg-mid` / `--color-surface-3` / `--color-neutral` |
| `#c0392b` / `#a93226` / `#06210f` | `--color-danger` / `--color-danger-hover` / `--color-on-success` |

`#fff` that must stay white in both themes (the backing behind a QR code) becomes `--color-qr-paper`. A literal not covered here gets a new `--color-<purpose>` with its exact value. Leave `@media print` blocks as they are.

- [ ] **Step 5: Run the tests**

Expected: PASS with **no snapshot change**. A snapshot difference is a mistake in the conversion: fix the CSS, never run `-u`.

- [ ] **Step 6: Commit** `refactor: staff stylesheet colours become shared settings (DRNT-65)`

### Task 2: Colours typed in components

**Files:**
- Create: `components/admin/useChartColours.ts`
- Modify: `components/admin/{AnalyticsPanel,InsightsPanel,ApiUsagePanel,ScreeningPanel}.tsx`, `app/globals.css`, `tests/theme-colours.test.ts`

**Interfaces:**
- Produces: `useChartColours(): ChartColours`, where `ChartColours = { text: string; grid: string; primary: string; success: string; warning: string; error: string; accent: string; unknown: string; palette: string[] }`, read with `getComputedStyle(document.documentElement)` from `--chart-*` settings. Returns today's literals as defaults where `document` is missing. Also sets `ChartJS.defaults.color` and `.borderColor`.

- [ ] **Step 1: Extend the guard test** to `components/admin/*.tsx`, `components/camp/*.tsx`, `app/admin/**/*.tsx`, `app/camp/**/*.tsx`, allowing literals only inside `useChartColours.ts`. Run: FAIL.
- [ ] **Step 2: Convert.** `tone:` values and `--tone` styles become `var(--color-…)` strings (they are only read by CSS). The Insights heat cells become ``rgb(var(--rgb-primary) / ${(share * 0.75).toFixed(2)})``. Chart datasets, grid and default colours come from `useChartColours()`. Add `--chart-text: #9CA3AF`, `--chart-grid: rgba(255,255,255,0.05)`, and `--chart-1`…`--chart-10` with the current `PALETTE` values. `components/QrModal.tsx` is not converted: it draws the printable QR card, which must stay the same in both themes.
- [ ] **Step 3: Run** `npm run check`. Expected: PASS.
- [ ] **Step 4: Compare screenshots** of `/`, a guide page, `/screening`, `/admin` (each section) and `/camp` on this branch and on `main`, at 390 and 1280px, with sample data. Expected: no difference. If signed-in screens cannot be reached without real data, say so and list what was not checked.
- [ ] **Step 5: Commit** `refactor: chart and card colours read shared settings (DRNT-65)`

---

## Stage 2: light theme and switch

### Task 3: Choosing the theme

**Files:**
- Create: `lib/theme.ts`, `tests/theme.test.ts`
- Modify: `app/layout.tsx`, `tests/coverage-map.test.ts` (`'lib/theme.ts': 'theme.test.ts'`)

**Interfaces:**
- Produces: `type Theme = 'light' | 'dark'`; `THEME_KEY = 'theme'`; `resolveTheme(saved: string | null, prefersLight: boolean): Theme`; `THEME_SCRIPT: string`.

- [ ] **Step 1: Write the failing tests**

```ts
expect(resolveTheme('light', false)).toBe('light');
expect(resolveTheme('dark', true)).toBe('dark');
expect(resolveTheme(null, true)).toBe('light');
expect(resolveTheme(null, false)).toBe('dark');
expect(resolveTheme('blue', true)).toBe('light');

// the inline script, run with stand-ins for the browser
const run = (getItem: () => string | null, prefersLight: boolean) => {
  const dataset: Record<string, string> = {};
  new Function('localStorage', 'matchMedia', 'document', THEME_SCRIPT)(
    { getItem }, () => ({ matches: prefersLight }), { documentElement: { dataset } });
  return dataset.theme;
};
expect(run(() => 'dark', true)).toBe('dark');
expect(run(() => null, true)).toBe('light');
expect(run(() => { throw new Error('blocked'); }, true)).toBe('light');
```

- [ ] **Step 2: Run** `npx vitest run tests/theme.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** The script reads storage inside its own `try`, and asks `matchMedia('(prefers-color-scheme: light)')`. In `app/layout.tsx` add it in `<head>` with `dangerouslySetInnerHTML`, and `suppressHydrationWarning` on `<html>`.
- [ ] **Step 4: Run** the theme and coverage-map tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat: choose light or dark before first paint (DRNT-65)`

### Task 4: Light values on staff screens

**Files:**
- Modify: `app/globals.css`, `components/admin/AdminShell.tsx`, `app/admin/login/page.tsx`, `components/camp/CampApp.tsx` (`Screen`), `app/camp/reports/page.tsx`, `app/camp/staff/page.tsx`
- Test: `tests/theme-colours.test.ts`

**Interfaces:**
- Consumes: Task 1 helpers and settings.
- Produces: the block `:root[data-theme='light']:has([data-staff])`; each staff root element has `data-staff`.

- [ ] **Step 1: Write the failing tests**
  - every dark `--rgb-*`, `--color-*`, `--chart-*`, `--gradient-*`, `--glow-k` and `--shadow-k` has a light value (`--color-qr-paper` may be the same);
  - contrast ≥ 4.5 for `--color-text`, `-muted`, `-dim` on `--color-bg`, `--color-surface`, `--color-surface-2`; for `--color-success-text`, `-warning-text`, `-error-text` on `--color-surface`; for `--color-on-primary` on `--color-primary`;
  - `globals.css` contains no `[data-theme='light']` rule without `:has([data-staff])`;
  - `renderToStaticMarkup` of `AdminShell` contains `data-staff`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Add the light block**, with `color-scheme: light`.

| Setting | Light | Setting | Light |
|---|---|---|---|
| `--rgb-bg` | `245 246 247` | `--color-text` | `#16181d` |
| `--rgb-surface`, `--rgb-bar` | `255 255 255` | `--color-text-muted` | `#555d68` |
| `--rgb-surface-2` | `238 240 242` | `--color-text-dim` | `#5f6772` |
| `--rgb-primary` | `15 110 102` | `--color-border` | `#d9dde2` |
| `--rgb-primary-dark` | `11 86 79` | `--color-border-hover` | `#b9c0c8` |
| `--rgb-accent` | `109 58 134` | `--color-on-primary`, `--color-on-success` | `#ffffff` |
| `--rgb-success` | `20 108 55` | `--color-success-text`, `-soft` | `#146c37` |
| `--rgb-error` | `179 38 30` | `--color-error-text`, `-strong` | `#b3261e` |
| `--rgb-warning` | `138 75 0` | `--color-warning-text`, `-soft` | `#8a4b00` |
| `--rgb-overlay`, `--rgb-shadow`, `--rgb-scrim` | `22 24 29` | `--color-primary-soft` | `#0b564f` |
| `--glow-k` | `0` | `--color-text-soft` | `#333a44` |
| `--shadow-k` | `0.25` | `--color-bg-mid` / `--color-surface-3` / `--color-neutral` | `#eef0f2` / `#e3e6ea` / `#5f6772` |

Gradients become one flat colour (`--gradient-primary` is primary; hero and card are bg and surface). `--chart-text` is `#555d68`, `--chart-grid` `rgba(22,24,29,0.08)`; `--chart-1`…`10` are darker versions of each hue.

- [ ] **Step 4: Add `data-staff`** to the five roots. Run tests: PASS.
- [ ] **Step 5: Browser check** with `data-theme="light"`: staff screens and dialogs are light; go from `/camp` to `/` in the same tab: dark; camp print preview is still black on white.
- [ ] **Step 6: Commit** `feat: light theme for admin and camp screens (DRNT-65)`

### Task 5: The switch

**Files:**
- Create: `components/useTheme.ts`, `components/ThemeSwitch.tsx`, `components/ThemeSwitch.module.css`
- Modify: `components/admin/icons.tsx` (`IconSun`, `IconMoon`), `AdminShell.tsx`, `components/camp/CampApp.tsx`, `app/camp/reports/page.tsx`, `app/camp/staff/page.tsx`, `useChartColours.ts`, the three chart panels
- Test: `tests/theme.test.ts`

**Interfaces:**
- Consumes: `resolveTheme`, `THEME_KEY`.
- Produces: `useTheme(): { theme: Theme; toggle(): void }` (`useSyncExternalStore` over `html[data-theme]`, server value `'dark'`; follows phone changes only while nothing is saved); `<ThemeSwitch />`, a 44px button labelled `Switch to light theme` or `Switch to dark theme`.

- [ ] **Step 1: Write the failing tests**: `ThemeSwitch` renders with `aria-label="Switch to light theme"` server-side; `AdminShell` output contains it.
- [ ] **Step 2: Run.** FAIL.
- [ ] **Step 3: Implement.** `toggle` sets the attribute first, then saves inside `try`, so blocked storage still switches. `useChartColours` re-reads when `theme` changes; give each `<Bar>`, `<Line>` and `<Doughnut>` `key={theme}` so it redraws.
- [ ] **Step 4: Run** `npm run check`. PASS.
- [ ] **Step 5: Browser check**: switch and reload keeps the choice; with storage blocked it still switches; charts recolour; with no saved choice, changing the system theme applies at once; camp screen opens offline in the chosen theme. For the old offline page: load `main`, go to this branch, open `/camp` online twice, then offline.
- [ ] **Step 6: Commit** `feat: light and dark switch on staff screens (DRNT-65)`

---

## Stage 3: side menu and phone layouts

### Task 6: Admin side menu

**Files:**
- Create: `components/admin/SideMenu.tsx`, `components/admin/SideMenu.module.css`
- Modify: `AdminShell.tsx`, `AdminShell.module.css`, `icons.tsx` (`IconMenu`), `ContentPanel.module.css:105,127`, `PartnersPanel.module.css:55`
- Test: `tests/admin-camp-users.test.ts`

**Interfaces:**
- Produces: `SideMenu({ open, active, onSelect(tab: AdminTab), onClose(), onLogout() })`.

- [ ] **Step 1: Write the failing tests** on the rendered `AdminShell`: a button `id="admin-menu-btn"` with `aria-label="Open menu"` and `aria-expanded="false"`; the menu lists all nine `ADMIN_TABS` labels plus Camps, Staff, View the guidebook and Sign out. Keep the existing `/camp` link test.
- [ ] **Step 2: Run.** FAIL.
- [ ] **Step 3: Implement** with a native `<dialog>` and `showModal()` (gives focus trap, Escape and focus return). Close on section choice, backdrop tap and close button, and **when `(min-width: 768px)` starts to match**, or the hidden modal leaves the page unclickable. Selecting goes through the existing `onTabChange`, which keeps the unsaved-changes question. Remove the bottom bar, its scroll effect and its 88px padding; set the three `76px` offsets to `16px`. Below 768px hide Camps, Staff, View guidebook and Sign out in the top bar. No animation with reduced motion.
- [ ] **Step 4: Run** tests. PASS.
- [ ] **Step 5: Browser check** at 390px: open, choose, Escape, tap outside, unsaved draft asks first, widen to 800px with the menu open.
- [ ] **Step 6: Commit** `feat: side menu for admin sections on phones (DRNT-65)`

### Task 7: Phone layout pass and hand-over

**Files:** Modify whichever staff stylesheets fail the check.

- [ ] **Step 1: Check** every admin section, sign-in, `/camp` (list, camp form, people, person form, follow-up), reports, staff and every dialog, in both themes, at 360, 390, 768 and 1280px. Record each failure: sideways page scroll, tap target under 44px, clipped or overlapping text.
- [ ] **Step 2: Fix each one** phone-first; wide tables scroll inside their own box. A fix that changes the dark desktop look needs the user's agreement; update the colour snapshot only if they agree.
- [ ] **Step 3: Run** `npm run check`. PASS.
- [ ] **Step 4: Commit** `fix: staff screens fit small phones (DRNT-65)`
- [ ] **Step 5: Hand over.** Comment on DRNT-65 with what changed, the PR links and what to check; move to "Pending for verification".
