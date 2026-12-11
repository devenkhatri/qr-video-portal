# DRNT-34: home link depends on whether the reader is signed in

## Intent
A reader who has signed in should be taken to `/start`, the first page they see after signing in,
when they press "home". A visitor who has not signed in keeps going to the public home page (`/`).
The ticket's last line says "logged in" a second time; it is read as "not logged in".

"Signed in" means registered on this device (`qr_user_registered` cookie, or `user_registered` in
localStorage). Admin sign-in has no effect.

## Goals
- The header logo goes to `/start?lang=…` for signed-in readers and to `/` for everyone else.
- The link updates as soon as someone registers on the current page, without a reload.
- Every reader page has a "Homepage" link in the footer, so signed-in readers can still reach
  its program information and share button.

## Non-goals
- No redirect: opening `/` (typed, shared link, QR code, installed app) still shows the home page.
- No change to admin links, sign-out (which already returns to `/`) or the PWA `start_url`.

## Approaches
Destination for signed-in readers:
- **`/start` (chosen):** matches the ticket's wording. Costs one extra tap to reach the chapters.
- **`/guide`:** straight back to reading, but not the page seen right after signing in.

Where the decision is made:
- **In the browser (chosen):** reuses the existing sign-in check, including the localStorage
  fallback, and reacts to the `identity-changed` event. The server-rendered link is `/` until the
  page loads.
- **On the server from the cookie:** right on first paint, but every page would have to pass it to
  the header, and it misses localStorage-only devices.

## Design
- `lib/homeLink.ts`: `homeHref(signedIn, lang?)` returns `/`, `/start` or `/start?lang=xx`.
- `lib/useRegistrationGate.ts`: add `useIsRegistered()`, false on first render, re-read on
  `identity-changed`.
- `components/SiteHeader.tsx`: the logo link uses the two above.
- `app/start/StartClient.tsx`: hide the floating "Home" button once the reader is signed in. It
  points at `/`, which would contradict the new rule, and `/start` is now their home.
- `components/SiteFooter.tsx`: add a "Homepage" link to `/`, shown to everyone on every page.
  `/` picks up the saved language by itself.
- `lib/strings.ts`: new label in three languages: "Homepage", "હોમ પેજ", "होम पेज". Gujarati and Hindi need native review.

## Testing
- `tests/home-link.test.ts` covers `homeHref`; `lib/homeLink.ts` is added to the coverage map.
- The hook, header, footer and `/start` button are checked by hand in a browser (the test setup
  runs in Node only): signed out, registering on `/start`, signed in, sign out.

## Left to the builder
Footer link placement and styling, following the existing "Admin login" link.
