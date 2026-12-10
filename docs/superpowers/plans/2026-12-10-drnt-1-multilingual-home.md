# DRNT-1 Multilingual Home Page and Remembered Language: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Home page is available in Gujarati, Hindi and English, and the reader's language choice is remembered across Home, Start, Guide and Screening.

**Architecture:** Language is resolved on the server as `?lang=` first, then a `qr_lang` cookie, then the default (`gu`). The cookie is written client-side when the reader explicitly picks a language (header switcher, Start picker, profile menu). Home copy moves from one English object to a `Record<Lang, HomeCopy>`.

**Tech Stack:** Next.js App Router (server components, `force-dynamic` pages), Vitest, CSS modules.

**Spec:** Jira DRNT-1 "Multilingual home page and dashboard" (https://devengoratela.atlassian.net/browse/DRNT-1), plus the decisions in this conversation (items 1-7 approved on 2026-12-10; item 6 = Start page keeps the picker but pre-selects the remembered language).

## Global Constraints

- Languages stay exactly `gu`, `hi`, `en` (`lib/languages.ts`). Adding more languages is out of scope (open question on the ticket).
- Default language: `gu` (`DEFAULT_LANG`, unchanged). Switching to English later is a one-line change.
- Cookie name `qr_lang`, `Path=/`, `SameSite=Lax`, one year. It holds only a language code and no personal data.
- `?lang=` in the URL always wins over the cookie, so existing QR codes and shared links behave as before.
- CLAUDE.md: tests ship with the change; run `npm run check` before calling it done; any new file in `lib/` or `app/api/` is listed in `tests/coverage-map.test.ts`; never weaken a test to make it pass.
- Screening questions, weights and bands are not touched.
- Jira workflow: move DRNT-1 to In Progress when implementation starts, and to Done only after `npm run check` passes.

## Review Focus

- Cookie holds an unknown value (`qr_lang=fr`, empty, tampered): falls back to the default, never throws.
- `?lang=xx` (invalid) with a valid cookie: use the cookie, not the default.
- Switching language on a page must not lose the language on the next page (Home, Guide, Screening).
- Hindi/Gujarati Home copy has the same number of stats, audiences and highlights as English, with no empty strings.
- First-time visitor with no cookie sees Gujarati and the Start picker highlights Gujarati.

---

### Task 0: Branch and Jira status

- [ ] **Step 1:** `git checkout -b feat/drnt-1-multilingual-home` from `main`.
- [ ] **Step 2:** Move DRNT-1 to "In Progress" with `transitionJiraIssue`, after reading the available transition ids from the issue. Add a one-line comment linking this plan.

### Task 1: Language resolution and cookie helpers

**Files:**
- Modify: `lib/languages.ts`
- Create: `lib/langCookie.ts` (client-safe, no `next/headers`)
- Create: `lib/langServer.ts` (server only)
- Test: `tests/language.test.ts`
- Modify: `tests/coverage-map.test.ts`

**Interfaces:**
- Produces:
  - `resolveLang(v: string | undefined, saved?: string | undefined): Lang` — `v` if valid, else `saved` if valid, else `DEFAULT_LANG`.
  - `LANG_COOKIE = 'qr_lang'` and `rememberLang(code: Lang): void` (sets `document.cookie`) in `lib/langCookie.ts`; `langCookieString(code: Lang): string` returns the exact cookie string (pure, testable).
  - `getRequestLang(param: string | undefined): Promise<Lang>` in `lib/langServer.ts`: reads the cookie via `cookies()` and calls `resolveLang(param, saved)`.

- [ ] **Step 1: Write failing tests** in `tests/language.test.ts`:
  - `resolveLang('hi', 'en') === 'hi'`
  - `resolveLang(undefined, 'en') === 'en'`
  - `resolveLang('xx', 'hi') === 'hi'`
  - `resolveLang(undefined, 'fr') === 'gu'` and `resolveLang(undefined, undefined) === 'gu'`
  - `langCookieString('hi')` contains `qr_lang=hi`, `Path=/`, `SameSite=Lax` and `Max-Age=31536000`.
- [ ] **Step 2:** Run `npx vitest run tests/language.test.ts`; expect FAIL (missing exports).
- [ ] **Step 3:** Implement the three modules above.
- [ ] **Step 4:** Run the test; expect PASS.
- [ ] **Step 5:** In `tests/coverage-map.test.ts` add `'lib/langCookie.ts': 'language.test.ts'` and `'lib/langServer.ts': 'skip: needs a live request'`; point `'lib/languages.ts'` at `'language.test.ts'`.
- [ ] **Step 6:** Commit `feat(lang): resolve language from URL, saved cookie, then default`.

### Task 2: Use the saved language on every reader page

**Files:**
- Modify: `app/guide/page.tsx`, `app/guide/[chapterId]/page.tsx`, `app/guide/[chapterId]/[pointId]/page.tsx`, `app/start/page.tsx`, `app/screening/page.tsx`

**Interfaces:**
- Consumes: `getRequestLang(param)` from Task 1.

- [ ] **Step 1:** Replace `resolveLang(langParam)` with `await getRequestLang(langParam)` in all five pages.
- [ ] **Step 2:** Run `npm run lint && npx vitest run`; expect PASS (existing guide/screening tests unchanged).
- [ ] **Step 3:** Commit `feat(lang): reader pages fall back to the saved language`.

### Task 3: Translated Home content

**Files:**
- Modify: `lib/homeContent.ts`
- Test: `tests/language.test.ts` (add a Home parity block)
- Modify: `tests/coverage-map.test.ts` (`'lib/homeContent.ts': 'language.test.ts'`)

**Interfaces:**
- Produces: `interface HomeCopy` with every field the page renders (`eyebrow`, `title`, `tagline`, `helpline {label, number, tel}`, `stats[{value,label}]`, `audiences[{icon,title,program,text,accent}]`, `highlightsTitle`, `highlights[]`, `supportedBy[]`, plus the strings now hardcoded in `app/page.tsx`: `whoTitle`, `whoLead`, `impactLabel`, `journeyTitle`, `journeyText`, `registerCta`, `supportedByTitle`) and `export const HOME: Record<Lang, HomeCopy>`.

- [ ] **Step 1: Write failing tests:** for every `lang` in `LANGUAGES`, `HOME[lang]` has the same `stats.length`, `audiences.length`, `highlights.length`, `supportedBy.length` as `HOME.en`; every string field is non-empty; `helpline.tel` and stat values are identical across languages.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Move the current English object under `en`; write `gu` and `hi` translations of the same copy. Non-translatable items (helpline number, stat figures, supporter names, accent colours) are shared constants, not retyped.
- [ ] **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Commit `feat(home): Home copy in Gujarati, Hindi and English`. Mark in the PR that the Hindi/Gujarati text needs native review.

### Task 4: Language-aware Home page

**Files:**
- Modify: `app/page.tsx`

**Interfaces:**
- Consumes: `getRequestLang`, `HOME[lang]`, `SiteHeader lang`, `SiteFooter lang`.

- [ ] **Step 1:** Make `HomePage` take `searchParams: Promise<{ lang?: string }>`, resolve `lang`, render all copy from `HOME[lang]`, pass `lang` to `SiteHeader` (shows the switcher) and `SiteFooter`, set `lang={lang}` on the `<main>`.
- [ ] **Step 2:** The "Register and Self Support" link goes to `/start?lang=${lang}`.
- [ ] **Step 3:** Run `npm run lint && npm run build`; expect PASS.
- [ ] **Step 4:** Commit `feat(home): language switcher and translated copy on Home`.

### Task 5: Remember the choice, and pre-select on Start

**Files:**
- Modify: `components/SiteHeader.tsx` (switcher links call `rememberLang` on click)
- Modify: `app/start/StartClient.tsx` (language cards call `rememberLang` on click; the card for `lang` shows as selected with `aria-current="true"` and a visible "selected" style; heading text taken from `STRINGS[lang]` instead of hardcoded English)
- Modify: `lib/strings.ts` (add `startTitle` in the three languages), `app/start/StartClient.module.css` or the existing page CSS module (selected-card style)

**Interfaces:**
- Consumes: `rememberLang(code: Lang)`.

- [ ] **Step 1:** Add `startTitle` to `UiStrings` and the three language entries (TypeScript fails the build if one is missing).
- [ ] **Step 2:** Wire `onClick={() => rememberLang(l.code)}` on the header switcher and the Start cards; add the selected state to the card matching `lang`.
- [ ] **Step 3:** Run `npm run lint && npm run build`; expect PASS.
- [ ] **Step 4:** Commit `feat(lang): remember the chosen language and pre-select it on Start`.

### Task 6: Language setting in the profile menu

**Files:**
- Modify: `components/UserChip.tsx`, its CSS module

- [ ] **Step 1:** Add a "Language" section to the open menu listing the three languages; the current one is marked; choosing one calls `rememberLang` and navigates to the same path with `?lang=<code>`. Label text in each language, using the existing `TEXT` map in `UserChip`.
- [ ] **Step 2:** Run `npm run lint && npm run build`; expect PASS.
- [ ] **Step 3:** Commit `feat(lang): language setting in the profile menu`.

### Task 7: Verify, ship, close the ticket

- [ ] **Step 1:** `npm run check`; expect lint, all tests and build pass. If a test fails, fix the code, not the test.
- [ ] **Step 2:** Browser check on `npm run dev`: first visit shows Gujarati Home; switch to Hindi, open `/start` (Hindi card pre-selected), open `/guide` (Hindi), reload Home (still Hindi); `?lang=en` overrides the cookie; clear cookie returns to Gujarati.
- [ ] **Step 3:** Push the branch and open a PR to `main` (not merged without the user's go-ahead).
- [ ] **Step 4:** Move DRNT-1 to "Done" and add a comment: what shipped, PR link, and the caveats (Hindi/Gujarati Home copy awaiting native review; language list still gu/hi/en).
- [ ] **Step 5:** Save the "Jira ticket → In Progress → Done" rule to memory.

## Out of scope

More languages beyond gu/hi/en; translating Sheet content; page metadata and share-card titles; admin screens.
