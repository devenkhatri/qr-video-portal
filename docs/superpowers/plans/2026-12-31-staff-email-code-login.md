# Staff Email-Code Login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development if asked) to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Super admins sign in with an emailed code instead of the shared password, and every admin change records who made it.

**Architecture:** Supabase Auth sends and checks the code on the server. The app keeps its `iron-session` cookie, stores who signed in and when, and reads the role from `profiles` on each staff request. `isAdminRequest()` stays the one permission check.

**Tech Stack:** Next.js 14.2 App Router, `iron-session`, `@supabase/supabase-js`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-31-staff-email-code-login-design.md`

## Global Constraints
- Session: 8 hours maximum, sign-out after 2 hours idle.
- Email code only. No magic link, no sign-up; `shouldCreateUser: false`.
- Admin access requires `profiles.role = 'super_admin'` and `disabled_at` null.
- No Supabase key or client in browser code. No new environment variables or dependencies.
- Readers, WhatsApp and the partner API behave as before.
- Tests never touch real Supabase or the network. New files in `app/api/` or `lib/` go in `tests/coverage-map.test.ts`.
- `npm run check` passes before every commit. It breaks a running `npm run dev`, so stop that first or build in a copy.

## Review Focus
1. Unknown email, or an account with no super admin profile: same reply as a real one when asking for a code; refused at verify. (Task 4)
2. Account disabled during a session: the next request gets 401. (Task 2)
3. Supabase down or not configured: nobody gets access; sign-in answers 503. (Tasks 2, 4)
4. `" Deven@Example.com "` and a code pasted as `123 456` both work. (Task 4)
5. Requests from an open but unused admin tab must not keep the session alive. (Tasks 2, 5)

## Delivery
PR 1 = Tasks 1-2. PR 2 = Tasks 3-5. PR 3 = Task 6, only after both super admins have signed in by code in production.

**Before PR 1 is merged:** confirm `SESSION_SECRET` (32+ characters) is set in Vercel.

---

### Task 1: Session rules

**Files:** Modify `lib/session.ts`. Create `supabase/migrations/0005_staff.sql`. Test `tests/staff-session.test.ts`. Modify `tests/coverage-map.test.ts`.

**Interfaces (produces):**
```ts
export interface StaffSession { id: string; email: string; signedInAt: number; lastSeenAt: number }
export interface SessionData { isAdmin?: boolean; staff?: StaffSession }
export const SESSION_MAX_MS = 8 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;
export function staffSessionLive(s: StaffSession | undefined, now?: number): boolean;
export function isSignedIn(data: SessionData, now?: number): boolean; // isAdmin || staffSessionLive(staff)
```

- [ ] **Step 1: Failing tests**
```ts
const s = { id: 'u1', email: 'a@x.in', signedInAt: 0, lastSeenAt: 0 };
const H = 3_600_000;
expect(staffSessionLive(s, 2 * H - 1)).toBe(true);
expect(staffSessionLive(s, 2 * H)).toBe(false);                              // idle
expect(staffSessionLive({ ...s, lastSeenAt: 8 * H - 1 }, 8 * H - 1)).toBe(true);
expect(staffSessionLive({ ...s, lastSeenAt: 8 * H }, 8 * H)).toBe(false);    // maximum
expect(staffSessionLive(undefined)).toBe(false);
// production without SESSION_SECRET: never the built-in default
vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('SESSION_SECRET', '');
expect(sessionOptions.password).not.toBe('complex_password_at_least_32_characters_long_default');
expect(String(sessionOptions.password).length).toBeGreaterThanOrEqual(32);
expect(sessionOptions.password).toBe(sessionOptions.password);
```
- [ ] **Step 2:** `npx vitest run tests/staff-session.test.ts` → FAIL.
- [ ] **Step 3:** Implement. `password` becomes a getter: `SESSION_SECRET`; else in production a random value created once per process (`crypto.randomBytes(32)`) with a `console.error`; else the current development default. It must not throw: reader pages read the session too.
- [ ] **Step 4:** Save the SQL already run in Supabase as `0005_staff.sql`:
```sql
create table if not exists profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        text not null check (role in ('super_admin','district_admin','camp_creator')),
  full_name   text not null,
  mobile      text,
  district    text,
  created_by  uuid references auth.users (id) on delete set null,
  disabled_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (role = 'super_admin' or district is not null)
);
alter table profiles enable row level security;
alter table admin_audit add column if not exists actor_id uuid;
alter table admin_audit add column if not exists actor_email text;
```
- [ ] **Step 5:** `npm run check` → PASS. Commit `feat: staff session limits and safe session secret (DRNT-62)`.

### Task 2: One permission check

**Files:** Create `lib/staffAuth.ts`, `tests/helpers/fakeSupabase.ts`, `tests/staff-auth.test.ts`. Modify `lib/adminAuth.ts`; `app/api/admin/{content,quiz,chapters,stats}/route.ts` and `app/api/admin/login/route.ts` (GET); `app/admin/page.tsx`; `app/page.tsx`, `app/start/page.tsx`, `app/screening/page.tsx`, `app/guide/page.tsx`, `app/guide/[chapterId]/page.tsx`, `app/guide/[chapterId]/[pointId]/page.tsx`; `tests/coverage-map.test.ts`.

**Interfaces (consumes Task 1; produces):**
```ts
// lib/staffAuth.ts
export interface Staff { id: string | null; email: string | null; role: 'super_admin' } // null id/email: password sign-in
export async function getStaff(opts?: { touch?: boolean }): Promise<Staff | null>; // touch defaults to true
// lib/adminAuth.ts (name unchanged, so existing test mocks keep working)
export async function isAdminRequest(): Promise<boolean>; // (await getStaff()) !== null
```
`fakeSupabase` provides `from('profiles').select().eq().maybeSingle()`, `from('admin_audit').insert()`, `rpc('hit_rate_limit')` and an auth client with `signInWithOtp` / `verifyOtp`, with `reset()`, `failing` (every call errors) and recorded calls; tests mock `@/lib/supabase` with it.

- [ ] **Step 1: Failing tests** (`staff-auth.test.ts`, real `iron-session` with a cookie jar as in `admin.test.ts`):
  - a live session for a `super_admin` → `isAdminRequest()` true
  - `district_admin`, `camp_creator`, no profile row, `disabled_at` set → false
  - disabled after a first successful call → the next call is false
  - `failing` or `getSupabase()` null → false
  - `lastSeenAt` 61 s old → updated in the cookie after `getStaff()`; unchanged after `getStaff({ touch: false })`
  - `cookies().set` throwing (server component) → still returns the staff
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Order: live `session.staff` → read profile; otherwise `session.isAdmin` → password super admin. Save `lastSeenAt` only when more than 60 s old, inside `try/catch`.
- [ ] **Step 4:** Replace the inline `session.isAdmin` checks in the four routes and `app/admin/page.tsx` with `isAdminRequest()`. `GET /api/admin/login` returns `{ isAdmin: (await getStaff({ touch: false })) !== null }`. Reader pages use `isSignedIn(session)` (display of the admin link only, no database read).
- [ ] **Step 5:** `npm run check` → PASS, existing tests unchanged. `grep -rn "session.isAdmin" app lib` shows only the login route's password path and `lib/`. Commit `feat: one staff permission check (DRNT-62)`.

### Task 3: Record who changed what

**Files:** Modify `lib/apiLog.ts`, `lib/staffAuth.ts`, `app/api/admin/{content,quiz,settings}/route.ts`, `app/api/admin/whatsapp/{plan,broadcast}/route.ts`. Test `tests/staff-audit.test.ts`.

**Interfaces:**
```ts
// lib/staffAuth.ts — never throws; nulls outside a request or for a password sign-in
export async function currentActor(): Promise<{ actorId: string | null; actorEmail: string | null }>;
// lib/apiLog.ts — AuditEntry gains optional actorId/actorEmail; both writers fill them from currentActor() when absent
```

- [ ] **Step 1: Failing tests:** signed in as `a@x.in`, each row below records one entry with `actor_email: 'a@x.in'`; a request that fails validation records none; an audit insert error does not fail the request; `writeRequiredAudit` and partner changes carry the actor too.

| Route | `action` | `target_type` | `target_id` |
|---|---|---|---|
| content POST / PUT | `content.create` / `content.update` | `chapter` or `point` | item id |
| content PATCH | `content.move` / `content.visibility` | `chapter` or `point` | item id |
| quiz PUT | `quiz.update` | `quiz` | point id (details: `lang`, question count) |
| settings PUT | `settings.update` | `settings` | `settings` (details: values sent) |
| whatsapp plan PUT | `whatsapp_plan.update` | `whatsapp_plan` | user type |
| whatsapp broadcast POST | `whatsapp.broadcast` | `whatsapp` | point id (details: user type, counts) |

- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement with `logAdminAudit` after the change succeeds, `ip: clientIp(req.headers)`. No reader mobile numbers in `details`.
- [ ] **Step 4:** `npm run check` → PASS. Commit `feat: audit every admin change with the actor (DRNT-62)`.

### Task 4: Send and verify the code

**Files:** Modify `lib/supabase.ts`. Create `lib/staffLogin.ts`, `app/api/admin/login/code/route.ts`, `app/api/admin/login/verify/route.ts`, `tests/staff-login.test.ts`. Modify `tests/coverage-map.test.ts`.

**Interfaces:**
```ts
// lib/supabase.ts — a NEW client every call: after verifyOtp a client acts as the user, and RLS would block the shared one
export function createAuthClient(): SupabaseClient | null;
// lib/staffLogin.ts
export class LoginError extends Error { constructor(message: string, readonly status: number) }
export async function sendCode(email: unknown, ip: string | null): Promise<void>;
export async function verifyCode(email: unknown, code: unknown, ip: string | null): Promise<{ id: string; email: string }>;
```
`POST /code {email}` → `200 {ok:true}`. `POST /verify {email, code}` → `200 {success:true}` and sets `session.staff` (removes `isAdmin`). Errors: `{error}` with the status.

Values: email trimmed and lower-cased; code with spaces removed, 6-10 digits. Limits through `hit_rate_limit`: send `otp:<email>` 3/min 20/day and `otp-ip:<ip>` 10/min 50/day; verify `otp-try:<email>` 5/min 30/day. Over a limit → 429.

| Case | Status | Message |
|---|---|---|
| Bad email or code format | 400 | `Enter a valid email address.` / `Enter the code from the email.` |
| `signInWithOtp` error `otp_disabled` or `signup_disabled` (unknown email) | 200 | same as success |
| Any other send error, Supabase not configured, rate RPC error | 503 | `We couldn't send the code. Try again in a few minutes.` |
| Wrong or expired code | 401 | `That code is wrong or has expired.` |
| Correct code, no active super admin profile | 403 | `This account doesn't have admin access.` |

- [ ] **Step 1: Failing tests:** one per table row and limit; `" Deven@Example.com "` and `"123 456"` are normalised in the recorded calls; `shouldCreateUser: false` is passed; after a successful verify `isAdminRequest()` is true and audit has `staff.sign_in` (`target_type: 'staff'`, `target_id` = user id); after 401/403 it is false; two verifies use two different auth clients.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. `verifyOtp({ email, token, type: 'email' })`. Routes stay thin: read JSON, call `lib/staffLogin`, save the session, `clientIp(req.headers)`.
- [ ] **Step 4:** `npm run check` → PASS. Commit `feat: sign in with an emailed code (DRNT-62)`.

### Task 5: Login screen, idle sign-out, docs

**Files:** Modify `app/admin/login/page.tsx`, `app/admin/login/login.module.css`, `components/admin/AdminDashboard.tsx`, `README.md`. Create `components/admin/SessionWatch.tsx`.

- [ ] **Step 1:** Login page: email → `Email me a code` → code field (`inputMode="numeric"`, `autoComplete="one-time-code"`) → `Sign in`. Show the server's `error`. Offer `Send a new code` after 60 s and `Use a different email`. Keep the password form behind a `Use password instead` link. After sending, the text reads `If <email> has admin access, a code is on its way.`
- [ ] **Step 2:** `SessionWatch`: every 60 s and on window focus, `GET /api/admin/login`; if `isAdmin` is false, go to `/admin/login`. Ignore network errors. Render it in `AdminDashboard`.
- [ ] **Step 3:** README: how sign-in works, adding a super admin (dashboard user + insert), disabling one (`update profiles set disabled_at = now() where id = '…'`), migration `0005_staff.sql`, Resend/SMTP settings, limits (100 emails a day, 30 an hour).
- [ ] **Step 4:** `npm run check` → PASS. Commit `feat: email code sign-in screen (DRNT-62)`.
- [ ] **Step 5: By hand, on the deployed build:**
  - the email shows a code (no link) and is not in spam
  - both super admins sign in
  - an unknown address gets the same message, no email, and no new user in Supabase
  - a wrong code is refused
  - a disabled super admin is refused (then re-enable)
  - a content edit appears in `admin_audit` with your email
  - reader pages, WhatsApp admin and the partner API work

### Task 6: Remove the shared password (PR 3)

**Files:** Modify `app/api/admin/login/route.ts` (delete `POST`), `app/admin/login/page.tsx`, `lib/session.ts` (drop `isAdmin`), `lib/staffAuth.ts`, `tests/admin.test.ts`, `tests/setup.ts`, `tests/staff-auth.test.ts`, `.env.example`, `README.md`.

- [ ] **Step 1: Change tests on purpose** (state this in the PR): the two password tests in `admin.test.ts` are replaced by "signs in by code and out again"; `signIn()` uses the verify route with `fakeSupabase`; add `a cookie from the old password sign-in (isAdmin: true) → false`.
- [ ] **Step 2:** Run → the new cookie test FAILS.
- [ ] **Step 3:** Remove the password path and `ADMIN_PASSWORD`.
- [ ] **Step 4:** `npm run check` → PASS; `grep -rn "ADMIN_PASSWORD" . --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=docs` finds nothing. Commit `feat!: remove the shared admin password (DRNT-62)`.
- [ ] **Step 5:** Delete `ADMIN_PASSWORD` from Vercel after the deploy.

## Left for later (camp module)
District admin and camp creator access, invite and staff screens, district and camp filtering, a fixed district list.
