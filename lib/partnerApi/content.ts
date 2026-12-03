import { getRawContent } from '@/lib/guide';
import { getContentIndexForFeed } from '@/lib/guideAdmin';
import type { Lang } from '@/lib/languages';
import type { OptionKey, RawChapter, RawPoint, RawQuestion } from '@/types/guide';

/**
 * Partner-facing shapes. These are a public contract (documented on /developers), so change them
 * only by adding fields; anything else needs a /v2.
 *
 * Content is strictly per language: no fallback to another language (quiz questions included). A chapter without a title in
 * the requested language is left out, and so is a point with no heading, text, image or video in it.
 */

export interface ApiChapter {
  id: string;
  order: number;
  title: string;
  description: string;
  icon: string;
  pointCount: number;
  updatedAt: string | null;
}

export interface ApiQuizQuestion {
  id: string;
  order: number;
  question: string;
  options: { key: OptionKey; text: string }[];
  /** Key of the correct option. */
  correct: OptionKey;
  explanation: string;
}

export interface ApiPoint {
  id: string;
  chapterId: string;
  order: number;
  heading: string;
  text: string;
  images: string[];
  video: { youtubeId: string; url: string } | null;
  /** Multiple-choice questions for this point in the requested language; empty when there are none. */
  questions: ApiQuizQuestion[];
  updatedAt: string | null;
}

function hasPointContent(p: RawPoint, lang: Lang): boolean {
  return Boolean(p.headings[lang] || p.texts[lang] || p.images[lang]?.length || p.videos[lang]);
}

function toApiQuestions(pointId: string, lang: Lang, questions: RawQuestion[]): ApiQuizQuestion[] {
  return questions
    .filter(q => q.pointId === pointId && q.lang === lang)
    .map(q => ({ id: q.id, order: q.order, question: q.question, options: q.options, correct: q.correct, explanation: q.explanation }));
}

function toApiPoint(p: RawPoint, lang: Lang, questions: RawQuestion[]): ApiPoint {
  const youtubeId = p.videos[lang];
  return {
    id: p.id,
    chapterId: p.chapterId,
    order: p.order,
    heading: p.headings[lang] ?? '',
    text: p.texts[lang] ?? '',
    // Original image URLs (not our /_next/image optimiser) so partners don't consume our image quota
    images: p.images[lang] ?? [],
    video: youtubeId ? { youtubeId, url: `https://www.youtube.com/watch?v=${youtubeId}` } : null,
    questions: toApiQuestions(p.id, lang, questions),
    updatedAt: p.updatedAt || null,
  };
}

function toApiChapter(c: RawChapter, points: RawPoint[], lang: Lang): ApiChapter {
  return {
    id: c.id,
    order: c.order,
    title: c.titles[lang] ?? '',
    description: c.descriptions[lang] ?? '',
    icon: c.icon,
    pointCount: points.filter(p => p.chapterId === c.id && hasPointContent(p, lang)).length,
    updatedAt: c.updatedAt || null,
  };
}

export async function listChapters(lang: Lang): Promise<ApiChapter[]> {
  const { chapters, points } = await getRawContent();
  return chapters.filter(c => c.titles[lang]).map(c => toApiChapter(c, points, lang));
}

export async function getChapter(id: string, lang: Lang): Promise<{ chapter: ApiChapter; points: ApiPoint[] } | null> {
  const { chapters, points, questions } = await getRawContent();
  const c = chapters.find(ch => ch.id === id && ch.titles[lang]);
  if (!c) return null;
  return {
    chapter: toApiChapter(c, points, lang),
    points: points.filter(p => p.chapterId === id && hasPointContent(p, lang)).map(p => toApiPoint(p, lang, questions)),
  };
}

export async function getPoint(id: string, lang: Lang): Promise<ApiPoint | null> {
  const { chapters, points, questions } = await getRawContent();
  const p = points.find(pt => pt.id === id);
  // A point is only reachable when its chapter is visible in this language too
  if (!p || !hasPointContent(p, lang) || !chapters.some(c => c.id === p.chapterId && c.titles[lang])) return null;
  return toApiPoint(p, lang, questions);
}

// ---------- Change feed ----------

export interface FeedItem {
  id: string;
  chapterId: string;
  status: 'active' | 'removed';
  updatedAt: string;
}

const EPOCH = new Date(0).toISOString();
/**
 * `serverTime` is moved back by this much. An edit is stamped a moment before its Sheets write
 * lands, so a feed read in between would miss it and hand out a `serverTime` past it. The overlap
 * means partners may see an item twice, which is harmless; missing one is not.
 */
const OVERLAP_MS = 2 * 60 * 1000;
const FEED_TTL_MS = 60 * 1000;
let feedCache: { data: Awaited<ReturnType<typeof getContentIndexForFeed>>; fetchedAt: number } | null = null;

export async function getChanges(since: Date | null): Promise<{ chapters: FeedItem[]; points: FeedItem[]; serverTime: string }> {
  if (!feedCache || Date.now() - feedCache.fetchedAt > FEED_TTL_MS) {
    const fetchedAt = Date.now();
    feedCache = { data: await getContentIndexForFeed(), fetchedAt };
  }
  const { data, fetchedAt } = feedCache;

  const chapterTime = new Map(data.chapters.map(c => [c.id, c.updatedAt]));
  const latest = (...times: (string | undefined)[]) =>
    times.filter((t): t is string => Boolean(t) && !Number.isNaN(Date.parse(t!))).sort().pop() ?? EPOCH;
  const isNew = (t: string) => !since || Date.parse(t) > since.getTime();

  const chapters: FeedItem[] = data.chapters
    .map(c => ({ id: c.id, chapterId: c.id, status: c.active ? 'active' : 'removed', updatedAt: latest(c.updatedAt) }) as FeedItem)
    .filter(c => isNew(c.updatedAt));
  // Hiding or showing a chapter changes what its points are, so a point's time is the later of the two
  const points: FeedItem[] = data.points
    .map(p => ({
      id: p.id,
      chapterId: p.chapterId,
      status: p.active ? 'active' : 'removed',
      updatedAt: latest(p.updatedAt, chapterTime.get(p.chapterId)),
    }) as FeedItem)
    .filter(p => isNew(p.updatedAt));

  return { chapters, points, serverTime: new Date(fetchedAt - OVERLAP_MS).toISOString() };
}

/** Languages that have at least one chapter title. */
export async function contentLanguages(): Promise<Lang[]> {
  const { chapters } = await getRawContent();
  const set = new Set<Lang>();
  for (const c of chapters) for (const l of Object.keys(c.titles) as Lang[]) if (c.titles[l]) set.add(l);
  return Array.from(set);
}
