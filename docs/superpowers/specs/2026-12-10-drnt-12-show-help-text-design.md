# DRNT-12: show the screening explanation by default

## Intent
Client (WhatsApp, 7 Dec 2026): the text under each self-screening question is hidden behind "Learn more" and gets missed. Show it by default.

## Layout (confirmed with the user, 10 Dec 2026)
question -> Yes / No buttons -> images -> text. No accordion.

## Goals
- Text is visible without any tap, in all 3 languages.
- Images stay a swipeable strip with tap-to-enlarge.

## Non-goals
- No per-question video (questions carry images and text only; `QuestionInfo` has no video field).
- No change to questions, weights, bands or scoring.
- No change to answering: Yes/No still saves and advances at once.

## Known trade-off (accepted)
Because Yes/No advances immediately, the text below the buttons is read after answering, or by someone who scrolls before tapping. The user chose this over (2) a Next button and (3) text above the buttons.

## Approaches considered
1. Client's order, auto-advance kept. **Chosen.** Smallest change.
2. Client's order, tap selects and a Next button advances. Rejected: one extra tap on each of 13 questions.
3. Text above the buttons. Rejected: not the client's order; long text pushes buttons off small phones.

## Changes
- `app/screening/QuestionHelp.tsx`: replace `<details>` with a plain text block; drop the "Learn more" summary. Keep the `learnMore` string, which is still the lightbox `alt`.
- `app/screening/ScreeningClient.tsx`: render `QuestionHelp` after the `.choices` block instead of before it.
- `app/screening/screening.module.css`: replace `.helpDetails` / `.helpSummary` with a visible text style; keep `.helpText` readable (line-height, `pre-line`).
- Check scroll position resets when the next question appears, since readers may now scroll down to the text first.

## Tests
The suite is node-only (no jsdom), so the rendered order cannot be unit-tested without adding dependencies; I'm not adding them. Add `pickQuestionInfo` tests (language fallback to Gujarati, `imagesOnly`, empty point returns null), which have none today. Verify the layout in the browser in gu / hi / en at phone width. Run `npm run check`.

## Left to the builder
Exact spacing and text styling.
