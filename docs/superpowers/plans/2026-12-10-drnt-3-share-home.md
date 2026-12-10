# DRNT-3 Share Home Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let a reader share the home page by link or QR from the home page and the dashboard.

**Architecture:** A pure `siteShareTarget` builds the QR target; a `SiteShare` client button opens the existing `QrModal`.

**Tech Stack:** Next.js App Router, React, `qrcode`, Vitest (node environment).

**Spec:** docs/superpowers/specs/2026-12-10-drnt-3-share-home-design.md

## Global Constraints
- Link is `<origin>/?lang=<lang>`; copy in `gu`, `hi`, `en`; brand name is `SITE_NAME`.
- `npm run check` passes.

## Review Focus
- Receiver's phone remembers another language: `?lang=` must win (covered by `tests/language.test.ts`).
- Chapter and point sharing: message must stay unchanged (`shareMessage` is optional).
- Origin with a trailing slash: not possible from `window.location.origin`.
- Narrow phone with Gujarati labels: dashboard actions must wrap (browser check).
- Desktop without a share sheet: chips must carry the new message (browser check).

### Task 1: Share target and copy
**Files:** Create `lib/siteShare.ts`, `tests/share.test.ts`; modify `lib/shareStrings.ts`, `components/QrModal.tsx`, `tests/coverage-map.test.ts`.
**Produces:** `siteShareTarget(origin: string, lang: Lang): QrTarget`; `QrTarget.shareMessage?: string`.
- [ ] Write failing tests: URL per language, key per language, message contains `SITE_NAME` and differs per language.
- [ ] Run `npx vitest run tests/share.test.ts`, expect FAIL.
- [ ] Implement; `QrModal` uses `shareMessage` when present.
- [ ] Run again, expect PASS.

### Task 2: Button on home page and dashboard
**Files:** Create `components/SiteShare.tsx`, `components/SiteShare.module.css`; modify `app/page.tsx`, `app/guide/page.tsx`, `app/guide/guide.module.css`.
**Consumes:** `siteShareTarget`. **Produces:** `<SiteShare lang={lang} />`.
- [ ] Add the button to the home hero; add button and Home link under the dashboard heading.
- [ ] Run `npm run check`, expect all pass.
- [ ] Browser check at 390px in en, gu, hi.
