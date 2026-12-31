# Staff email-code login (DRNT-62, first release)

Approved by Deven on 31 Dec 2026.

## Intent
Replace the shared admin password with a personal sign-in, so the portal knows who did what.

## Scope
- Super admins sign in with a code sent by email (Supabase Auth, Resend as SMTP). No magic link, no passwords.
- A session lasts at most 8 hours and ends after 2 hours idle. The app enforces both (Supabase's settings are Pro only).
- A disabled or removed account loses access on its next request.
- Sign-ins and every admin change are recorded with the person's id and email.
- The shared password is removed once both super admins have signed in by code in production.

## Not now
District admin and camp creator access, invite and manage-staff screens, district and camp filtering (all come
with the camp module, DRNT-55/56). No change for readers, WhatsApp or the partner API. All data stays where it is.

## Approaches
- **Chosen:** Supabase checks the code, the app keeps its own `iron-session` cookie and reads the role from
  `profiles` on each staff request. Smallest change, no Supabase key in the browser.
- **`@supabase/ssr` sessions:** more moving parts, and idle sign-out would still be ours to write.
- **NextAuth, Clerk, WorkOS:** reviewed and not chosen; roles, camp rules and audit would be ours either way.

## Already done (31 Dec 2026)
Resend and SMTP set up, sign-ups off, `profiles` table and `admin_audit` actor columns created, two super admins added.
