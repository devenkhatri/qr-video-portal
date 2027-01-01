# Staff Accounts and Role Access (DRNT-64) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Super admins and district admins can add staff by email and manage them, and all three roles can sign in and see only what their role allows.

**Architecture:** `getStaff()` returns any active staff member with role and district, while `isAdminRequest()` stays super admin only, so every existing admin route stays closed to the new roles. Camp screens live under `/camp` with their own guard. Staff management is a service in `lib/staffManage.ts` over Supabase Auth and the `profiles` table.

**Tech Stack:** Next.js 14 App Router, iron-session, Supabase Auth (service-role key, server only), Vitest.

**Spec:** `docs/superpowers/specs/2027-01-01-drnt-55-camp-module-design.md` (section "Roles and access", delivery step 1)

## Global Constraints

- Roles are exactly `super_admin`, `district_admin`, `camp_creator`.
- Super admin invites any role; district admin invites camp creators in their own district only; camp creator invites nobody.
- Sign-in is by emailed code only. No passwords, no public sign-up. Invite emails point to the sign-in page, with no sign-in link.
- District is typed text. Matching ignores capitals and extra spaces.
- Nobody can disable or demote themselves, and at least one active super admin always remains.
- A disabled account loses access on its next request.
- The server checks access on every request.
- Invites, role changes, disabling and re-enabling are recorded with who and when.
- Session limits are unchanged: 8 hours, 2 hours idle.
- Readers, WhatsApp, the partner API and Google Sheets are untouched.
- Every new file in `app/api/` or `lib/` goes into `tests/coverage-map.test.ts`. Tests never touch real data.
- `npm run check` must pass before a commit that ends a task. It breaks a running `npm run dev`, so stop that first.

## Review Focus

1. The same district typed as `Mehsana`, `mehsana ` and `MEHSANA`: treated as one. (Task 2)
2. An email typed with capitals or spaces: matched to the same account. (Task 2)
3. Invite pressed twice, or for someone already staff (including disabled): a clear message, no second account. (Task 2)
4. A step fails halfway through an invite: no half-made account is left, and retrying works. (Task 2)
5. A district admin sends another district, another role or another district's staff id straight to the API: refused. (Tasks 2 and 3)

---

### Task 1: Every staff role can sign in, and only super admins reach the admin

**Files:**
- Modify: `lib/staffAuth.ts`, `lib/adminAuth.ts`, `lib/staffLogin.ts`, `app/api/admin/login/route.ts`, `app/api/admin/login/verify/route.ts`, `app/admin/login/page.tsx`, `app/admin/page.tsx`, `components/admin/SessionWatch.tsx`
- Create: `app/camp/page.tsx`, `app/camp/camp.module.css`
- Test: `tests/staff-auth.test.ts`, `tests/staff-login.test.ts`

**Interfaces:**
- Produces:
  - `type Role = 'super_admin' | 'district_admin' | 'camp_creator'` (`lib/staffAuth.ts`)
  - `interface Staff { id: string; email: string; role: Role; district: string | null }`
  - `readStaffProfile(id: string): Promise<{ role: Role; district: string | null } | null>`, replacing `isActiveSuperAdmin`. Null when missing, disabled, unknown role, or unreadable.
  - `getStaff(opts?: { touch?: boolean }): Promise<Staff | null>`, any active role
  - `isAdminRequest(): Promise<boolean>`, true only for `super_admin`
  - `homeFor(role: Role): '/admin' | '/camp'` (`lib/staffAuth.ts`)
  - `GET /api/admin/login` returns `{ isAdmin: boolean; isStaff: boolean }`
  - `POST /api/admin/login/verify` returns `{ success: true; home: '/admin' | '/camp' }`

- [ ] **Step 1: Branch, commit the spec and plan, tell Jira**

```bash
git checkout -b feat/drnt-64-staff-accounts
git add docs/superpowers/specs/2027-01-01-drnt-55-camp-module-design.md docs/superpowers/plans/2027-01-01-drnt-64-staff-accounts.md
git commit -m "docs: camp module design and staff accounts plan (DRNT-55, DRNT-64)"
```

Comment on DRNT-64 that work has started, then move it Open → Triaged → Work in progress.

- [ ] **Step 2: Write the failing tests**

In `tests/staff-auth.test.ts`. The existing `an active super admin` expectation gains `district: null`, because `Staff` now carries the district.

```ts
it.each([
  ['district_admin', 'Mehsana'],
  ['camp_creator', 'Mehsana'],
] as const)('a %s is staff but not an admin', async (role, district) => {
  profile({ role, district });
  await signedIn();
  expect(await getStaff()).toEqual({ id: 'u1', email: 'a@x.in', role, district });
  expect(await isAdminRequest()).toBe(false);
  expect((await chapters()).status).toBe(401);
  expect(await (await loginStatus()).json()).toEqual({ isAdmin: false, isStaff: true });
});

it.each([
  ['disabled', { role: 'camp_creator', disabled_at: 'now' }],
  ['without a profile', { id: 'someone-else' }],
  ['with a role the app does not know', { role: 'reader' }],
])('an account %s is not staff', async (_, fields) => {
  profile(fields);
  await signedIn();
  expect(await getStaff()).toBeNull();
});
```

In `tests/staff-login.test.ts`:

```ts
it.each([
  ['super_admin', '/admin'],
  ['district_admin', '/camp'],
  ['camp_creator', '/camp'],
])('signs a %s in and sends them to %s', async (role, home) => {
  fakeSupabase.profiles = [{ id: 'u1', role, district: 'Mehsana', disabled_at: null }];
  expect(await reply(await verify())).toEqual([200, { success: true, home }]);
});
```

The two existing cases that expect `This account doesn't have admin access.` now expect `This account doesn't have staff access.`, because non-admin staff may sign in. Any existing assertion on the bare `{ success: true }` reply gains `home: '/admin'`.

- [ ] **Step 3: Run them and see them fail**

Run: `npx vitest run tests/staff-auth.test.ts tests/staff-login.test.ts`
Expected: FAIL on the new cases (`getStaff` returns null for a camp creator).

- [ ] **Step 4: Implement the interfaces above**

`verifyCode` also returns `role`, and refuses only when `readStaffProfile` is null.

- [ ] **Step 5: Screens**

- Login page: heading `Staff sign in`, note `If {email} has a staff account, a code is on its way.`, and go to the returned `home`.
- `/admin`: signed-in staff who are not super admin redirect to `/camp`; signed-out visitors to `/admin/login`.
- `/camp` (server component, `robots: { index: false, follow: false }`): no staff redirects to `/admin/login`. Shows the email, role and district, a `Staff` link unless the role is `camp_creator`, a sign-out button (`DELETE /api/admin/login`), and the line `Camps are coming soon.`
- `SessionWatch` takes `need: 'isAdmin' | 'isStaff'` (default `'isAdmin'`); `/camp` uses `'isStaff'`.

- [ ] **Step 6: Run all checks and commit**

Run: `npm run check`
Expected: lint clean, all tests pass, build succeeds.

```bash
git add lib app components tests
git commit -m "feat: district admins and camp creators can sign in (DRNT-64)"
```

---

### Task 2: Staff management rules and service

**Files:**
- Create: `supabase/migrations/0006_staff_management.sql`, `lib/district.ts`, `lib/staffManage.ts`
- Modify: `tests/helpers/fakeSupabase.ts`, `tests/coverage-map.test.ts`
- Test: `tests/staff-manage.test.ts`

**Interfaces:**
- Consumes: `Staff`, `Role` from Task 1; `writeRequiredAudit` (`lib/apiLog.ts`); `getSupabase`, `createAuthClient` (`lib/supabase.ts`)
- Produces:
  - `normalizeDistrict(s: string): string` and `sameDistrict(a: string | null, b: string | null): boolean` (false when either is empty)
  - `class StaffError extends Error { constructor(message: string, readonly status: number) }`
  - `interface StaffRow { id: string; email: string; fullName: string; mobile: string | null; role: Role; district: string | null; disabled: boolean }`
  - `interface StaffInput { email: string; fullName: string; mobile?: string; role: Role; district?: string }`
  - `listStaff(actor: Staff): Promise<{ staff: StaffRow[]; districts: string[] }>`
  - `inviteStaff(actor: Staff, input: unknown, ip: string | null): Promise<StaffRow>`
  - `updateStaff(actor: Staff, id: string, input: unknown, ip: string | null): Promise<StaffRow>`, input any of `fullName`, `mobile`, `role`, `district`, `disabled`
  - `resendInvite(actor: Staff, id: string, ip: string | null): Promise<void>`

- [ ] **Step 1: Write the migration**

```sql
-- Staff management (DRNT-64): the email is kept on the profile for the staff list,
-- and the database refuses to lose its last active super admin.
alter table profiles add column if not exists email text;
update profiles p set email = lower(u.email) from auth.users u where u.id = p.id and p.email is null;
create unique index if not exists profiles_email_key on profiles (lower(email));

create or replace function keep_one_super_admin() returns trigger language plpgsql as $$
begin
  if old.role = 'super_admin' and old.disabled_at is null
     and (tg_op = 'DELETE' or new.role <> 'super_admin' or new.disabled_at is not null) then
    -- One at a time, so two admins cannot disable each other in the same moment
    perform pg_advisory_xact_lock(hashtext('profiles.super_admin'));
    if not exists (select 1 from profiles where role = 'super_admin' and disabled_at is null and id <> old.id) then
      raise exception 'last_super_admin';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists profiles_keep_one_super_admin on profiles;
create trigger profiles_keep_one_super_admin before update or delete on profiles
  for each row execute function keep_one_super_admin();
```

- [ ] **Step 2: Extend the Supabase fake**

- `from('profiles')`: awaitable `select()` returning all rows, `select().eq().maybeSingle()` (exists), `insert(row)`, `update(changes).eq(column, value)`. All honour `down`.
- `client.auth.admin`: `inviteUserByEmail(email, options)` adds `{ id, email }` to a new `authUsers` list and records the address in `invited`; an existing email returns `{ error: { code: 'email_exists' } }`. `updateUserById(id, attrs)` and `deleteUser(id)` act on `authUsers`.
- Switches: `inviteError: Row | null`, `profileWriteError: Row | null`. `reset()` clears all of these.

- [ ] **Step 3: Write the failing tests**

`tests/staff-manage.test.ts`, mocking `@/lib/supabase` as `staff-login.test.ts` does, with:

```ts
const SUPER: Staff = { id: 's1', email: 'super@x.in', role: 'super_admin', district: null };
const DA: Staff = { id: 'd1', email: 'da@x.in', role: 'district_admin', district: 'Mehsana' };
const CC: Staff = { id: 'c1', email: 'cc@x.in', role: 'camp_creator', district: 'Mehsana' };
const NEW = { email: ' New@Example.com ', fullName: 'New Person', role: 'camp_creator', district: 'Mehsana' };
// beforeEach seeds one profile row per actor, plus camp creator 'c2' in district 'Patan'

it('treats district spellings that differ in case and spaces as one', () => {
  expect(sameDistrict(' MEHSANA ', 'mehsana')).toBe(true);
  expect(sameDistrict('North  Gujarat', 'north gujarat')).toBe(true);
  expect(sameDistrict('Mehsana', 'Mahesana')).toBe(false);
  expect(sameDistrict(null, null)).toBe(false);
});

it('invites: confirmed account, profile with a lowercased email, audit entry', async () => {
  const row = await inviteStaff(SUPER, NEW, null);
  expect(row).toMatchObject({ email: 'new@example.com', role: 'camp_creator', district: 'Mehsana', disabled: false });
  expect(fakeSupabase.invited).toEqual(['new@example.com']);
  expect(fakeSupabase.authUsers[0]).toMatchObject({ email_confirm: true });
  expect(fakeSupabase.profiles.at(-1)).toMatchObject({ email: 'new@example.com', created_by: 's1' });
  expect(fakeSupabase.audit).toMatchObject([{ action: 'staff.invite', target_id: 'new@example.com' }]);
});

it('a district admin invites only camp creators, in their own district', async () => {
  await expect(inviteStaff(DA, { ...NEW, role: 'district_admin' }, null)).rejects.toMatchObject({ status: 403 });
  expect((await inviteStaff(DA, { ...NEW, district: 'Patan' }, null)).district).toBe('Mehsana');
});

it('a camp creator can do none of it', async () => {
  for (const call of [listStaff(CC), inviteStaff(CC, NEW, null), updateStaff(CC, 'c2', { disabled: true }, null), resendInvite(CC, 'c2', null)]) {
    await expect(call).rejects.toMatchObject({ status: 403 });
  }
});

it('a district admin sees and changes only camp creators in their district', async () => {
  expect((await listStaff(DA)).staff.map(s => s.id)).toEqual(['c1']);
  await expect(updateStaff(DA, 'c2', { disabled: true }, null)).rejects.toMatchObject({ status: 404 });
  await expect(updateStaff(DA, 's1', { disabled: true }, null)).rejects.toMatchObject({ status: 404 });
  await expect(updateStaff(DA, 'c1', { role: 'super_admin' }, null)).rejects.toMatchObject({ status: 403 });
  await expect(updateStaff(DA, 'c1', { district: 'Patan' }, null)).rejects.toMatchObject({ status: 403 });
  expect((await updateStaff(DA, 'c1', { disabled: true }, null)).disabled).toBe(true);
});

it.each([{ disabled: true }, { role: 'camp_creator', district: 'Mehsana' }])('nobody locks themselves out: %j', async change => {
  await expect(updateStaff(SUPER, 's1', change, null)).rejects.toMatchObject({ status: 403, message: "You can't change your own access." });
});

it('reports the database refusing to lose the last super admin', async () => {
  fakeSupabase.profileWriteError = { code: 'P0001', message: 'last_super_admin' };
  await expect(updateStaff(SUPER, 'c1', { disabled: true }, null)).rejects.toMatchObject({ status: 409, message: 'Keep at least one active super admin.' });
});

it('does not make a second account', async () => {
  await inviteStaff(SUPER, NEW, null);
  await expect(inviteStaff(SUPER, { ...NEW, email: 'NEW@example.com' }, null)).rejects.toMatchObject({
    status: 409,
    message: 'That email already has a staff account.',
  });
  expect(fakeSupabase.invited).toHaveLength(1);
});

it('leaves nothing half made when saving the profile fails', async () => {
  fakeSupabase.profileWriteError = { code: '500', message: 'no' };
  await expect(inviteStaff(SUPER, NEW, null)).rejects.toMatchObject({ status: 503 });
  expect(fakeSupabase.authUsers).toEqual([]);
  fakeSupabase.profileWriteError = null;
  await expect(inviteStaff(SUPER, NEW, null)).resolves.toBeTruthy();
});

it('changes nothing when the audit log cannot be written', async () => {
  fakeSupabase.auditFails = true;
  await expect(inviteStaff(SUPER, NEW, null)).rejects.toThrow();
  expect(fakeSupabase.invited).toEqual([]);
});

it.each([
  ['no email', { email: '' }],
  ['no name', { fullName: '  ' }],
  ['a name over 100 characters', { fullName: 'x'.repeat(101) }],
  ['an unknown role', { role: 'reader' }],
  ['no district for a camp creator', { district: ' ' }],
  ['a short mobile', { mobile: '12345' }],
])('refuses %s', async (_, bad) => {
  await expect(inviteStaff(SUPER, { ...NEW, ...bad }, null)).rejects.toMatchObject({ status: 400 });
});

it('resends by emailing a sign-in code', async () => {
  await resendInvite(SUPER, 'c1', null);
  expect(fakeSupabase.authCalls).toEqual([{ method: 'signInWithOtp', args: { email: 'cc@x.in', options: { shouldCreateUser: false } } }]);
});
```

Add to the coverage map: `'lib/district.ts': 'staff-manage.test.ts'`, `'lib/staffManage.ts': 'staff-manage.test.ts'`.

- [ ] **Step 4: Run and see them fail**

Run: `npx vitest run tests/staff-manage.test.ts`
Expected: FAIL, cannot resolve `@/lib/staffManage`.

- [ ] **Step 5: Implement**

- Invite order: validate, check `profiles` by email, `writeRequiredAudit`, `inviteUserByEmail`, `updateUserById(id, { email_confirm: true })`, insert the profile. If either of the last two fails, `deleteUser(id)` and throw 503. Confirming the account is what lets the person ask for a normal sign-in code.
- `email_exists` with no profile: 409 `That email is already registered. Ask a super admin to remove it in Supabase, then invite again.`
- Super admins are saved with `district: null`. Districts are saved trimmed, with single spaces.
- `districts` in `listStaff` is one spelling per normalized district.
- Audit actions: `staff.invite`, `staff.update`, `staff.disable`, `staff.enable`, `staff.resend`, all `targetType: 'staff'`, written before the change.

- [ ] **Step 6: Run all checks and commit**

Run: `npm run check`
Expected: all pass.

```bash
git add supabase lib tests
git commit -m "feat: invite and manage staff with role and district rules (DRNT-64)"
```

---

### Task 3: Camp API guard and staff routes

**Files:**
- Create: `lib/campAuth.ts`, `app/api/camp/staff/route.ts`, `app/api/camp/staff/[id]/route.ts`, `app/api/camp/staff/[id]/resend/route.ts`
- Modify: `tests/coverage-map.test.ts`
- Test: `tests/camp-api.test.ts`

**Interfaces:**
- Consumes: Task 2 service and `StaffError`; `getStaff` from Task 1; `clientIp` (`lib/partnerApi/ip.ts`)
- Produces:
  - `requireStaff(...roles: Role[]): Promise<Staff | NextResponse>`, 401 signed out, 403 wrong role. Later camp routes use it.
  - `GET /api/camp/staff` → `{ staff, districts }`; `POST` → `{ staff: StaffRow }`
  - `PATCH /api/camp/staff/[id]` → `{ staff: StaffRow }`
  - `POST /api/camp/staff/[id]/resend` → `{ ok: true }`
  - Errors are `{ error: string }`; every reply has `Cache-Control: no-store`

- [ ] **Step 1: Write the failing tests**

`tests/camp-api.test.ts`, using the cookie-jar and Supabase mocks from `admin.test.ts`. Find the routes the same way `admin.test.ts` does, under `app/api/camp`, so later camp routes are covered without editing the test.

```ts
it('is found', () => expect(campRoutes.length).toBeGreaterThanOrEqual(3));

it.each(campRoutes)('%s refuses visitors who are not signed in', async file => {
  for (const [method, handler] of await handlers(file)) {
    expect((await call(handler, file, method)).status, `${method} ${file}`).toBe(401);
  }
});

it.each(['staff/route.ts', 'staff/[id]/route.ts', 'staff/[id]/resend/route.ts'])('%s refuses a camp creator', async file => {
  await signInAs('camp_creator');
  for (const [method, handler] of await handlers(file)) {
    expect((await call(handler, file, method)).status).toBe(403);
  }
});

it('a super admin adds and lists staff', async () => {
  await signInAs('super_admin');
  const res = await POST(request('/api/camp/staff', { body: NEW }));
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-store');
  expect((await (await GET()).json()).staff.map((s: StaffRow) => s.email)).toContain('new@example.com');
});

it('passes on the reason for a refusal', async () => {
  await signInAs('district_admin');
  const res = await POST(request('/api/camp/staff', { body: { ...NEW, role: 'super_admin' } }));
  expect(res.status).toBe(403);
  expect((await res.json()).error).toEqual(expect.any(String));
});
```

Coverage map: `lib/campAuth.ts` and the three routes, all `'camp-api.test.ts'`.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/camp-api.test.ts`
Expected: FAIL, routes do not exist.

- [ ] **Step 3: Implement**

`StaffError` → its status and message; `LogStoreError` → 503 and message; anything else → 500 `Something went wrong. Please try again.` Each route file exports `dynamic = 'force-dynamic'`.

- [ ] **Step 4: Run all checks and commit**

Run: `npm run check`
Expected: all pass.

```bash
git add lib app tests
git commit -m "feat: staff management API with role checks (DRNT-64)"
```

---

### Task 4: Staff screen, documentation and live check

**Files:**
- Create: `app/camp/staff/page.tsx`, `components/camp/StaffPanel.tsx`, `components/camp/StaffPanel.module.css`
- Modify: `components/admin/AdminShell.tsx`, `README.md` ("Admin sign-in" section)

**Interfaces:**
- Consumes: the Task 3 routes

- [ ] **Step 1: Build the screen**

- `/camp/staff`: signed out → `/admin/login`; camp creator → `/camp`. Not indexed. Uses `SessionWatch need="isStaff"`.
- Add form: name, email, mobile (optional), role, district. District has a `datalist` of `districts`. For a district admin the role is fixed to Camp creator and the district is filled in and read-only.
- List: name, email, role, district, Active or Disabled, with Edit, Disable or Enable, and Resend. No Disable or role change on your own row. Disable asks for confirmation.
- Server error messages are shown as returned. The invite button is disabled while sending.
- `AdminShell` gets a `Staff` link to `/camp/staff`.

- [ ] **Step 2: Update the README**

Replace "Add a super admin" and "Disable one" with: the Staff screen; who can add whom; run `0006_staff_management.sql` **before** deploying this code; set the Supabase **Invite user** email template to name `https://www.oncocare.co.in/admin/login` with no `{{ .ConfirmationURL }}`; add the same address to the **Magic Link** template beside `{{ .Token }}`. The manual SQL for the very first super admin now includes `email`.

- [ ] **Step 3: Check the screen in a browser**

With `npm run dev`, at phone width and desktop width, signed in as each role: the allowed screens open, `/admin` sends non-super staff to `/camp`, and the form and list are usable.

- [ ] **Step 4: Run all checks and commit**

Run: `npm run check`
Expected: all pass.

```bash
git add app components README.md
git commit -m "feat: staff screen for inviting and managing staff (DRNT-64)"
```

- [ ] **Step 5: Live check before merge (needs the user)**

Tests fake Supabase, so these must be tried on the real project, after the user runs the migration and edits the two templates:

1. Invite a test address as camp creator: the email arrives with the sign-in page address and no sign-in link.
2. That address can request a code, sign in, and lands on `/camp`. **If no code arrives, stop: the confirm-after-invite approach is wrong and needs rework.**
3. Resend sends a code email.
4. Disable the account: its next click signs it out.
5. With one super admin, try to disable it in the Supabase SQL editor: the database refuses with `last_super_admin`.
