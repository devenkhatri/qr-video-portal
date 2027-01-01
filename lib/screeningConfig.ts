/**
 * The live screening questions, weights and band cut-offs, read from two tabs of the Google Sheet:
 *
 *   screening_questions: id | weight | text_gu | text_hi | text_en     (one row per question, in the order asked)
 *                        + optional active (FALSE = not asked), point_id, images_only, image_urls_gu/hi/en, video_url_gu/hi/en for "Learn more"
 *   screening_bands:     band | min_score | title_gu/hi/en | advice_gu/hi/en   (rows none, screen, doctor)
 *   screening_tests:     test_gu | test_hi | test_en                   (one row per recommended test; a blank
 *                        language shows the first language that has text)
 *   screening_settings:  key | value   (who_gu, who_hi, who_en, intro_point_male, intro_point_female, roles)
 *
 * Every part falls back on its own to the built-in value in lib/screening.ts, so a tab that is missing,
 * empty or half filled never leaves a blank screen. If Google cannot be reached, the last good copy is
 * used so a short outage never swaps readers onto different weights or wording.
 */
import { getSheetsClient, SHEET_ID, RANGES } from './sheets';
import { LANGUAGES, type Lang } from './languages';
import { normalizeImageUrl } from './imageUrl';
import { extractYouTubeId } from './youtube';
import { isActive } from './guide';
import {
  DEFAULT_INTRO_POINTS,
  DEFAULT_SCREENING_CONFIG,
  DEFAULT_THRESHOLDS,
  INTRO_VIDEO_KEYS,
  type Band,
  type BandCopyMap,
  type BandThresholds,
  type IntroPoints,
  type RecommendedTestsByLang,
  type ScreeningConfig,
  type ScreeningQuestion,
} from './screening';

const CACHE_TTL_MS = 60 * 1000;
let cache: { config: ScreeningConfig; at: number } | null = null;

export function invalidateScreeningConfigCache() {
  cache = null;
}

/** A tab that is not in the Sheet reads as null; any other failure is thrown. */
async function readTab(range: string): Promise<string[][] | null> {
  try {
    const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range });
    return (res.data.values as string[][] | undefined) ?? [];
  } catch (err) {
    if (/unable to parse range/i.test(String((err as Error)?.message))) return null;
    throw err;
  }
}

/** Header row + data rows -> objects keyed by lower-cased header. */
function toObjects(values: string[][] | null): Record<string, string>[] {
  if (!values || values.length < 2) return [];
  const headers = values[0].map(h => String(h).trim().toLowerCase());
  return values.slice(1).map(row => Object.fromEntries(headers.map((h, i) => [h, String(row[i] ?? '').trim()])));
}

const wholeNumber = (v: string) => (/^\d+$/.test(v) ? parseInt(v, 10) : NaN);

export function parseQuestions(values: string[][] | null, { includeOff = false } = {}): ScreeningQuestion[] {
  const out: ScreeningQuestion[] = [];
  const seen = new Set<number>();
  for (const [i, row] of toObjects(values).entries()) {
    const id = wholeNumber(row.id ?? '');
    const weight = wholeNumber(row.weight ?? '');
    const text = {} as Record<Lang, string>;
    for (const { code } of LANGUAGES) text[code] = row[`text_${code}`] ?? '';
    // A language left blank shows the first language that has text, never an empty question
    const anyText = LANGUAGES.map(l => text[l.code]).find(Boolean);

    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(weight) || weight <= 0 || !anyText || seen.has(id)) {
      console.warn(`[screening] Skipping row ${i + 2} of screening_questions: needs a unique whole-number id, a weight above 0 and some text`);
      continue;
    }
    seen.add(id);
    if (!includeOff && !isActive(row.active)) continue;
    for (const { code } of LANGUAGES) text[code] ||= anyText;

    const images: Partial<Record<Lang, string[]>> = {};
    const videos: Partial<Record<Lang, string>> = {};
    for (const { code } of LANGUAGES) {
      const urls = (row[`image_urls_${code}`] ?? '').split(/[\n,]+/).map(u => u.trim()).filter(Boolean).map(normalizeImageUrl);
      if (urls.length) images[code] = urls;
      const raw = row[`video_url_${code}`] ?? '';
      const videoId = raw ? extractYouTubeId(raw) : null;
      if (raw && !videoId) console.warn(`[screening] Row ${i + 2} of screening_questions: video_url_${code} is not a YouTube link; ignored`);
      if (videoId) videos[code] = videoId;
    }
    const pointId = row.point_id ?? '';
    out.push({
      id,
      weight,
      text,
      ...(pointId ? { pointId } : {}),
      ...(pointId && /^(true|yes|1)$/i.test(row.images_only ?? '') ? { imagesOnly: true } : {}),
      ...(Object.keys(images).length ? { images } : {}),
      ...(Object.keys(videos).length ? { videos } : {}),
    });
  }
  return out;
}

export function parseThresholds(values: string[][] | null): BandThresholds {
  const found: Partial<BandThresholds> = {};
  for (const row of toObjects(values)) {
    const band = (row.band ?? '').toLowerCase();
    const min = wholeNumber(row.min_score ?? '');
    if ((band === 'screen' || band === 'doctor') && Number.isInteger(min)) found[band] = min;
  }
  const thresholds = { ...DEFAULT_THRESHOLDS, ...found };
  if (thresholds.screen > thresholds.doctor) {
    console.warn('[screening] screening_bands: "screen" starts above "doctor"; using the built-in cut-offs');
    return DEFAULT_THRESHOLDS;
  }
  return thresholds;
}

/** Result title and advice per band and language. A blank cell keeps the built-in wording for that band and language. */
export function parseBandCopy(values: string[][] | null): BandCopyMap {
  const out: BandCopyMap = structuredClone(DEFAULT_SCREENING_CONFIG.bandCopy);
  for (const row of toObjects(values)) {
    const band = (row.band ?? '').toLowerCase();
    if (band !== 'none' && band !== 'screen' && band !== 'doctor') continue;
    for (const { code } of LANGUAGES) {
      const title = row[`title_${code}`];
      const advice = row[`advice_${code}`];
      if (title) out[band as Band][code].title = title;
      if (advice) out[band as Band][code].advice = advice;
    }
  }
  return out;
}

/** The `screening_settings` tab as key -> value (keys are case-insensitive). */
export function parseSettings(values: string[][] | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of toObjects(values)) {
    const key = (row.key ?? '').toLowerCase();
    if (key && row.value) out[key] = row.value;
  }
  return out;
}

/**
 * The recommended tests per language from `screening_tests`, plus the "who" line from settings. Every language
 * lists every test; a blank cell borrows another language's text. A Sheet with no tests or no "who" line keeps
 * the built-in ones.
 */
export function parseTests(values: string[][] | null, settings: Record<string, string>): RecommendedTestsByLang {
  const rows = toObjects(values)
    .map(row => LANGUAGES.map(l => row[`test_${l.code}`] ?? ''))
    .filter(texts => texts.some(Boolean));
  const out: RecommendedTestsByLang = structuredClone(DEFAULT_SCREENING_CONFIG.tests);
  for (const [i, { code }] of LANGUAGES.entries()) {
    if (rows.length) out[code].tests = rows.map(texts => texts[i] || texts.find(Boolean)!);
    const who = settings[`who_${code}`];
    if (who) out[code].who = who;
  }
  return out;
}

export function parseIntroPoints(settings: Record<string, string>): IntroPoints {
  const out = { ...DEFAULT_INTRO_POINTS };
  for (const key of INTRO_VIDEO_KEYS) out[key] = settings[`intro_point_${key}`] || out[key];
  return out;
}

/** Comma or new line separated. Blank keeps the built-in roles. */
export function parseRoles(settings: Record<string, string>): string[] {
  const roles = (settings.roles ?? '').split(/[\n,]+/).map(r => r.trim()).filter(Boolean);
  return roles.length ? roles : [...DEFAULT_SCREENING_CONFIG.roles];
}

export const getScreeningConfig = (): Promise<ScreeningConfig> => load(false);

/**
 * For camps, which keep the questions on a device and write scores: with no good copy to fall back on,
 * a failed read is thrown, never answered with the built-in questions and weights.
 */
export const getLiveScreeningConfig = (): Promise<ScreeningConfig> => load(true);

async function load(strict: boolean): Promise<ScreeningConfig> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) return cache.config;
  // No Google credentials (local demo, build): nothing to read
  if (!SHEET_ID || !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL) return DEFAULT_SCREENING_CONFIG;

  try {
    const [questionRows, bandRows, testRows, settingRows] = await Promise.all([
      readTab(RANGES.screeningQuestions),
      readTab(RANGES.screeningBands),
      readTab(RANGES.screeningTests),
      readTab(RANGES.screeningSettings),
    ]);
    const questions = parseQuestions(questionRows);
    const allQuestions = parseQuestions(questionRows, { includeOff: true });
    const settings = parseSettings(settingRows);
    const config: ScreeningConfig = {
      questions: questions.length ? questions : DEFAULT_SCREENING_CONFIG.questions,
      allQuestions: questions.length ? allQuestions : DEFAULT_SCREENING_CONFIG.questions,
      thresholds: parseThresholds(bandRows),
      bandCopy: parseBandCopy(bandRows),
      tests: parseTests(testRows, settings),
      introPoints: parseIntroPoints(settings),
      roles: parseRoles(settings),
    };
    cache = { config, at: now };
    return config;
  } catch (err) {
    console.error('[screening] Could not read the screening tabs:', err);
    if (cache) return cache.config;
    if (strict) throw err;
    return DEFAULT_SCREENING_CONFIG;
  }
}
