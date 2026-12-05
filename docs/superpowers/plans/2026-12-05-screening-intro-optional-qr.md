# Screening Intro Video, Optional Roles and QR Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show one education video card at the start of the self-screening, let every role take the screening on purpose, and give admins a printable QR code that leads people to it.

**Architecture:** `/screening` (server page) looks up the chapter 2 point `signs-self-check-10` in the Sheet and passes its YouTube id to the client intro card. Role gating moves from "redirect/403" to "prompt only Normal Person / Relative, allow everyone else on request". The QR is one more `QrTarget` in the existing admin `ChaptersPanel`, pointing at `/screening?lang=…` (the existing `SourceCapture` and registration form handle `src` and sign-up).

**Tech Stack:** Next.js App Router, TypeScript, Google Sheets (`lib/guide.ts`), `qrcode` via existing `QrModal`. The repo has no test runner; verification is `npx tsc --noEmit`, `npm run lint`, `npm run build` and a browser check.

**Spec:** No written spec. Approved in chat on 2026-12-05; the decisions are in Global Constraints below.

## Global Constraints

- Intro card: one card at the start only (phase `intro`), none on individual questions.
- Intro layout is option **B**: video on top, **Start always enabled**, "Not now" link kept. Do not lock Start behind the video.
- Video source: Sheet point id `signs-self-check-10`, via `getRawContent()`; use `videos[lang]`, else `videos.gu`, else no video. When the fallback is used for `hi` or `en`, show a one-line note in that language.
- Registration is required before the screening (the existing form on `/screening`). Unchanged.
- Normal Person and Relative of Patient keep the default prompt (guide-page redirect once, then banner). All other roles get no prompt and no banner; they can open the screening from the profile menu or the QR.
- Remove the role 403 in `POST /api/screening`; results of every role save to `registrations!N:Q`.
- QR: `${origin}/screening?lang=<gu|hi|en>`, created in the admin `ChaptersPanel` with the existing campaign `src` tag. Registration stays required.
- New Hindi and English strings are drafts for clinician review, same as the rest of `lib/screening.ts`.
- Branch: `feat/screening-intro-qr` from `main`. Do not commit `.superpowers/`.

## Review Focus

- Non-Normal/Relative person scans the QR while unregistered: form first, then the intro card, never a redirect away.
- Registered oncologist opens `/screening` from the menu: sees the intro card, can finish, result saves and shows.
- Point `signs-self-check-10` missing, inactive, or Sheet unreachable: intro card renders without a video, Start still works.
- Hindi/English reader with no own-language video: Gujarati video plus note; once a `video_url_hi` exists, no note and that video plays.
- Registered user whose `qr_user_role` cookie is missing (old device): menu link appears after the role sync, no flash of the wrong state.
- QR URL carrying `?src=…`: the `src` survives sign-up and appears on the registration row.

---

### Task 1: Let every role take the screening

**Files:**
- Modify: `lib/useScreeningStatus.ts` (`ScreeningState`, `readScreeningState`)
- Modify: `app/screening/ScreeningClient.tsx:50-82`
- Modify: `app/api/screening/route.ts:78-84`
- Modify: `components/UserChip.tsx:116-128`
- Modify: `lib/screening.ts` (`ScreeningUi`, `SCREENING_UI`)

**Interfaces:**
- Produces: `ScreeningState.registered: boolean` (true when the device is registered, any role). `applicable` keeps meaning "Normal Person / Relative", i.e. "prompt by default". `SCREENING_UI[lang].menuOptional: string` (link label for non-default roles).

- [ ] **Step 1: Add `registered` to `ScreeningState`** (`INITIAL` false, `readScreeningState` sets it from the existing `registered` const).
- [ ] **Step 2: In `ScreeningClient`'s `show`, delete the `!s.applicable` redirect.** Everyone registered reaches `intro` or `result`. Keep `markScreeningPrompted()`.
- [ ] **Step 3: In `POST /api/screening`, delete the `needsScreening` check and the now-unused import.**
- [ ] **Step 4: In `UserChip`, render the screening block when `screening?.registered`.** For `applicable` roles keep today's text and `menuTake`/`menuRetake`. For other roles show the score line if `done`, otherwise only a link labelled `s.menuOptional` (no "not taken" text). Both link to `/screening?lang=${lang}`.
- [ ] **Step 5: Add `menuOptional` to `ScreeningUi` and all three languages.** en: "Take the self-screening (optional)"; hi: "सेल्फ-स्क्रीनिंग करें (वैकल्पिक)"; gu: "સ્વ-સ્ક્રીનીંગ કરો (વૈકલ્પિક)".
- [ ] **Step 6: Verify.** Run `npx tsc --noEmit && npm run lint`. Expected: no errors. Check `components/admin/ScreeningPanel.tsx` and `lib/screeningSheet.ts` do not filter results by role; if they do, remove the filter.
- [ ] **Step 7: Commit** `feat(screening): let any registered role take the self-screening on request`

### Task 2: Intro video card

**Files:**
- Modify: `lib/screening.ts` (add `SCREENING_INTRO_POINT_ID`, `pickIntroVideo`, `videoNote` string)
- Modify: `app/screening/page.tsx`
- Modify: `app/screening/ScreeningClient.tsx` (new prop, intro markup)
- Modify: `app/screening/screening.module.css`

**Interfaces:**
- Produces: `export const SCREENING_INTRO_POINT_ID = 'signs-self-check-10'`.
- Produces: `export function pickIntroVideo(videos: Partial<Record<Lang, string>> | undefined, lang: Lang): { id: string; fallback: boolean } | null`. Returns `videos[lang]` with `fallback:false`; else `videos.gu` with `fallback:true`; else `null`.
- Produces: `ScreeningClient` prop `introVideo: { id: string; fallback: boolean } | null`; `SCREENING_UI[lang].videoNote: string`.

- [ ] **Step 1: Add the constant and `pickIntroVideo`** in `lib/screening.ts`. When `lang` is `gu`, `fallback` is always false.
- [ ] **Step 2: Add `videoNote`** to `ScreeningUi` and all languages. en: "This video is in Gujarati."; hi: "यह वीडियो गुजराती में है।"; gu: unused, set to `''`.
- [ ] **Step 3: In `page.tsx`**, call `getRawContent()` inside try/catch, find the point with id `SCREENING_INTRO_POINT_ID`, compute `introVideo = pickIntroVideo(point?.videos, lang)` (`null` on any error) and pass it to `ScreeningClient`. Inactive points are already dropped by the loader, so a missing point yields `null`.
- [ ] **Step 4: Render the video in the `intro` phase** between `t.intro` and the Start button: a responsive 16:9 `iframe` on `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1` (no autoplay), `title={t.title}`, `loading="lazy"`; below it `t.videoNote` when `fallback` and the note is non-empty. Start and "Not now" stay enabled. Style in `screening.module.css` using the existing card width; no new component.
- [ ] **Step 5: Verify.** `npx tsc --noEmit && npm run lint`, then in the browser at phone size: `?lang=gu` shows the video and no note; `?lang=hi` and `?lang=en` show the video and the note; Start works without playing.
- [ ] **Step 6: Commit** `feat(screening): intro video card from chapter 2`

### Task 3: Admin QR for the screening

**Files:**
- Modify: `components/admin/ChaptersPanel.tsx:68-70` and the button row near `:149`

**Interfaces:**
- Consumes: `QrTarget`, `setQr`, `baseUrl`, `lang`, `langInfo` already in the panel; `SCREENING_UI` from `@/lib/screening`.

- [ ] **Step 1: Add `openScreeningQr`.** Calls `setQr({ key: \`screening-${lang}\`, title: SCREENING_UI[lang].title, url: \`${baseUrl}/screening?lang=${lang}\`, subtext: \`${langInfo?.english ?? lang.toUpperCase()}\` })`. The modal is already opened with `allowSource`.
- [ ] **Step 2: Add a "Self-screening QR" button** next to "Guidebook QR" with the same classes and `IconQr`, id `qr-btn-screening`.
- [ ] **Step 3: Verify in the browser as admin.** The button opens the modal; the encoded URL is `…/screening?lang=<current admin language>`; switching the language changes it; adding a campaign tag appends `&src=…`; download produces the print card.
- [ ] **Step 4: Commit** `feat(admin): self-screening QR code`

### Task 4: End-to-end check and PR

- [ ] **Step 1: Run** `npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 2: Browser, new device (clear cookies and localStorage), URL `/screening?lang=hi&src=test-qr`:** registration form appears; register as a non-default role (use a clearly marked test entry and tell the user it writes a real Sheet row); intro card with video and note appears; finish the 13 questions; result shows; row columns N:Q filled; `source` column holds `test-qr`.
- [ ] **Step 3: Browser, registered Normal Person:** guide page still redirects once and then shows the banner; the menu still shows score and retake.
- [ ] **Step 4: Browser, registered non-default role:** no redirect or banner on the guide pages; the menu shows the optional link.
- [ ] **Step 5: Open a PR** to `main` from `feat/screening-intro-qr`, noting that the Hindi/English strings need clinician review and that the intro video is Gujarati-only in the Sheet today.
