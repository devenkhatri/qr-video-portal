# DRNT-36: WhatsApp content plan and consent list (design)

## Intent
The client wants to choose which guide points each type of user receives on WhatsApp, and how often.
DRNT-37 will offer the same points in chat. Admins also need to see each user's WhatsApp consent.

## Scope
In: a new admin tab, **WhatsApp**, with two views: **Content plan** and **Consents**.

Out: sending anything, scheduled jobs, STOP/pause changes and users changing their timeline. These move
to DRNT-37 or a new ticket. Admins cannot create user types or edit consents.

## Content plan
- One plan per user type, using the nine types in `USER_TYPES` (`lib/registrationStrings.ts`).
- Frequency per type: weekly (default), every two weeks, or monthly.
- Points are listed by chapter. The admin ticks points and orders the ticked ones with up and down
  buttons. The order is one list per user type and may cross chapters.
- Nothing is ticked at the start. New points are not added to any plan automatically.
- A point that is later hidden or deleted is left out when the plan is read, and dropped on next save.
- Save applies to the selected type. Switching type with unsaved changes asks first.

Stored in a new Sheet tab, `whatsapp_plan`, created on first save:
`user_type, frequency, point_ids, updated_at`. One row per type; `point_ids` is a JSON array in order.
Writes are RAW, as elsewhere.

## Consents
- One row per registered user: name, user type, masked mobile, status, accepted date.
- Search by name or mobile; filter by status and user type.
- Statuses: Not asked, Sent (awaiting reply), Awaiting new number, Accepted, Stopped, Invalid number,
  Send failed, and Verified in Sheet (marked `Yes` by hand, with no consent record).
- A number listed in `whatsapp_optout` shows as Stopped.
- Opening a row shows the registered number, the number that confirmed (they can differ), the consent
  text, sent and accepted dates, and language.
- Read-only. Sources: `registrations`, `whatsapp_consent`, `whatsapp_optout`.

## Errors
- Both views need an admin session.
- If the Sheet cannot be read, show an error and a retry. Never show an empty plan that could then be
  saved over the real one.
- Saving rejects an unknown user type, frequency or point id.

## Approaches
Layout:
1. **One WhatsApp tab with two views (chosen).** Keeps WhatsApp together and adds one nav button.
2. Two new tabs. One tap closer, but the phone bar goes from 8 buttons to 10.
3. Consents inside Users. Good for one person, poor for reviewing consents as a whole.

Storage: a Sheet tab, like the other admin data. Supabase holds only partner API data.

## Tests
Plan read and save (validation, hidden points, missing tab), the consent list (each status, opt-out,
differing number), both routes refusing non-admins, and `tests/coverage-map.test.ts` entries for new files.
