'use client';

import { useRef, useState, type CSSProperties } from 'react';
import { accentFor } from '@/lib/accent';
import type { Lang } from '@/lib/languages';
import type { OutlineChapter } from '@/lib/guide';
import { STRINGS } from '@/lib/strings';
import styles from './ChapterOutline.module.css';

interface ChapterOutlineProps {
  chapters: OutlineChapter[];
  lang: Lang;
  copy: { title: string; show: string; hide: string; expandAll: string; collapseAll: string };
}

/**
 * Read-only overview of the guidebook for the public homepage (DRNT-41), in two steps: a collapsed
 * "Show all chapters" toggle reveals one card per chapter, and each card opens to its point titles.
 * Both levels are native <details>, so they work without JavaScript; "Expand all" only flips the cards.
 */
export default function ChapterOutline({ chapters, lang, copy }: ChapterOutlineProps) {
  const list = useRef<HTMLOListElement>(null);
  const [allOpen, setAllOpen] = useState(false);
  const t = STRINGS[lang];
  const pointTotal = chapters.reduce((n, c) => n + c.points.length, 0);

  const toggleAll = () => {
    const next = !allOpen;
    list.current?.querySelectorAll('details').forEach(d => { d.open = next; });
    setAllOpen(next);
  };

  return (
    <details className={styles.outline} lang={lang}>
      <summary className={styles.toggle}>
        <span className={styles.heading}>
          <span id="outline-title" className={styles.title}>{copy.title}</span>
          <span className={styles.totals}>
            {chapters.length} {t.chapters} · {pointTotal} {t.points}
          </span>
        </span>
        <span className={styles.show}>{copy.show}</span>
        <span className={styles.hide}>{copy.hide}</span>
      </summary>

      <div className={styles.body}>
        <button type="button" className={styles.toggleAll} onClick={toggleAll} aria-pressed={allOpen}>
          {allOpen ? copy.collapseAll : copy.expandAll}
        </button>

      <ol ref={list} className={styles.grid}>
        {chapters.map(c => (
          <li key={c.id} className={styles.card} style={{ '--accent': accentFor(c.order) } as CSSProperties}>
            <details onToggle={() => {
              const all = list.current ? [...list.current.querySelectorAll('details')] : [];
              setAllOpen(all.length > 0 && all.every(d => d.open));
            }}>
              <summary className={styles.summary}>
                <span className={styles.iconTile} aria-hidden="true">{c.icon || c.order}</span>
                <span className={styles.text}>
                  <span className={styles.chapterTitle}>{c.title}</span>
                  <span className={styles.count}>
                    {c.points.length} {c.points.length === 1 ? t.point : t.points}
                  </span>
                </span>
                <span className={styles.chevron} aria-hidden="true" />
              </summary>
              {c.points.length > 0 && (
                <ul className={styles.points}>
                  {c.points.map(p => <li key={p.id}>{p.heading}</li>)}
                </ul>
              )}
            </details>
          </li>
        ))}
      </ol>
      </div>
    </details>
  );
}
