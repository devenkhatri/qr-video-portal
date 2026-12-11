# DRNT-1 Gujarati and Hindi Copy Corrections: Implementation Plan

> **For agentic workers:** use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the Gujarati and Hindi Home page copy follows the client's corrections.

**Architecture:** text-only edit of the `hi` and `gu` objects in `lib/homeContent.ts`; no type or layout change.

**Tech Stack:** Next.js, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-11-drnt-1-gu-hi-copy-design.md`

## Global Constraints

- English copy, helpline, figures and supporters stay unchanged.
- `npm run check` passes before the work is called done.

## Review Focus

- A replaced word left somewhere else on the page (pinned by the test below).
- Longer titles wrapping badly on a narrow phone (visual check).
- Hindi meaning drifting from the Gujarati (human read).

### Task 1: Corrected copy

**Files:** Modify `lib/homeContent.ts`; test `tests/language.test.ts`.

- [ ] Add failing tests: exact `gu`/`hi` title and tagline; no `gu`/`hi` string contains the replaced words.
- [ ] Run `npx vitest run tests/language.test.ts`; expect the new tests to fail.
- [ ] Edit the copy.
- [ ] Run `npm run check`; expect lint, tests and build to pass.
- [ ] Commit.
