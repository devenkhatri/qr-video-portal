import { beforeEach, describe, expect, it, vi } from 'vitest';
import fallback from '@/data/guide.json';
import { getAnswerKey, getChapters, getOutline, getChapterWithPoints, getPointPage, invalidateGuideCache } from '@/lib/guide';
import { normalizeImageUrl, optimizedImageSrc } from '@/lib/imageUrl';
import { resolveLang } from '@/lib/languages';
import { loadProgress, markPointRead, saveQuizResult, setLastVisited } from '@/lib/progress';
import { extractYouTubeId } from '@/lib/youtube';
import { fakeSheet } from './helpers/fakeSheets';
import { seedGuide } from './helpers/fixtures';

describe('guide content', () => {
  beforeEach(seedGuide);

  it('lists visible chapters in order with visible point counts', async () => {
    const chapters = await getChapters('en');
    expect(chapters.map(c => [c.id, c.pointCount])).toEqual([['first', 2], ['second', 1]]);
  });

  it('outlines visible chapters and points as titles only, in order', async () => {
    expect(await getOutline('en')).toEqual([
      { id: 'first', order: 1, icon: 'A', title: 'First', points: [{ id: 'p1', heading: 'Heading 1' }, { id: 'p2', heading: 'Heading 2' }] },
      { id: 'second', order: 2, icon: 'B', title: 'Second', points: [{ id: 's1', heading: 'S1' }] },
    ]);
  });

  it('outline follows the language and falls back per title', async () => {
    const hi = await getOutline('hi');
    expect(hi[0].title).toBe('પહેલું'); // no Hindi title: falls back
    expect(hi[1]).toMatchObject({ title: 'दूसरा', points: [{ heading: 'ब' }] });
  });

  it('falls back to another language for text when one is missing', async () => {
    const [first] = await getChapters('hi');
    expect(first.title).toBe('પહેલું');
  });

  it('never shows images or video from another language', async () => {
    const gu = (await getPointPage('first', 'p1', 'gu'))!.point;
    expect(gu.images).toEqual(['https://lh3.googleusercontent.com/d/abc123']);
    expect(gu.youtubeId).toBe('dQw4w9WgXcQ');

    const en = (await getPointPage('first', 'p1', 'en'))!.point;
    expect(en.images).toEqual([]);
    expect(en.youtubeId).toBeUndefined();
  });

  it('links each point to its neighbours and the next chapter', async () => {
    const page = (await getPointPage('first', 'p2', 'en'))!;
    expect(page).toMatchObject({ index: 1, total: 2, prev: { id: 'p1' }, next: null, nextChapter: { id: 'second' } });
  });

  it('returns nothing for hidden or unknown content', async () => {
    expect(await getChapterWithPoints('hidden', 'en')).toBeNull();
    expect(await getPointPage('first', 'p3', 'en')).toBeNull();
    expect(await getChapterWithPoints('nope', 'en')).toBeNull();
  });

  it('skips broken or switched-off quiz rows', async () => {
    expect(Object.keys(await getAnswerKey())).toEqual(['q1']);
  });

  it('keeps working when the quiz tab is missing', async () => {
    const chapters = fakeSheet.rows('chapters');
    const points = fakeSheet.rows('points');
    fakeSheet.reset();
    fakeSheet.seed('chapters', chapters);
    fakeSheet.seed('points', points);
    invalidateGuideCache();
    expect(await getChapters('en')).toHaveLength(2);
  });

  it('serves the bundled guide when Google is down', async () => {
    invalidateGuideCache();
    fakeSheet.down = true;
    const ids = (await getChapters('en')).map(c => c.id);
    expect(ids).toContain(fallback.chapters[0].chapter_id);
  });

  it('defaults an unknown language to Gujarati', () => {
    expect(resolveLang('fr')).toBe('gu');
    expect(resolveLang(undefined)).toBe('gu');
    expect(resolveLang('en')).toBe('en');
  });
});

describe('media links', () => {
  it.each([
    'dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?si=x',
    'https://www.youtube.com/watch?t=3&v=dQw4w9WgXcQ',
    'https://youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
  ])('finds the video id in %s', url => {
    expect(extractYouTubeId(url)).toBe('dQw4w9WgXcQ');
  });

  it('rejects links that are not YouTube videos', () => {
    expect(extractYouTubeId('https://example.com/video')).toBeNull();
    expect(extractYouTubeId('')).toBeNull();
  });

  it('turns Drive share links into image links and optimises them', () => {
    const direct = normalizeImageUrl('https://drive.google.com/open?id=xyz');
    expect(direct).toBe('https://lh3.googleusercontent.com/d/xyz');
    expect(optimizedImageSrc(direct, 828)).toContain('/_next/image?url=');
    expect(optimizedImageSrc('https://example.com/a.png', 828)).toBe('https://example.com/a.png');
  });
});

describe('reading progress on the device', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    vi.stubGlobal('window', { dispatchEvent: () => true });
  });

  it('is kept separately for each language', () => {
    markPointRead('p1', 'gu');
    setLastVisited({ chapterId: 'first', chapterTitle: 'First', pointId: 'p1', lang: 'gu' });
    expect(Object.keys(loadProgress('gu').read)).toEqual(['p1']);
    expect(loadProgress('gu').last?.pointId).toBe('p1');
    expect(loadProgress('en').read).toEqual({});
  });

  it('keeps the best quiz result', () => {
    saveQuizResult('p1', 'gu', 3, 4);
    saveQuizResult('p1', 'gu', 1, 4);
    expect(loadProgress('gu').quiz.p1.correct).toBe(3);
  });

  it('carries over progress saved by the old version', () => {
    localStorage.setItem('guide_progress_v1', JSON.stringify({ read: { p1: 1 }, last: { lang: 'hi' } }));
    expect(loadProgress('hi').read).toEqual({ p1: 1 });
    expect(loadProgress('gu').read).toEqual({});
  });
});
