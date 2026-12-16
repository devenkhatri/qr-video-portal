# DRNT-37: WhatsApp content delivery (design)

## Intent
The client wants readers to get guide points on WhatsApp: some chosen by the reader in chat, some sent on a
schedule. Admins already set, per user type, which points are sent, in what order and how often (DRNT-36).

## Scope
**Goals**
- A reader picks a chapter, then a point, and receives it.
- Each selection also carries the default item: the next point in the plan they have not been sent.
- At the admin's frequency for their user type, a reader gets a scheduled message with the default item.
- STOP ends both.
- Every send is recorded in Supabase and shown in Admin.
- An admin can send one chosen point to everyone of a user type at once ("Send now").

**Not in scope**
- Readers changing their frequency (decided: only the admin's plan sets it).
- Delivery and read reports from WhatsApp, or changes to the plan screen's settings.
- Moving consents or the plan out of the Sheet.
- The consent rate limit noted in DRNT-35. It is still needed before WhatsApp is switched on.

**Must not happen**
- A message to someone who has not accepted consent, or who sent STOP.
- The same scheduled message twice.

## Constraints
- A message we start must use a pre-approved template. Lists and buttons work only within 24 hours of the
  reader writing or tapping.
- A list holds 10 rows. Row titles are short (24 characters), so a point's full heading goes in the row
  description. Check these limits and MSG91's list format against their docs before building.
- Stay portable off Vercel.
- Tests never touch real data.

## What the reader sees
```
Scheduled message                     After "Choose a topic", or any message
+--------------------------------+    +--------------------------------+
| <point heading>                |    | Choose a chapter     [ List ]  |
| <link>                         |    |   1. Diagnosis                 |
| Reply STOP to stop.            |    |   ...                          |
|      [ Choose a topic ]        |    |   More                         |
+--------------------------------+    +--------------------------------+
                                        then: Choose a point  [ List ]
                                        then: <chosen point + link>
                                              Also for you: <default item + link>
```

## Behaviour
**Who counts.** A reader is a mobile number with an `accepted` consent that is not opted out. Their user type
comes from their registration ("Other: ..." counts as Other). If a number has several accepted records, the
newest is used. Messages use the language saved on the consent, English by default.

**Chat.** STOP and the consent steps are handled first, as now. After that, any message or a "Choose a topic"
tap from an accepted reader gets the chapter list. Only chapters and points in that user type's plan are
listed, hidden ones left out, points in plan order. Lists longer than 10 show 9 rows and "More". A tap on a
point that has since left the plan gets the chapter list again. A type with an empty plan gets one line saying
there is nothing to share yet.

**Default item.** The first point in the plan this reader has not been sent by any route, skipping the one
they just chose. Once every point has been sent, the plan repeats: the one sent longest ago comes next.

**Schedule.** A daily run at 10:00 IST sends to each reader who is due: never had a scheduled message, or the
last one was 7 days (weekly), 14 days (every two weeks) or one month (monthly) ago. Choosing points in chat
does not move the date. Messages keep going after the last point: the plan starts again.

**Links** are the point page with `?lang=`, built from `SITE_URL`. A reader whose browser has not registered
sees the registration form first, as today.

## Message template
Name `program_update_v1`, one version per language (`en`, `hi`, `gu`). Submitted as Utility; Meta may
classify it as Marketing.

- Body, with `{{1}}` = the point's heading:
  - en: `Here is your learning update from the Cancer Education & Support Program by oncocare.co.in.` /
    `Your topic: {{1}}` / `Tap Read now to open it, or Choose a topic to pick another.`
  - hi: `oncocare.co.in के कैंसर शिक्षा और सहायता कार्यक्रम से आपकी नई जानकारी।` /
    `आपका विषय: {{1}}` / `इसे पढ़ने के लिए "पढ़ें" दबाएँ, या दूसरा विषय लेने के लिए "विषय चुनें" दबाएँ।`
  - gu: `oncocare.co.in ના કેન્સર શિક્ષણ અને સહાય કાર્યક્રમ તરફથી તમારી નવી માહિતી.` /
    `તમારો વિષય: {{1}}` / `તે વાંચવા "વાંચો" દબાવો, અથવા બીજો વિષય લેવા "વિષય પસંદ કરો" દબાવો.`
- Footer: `Reply STOP to stop these messages.` / `ये संदेश बंद करने के लिए STOP लिखें।` /
  `આ સંદેશા બંધ કરવા STOP લખો.`
- URL button (`Read now` / `पढ़ें` / `વાંચો`): `https://oncocare.co.in/guide/{{1}}`, filled at send time.
- Quick reply (`Choose a topic` / `विषय चुनें` / `વિષય પસંદ કરો`).

If MSG91 does not allow both buttons, the link moves into the body. Hindi and Gujarati wording needs a
native reader's check.

## Admin
**Send now.** In the WhatsApp tab the admin chooses a user type and one point from that type's plan. A
confirmation shows how many readers will receive it. It goes to accepted, not-stopped readers of that type,
in each one's language, with the same template. It does not move anyone's scheduled date, and it counts as
sent for the default item. A reader gets a given point by Send now at most once a day, so a double press
sends nothing twice. If a run cannot finish in time, the screen says how many are left, and sending the same
point again reaches only those. Failures are not retried.

**Sends.** Another new view in the WhatsApp tab, newest first, 50 to a page: date and time, name, masked mobile,
user type, point, kind (scheduled, chosen in chat, default item, send now) and status (sent, failed, or
unknown when a claim has no outcome). Filters: user type and status. Read-only. If Supabase cannot be read,
it says so instead of showing an empty list.

## Approaches (where sends are recorded)
1. Google Sheet tab. No setup, but nothing stops two runs sending the same message, and it adds to Sheet
   quota use.
2. **Supabase (chosen).** A unique key blocks the second send and history can grow. Needs a migration and
   Supabase set up in production.

## How it works
- New table `whatsapp_sends`: mobile, user id, point id, user type, kind (`scheduled`, `selected`, `default`, `broadcast`), send date,
  status (`claimed`, `sent`, `failed`), timestamps. Row level security on, no policies, as in the other tables.
- A scheduled send first inserts its row. A unique index on mobile and send date, for scheduled rows that have
  means only one run can claim it. The message is sent only after the claim succeeds. A failed send is
  marked `failed` and never retried: it counts as that period's message, and the reader gets the following
  point on their next date. The failed point comes round again when the plan repeats.
- Send now claims rows the same way, with a second unique index on mobile, point and send date for
  `broadcast` rows.
- A STOP is also written to a `whatsapp_stops` table, checked just before every scheduled or Send now
  message. The Sheet stays the record.
- A run sends to the longest-waiting due readers first.
- Endpoint `/api/whatsapp/send-due`, protected by `Authorization: Bearer <CRON_SECRET>`, called by a Vercel
  schedule. Any other scheduler can call it.
- A run reads the Sheet once, not once per reader, stops before the function time limit and leaves the rest
  due for the next run. It reports counts of sent, failed and left over.
- The webhook and MSG91 adapter are extended: list messages, the new template, and row ids for chapters,
  points and "More".
- Without Supabase, `CRON_SECRET` or the new template settings, content delivery is off. Consent works as now.

## Errors
- A webhook reply still returns 200, as now.
- If the Sheet or Supabase cannot be read, nothing is sent. Never treat an unreadable history as empty.

## Tests
Due dates for each frequency, the default item (including the plan repeating), list paging, only accepted and not
stopped readers, a second run sending nothing, a failed send not retried, the endpoint refusing a wrong secret.
Supabase gets an in-memory fake beside the fake Sheet. New files go in `tests/coverage-map.test.ts`.

## Before switching on
1. Consent template approved and consent tried on a real phone (DRNT-35).
2. Consent rate limit added.
3. New template (below) approved in English, Hindi and Gujarati.
4. Migration run and `SUPABASE_*`, `CRON_SECRET`, template settings and
   `NEXT_PUBLIC_APP_URL=https://oncocare.co.in` set in production.

## Left to the builder
Module layout, row id format, batch size and the schedule's config form. `.env.example` and README updates.
