/** Each user type's content plan with the headings and links a reader is sent (DRNT-37). Server only. */
import { LANGUAGES, type Lang } from '../languages';
import { SITE_URL } from '../site';
import { loadPlanWithContent, type UserType } from './plan';
import type { Frequency } from './planKeys';
import type { LangStrings } from '@/types/guideAdmin';

export interface Item {
  pointId: string;
  chapterId: string;
  chapterTitle: string;
  heading: string;
  /** What follows `/guide/`: the template's link button takes this. */
  path: string;
  url: string;
}

export interface Library {
  /** In the plan's send order. */
  itemsFor(userType: UserType, lang: Lang): Item[];
  frequencyFor(userType: UserType): Frequency;
}

/** The reader's language, else the first that has a value, on one line. */
const oneLine = (values: LangStrings, lang: Lang) =>
  (values[lang] || LANGUAGES.map(l => values[l.code]).find(Boolean) || '').replace(/\s+/g, ' ').trim();

/** Throws when the Sheet cannot be read, rather than falling back to sample content. */
export async function loadLibrary(): Promise<Library> {
  const { plans, content } = await loadPlanWithContent();
  const points = new Map(content.points.map(p => [p.id, p]));
  const chapters = new Map(content.chapters.map(c => [c.id, c]));

  return {
    frequencyFor: userType => plans[userType].frequency,
    itemsFor: (userType, lang) =>
      // The plan reader has already dropped hidden and deleted points
      plans[userType].pointIds.map(id => {
        const point = points.get(id)!;
        const chapter = chapters.get(point.chapterId)!;
        const path = `${encodeURIComponent(chapter.id)}/${encodeURIComponent(point.id)}?lang=${lang}`;
        return {
          pointId: point.id,
          chapterId: chapter.id,
          chapterTitle: oneLine(chapter.titles, lang) || chapter.id,
          heading: oneLine(point.headings, lang) || point.id,
          path,
          url: `${SITE_URL}/guide/${path}`,
        };
      }),
  };
}
