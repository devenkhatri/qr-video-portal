import { beforeEach, describe, expect, it } from 'vitest';
import { HOME } from '@/lib/homeContent';
import { LANGUAGES } from '@/lib/languages';
import { SHARE_TITLE } from '@/lib/site';
import { introVideoId, resolveSetting, SETTING_DEFAULTS, SETTING_DEFS, type SettingKey } from '@/lib/settingKeys';
import { getSettings, invalidateSettingsCache, readSettings, saveSettings, SettingsError } from '@/lib/settings';
import { fakeSheet } from './helpers/fakeSheets';

const HEAD = ['key', 'value', 'updated_at'];
const D = SETTING_DEFAULTS;

const def = (key: SettingKey) => SETTING_DEFS.find(d => d.key === key)!;

beforeEach(() => invalidateSettingsCache());

describe('settings', () => {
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
});
