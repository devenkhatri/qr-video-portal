# DRNT-4: Introduction video on the Home page, with admin-editable settings

## Intent
Visitors to the main Home page can watch the introduction video, which explains the whole platform,
in the language they are reading. The admin can change the video links, and the other site-wide
settings, from the Admin screen without a deploy. They live in a new `settings` tab of the Google Sheet.
The ticket asked to wait for user testimonials; on 2026-12-11 the decision was to go ahead with the
first video versions now.

## Goals
- The video sits in the Home hero: after the title and tagline, before the share button.
- It follows the page language: the same `?lang=` → saved choice → Gujarati rule as the rest of the page.
- Tap to play: only a thumbnail and a play button until tapped. Then the YouTube player loads and plays.
- A new Admin tab, **Settings**, edits every site-wide setting listed below.
- A new `settings` tab in the Google Sheet stores them.

## First videos (built in as defaults)
| Language | Link |
|---|---|
| English | https://youtu.be/E2khI2iBYj8 |
| Hindi | https://youtu.be/G7H-4T7KVdY |
| Gujarati | https://youtu.be/UiDvt_kPOMw |

## Settings
| Group | Setting (key) | Default today | Empty field means |
|---|---|---|---|
| General | Site name (`site_name`) | `NEXT_PUBLIC_SITE_NAME`, else Onco Care | default |
| General | Link preview title (`share_title`) | the current share title | default |
| General | Link preview description (`site_description`) | the current description | default |
| Helpline | Helpline number (`helpline_number`) | +91 9099902211 | helpline hidden |
| Home figures | Years, patients, health workers, people screened, districts, hospitals (`stat_experience_years`, `stat_patients_supported`, `stat_health_workers`, `stat_people_screened`, `stat_districts`, `stat_hospitals`) | 8, 65,000+, 10,000+, 1,00,000+, 3, 10+ | that figure hidden |
| Supporters | Supporter names, one per line (`supporters`) | the three current names | section hidden |
| Introduction video | `intro_video_url_gu`, `intro_video_url_hi`, `intro_video_url_en` | the links above | no video |

## Non-goals
- Translated page text (titles, audiences, highlights, figure labels, medical disclaimer). That is
  content in three languages, not a setting.
- The "Developed by" credit in the footer.
- Secrets and deployment values (passwords, Google and Supabase keys, public address, client IP header).
  They stay in environment variables.
- Screening questions, weights and bands. They are medical decisions.
- Creating new setting names from the Admin screen.
- User testimonials, counting video plays, and showing the video on any other page.

## Approaches
Video placement:

| Option | Gain | Cost |
|---|---|---|
| **A. Hero, tap to play (chosen)** | Seen first; page stays light on mobile data | A small new component; content below moves down |
| B. Own section below the hero, normal embed | Simplest | Player loads for every visitor; easier to miss |
| C. "Watch intro" button opening a popup | Layout barely changes | Most visitors would not notice the video |

Where the links live: the code (needs a deploy to change) or a **`settings` tab in the Sheet, edited
from Admin (chosen)**.

## Design

### `settings` tab
Header row `key`, `value`, `updated_at`; one row per setting, with the keys above. The app creates the tab on the first save, so no manual
step is needed. Rows the app does not know are left alone.

### What a value means
- No tab, or no row for a key: the default is used.
- A row with an empty value: as in the last column of the table.
- A value that is not valid (typed straight into the Sheet): the default is used. Video values must be
  YouTube links; the helpline must be a phone number.
- The Sheet cannot be read: the pages still load with the last values read, or the defaults if none were read yet.
  The next try is a minute later.

### Reading and saving
- `lib/settings.ts` (new): the list of settings with their defaults, reading with a 60-second cache,
  and saving. Only the fields the admin changed are saved, with existing rows written in one request.
  Pages and other server instances catch up within a minute.
- `app/api/admin/settings/route.ts` (new): `GET` and `PUT`, signed-in admin only. An invalid
  value is rejected and nothing is written.

### Screens
- `components/admin/SettingsPanel.tsx` (new): one card per group, a field per setting, thumbnail
  previews for the videos, and one Save. Each field says what leaving it empty does.
- The site name reaches every place it appears (header, footer, admin, share messages, page titles,
  install name) from the setting, not only from the environment variable.
- The Admin bottom bar goes from 7 to 8 items; it must stay usable at 360px.
- `components/IntroVideo.tsx` (new): 16:9 thumbnail button; after the tap, a `youtube-nocookie.com`
  iframe with `autoplay=1`. Changing language brings back the thumbnail.
- Home page: full width on phones, at most 720px on larger screens. The play button's label is in the
  page language; Hindi and Gujarati labels need a native speaker's check.

## Tests and checks
- Settings: defaults, the rules above, Sheet down, save creates the tab, save keeps other rows,
  invalid value writes nothing, visitors who are not signed in are refused.
- `npm run check`.
- Browser at 360px and desktop: video in all three languages; change each group in Admin and see it on the site.

## Left to the builder
Styling, spacing, thumbnail size.
