# DRNT-34 Signed-in Home Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The header logo takes signed-in readers to `/start` and everyone else to `/`, and every reader page has a "Homepage" footer link to `/`.

**Architecture:** A pure `homeHref` function holds the rule. The sign-in check moves into `readRegistered()` in `lib/useRegistrationGate.ts`, and a `useIsRegistered()` hook feeds it to the header and the `/start` page. The footer link is unconditional.

**Tech Stack:** Next.js 14.2 App Router, React 18, TypeScript, vitest 3 (Node environment).

**Spec:** `docs/superpowers/specs/2026-12-11-drnt-34-home-link-design.md`

## Global Constraints

- "Signed in" = `qr_user_registered` cookie is `true`, or `user_registered` in localStorage is `true`. Admin sign-in has no effect.
- No redirect from `/`. No change to admin links, sign-out or the PWA `start_url`.
- Footer label, verbatim: `Homepage` (en), `હોમ પેજ` (gu), `होम पेज` (hi).
- A new file in `lib/` must be listed in `tests/coverage-map.test.ts`.
- Tests never touch real data; do not change `tests/setup.ts`.

## Review Focus

- Browser blocks localStorage (private mode, locked-down webview): the header must not crash; the cookie still decides. (Task 1 test)
- Cookie expired or cleared, localStorage still set: reader counts as signed in. (Task 1 test)
- Flag holds anything other than `true` (`false`, empty): signed out. (Task 1 test)
- A visitor registering on `/start`: logo link and floating button update without a reload. (Task 2 browser check)
- Narrow phone, Gujarati footer: the extra link wraps cleanly and keeps a 44px tap height. (Task 3 browser check)

## Before Task 1

- [ ] Create the branch: `git switch -c feat/drnt-34-home-link`
- [ ] Jira DRNT-34: post a comment with the three tasks and these assumptions: the ticket's last line means "not logged in"; signed-in destination is `/start`; opening `/` does not redirect. Then move Open → Triaged (transition id 2) → Work in progress (id 3).
- [ ] Commit the spec and this plan: `git add docs/superpowers && git commit -m "docs: design and plan for the signed-in home link (DRNT-34)"`

---

### Task 1: The rule and the sign-in check

**Files:**
- Create: `lib/homeLink.ts`, `tests/home-link.test.ts`
- Modify: `lib/useRegistrationGate.ts`, `tests/coverage-map.test.ts`

**Interfaces:**
- Consumes: `getClientCookie(name: string): string | null` from `lib/mobile.ts`; `IDENTITY_CHANGED_EVENT`.
- Produces:
  - `homeHref(signedIn: boolean, lang?: Lang): string` in `lib/homeLink.ts`
  - `readRegistered(): boolean` and `useIsRegistered(): boolean` in `lib/useRegistrationGate.ts`

- [ ] **Step 1: Write the failing tests** in `tests/home-link.test.ts`

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { homeHref } from '@/lib/homeLink';
import { readRegistered } from '@/lib/useRegistrationGate';

const device = (cookie: string, stored: string | null | 'blocked') => {
  vi.stubGlobal('document', { cookie });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => {
      if (stored === 'blocked') throw new Error('blocked');
      return key === 'user_registered' ? stored : null;
    },
  });
};

afterEach(() => vi.unstubAllGlobals());

describe('homeHref', () => {
  it('sends signed-in readers to /start in their language', () => {
    expect(homeHref(true, 'hi')).toBe('/start?lang=hi');
    expect(homeHref(true)).toBe('/start');
  });
  it('keeps everyone else on the home page', () => {
    expect(homeHref(false, 'hi')).toBe('/');
    expect(homeHref(false)).toBe('/');
  });
});

describe('readRegistered', () => {
  it.each([
    ['cookie only', 'qr_user_registered=true', null, true],
    ['localStorage only', '', 'true', true],
    ['neither', '', null, false],
    ['values other than true', 'qr_user_registered=false', '', false],
    ['storage blocked, cookie set', 'qr_user_registered=true', 'blocked', true],
    ['storage blocked, no cookie', '', 'blocked', false],
    ['admin session only', 'qr_portal_admin_session=abc', null, false],
  ] as const)('%s', (_, cookie, stored, expected) => {
    device(cookie, stored);
    expect(readRegistered()).toBe(expected);
  });
});
```

- [ ] **Step 2: Run** `npx vitest run tests/home-link.test.ts`. Expected: FAIL, cannot resolve `@/lib/homeLink`.

- [ ] **Step 3: Implement**
  - `homeHref` in `lib/homeLink.ts`.
  - `readRegistered()` in `lib/useRegistrationGate.ts`: cookie first, then localStorage inside `try/catch`. Use it for the `registered` constant inside `useRegistrationGate`, replacing the inline check.
  - `useIsRegistered()` in the same file: `false` on first render (matches the server HTML), read on mount, re-read on `IDENTITY_CHANGED_EVENT`, remove the listener on unmount.

- [ ] **Step 4: Update the coverage map**
  - Add `'lib/homeLink.ts': 'home-link.test.ts'`.
  - Change `'lib/useRegistrationGate.ts'` from `skip:` to `'home-link.test.ts'`, with a comment that only `readRegistered` is covered.

- [ ] **Step 5: Run** `npm test`. Expected: all pass.

- [ ] **Step 6: Commit** `git add lib tests && git commit -m "feat: rule for where home points (DRNT-34)"`

---

### Task 2: Header logo and `/start` button

**Files:**
- Modify: `components/SiteHeader.tsx` (brand link), `app/start/StartClient.tsx` (the `header` constant)

**Interfaces:**
- Consumes: `homeHref`, `useIsRegistered` from Task 1.
- Produces: nothing new.

- [ ] **Step 1:** In `SiteHeader`, set the brand `Link` href to `homeHref(useIsRegistered(), lang)`, calling the hook at the top of the component. Keep the `aria-label`.

- [ ] **Step 2:** In `StartClient`, pass `back={undefined}` to `SiteHeader` when `state === 'open'`; the `loading` and `form` states keep the Home button to `/`.

- [ ] **Step 3: Run** `npm run check`. Expected: lint, tests and build pass.

- [ ] **Step 4: Check in a browser** (`npm run dev`, phone width, fresh profile):
  - Signed out: logo goes to `/` from `/guide`; `/start` shows the floating Home button.
  - Register or sign in on `/start`: without reloading, the floating button disappears and the logo points to `/start?lang=…`.
  - Signed in: logo on a point page goes to `/start`; switch language and the link follows.
  - Sign out: logo points to `/` again.
  - Do not register a made-up person in the real Sheet: run with `GOOGLE_SHEET_ID= GOOGLE_SERVICE_ACCOUNT_EMAIL= npm run dev` (demo mode; mobile `9999999999` signs in).

- [ ] **Step 5: Commit** `git add components app && git commit -m "feat: signed-in readers' home is /start (DRNT-34)"`

---

### Task 3: Footer "Homepage" link

**Files:**
- Modify: `lib/strings.ts`, `components/SiteFooter.tsx`, `components/SiteFooter.module.css`

**Interfaces:**
- Consumes: `STRINGS[lang]`.
- Produces: `UiStrings.homepage: string`.

- [ ] **Step 1:** Add `homepage` to `UiStrings` and to all three languages with the labels in Global Constraints.

- [ ] **Step 2:** In `SiteFooter`, add `<Link href="/">{t.homepage}</Link>` with `lang={lang}`, just before the admin login link. Share the `.admin` style (rename the class to `.footerLink` and use it for both).

- [ ] **Step 3: Run** `npm run check`. Expected: pass.

- [ ] **Step 4: Check in a browser** at 360px wide in `gu`, `hi` and `en`, signed in: the footer wraps cleanly, "Homepage" opens `/` (no bounce to `/start`) in the saved language, and the home page's share button is there.

- [ ] **Step 5: Commit** `git add lib components && git commit -m "feat: Homepage link in the footer (DRNT-34)"`

---

## Hand-off

Only when the user asks to push: push the branch, open a PR to `main`, move DRNT-34 to "Pending for verification" (transition id 4 from Work in progress) and comment with what changed, the PR link and what to check, including native review of `હોમ પેજ` and `होम पेज`. Niravbhai sets Completed.
