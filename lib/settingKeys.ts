/**
 * Site-wide settings the admin can edit: which ones exist, their defaults and what counts as valid.
 * No server imports here, so the Admin screen can use it too. Reading and saving is in lib/settings.ts.
 */
import { HELPLINE, HOME, STAT_VALUES, SUPPORTED_BY, type HomeCopy } from './homeContent';
import type { Lang } from './languages';
import { SHARE_TITLE, SITE_DESCRIPTION, SITE_NAME } from './site';
import { extractYouTubeId } from './youtube';

export type SettingKey =
  | 'site_name'
  | 'share_title'
  | 'site_description'
  | 'helpline_number'
  | 'stat_experience_years'
  | 'stat_patients_supported'
  | 'stat_health_workers'
  | 'stat_people_screened'
  | 'stat_districts'
  | 'stat_hospitals'
  | 'supporters'
  | `intro_video_url_${Lang}`;

export type Settings = Record<SettingKey, string>;

export interface SettingDef {
  key: SettingKey;
  group: 'General' | 'Helpline' | 'Home figures' | 'Supporters' | 'Introduction video';
  label: string;
  kind: 'text' | 'phone' | 'list' | 'youtube';
  /** What an empty value means: switched off on the site, or "use the default". */
  blank: 'off' | 'default';
  max: number;
  default: string;
}

/** In the order of the figures on the Home page. */
export const STAT_KEYS = [
  'stat_experience_years',
  'stat_patients_supported',
  'stat_health_workers',
  'stat_people_screened',
  'stat_districts',
  'stat_hospitals',
] as const;

const STAT_LABELS = [
  'Years of experience',
  'Cancer patients supported',
  'Health workers educated',
  'People screened',
  'Districts adopted',
  'Hospitals supported',
];

const video = (lang: Lang, label: string, url: string): SettingDef => ({
  key: `intro_video_url_${lang}`,
  group: 'Introduction video',
  label: `${label} video (YouTube link)`,
  kind: 'youtube',
  blank: 'off',
  max: 500,
  default: url,
});

export const SETTING_DEFS: readonly SettingDef[] = [
  { key: 'site_name', group: 'General', label: 'Site name', kind: 'text', blank: 'default', max: 60, default: SITE_NAME },
  { key: 'share_title', group: 'General', label: 'Link preview title', kind: 'text', blank: 'default', max: 120, default: SHARE_TITLE },
  { key: 'site_description', group: 'General', label: 'Link preview description', kind: 'text', blank: 'default', max: 300, default: SITE_DESCRIPTION },
  { key: 'helpline_number', group: 'Helpline', label: 'Helpline number', kind: 'phone', blank: 'off', max: 20, default: HELPLINE.number },
  ...STAT_KEYS.map(
    (key, i): SettingDef => ({ key, group: 'Home figures', label: STAT_LABELS[i], kind: 'text', blank: 'off', max: 12, default: STAT_VALUES[i] })
  ),
  { key: 'supporters', group: 'Supporters', label: 'Supporters (one per line)', kind: 'list', blank: 'off', max: 500, default: SUPPORTED_BY.join('\n') },
  video('gu', 'Gujarati', 'https://youtu.be/UiDvt_kPOMw'),
  video('hi', 'Hindi', 'https://youtu.be/G7H-4T7KVdY'),
  video('en', 'English', 'https://youtu.be/E2khI2iBYj8'),
];

export const SETTING_DEFAULTS = Object.fromEntries(SETTING_DEFS.map(d => [d.key, d.default])) as Settings;

export function isValidSetting(def: SettingDef, value: string): boolean {
  if (value.length > def.max) return false;
  if (!value) return true;
  if (def.kind === 'youtube') return extractYouTubeId(value) !== null;
  if (def.kind === 'phone') return /^\+?[\d\s-]{8,20}$/.test(value);
  return true;
}

/** The value the site uses for what is stored: missing or unusable falls back to the default. */
export function resolveSetting(def: SettingDef, raw: string | undefined): string {
  if (raw === undefined) return def.default;
  const value = raw.trim();
  if (!value) return def.blank === 'off' ? '' : def.default;
  return isValidSetting(def, value) ? value : def.default;
}

export const introVideoKey = (lang: Lang): SettingKey => `intro_video_url_${lang}`;

export function introVideoId(settings: Settings, lang: Lang): string | null {
  return extractYouTubeId(settings[introVideoKey(lang)]);
}

/** The Home page copy with the editable values put in. An empty figure is dropped with its label. */
export function homeCopy(lang: Lang, settings: Settings): HomeCopy {
  const copy = HOME[lang];
  const number = settings.helpline_number;
  return {
    ...copy,
    helpline: { ...copy.helpline, number, tel: number.replace(/[^\d+]/g, '') },
    stats: STAT_KEYS.map((key, i) => ({ value: settings[key], label: copy.stats[i].label })).filter(s => s.value),
    supportedBy: settings.supporters.split('\n').map(s => s.trim()).filter(Boolean),
  };
}
