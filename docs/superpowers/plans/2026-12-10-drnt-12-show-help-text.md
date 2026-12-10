# DRNT-12 Show Screening Help Text by Default Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In self-screening, show each question's explanation text without the "Learn more" accordion, below the Yes/No buttons.

**Architecture:** Presentation-only change in the screening page. `QuestionHelp` renders images then plain text; `ScreeningClient` renders it after the answer buttons. Data (`QuestionInfo`, `pickQuestionInfo`) is unchanged.

**Tech Stack:** Next.js App Router, React client components, CSS modules, vitest (node env, `.ts` tests only).

**Spec:** docs/superpowers/specs/2026-12-10-drnt-12-show-help-text-design.md

## Global Constraints

- Order on screen: question, Yes/No buttons, images, text. No accordion.
- Yes/No keeps saving and advancing immediately (no Next button).
- No per-question video; `QuestionInfo` stays `{ text: string; images: string[] }`.
- Screening questions, weights, bands and scoring are not touched.
- Keep the `learnMore` strings in `SCREENING_UI`; `QuestionHelp` still uses one as the lightbox `alt`.
- No new dependencies (no jsdom / testing-library).
- Tests never touch real data (`tests/setup.ts` stays as is). `npm run check` must pass before commit.
- Work on branch `feat/drnt-12-show-help-text`, created from `main`.

## Review Focus

- Question with images but no text: strip shows, no empty text box (covered by Task 1 test, plus browser check).
- Question with text but no images: no empty strip or hint line.
- `imagesOnly` question (Q1): never shows text even if the point has some.
- Reader's language has no text or images: falls back to Gujarati.
- Long text in Gujarati/Hindi on a phone: wraps, no horizontal scroll (browser check).
- Advancing after scrolling down to read the text: next question starts at the top (Task 3).

---

### Task 1: Tests for `pickQuestionInfo`

**Files:**
- Modify: `tests/screening.test.ts` (add one `describe('pickQuestionInfo', ...)` block and import)

**Interfaces:**
- Consumes: `pickQuestionInfo(point: RawPoint | undefined, lang: Lang, imagesOnly = false): QuestionInfo | null` from `@/lib/screening`; `RawPoint` from `@/types/guide`.
- Produces: nothing used by later tasks.

- [ ] **Step 1: Add a local `point(texts, images)` helper in the describe block** that builds a `RawPoint` with `id: 'p'`, `chapterId: 'c'`, `order: 1`, empty `headings` and `videos`, `updatedAt: ''`.
- [ ] **Step 2: Write these tests** (they should already pass, since the function exists; this pins current behaviour):
  - `returns null for an undefined point`
  - `returns null when the point has neither text nor images`
  - `uses the reader's language text and images` → `{ text: 'hi text', images: ['hi.png'] }` for `lang: 'hi'` (language codes are `gu`, `hi`, `en`)
  - `falls back to Gujarati text and images when the reader's language has none`
  - `takes images from Gujarati when only the text is translated` (text in `hi`, images only in `gu`)
  - `imagesOnly drops the text but keeps the images`
  - `imagesOnly with no images returns null`
- [ ] **Step 3: Run** `npx vitest run tests/screening.test.ts` — Expected: all pass.
- [ ] **Step 4: Commit** `test(screening): pin pickQuestionInfo language fallback and imagesOnly (DRNT-12)`

### Task 2: Show text by default, below the answers

**Files:**
- Modify: `app/screening/QuestionHelp.tsx:34-39` (replace `<details>` block)
- Modify: `app/screening/ScreeningClient.tsx:217-227` (move the `QuestionHelp` block after the `.choices` div)
- Modify: `app/screening/screening.module.css:115-129` (remove `.helpDetails` and `.helpSummary`; add `.helpBody`)

**Interfaces:**
- Consumes: `QuestionInfo` (`text`, `images`), `STRINGS`, `SCREENING_UI`.
- Produces: `QuestionHelp({ lang, info })` with the same props; only its markup changes.

- [ ] **Step 1: In `QuestionHelp.tsx`**, render `info.text` as `<p className={styles.helpText}>` directly (still guarded by `info.text &&`). Remove the `<details>`/`<summary>`. Update the component's doc comment to say text is shown by default under the answers. Keep `label` only for the lightbox `alt`.
- [ ] **Step 2: In `screening.module.css`**, delete `.helpDetails` and `.helpSummary`. Restyle `.helpText` as a visible block: reuse the card look (`border: 1px solid var(--color-border)`, `border-radius: var(--radius-md)`, `background: rgba(255,255,255,0.03)`, `padding: var(--space-4)`), keep `line-height: 1.9`, `white-space: pre-line`, `overflow-wrap: anywhere`, `color: #D9DEE5`. Add top margin so it separates from the Yes/No buttons.
- [ ] **Step 3: In `ScreeningClient.tsx`**, move the `{questionInfo[...] && <QuestionHelp key=... />}` block to sit after the `.choices` div and before the `phase === 'saving'` status / Back button block. Keep the `key` on the question id so help state resets per question.
- [ ] **Step 4: Run** `npm run lint && npx tsc --noEmit` — Expected: no errors (catches any leftover reference to the removed classes).
- [ ] **Step 5: Commit** `feat(screening): show the explanation text by default under the answers (DRNT-12)`

### Task 3: Start each question at the top of the page

**Files:**
- Modify: `app/screening/ScreeningClient.tsx:161-168` (`answer`)

**Interfaces:**
- Consumes: `window.scrollTo({ top: 0 })`, already used in `start` and `retake`.
- Produces: nothing for later tasks.

- [ ] **Step 1: In `answer()`**, call `window.scrollTo({ top: 0 })` in the branch that advances (`setIndex(index + 1)`), not on the final submit (`submit` already scrolls on its own path at line 154; leave it).
- [ ] **Step 2: Do the same for the Back button handler** (`setIndex(index - 1)`), so going back also lands at the top.
- [ ] **Step 3: Run** `npm run lint` — Expected: pass.
- [ ] **Step 4: Commit** `fix(screening): scroll to the top when moving between questions (DRNT-12)`

### Task 4: Verify in the browser, check, and ship

**Files:** none (verification, PR, Jira).

- [ ] **Step 1: Browser check** with `npm run dev` at phone width (390px), languages gu / hi / en (`?lang=`), signed in as a Normal Person. Confirm on Q1 (images only), Q2 (images + text), a question with no info (if any): order is question, buttons, images, text; no accordion; no horizontal scroll; tapping Yes advances and the next question starts at the top. If the Sheet can't be read locally, say so and report the browser check as not done.
- [ ] **Step 2: Run** `npm run check` — Expected: lint, tests, build all pass. Report the test count against the previous 132.
- [ ] **Step 3: Open a PR** against `main` from `feat/drnt-12-show-help-text`; description notes the accepted trade-off (text is read after answering) and what was not browser-verified.
- [ ] **Step 4: Jira (DRNT-12)**: before any code, post the task comment and move Open → Triaged (Assign) → Work in progress (Start work). After `npm run check` passes and the PR is open, post a hand-off comment (what changed, PR link, what to check, and the note that the text now sits below Yes/No so it is mostly read after answering), then move to **Pending for verification**. Do not set Completed: Niravbhai validates and does that. If no transition from Work in progress to Pending for verification is available, stop and tell the user.
