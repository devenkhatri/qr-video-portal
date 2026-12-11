# DRNT-4 Intro Video and Admin Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the introduction video on the Home page, and make it and every other site-wide setting editable from a new Admin Settings tab.

**Architecture:** A `settings` tab (`key`, `value`, `updated_at`) in the Google Sheet holds app settings. The app defines which keys exist and their defaults; pure rules live in a client-safe file, Sheet access in a server file. Pages read settings server-side; the site name reaches client components through a context in the root layout.

**Tech Stack:** Next.js App Router, React, CSS modules, googleapis (existing), Vitest with the in-memory fake Sheet.

**Spec:** `docs/superpowers/specs/2026-12-11-drnt-4-intro-video-design.md`

## Global Constraints

- Keys, defaults and what an empty value does: the "Settings" table in the spec, copied exactly.
- Value rules: no row → default; empty → the table's last column; invalid → default; Sheet unreadable → defaults.
- No new dependencies. No secrets in the Sheet. Admin cannot create new keys.
- Sheet writes use `valueInputOption: 'RAW'`.
- Tests never touch real data; every new `app/api/` or `lib/` file is listed in `tests/coverage-map.test.ts`.
- `npm run check` passes before work is called done.
- **Before the first code:** branch `feat/drnt-4-intro-video` from `main` (commit spec and plan there); comment on DRNT-4 with the task list and assumptions; move it Open → Triaged → Work in progress. **At the end:** "Pending for verification" with a hand-off comment.
- Browser checks must not write to the live Sheet: run the dev server with `GOOGLE_SHEET_ID=` and `GOOGLE_SERVICE_ACCOUNT_EMAIL=` blank, unless the user agrees to a live check.

## Review Focus

1. A link typed into the Sheet by hand, with spaces or in `watch?v=` form: it still plays (Task 1).
2. The Sheet is unreachable while a visitor opens Home: the page loads with the default values (Task 1).
3. The Sheet is unreachable while the admin opens Settings: an error, never defaults that could be saved over the real links (Task 2).
4. A `settings` tab created by hand, empty or with other headers: empty gets headers; other headers are refused and left untouched (Task 1).
5. Saving never changes rows the app does not know (Task 1).
6. After a rename, no screen or share message still shows the old name (Task 4).

---

### Task 1: Settings store

**Files:**
- Create: `lib/settingKeys.ts` (client-safe, no server imports), `lib/settings.ts`, `tests/settings.test.ts`
- Modify: `lib/sheets.ts` (add `settings: 'settings!A:C'` to `RANGES`), `tests/coverage-map.test.ts` (both new files → `settings.test.ts`), `README.md` (document the `settings` tab under "Google Sheet")

**Interfaces:**
- Produces, from `lib/settingKeys.ts`:
  - `type SettingKey`, `SETTING_KEYS: readonly SettingKey[]`, `type Settings = Record<SettingKey, string>`, `SETTING_DEFAULTS: Settings`
  - `interface SettingDef { key: SettingKey; group: 'General' | 'Helpline' | 'Home figures' | 'Supporters' | 'Introduction video'; label: string; kind: 'text' | 'phone' | 'list' | 'youtube'; blank: 'off' | 'default'; max: number; default: string }`
  - `SETTING_DEFS: readonly SettingDef[]` (the 14 keys of the spec table, in its order)
  - `resolveSetting(def: SettingDef, raw: string | undefined): string`
  - `isValidSetting(def: SettingDef, value: string): boolean`
  - `introVideoKey(lang: Lang): SettingKey`
  - `introVideoId(settings: Settings, lang: Lang): string | null`
- Produces, from `lib/settings.ts`:
  - `class SettingsError extends Error { status: number }` (default 400)
  - `getSettings(): Promise<Settings>`: 60 s cache, never throws
  - `readSettings(): Promise<Settings>`: fresh; missing tab → defaults; any other failure throws
  - `saveSettings(input: unknown): Promise<void>`: `input` is `Partial<Settings>`
  - `isSettingsDemoMode(): boolean`, `invalidateSettingsCache(): void`

- [ ] **Step 1: Write the failing tests** (`tests/settings.test.ts`; call `invalidateSettingsCache()` in `beforeEach`)

```ts
const HEAD = ['key', 'value', 'updated_at'];
const D = SETTING_DEFAULTS;

const def = (key: SettingKey) => SETTING_DEFS.find(d => d.key === key)!;

it.each([
  ['intro_video_url_en', undefined, D.intro_video_url_en],
  ['intro_video_url_en', '   ', ''],
  ['intro_video_url_en', '  https://www.youtube.com/watch?v=dQw4w9WgXcQ  ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
  ['intro_video_url_en', 'https://example.com/x', D.intro_video_url_en],
  ['site_name', '', D.site_name],
  ['helpline_number', '', ''],
  ['helpline_number', 'call us', D.helpline_number],
  ['helpline_number', '+91 98765 43210', '+91 98765 43210'],
] as const)('resolveSetting(%s, %j)', (key, raw, expected) => expect(resolveSetting(def(key), raw)).toBe(expected));

it('keeps today\'s values as the defaults', () => {
  expect(D.helpline_number).toBe(HOME.en.helpline.number);
  expect(D.stat_people_screened).toBe('1,00,000+');
  expect(D.supporters.split('\n')).toEqual(HOME.en.supportedBy);
  expect(D.share_title).toBe(SHARE_TITLE);
});

it('has a different playable default video for every language', () => {
  expect(LANGUAGES.map(l => introVideoId(D, l.code))).toEqual(['UiDvt_kPOMw', 'G7H-4T7KVdY', 'E2khI2iBYj8']);
});

it('uses the defaults when there is no settings tab, or the Sheet is down', async () => {
  expect(await getSettings()).toEqual(D);
  invalidateSettingsCache();
  fakeSheet.down = true;
  expect(await getSettings()).toEqual(D);
  await expect(readSettings()).rejects.toThrow();
});

it('creates the tab on the first save and readers see it at once', async () => {
  await getSettings(); // fill the cache
  await saveSettings({ intro_video_url_en: 'https://youtu.be/dQw4w9WgXcQ', intro_video_url_hi: '' });
  expect(fakeSheet.rows('settings')[0]).toEqual(HEAD);
  expect(await getSettings()).toEqual({ ...D, intro_video_url_en: 'https://youtu.be/dQw4w9WgXcQ', intro_video_url_hi: '' });
});

it('writes headers into an empty tab made by hand', async () => {
  fakeSheet.seed('settings', []);
  await saveSettings({ intro_video_url_en: '' });
  expect(fakeSheet.rows('settings')[0]).toEqual(HEAD);
});

it('updates a row in place and leaves other rows alone', async () => {
  fakeSheet.seed('settings', [HEAD, ['future_setting', 'keep', ''], ['intro_video_url_en', 'old', '']]);
  await saveSettings({ intro_video_url_en: 'https://youtu.be/dQw4w9WgXcQ' });
  const rows = fakeSheet.rows('settings');
  expect(rows).toHaveLength(3);
  expect(rows[1].slice(0, 2)).toEqual(['future_setting', 'keep']);
  expect(rows[2][1]).toBe('https://youtu.be/dQw4w9WgXcQ');
});

it.each([
  ['a link that is not YouTube', { intro_video_url_en: 'https://example.com' }],
  ['a bad phone number', { helpline_number: 'call us' }],
  ['a name that is too long', { site_name: 'x'.repeat(61) }],
  ['an unknown key', { admin_password: 'x' }],
  ['a value that is not text', { intro_video_url_en: 5 }],
  ['nothing', undefined],
])('rejects %s without writing', async (_name, input) => {
  await expect(saveSettings(input)).rejects.toThrow(SettingsError);
  expect(fakeSheet.writes).toEqual([]);
});

it('refuses to write into a tab with other headers', async () => {
  fakeSheet.seed('settings', [['name', 'amount'], ['a', '1']]);
  await expect(saveSettings({ intro_video_url_en: '' })).rejects.toThrow(SettingsError);
  expect(fakeSheet.writes).toEqual([]);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/settings.test.ts`. Expected: FAIL, modules not found.

- [ ] **Step 3: Implement the two files.** Offer the user the chance to write `resolveSetting` (the value rules) themselves: create it with a comment stating the rules and a TODO. Defaults come from the existing constants (export `HELPLINE`, `SUPPORTED_BY`, `STAT_VALUES` from `lib/homeContent.ts`; `lib/site.ts`). Max lengths: name 60, share title 120, description 300, phone 20, figure 12, supporters 500, video link 500. Phone: `/^\+?[\d\s-]{8,20}$/`.
  - Validate every key and value before the first Sheet call. Values are trimmed and checked against the definition's `max` and `isValidSetting`.
  - A missing tab is the error `Unable to parse range`. Create it with `spreadsheets.batchUpdate` `addSheet`, as in `lib/partnerApi/partners.ts`.
  - Match rows by `key`, first match wins; set `updated_at` to the ISO time.
  - Demo mode is `!SHEET_ID || !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL`: reads give defaults, saving throws `SettingsError`.

- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS, including the coverage map.

- [ ] **Step 5: Commit** `feat: settings tab for admin-editable app settings (DRNT-4)`

### Task 2: Admin settings API

**Files:**
- Create: `app/api/admin/settings/route.ts`
- Modify: `tests/coverage-map.test.ts` (new route → `ADMIN`), `tests/settings.test.ts`

**Interfaces:**
- Consumes: `readSettings`, `saveSettings`, `SettingsError`, `isSettingsDemoMode`; `isAdminRequest()` from `lib/adminAuth.ts`
- Produces: `GET /api/admin/settings` → `{ settings: Settings, isDemoData: boolean }`; `PUT` body `{ values: Partial<Settings> }` → `{ settings: Settings }`; errors `{ error: string }`

- [ ] **Step 1: Write the failing tests.** Mock `@/lib/adminAuth` so `isAdminRequest` returns `true`.

```ts
it('saves from the admin and reads it back', async () => {
  const res = await PUT(request('/api/admin/settings', { method: 'PUT', body: { values: { intro_video_url_en: '' } } }));
  expect(res.status).toBe(200);
  expect((await (await GET()).json()).settings.intro_video_url_en).toBe('');
});

it('answers 400 for a bad link', async () => {
  const res = await PUT(request('/api/admin/settings', { method: 'PUT', body: { values: { intro_video_url_en: 'nope' } } }));
  expect(res.status).toBe(400);
  expect(fakeSheet.writes).toEqual([]);
});

it('answers 500, not the defaults, when the Sheet is down', async () => {
  fakeSheet.down = true;
  expect((await GET()).status).toBe(500);
});
```

The signed-out 401 and no-write checks come from `tests/admin.test.ts`, which finds new admin routes by itself.

- [ ] **Step 2: Run** `npx vitest run tests/settings.test.ts`. Expected: FAIL, route not found.
- [ ] **Step 3: Implement the route** like `app/api/admin/content/route.ts`: `dynamic = 'force-dynamic'`, `Cache-Control: no-store`, auth check first, `SettingsError` → its status.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: admin API for settings (DRNT-4)`

### Task 3: Home page: video and settings values

**Files:**
- Create: `components/IntroVideo.tsx`, `components/IntroVideo.module.css`
- Modify: `lib/youtube.ts`, `lib/settingKeys.ts`, `lib/homeContent.ts`, `app/page.tsx`, `app/page.module.css`, `tests/settings.test.ts`

**Interfaces:**
- Consumes: `getSettings()`, `introVideoId(settings, lang)`
- Produces:
  - `getYouTubeEmbedUrl(id: string): string` and `getYouTubeThumbnail(id: string, quality: 'mqdefault' | 'hqdefault' = 'mqdefault'): string` in `lib/youtube.ts`
  - `homeCopy(lang: Lang, settings: Settings): HomeCopy` in `lib/settingKeys.ts`: `HOME[lang]` with helpline, figures and supporters from settings. `tel` is the number without spaces and dashes; an empty figure is dropped with its label.
  - `IntroVideo({ youtubeId, label }: { youtubeId: string; label: string })`
  - `HomeCopy.videoLabel`: en `Watch the introduction video`, hi `परिचय वीडियो देखें`, gu `પરિચય વિડિયો જુઓ`

- [ ] **Step 1: Write the failing test**

```ts
it('puts the settings into the Home copy', () => {
  const copy = homeCopy('en', { ...D, helpline_number: '+91 98765-43210', stat_districts: '', supporters: 'One\n\nTwo\n' });
  expect(copy.helpline).toMatchObject({ number: '+91 98765-43210', tel: '+919876543210' });
  expect(copy.stats.map(s => s.label)).toEqual(HOME.en.stats.filter((_, i) => i !== 4).map(s => s.label));
  expect(copy.supportedBy).toEqual(['One', 'Two']);
});

it('leaves the Home copy as it is by default', () => {
  for (const l of LANGUAGES) expect(homeCopy(l.code, D)).toEqual(HOME[l.code]);
});

it('builds the video addresses', () => {
  expect(getYouTubeEmbedUrl('E2khI2iBYj8')).toBe(
    'https://www.youtube-nocookie.com/embed/E2khI2iBYj8?autoplay=1&rel=0&modestbranding=1&playsinline=1');
  expect(getYouTubeThumbnail('E2khI2iBYj8', 'hqdefault')).toBe('https://img.youtube.com/vi/E2khI2iBYj8/hqdefault.jpg');
});
```

- [ ] **Step 2: Run** `npx vitest run tests/settings.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The component is a 16:9 box: a `<button aria-label={label}>` with the `hqdefault` image (plain `img`, `object-fit: cover`, lazy not needed) and a play icon; after the tap, the iframe with `title={label}` and the `allow` list from `components/YouTubePlayer.tsx`. In `app/page.tsx`, take the copy from `homeCopy(lang, await getSettings())`, hide the helpline badge and the supporters section when empty, and render the video between the tagline and `heroActions` only when `introVideoId` is not null, with `key={videoId}` so a language change brings back the thumbnail. Full width, `max-width: 720px`, centred.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS (`language.test.ts` also checks the new labels are not empty).
- [ ] **Step 5: Browser check** at 360px and 1280px, `?lang=gu|hi|en`: right thumbnail, one tap plays, floating buttons do not cover the play button, no horizontal scroll added.
- [ ] **Step 6: Commit** `feat: Home intro video and editable Home values (DRNT-4)`

### Task 4: Site name and link preview text across the site

**Files:**
- Create: `components/SiteNameProvider.tsx`
- Modify: `app/layout.tsx`, `app/manifest.ts`, `app/page.tsx`, every `app/**/page.tsx` whose metadata uses `SITE_NAME`, `app/admin/login/page.tsx`, `components/SiteHeader.tsx`, `components/SiteFooter.tsx`, `components/admin/AdminShell.tsx`, `components/QrModal.tsx`, `components/SiteShare.tsx`, `lib/shareStrings.ts`, `lib/siteShare.ts`, `tests/share.test.ts`

**Interfaces:**
- Consumes: `getSettings()`
- Produces:
  - `SiteNameProvider({ name, children })` and `useSiteName(): string` (client)
  - `siteShareTarget(origin: string, lang: Lang, siteName: string): QrTarget`
  - In `SHARE[lang]`: `message(title: string, siteName: string)`, `siteMessage(siteName: string)`; `emailSubject` is removed (use the name)

- [ ] **Step 1: Change the tests first.** In `tests/share.test.ts` pass a name that is not the default, because the signature changes on purpose:

```ts
const target = siteShareTarget(ORIGIN, lang, 'Renamed Site');
expect(target.title).toBe('Renamed Site');
expect(target.shareMessage).toContain('Renamed Site');
```

- [ ] **Step 2: Run** `npx vitest run tests/share.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `app/layout.tsx` gets `generateMetadata` (name, share title, description from settings), `export const revalidate = 60`, and wraps the body in the provider. Metadata that uses the name becomes `generateMetadata`. `SiteFooter` becomes a client component so it can use the hook.
- [ ] **Step 4: Check nothing was missed:** `grep -rn SITE_NAME app components lib` shows only `lib/site.ts`, `lib/settingKeys.ts`, the provider default, and `lib/homeContent.ts` (`eyebrow`, not shown on any page).
- [ ] **Step 5: Run** `npx vitest run && npm run lint`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: site name and link preview text come from settings (DRNT-4)`

### Task 5: Settings tab in Admin

**Files:**
- Create: `components/admin/SettingsPanel.tsx`, `components/admin/SettingsPanel.module.css`
- Modify: `components/admin/AdminShell.tsx` (`AdminTab` and `ADMIN_TABS`: `settings`, label `Settings`, last), `components/admin/AdminShell.module.css`, `components/admin/AdminDashboard.tsx`, `components/admin/icons.tsx` (add `IconSettings`), `README.md` ("Editing content (admin)")

**Interfaces:**
- Consumes: the API from Task 2; `SETTING_DEFS`, `Settings` from `lib/settingKeys.ts` (never import `lib/settings.ts` in a client file); `extractYouTubeId`, `getYouTubeThumbnail`
- Produces: `SettingsPanel({ refreshKey, onFetchingChange }: { refreshKey: number; onFetchingChange: (fetching: boolean) => void })`

- [ ] **Step 1: Build the panel**, following the loading, error and demo-data handling of the other panels and the shared classes in `components/ui.module.css`. One card per `group`, a field per definition (`list` is a textarea, video fields show a thumbnail), and one Save button. An empty field shows what it does: "Hidden on the site" when `blank` is `off`, "The default will be used" otherwise. Save failures show the server's `error`; success says "Saved. The site updates within a minute." If loading fails, show no form.
- [ ] **Step 2: Make the bottom bar fit 8 tabs**: `grid-auto-columns: minmax(64px, 1fr)` and `overflow-x: auto` on `.bottomNav`. Check the top tabs between 768px and 1099px too.
- [ ] **Step 3: Browser check** in demo mode at 360px, 800px and 1280px: all tabs reachable; `?tab=settings` opens the panel with every default filled in.
- [ ] **Step 4: Run** `npm run check`. Expected: lint, all tests and build pass.
- [ ] **Step 5: Commit** `feat: Admin Settings tab (DRNT-4)`

## Left for the user

- Live check after deploy: change a value in each group in Admin → Settings, confirm the `settings` tab appears in the Sheet and the site follows.
- Native-speaker check of the Hindi and Gujarati play labels.
