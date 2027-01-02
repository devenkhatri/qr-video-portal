# Cancer Care Guidebook

A mobile-first, multilingual guidebook. Readers scan a QR code (or open the site), choose a language, pick a **chapter**, and read its **points** one page at a time. Each point can have text, images and a YouTube video. Content lives in a Google Sheet, so it can be edited without touching code.

The product name is set in one place: [`lib/site.ts`](./lib/site.ts).

---

## How it works

```
Language  →  Chapters  →  Chapter overview  →  Point page
  /          /guide       /guide/<chapter>     /guide/<chapter>/<point>
```

All pages take `?lang=gu|hi|en`. Gujarati is the default.

- **Chapters** are cards with an icon, an accent colour, a description and a point count.
- **Chapter overview** lists every point; each point opens on its own page.
- **Point page** shows one point with progress ("2 / 8"), previous/next navigation and, on the last point, a link to the next chapter.
- **Reader comforts** (all stored on the reader's own device, nothing is sent anywhere): a language switch in the header that keeps the same page, a text-size control on point pages, tap-to-zoom images, "Continue reading" on the home page, check marks and per-chapter progress. Every page ends with a medical disclaimer.
- **Registration gate**: on the first chapter or point page a visitor opens, a one-time form (mobile number, name, age, gender, location) is shown. After that every page stays open. State is kept in cookies and `localStorage`.
- **QR codes**: the public chapter cards and point pages have a QR button, and the admin dashboard can generate print-ready cards for the whole guidebook, every chapter and every point.
- **Admin** (`/admin`, super admins only, [emailed code](#staff-sign-in-and-accounts)): registration charts, a Chapters tab (reading stats and QR codes for every chapter and point) and a **Content** tab for editing everything below without opening the Google Sheet.

---

## Editing content (admin)

The **Settings** tab (`/admin?tab=settings`) changes site-wide values: the site name, link preview text, helpline number, Home page figures, supporters and the introduction videos.

Sign in at `/admin` and open the **Content** tab (`/admin?tab=content`). The admin is built mobile-first: on a phone the three sections (Analytics, Chapters, Content) sit in a bottom tab bar.

- **Add chapter / Add point**: a form with Gujarati, Hindi and English tabs (a green dot marks languages that have content). Points take a heading, text and YouTube link per language, plus a list of image links per language.
- **Edit**: changes the text, images, video links and visibility. A point stays in its chapter, and ids never change, so printed QR codes keep working.
- **▲ ▼**: reorder chapters, or points within a chapter. Order numbers are renumbered for you.
- **Hide / Show**: hidden items stay in the Sheet but are not shown to readers. Nothing is ever deleted by the app; to remove a row permanently, delete it in the Sheet.
- **Open ↗**: opens the reader page in a new tab.

Everything is saved to the `chapters` and `points` tabs below, so the Sheet remains the source of truth and can still be edited directly. Readers see changes within about a minute (content is cached for 60 seconds).

Images are links, not uploads: paste any public image URL, or a Google Drive share link (shared as "Anyone with the link").

---

## Google Sheet

Share the sheet with your service account email (**Editor**). The app reads these tabs; columns are matched by **header name**, so their order does not matter.

### `chapters`

| Column | Notes |
|---|---|
| `chapter_id` | Short, URL-safe id, e.g. `diagnosis`. Used in links and QR codes, so don't rename it after printing. |
| `order` | Number; chapters are sorted by it. |
| `title_gu`, `title_en`, `title_hi` | Chapter title per language. |
| `active` | `FALSE` or `no` hides the chapter. Blank means visible. |
| `icon` | Optional emoji shown on the card. |
| `description_gu`, `description_en`, `description_hi` | Optional one-line description per language. |

### `points`

| Column | Notes |
|---|---|
| `point_id` | Unique id, e.g. `diagnosis-1`. Used in links and QR codes, so don't rename it after printing. |
| `chapter_id` | Must match a row in `chapters`. |
| `order` | Number; points are sorted by it within the chapter. |
| `heading_gu`, `heading_en`, `heading_hi` | Point title per language. |
| `text_gu`, `text_en`, `text_hi` | Body text per language. Line breaks are kept. |
| `image_urls_gu`, `image_urls_hi`, `image_urls_en` | 0 or more image URLs **per language**, separated by commas or new lines. Google Drive share links are converted automatically (the file must be shared as "Anyone with the link"). |
| `video_url_gu`, `video_url_en`, `video_url_hi` | Optional YouTube link or id **per language**. |
| `active` | `FALSE` or `no` hides the point. Blank means visible. |

**Language fallback.** If a heading or text is empty in the chosen language, the first available language is shown instead. Videos and images never fall back: a Gujarati reader is not shown English images or an English video, so a point shows none when its language has none.

**Adding a language.** Add `_xx` columns in both tabs and one entry in [`lib/languages.ts`](./lib/languages.ts) (plus the small UI labels in [`lib/strings.ts`](./lib/strings.ts)).

### `registrations` (written by the app)

`user_id, name, age, gender, mobile, email, country, state, district, user_type, registered_at, source, needs_assistance`

A repeat registration with the same mobile number updates the existing row.

The app adds a `verified` column (R): `Yes` once the reader has accepted or rejected (STOP) WhatsApp messages, otherwise `No` or blank.

### `whatsapp_consent` and `whatsapp_optout` (written by the app)

`whatsapp_consent` holds one row per user: the number being messaged, status, the exact consent text sent, when it was accepted and the chosen language. `whatsapp_optout` lists the numbers that sent STOP; they are not messaged again unless that phone confirms.

### `whatsapp_plan` (written by the app)

One row per user type, saved from Admin → WhatsApp → Content plan: `user_type, frequency, point_ids, updated_at`. `frequency` is `weekly`, `fortnightly` or `monthly`; `point_ids` is a JSON list of point ids in send order. The tab is created on the first save.

### `whatsapp_sends` (Supabase, written by the app)

One row per point sent to a reader: mobile, user id and type, point, kind (`scheduled`, `selected`, `default`, `broadcast`), India date and status. `whatsapp_stops` holds the numbers that sent STOP, checked just before each send. Create both with [`supabase/migrations/0004_whatsapp_sends.sql`](./supabase/migrations/0004_whatsapp_sends.sql).

### `camps` (written by the app)

One row per camp: `camp_id`, `date`, `country`, `state`, `district`, `taluka`, `phc`, `village`, `camp_type`, `organiser`, `supporter`, `created_by`, `created_by_email`, `created_at`, `updated_at`. Do not change `camp_id` or `created_by`: they decide which row a device updates and who may see it. Extra columns you add are left alone. See [Camps](#camps).

### `analytics` (written by the app)

`event_id, video_id, user_id, watched_at, language`

The `video_id` column holds a **chapter id** (chapter overview views) or a **point id** (point page views). The admin Chapters tab rolls point views up to their chapter.

### `archive_videos` (retired)

The old per-video catalog, formerly the `videos` tab. The app does not read or write it. It is hidden and protected, and is left out of the Supabase migration.

### `settings`

Site-wide settings, edited in **Admin → Settings**. The app creates this tab on the first save.

| Column | Notes |
|---|---|
| `key` | Which setting, e.g. `site_name`, `helpline_number`, `intro_video_url_gu`. |
| `value` | Its value. Empty switches off the helpline, a figure, the supporters or a video; for the site name and link preview text it means "use the default". |
| `updated_at` | Set by the app. |

A missing tab or row means the built-in default.

---

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

Environment variables:

- `SESSION_SECRET`: random string of 32+ characters for cookie encryption.
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SHEET_ID`: Google Sheets access.
- `NEXT_PUBLIC_SITE_NAME`: product name shown across the site (default `Community Oncology`). Rebuild after changing.
- `NEXT_PUBLIC_APP_URL`: the public address, used for social-preview metadata and the links in WhatsApp content. QR codes and the `/developers` docs use the URL the visitor is on.

- `MSG91_AUTH_KEY`, `MSG91_WHATSAPP_NUMBER`, `MSG91_CONSENT_TEMPLATE`, `MSG91_TEMPLATE_NAMESPACE`, `MSG91_WEBHOOK_SECRET`: WhatsApp consent messages. All five are needed; otherwise nothing is sent.
- `MSG91_CONTENT_TEMPLATE`, `CRON_SECRET`: WhatsApp content. Needed along with the five above and Supabase.

**WhatsApp consent.** A reader who is not yet verified is sent the approved template when they register or enter their mobile number. For replies to arrive, create an inbound webhook in MSG91 (WhatsApp → Webhook (New)) pointing to `https://<your-domain>/api/whatsapp/webhook`, with the header `x-webhook-secret` set to `MSG91_WEBHOOK_SECRET`.

**WhatsApp content.** A reader who accepted consent can pick a chapter and point in the chat. `/api/whatsapp/send-due` sends each due reader their next point; [`vercel.json`](./vercel.json) calls it daily at 10:00 IST, and any other scheduler can call it with `Authorization: Bearer <CRON_SECRET>`.

**Demo mode.** Without the Google variables the app runs on the sample content in [`data/guide.json`](./data/guide.json) and simulates registration and tracking, so it can be previewed without a sheet. Content is cached for 60 seconds, so Sheet edits show up within a minute.

### Staff sign-in and accounts

Staff sign in at `/admin/login` with a code emailed to them. A session lasts at most 8 hours and ends after 2 hours idle. Sign-ins, staff changes and admin changes are recorded in the Supabase `admin_audit` table with the person's email.

| Role | Can open | Can add |
|---|---|---|
| Super admin | `/admin` and `/camp` | managers and camp creators |
| Manager | `/camp`, all camps | camp creators |
| Camp creator | `/camp` | nobody |

Add, edit, disable and re-invite staff on the **Staff** screen (`/camp/staff`, also linked from the admin top bar). Disabling takes effect on the person's next click. Super admins cannot be added or promoted on that screen; add them by hand as below. A camp creator may have a district; super admins and managers work in every district. District names are typed: capitals and extra spaces are ignored, but spellings such as Mehsana and Mahesana count as two districts. One staff member can send 5 invite emails a minute and 30 a day.

There is no other way in: without Supabase (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) and working email, no staff can sign in. The reader pages are not affected.

Setup, once per Supabase project. **Run the migrations before deploying the code that needs them.**

1. Run [`supabase/migrations/0005_staff.sql`](./supabase/migrations/0005_staff.sql), [`0006_staff_management.sql`](./supabase/migrations/0006_staff_management.sql), [`0007_optional_district.sql`](./supabase/migrations/0007_optional_district.sql) and [`0008_manager_role.sql`](./supabase/migrations/0008_manager_role.sql), after the earlier migrations.
2. Authentication → Emails → SMTP Settings: host `smtp.resend.com`, port `465`, user `resend`, password a Resend API key.
3. Turn **Allow new users to sign up** off.
4. **Magic Link** email template: show the code (`{{ .Token }}`) and the address `https://www.oncocare.co.in/admin/login`, with no sign-in link.
5. **Invite user** email template: say they have been added, and give the address `https://www.oncocare.co.in/admin/login`. Remove `{{ .ConfirmationURL }}`.

**Super admins** are added by hand: Authentication → Users → Add user (email marked confirmed), then:

```sql
insert into profiles (id, role, full_name, email)
select id, 'super_admin', 'Their name', lower(email) from auth.users where email = 'them@example.com';
```

Limits: from one network address, 3 code requests a minute and 20 a day for an email, and 5 code tries a minute. Higher limits apply to each email and each address overall (`lib/staffLogin.ts`). Resend's free plan sends 100 emails a day, and Supabase allows 30 an hour.

### Camps

`/camp` lists camps and creates or corrects them, on a phone or computer, with or without internet. There is no delete. A manager or super admin sees every camp; a camp creator sees the ones they created or were assigned, and changes only the ones they created.

A manager or super admin can **Assign** a camp to several other camp creators (needs internet). They add, follow up and search its people and see its report, but cannot change the camp's date or place. Its creator always keeps it. Someone removed loses it at their next sync; entries they had not sent by then are refused, and are listed with the reason on their camp screen. If someone else has changed the list since it was opened, saving is refused. The list is kept in the `assigned_to` column of the `camps` tab.

Camps are saved on the device first, then synced to the `camps` tab of the Google Sheet, which the app creates on the first save. The status line shows online or offline, what is waiting and the last sync. **The Sheet holds camp data and people's names, mobile numbers and screening answers: share it with as few people as possible.**

Offline use:

- Open `/camp` once on the device while online and signed in, before going to a camp, and wait for **Ready for offline use**. Add it to the home screen from Chrome's menu.
- The screen opens from the stored copy at once. After a deployment, a device shows the new version the next time it is opened.
- What could not be sent is tried again by itself, after 15 seconds and then less often, and when the screen is looked at again.
- If two people change the same camp, the later change wins, however late it syncs. The older one is marked as refused on its device, with the newer values, to be checked and saved again.
- A device keeps working for 72 hours after its last sign-in. A session that has ended shows "Sign in to sync"; nothing is lost meanwhile.
- Unsynced entries are never deleted, including at sign-out. Only the person who saved them can send them.
- Disabling an account stops it syncing or fetching at once, but what is already on the device stays readable there for up to 72 hours.
- Supported: Chrome on Android and on computers. iPhone is not tested.
- The offline copy is set up by [`public/camp-sw.js`](./public/camp-sw.js), in production builds only.

#### People in a camp

**People** on a camp lists who has been screened there; **Add person** asks every screening question on one screen, each preset to No, and shows the score. Entries go to the `camp_people` tab, which the app creates on the first save.

- The questions and weights are the live ones from the Sheet. A device keeps a copy from its last sync, so it can ask and score without internet.
- The server scores the answers again. If the questions changed while the device was offline and it cannot, it keeps the device's score and sets `check_score` to TRUE.
- A person needs a consent tick to be saved. The consent line is shown in the language chosen for the questions. A mobile number already used by someone on the device gives a warning, not a block.
- After syncing, the device keeps no answers, and only people in camps the signed-in person created or was assigned. Name, age, sex, mobile and date can be corrected offline; answers only online. The list of any other camp is fetched when it is opened, and is not kept.
- A half-typed person is kept on the device until saved or cancelled, so a reload or a new sign-in does not lose it.
- The audit log records who saved a person or their follow-up, never their details.
- There is no delete.

#### Follow-up at a camp

**Follow-up** on a person records the VIA (women), breast and oral exams, tests, oncologist opinion, final outcome, suspected site and remarks. **Needs follow-up** lists those still Pending.

- The score pre-selects the result: 0 is no follow-up and Normal; 1 or more is follow-up needed and Pending. Either can be changed. A score of 1 or more is never marked Normal by itself.
- Recording any result keeps the person in follow-up, even if their answers are corrected later. "Not needed" is refused while a result is recorded.
- A blank cell in the Sheet means nobody set it and the score decides. A blank exam, test or opinion is Pending.
- Follow-up works offline and syncs field by field, so two phones recording different exams do not undo each other. Each field's last change is kept in `follow_up_times`.

#### Finding a person

Above the camp list, **District**, **Taluka** and **PHC** narrow the camps, and a search box finds people by part of a name or mobile number (at least 3 characters, first 50 matches). Opening a result opens that camp with the person first.

- A report can be copied as WhatsApp text: **Copy short report** (camp only; the few lines staff send by hand, where suspected means an abnormal exam), **Copy summary** (all counts) for a camp or district, and **Copy full report** for a camp, which adds each person's name and exam results. Both are recorded, like a download; if that takes more than 20 seconds it is given up, with a message. The screen says when the text is on the clipboard. Once pasted into WhatsApp, the text is outside the app.
- A manager or super admin can open and follow up people in any camp; a camp creator only in those they created or were assigned.
- Without internet, only the people on the device are searched, and the screen says so. Another creator's camp lists only entries still waiting on the device, unless it was already on screen.

#### Reports

**Report** on a saved camp, or **Reports** at the top for a district between two dates. Reports are made on the server, so they need internet, and can be about a minute old because of the Google Sheets read limit.

- A district report takes camps by **camp date**, so one camp is never split between two reports, and adds totals by taluka and PHC.
- Counts: registered, sex, age group, score band (the Sheet's limits), VIA, breast and oral exams, tests, oncologist opinion and final outcome. Tapping a number lists those people.
- Exam "Pending" and "Not done", and the tests and opinion counts, cover only people who need follow-up. VIA counts women and anyone with a VIA result.
- Reports count camp entries, not reader accounts: someone screened at two camps counts twice.
- A camp report has the **named list**: everyone registered, with screening date, taluka, village, name, VIA, breast and oral. No age, sex or mobile.
- **Download counts**, **Download names** and **Print** are recorded in the audit log first; if that fails, nothing is made. The browser's own print menu prints the counts but not the names until **Print** has been used.

### Checks

```bash
npm run lint
npm run build
```

> Don't run `npm run build` while `npm run dev` is running in the same folder: both write to `.next` and the dev server breaks. Stop it first, or delete `.next` and restart it afterwards.

---

## Testing

```bash
npm test             # tests only, a few seconds
npm run test:watch   # re-runs while you code
npm run check        # lint + tests + production build: run after any major change
```

The tests use an in-memory fake Google Sheet and no network, so they need no credentials and never touch real data. `npm run check` rebuilds `.next`, so stop `npm run dev` first.

Covered: registration and screening, guide content and reading progress, quiz logging, the partner API, admin sign-in and content editing. Not covered: page layout, buttons and other in-browser behaviour, and real Google or Supabase connections. Check those by hand.

When you add a feature, add tests in `tests/` and list any new `app/api/` or `lib/` file in `tests/coverage-map.test.ts`. If you change screening weights on purpose, run `npx vitest run -u` and review the snapshot diff.

## QR code links

| Target | URL |
|---|---|
| Whole guidebook (language selector) | `https://yourdomain.com/` |
| A chapter | `https://yourdomain.com/guide/<chapter_id>?lang=gu` |
| A single point | `https://yourdomain.com/guide/<chapter_id>/<point_id>?lang=gu` |

Download print-ready cards from `/admin` → **Chapters**. Pick the QR language first; the title on the card follows it.

---

## Tech stack

Next.js 14 (App Router) · TypeScript · CSS Modules · `iron-session` · Google Sheets API v4 · Chart.js · `qrcode`. Design notes are in [`.impeccable.md`](./.impeccable.md).
