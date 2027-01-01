# Camps with offline save and sync (DRNT-56) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff create and correct camps on a phone or computer, with or without internet, and always see what has not yet synced.

**Architecture:** `/camp` becomes one static page with no data in it; a small hand-written service worker keeps it openable offline. Every save goes to IndexedDB first, then a sync engine sends waiting entries to `/api/camp/camps`, which writes them by device-made id to a `camps` tab in the Google Sheet. Logic lives in `lib/` and is tested there; components stay thin.

**Tech Stack:** Next.js 14.2 App Router, TypeScript, IndexedDB, service worker, Google Sheets, Vitest. One new dev dependency: `fake-indexeddb`.

**Spec:** `docs/superpowers/specs/2027-01-01-drnt-55-camp-module-design.md` (delivery step 2)

## Global Constraints

- Tests never touch real data: Sheets and Supabase stay faked, network blocked (`tests/setup.ts`).
- A new file in `app/api/` or `lib/` is listed in `tests/coverage-map.test.ts` in the same task.
- `npm run check` passes before the work is called done. If `npm run dev` is running, run lint and tests in place and `next build` in a scratch copy.
- Every camp API route starts with `requireStaff(...)` and replies with `campReply` / `campFail` (`no-store`).
- Every camp create or change is written to `admin_audit` first; if that fails, nothing is saved.
- Roles: `super_admin`, `manager` (all camps), `camp_creator` (own camps only).
- Required camp fields: date, country (default India), state (default Gujarat), district, taluka, PHC. Optional: village, organiser, supporter. Camp type: `women` | `men` | `all`.
- Offline: a device keeps working for 72 hours after its last sign-in. Unsynced entries are never deleted, including at sign-out.
- The service worker covers `/camp` only and never caches an `/api/` reply.
- Work on branch `feat/drnt-56-camps`. No merge or push without being asked. No attribution lines in commits.

## Decisions made in this plan (check these)

1. **Camps can be corrected** after saving, by the creator, a manager or a super admin **(assumed; the spec does not say)**. There is no delete.
2. **The `/camp` page opens for anyone**, but is empty: names, camps and roles come only from the APIs, which still check access.
3. **Session over but signed in within 72 hours:** the screen keeps working and shows "Sign in to sync". It does not jump to the sign-in page, online or offline.
4. The floating "Add to Home Screen" and "Back to top" buttons are hidden on `/camp`.
5. The `camps` tab is created by the app on the first save; nothing to add by hand.

## Review Focus

- The reply to a save is lost after the server wrote it: sending again must not make a second row (Task 1).
- A camp is corrected on the device while its save is still being sent: the correction must still go (Task 4).
- A second person signs in on a device holding another's unsynced camps: they are neither sent under the wrong name nor deleted (Task 4).
- A camp created between midnight and 5:30 am IST must get that day's date, not the previous one (Task 1).
- The browser refuses to store (private window, storage full): the form keeps what was typed and says so (Task 4).

---

### Task 1: Camp fields and Sheet storage

**Files:**
- Create: `lib/campFields.ts` (types and checks shared by the device and the server), `lib/camps.ts` (all `camps` tab access)
- Modify: `lib/sheets.ts` (add `camps: 'camps!A:Z'` to `RANGES`), `lib/apiLog.ts` (add `'camp'` to `AuditEntry.targetType`), `tests/coverage-map.test.ts`
- Test: `tests/camps.test.ts`

**Interfaces (produces):**

```ts
// lib/campFields.ts (no server imports)
export const CAMP_TYPES = ['women', 'men', 'all'] as const;
export type CampType = (typeof CAMP_TYPES)[number];
export interface CampFields { id: string; date: string; country: string; state: string; district: string;
  taluka: string; phc: string; village: string; campType: CampType; organiser: string; supporter: string }
export interface Camp extends CampFields { createdBy: string; createdAt: string; updatedAt: string }
export function cleanCamp(input: unknown): { camp: CampFields } | { error: string };
export function localDate(now: Date): string;                 // YYYY-MM-DD in the device's own zone
export function newCamp(now: Date, district: string | null): CampFields; // id from crypto.randomUUID(), type 'all'

// lib/camps.ts
export type SaveResult =
  | { id: string; ok: true; camp: Camp }
  | { id: string; ok: false; status: number; error: string };
export const MAX_BATCH = 50;
export async function listCamps(actor: Staff): Promise<Camp[]>;  // newest date first
export async function saveCamps(actor: Staff, inputs: unknown, ip: string | null): Promise<SaveResult[]>;
```

Sheet columns, matched by header name, unknown columns left with their row:
`camp_id, date, country, state, district, taluka, phc, village, camp_type, organiser, supporter, created_by, created_by_email, created_at, updated_at`.
Writes use `valueInputOption: 'RAW'`. Each batch reads the tab once and writes once for new rows (`append`) and once for changed rows (`batchUpdate`).

Messages: `Enter the <field>.`, `Keep the <field> to <n> characters.` (60 for places, 100 for organiser and supporter), `Enter a valid date.`, `Choose a camp type.`, `No such camp.` (404), `Send up to 50 camps at a time.` (`StaffError`, 400).

- [ ] **Step 1: Write the failing tests**

```ts
describe('camp fields', () => {
  it('accepts a full camp and trims extra spaces');            // district '  Mehsana  ' -> 'Mehsana'
  it('names the missing required field');                      // { ...ok, taluka: ' ' } -> { error: 'Enter the taluka.' }
  it('refuses an impossible date');                            // '2027-02-30' -> 'Enter a valid date.'
  it('refuses an id that is not a UUID and an unknown camp type');
  it('dates a camp by the local day just after midnight');     // process.env.TZ='Asia/Kolkata'; new Date('2027-01-01T19:00:00Z') -> '2027-01-02'
});

describe('saving camps', () => {
  it('creates the tab and one row on the first save');         // rows('camps').length === 2
  it('updates the same row when the same camp is sent again'); // still 2 rows; createdAt unchanged
  it('records nothing and writes nothing when nothing changed'); // fakeSheet.writes and audit unchanged
  it('records a create and a later change in the audit log');  // 'camp.create', 'camp.update', targetType 'camp'
  it('saves nothing when the change cannot be recorded');      // auditFails -> rejects; no camp rows
  it('keeps the creator when a manager corrects a camp');
  it("refuses a camp creator changing another's camp");        // ok:false, status 404, 'No such camp.'
  it('saves the good camps when one in the batch is wrong');   // [ok, bad] -> [ok:true, ok:false status 400]
  it('refuses more than 50 at once');
  it('keeps a column the app does not know');
  it('stores a value that looks like a formula as text');      // organiser '=1+1' read back unchanged
});

describe('listing camps', () => {
  it('shows a camp creator only their own camps');
  it('shows a manager every camp, newest date first');
  it('shows only the newest row when an id appears twice');
  it('is empty before the tab exists');
});
```

- [ ] **Step 2:** Run `npx vitest run tests/camps.test.ts`. Expected: FAIL, module `@/lib/camps` not found.
- [ ] **Step 3:** Implement both files. Follow `lib/screeningTestsAdmin.ts` for reading by header name. Create the tab with `spreadsheets.batchUpdate` `addSheet`, then write the header row; if the tab already exists, read again. Add any missing header to the end of row 1.
- [ ] **Step 4:** Run `npx vitest run tests/camps.test.ts tests/coverage-map.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: store camps in the Sheet, written by device id (DRNT-56)`.

### Task 2: Camp API

**Files:**
- Create: `app/api/camp/me/route.ts`, `app/api/camp/camps/route.ts`
- Modify: `lib/campAuth.ts` (a Sheets quota error becomes 429 with `QUOTA_MESSAGE`), `tests/coverage-map.test.ts`
- Test: `tests/camp-api.test.ts`

**Interfaces:**
- Consumes: `listCamps`, `saveCamps` from Task 1.
- Produces: `GET /api/camp/me` → `{ id, email, role, district, signedInMsAgo }`; `GET /api/camp/camps` → `{ camps: Camp[] }`; `POST /api/camp/camps` with `{ camps: CampFields[] }` → `{ results: SaveResult[] }`. All three roles may use all three.

- [ ] **Step 1: Write the failing tests** in a new `describe('the camp API')`

```ts
it('says who is signed in and how long ago');          // role, district, 0 <= signedInMsAgo < 5000, no-store
it('a camp creator saves a camp and gets it back');    // POST then GET
it('answers 429 when Google Sheets is at its limit');  // fake get throws { code: 429 }
it('answers 500 without detail when Sheets is down');  // fakeSheet.down = true
```

The existing "refuses visitors who are not signed in" test picks up the new routes by itself.

- [ ] **Step 2:** Run `npx vitest run tests/camp-api.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3:** Implement. `signedInMsAgo` is `Date.now() - session.staff.signedInAt`, read with `getIronSession` after `requireStaff`. Both routes `export const dynamic = 'force-dynamic'`. Client IP as the staff routes do it.
- [ ] **Step 4:** Run `npx vitest run tests/camp-api.test.ts tests/coverage-map.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: camp API for camps and the signed-in staff member (DRNT-56)`.

### Task 3: On-device store

**Files:**
- Create: `lib/campDevice.ts`
- Modify: `package.json` (dev dependency `fake-indexeddb`), `tests/coverage-map.test.ts`
- Test: `tests/camp-device.test.ts`

**Interfaces (produces):**

```ts
export type EntryState = 'waiting' | 'synced' | 'refused';
export interface DeviceCamp { id: string; camp: CampFields & Partial<Camp>; state: EntryState;
  savedBy: string; savedByEmail: string; changedAt: number; reason?: string }
export interface DeviceUser { id: string; email: string; role: Role; district: string | null; signedInAt: number }
export interface DeviceStore {
  user(): Promise<DeviceUser | null>;
  setUser(user: DeviceUser): Promise<void>;      // a different person: drops every synced camp
  forgetUser(): Promise<void>;                   // drops the user and every synced camp
  camps(): Promise<DeviceCamp[]>;
  camp(id: string): Promise<DeviceCamp | undefined>;
  putCamp(entry: DeviceCamp): Promise<void>;
  removeCamp(id: string): Promise<void>;
  get<T>(key: 'lastSyncAt' | 'signOutPending'): Promise<T | undefined>;
  set(key: 'lastSyncAt' | 'signOutPending', value: unknown): Promise<void>;
}
export function openDeviceStore(factory?: IDBFactory): Promise<DeviceStore>;  // rejects if storage is unavailable
export const OFFLINE_MS = 72 * 60 * 60 * 1000;
export const withinOfflineWindow = (user: DeviceUser | null, now: number): boolean;
```

Database `camp`, version 1, object stores `camps` (keyPath `id`) and `meta`. Every write resolves only when its transaction completes, so "saved" means on disk.

- [ ] **Step 1:** `npm install -D fake-indexeddb`
- [ ] **Step 2: Write the failing tests** (each with `new IDBFactory()` from `fake-indexeddb`)

```ts
it('keeps camps after the store is opened again');
it('drops synced camps but keeps waiting and refused ones when another person signs in');
it('keeps synced camps when the same person signs in again');
it('forgetting the user keeps waiting and refused camps');
it('rejects when storage cannot be opened');                     // factory whose open() throws
it('allows offline work for 72 hours after sign-in and no longer'); // 72h - 1ms true, 72h false, null false
```

- [ ] **Step 3:** Run `npx vitest run tests/camp-device.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 4:** Implement with plain IndexedDB (no wrapper library).
- [ ] **Step 5:** Run `npx vitest run tests/camp-device.test.ts tests/coverage-map.test.ts`. Expected: PASS.
- [ ] **Step 6:** Commit `feat: on-device store for camps (DRNT-56)`.

### Task 4: Sync engine and access rules

**Files:**
- Create: `lib/campSync.ts`
- Modify: `tests/coverage-map.test.ts`
- Test: `tests/camp-sync.test.ts`

**Interfaces:**
- Consumes: `DeviceStore`, `withinOfflineWindow` (Task 3); the three endpoints (Task 2); `cleanCamp` (Task 1).
- Produces:

```ts
export type Send = (path: string, init?: { method?: string; body?: unknown }) => Promise<{ status: number; body: any }>; // throws when unreachable
export const fetchSend: Send;                       // 20 second timeout, cache: 'no-store'
export type Reply = 'synced' | 'refused' | 'signin' | 'retry';
export function classify(status: number): Reply;    // 2xx synced; 400, 403, 404, 409 refused; 401 signin; all else retry
export type SyncOutcome = 'done' | 'offline' | 'signin' | 'retry';
export function syncCamps(store: DeviceStore, send: Send, now: () => number): Promise<SyncOutcome>;
export type Access =
  | { kind: 'ready'; user: DeviceUser; online: boolean; signInNeeded: boolean }
  | { kind: 'signin'; online: boolean };
export function loadAccess(store: DeviceStore, send: Send, now: number): Promise<Access>;
export function saveOnDevice(store: DeviceStore, fields: CampFields, now: number): Promise<{ ok: true } | { ok: false; error: string }>;
export function signOut(store: DeviceStore, send: Send): Promise<void>;
```

Rules the code must follow:
- `syncCamps` sends only `waiting` camps saved by the device's current user, in batches of 50.
- A camp is marked `synced` only if its stored `changedAt` still equals the one that was sent.
- A refused item is marked `refused` with the server's message. A request-level failure leaves everything `waiting`.
- After sending, it reads `GET /api/camp/camps` and replaces the `synced` camps with that list; `waiting` and `refused` ones are not touched. `lastSyncAt` is set only when the whole run succeeded.
- `loadAccess`: a pending sign-out is completed first. 200 stores the user with `signedInAt = now - signedInMsAgo`. 401, 5xx or unreachable: ready from the device if within 72 hours, else `signin`.
- `saveOnDevice` checks the fields, refuses after 72 hours (`Sign in again to keep entering. Your saved entries are kept.`), and turns a storage failure into `This device could not save the entry. It is still on screen.`
- `signOut` forgets the user at once, then calls `DELETE /api/admin/login`; if unreachable it sets `signOutPending`.

- [ ] **Step 1: Write the failing tests** (`send` is a function over an array of scripted replies)

```ts
it('sends waiting camps and marks them synced');
it('keeps camps waiting when the server cannot be reached');           // 'offline'
it('keeps camps waiting and asks for sign-in on 401');                 // 'signin'
it('keeps camps waiting on 429 and 500');                              // 'retry'
it('marks a refused camp with the reason and sends the others');
it('leaves a camp waiting when it was changed while being sent');
it("does not send or delete another person's waiting camp");
it('does not overwrite a waiting camp with the server copy');
it('records the last sync only after a full success');
it('signs in from the server and remembers it on the device');
it('keeps working from the device when the session is over, within 72 hours'); // signInNeeded true
it('asks for sign-in after 72 hours');
it('completes a sign-out made offline before anything else');
it('keeps the form and says so when the device cannot store');
it('refuses to save after 72 hours');
```

- [ ] **Step 2:** Run `npx vitest run tests/camp-sync.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement. Run `syncCamps` under `navigator.locks.request('camp-sync', …)` when it exists, so two tabs do not send at once.
- [ ] **Step 4:** Run `npx vitest run tests/camp-sync.test.ts tests/coverage-map.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: sync camps and decide offline access (DRNT-56)`.

### Task 5: Camp screens

**Files:**
- Create: `components/camp/CampApp.tsx`, `CampForm.tsx`, `CampList.tsx`, `SyncStatus.tsx`
- Modify: `app/camp/page.tsx` (static: renders `<CampApp />`, no `getStaff`, no `SessionWatch`), `app/camp/camp.module.css`, `components/FloatingActions.tsx` (also return null under `/camp`), `components/admin/AdminDashboard.tsx` (logout also forgets the device user)
- Delete: `components/camp/SignOutButton.tsx` (replaced by `signOut`)
- Test: `tests/camp-screens.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1, 3 and 4.
- Produces: `SyncStatus` props `{ online, syncing, waiting, refused, lastSyncAt: number | null, signInNeeded, onSync }`. `CampApp` switches between list and form by its own state, so there is one URL to keep offline; step 3 adds people inside it.

Behaviour:
- Status line always visible: `Online` / `Offline`, `N waiting to sync` or `Everything synced`, `Last sync <time>` or `Not synced yet`, `Sync now` (disabled offline), and `Sign in to sync` linking to `/admin/login`.
- Sync runs on load, after each save, on the browser's `online` event and on `Sync now`.
- List: date, district, taluka, PHC, type, and `Waiting` or `Refused: <reason>`. Tapping a camp opens it for correction. A line says `N entries saved by <email> are waiting for them to sign in` when present.
- Form: date (today), country `India`, state `Gujarat`, district (filled from the user's district; suggestions from camps on the device), taluka, PHC, village, camp type, organiser, supporter. Errors from `cleanCamp` show above the button and nothing is cleared.
- Header keeps email, role and district. The `Staff` link shows only online and not for camp creators. `Sign out` warns when entries are waiting: `N entries have not synced. They stay on this device. Sign out?`
- On first load, call `navigator.storage?.persist?.()` so the browser does not clear waiting entries to free space.

- [ ] **Step 1: Write the failing tests** (render with `renderToStaticMarkup`)

```ts
it('shows offline, the number waiting and that nothing has synced'); // 'Offline', '2 waiting to sync', 'Not synced yet'
it('shows everything synced with the last sync time');
it('offers sign in when the session is over');                       // href="/admin/login"
it('the camp page carries no staff details');                        // render app/camp/page: no '@', no role name
```

- [ ] **Step 2:** Run `npx vitest run tests/camp-screens.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the components and changes.
- [ ] **Step 4:** Run `npx vitest run`. Expected: all PASS.
- [ ] **Step 5:** Check in a browser at 375 px and 1280 px with faked API replies: create, correct, go offline, create, reconnect. No sideways scrolling, no console errors. Remove anything added only for the check.
- [ ] **Step 6:** Commit `feat: camp list, camp form and sync status line (DRNT-56)`.

### Task 6: Open offline and install

**Files:**
- Create: `public/camp-sw.js`, `public/camp.webmanifest` (name `Camps`, `start_url` and `scope` `/camp`, `display` standalone, the existing 512 px icon)
- Modify: `components/camp/CampApp.tsx` (register the worker with scope `/camp` in production only; point `link[rel="manifest"]` at `/camp.webmanifest`), `next.config.mjs` (`Cache-Control: no-cache` for `/camp-sw.js`)
- Test: `tests/camp-sw.test.ts` (runs the worker file in `node:vm` with a fake `self`, `caches` and `fetch`)

Worker rules: cache `camp-shell-v1`. To refresh the shell, fetch `/camp`, cache every `/_next/static/` file named in it (and fonts named in its CSS), and only then store the page, so a half-finished update never replaces a working copy. A `/camp` navigation tries the network for 4 seconds, then the cache. `/_next/static/` is cache-first. Everything else, including `/api/`, is left alone.

- [ ] **Step 1: Write the failing tests**

```ts
it('stores the page and the files it names when installed');
it('keeps the old page when one new file cannot be fetched');
it('serves the stored page when the network fails or takes over 4 seconds');
it('does not store a redirect or an error page');
it('leaves API calls and other pages alone');          // respondWith not called for /api/camp/camps, /, /camp/staff
```

- [ ] **Step 2:** Run `npx vitest run tests/camp-sw.test.ts`. Expected: FAIL, file not found.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run tests/camp-sw.test.ts`. Expected: PASS.
- [ ] **Step 5:** Build and start a copy outside the repo. Expected: the build lists `/camp` as static (`○`); in a browser, `/camp` reloads with the network off and shows the device's camps.
- [ ] **Step 6:** Commit `feat: camp screens open offline and can be installed (DRNT-56)`.

### Task 7: Documents and full check

**Files:**
- Modify: `README.md` (camps tab, who can see it, offline behaviour), the spec (camp correction; session-over behaviour)

- [ ] **Step 1:** Update both documents. State that the Sheet now holds camp data and who may open it.
- [ ] **Step 2:** Run `npm run check` (or, with a dev server running, lint and tests in place and the build in a copy). Expected: exit 0.
- [ ] **Step 3:** Commit `docs: camps and offline sync (DRNT-56)`.

## After merge: checks on a real Android phone

These write to the real Sheet; use a clearly named test camp and delete its row afterwards.

1. Sign in on the phone, open `/camp`, add it to the home screen.
2. Turn on aeroplane mode, close the app, open it again: the camp list appears.
3. Create a camp: it shows `Waiting` and the status line says `Offline`.
4. Turn aeroplane mode off: it syncs, and one row appears in the `camps` tab.
5. Correct the camp: the same row changes.
