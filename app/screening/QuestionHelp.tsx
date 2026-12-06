'use client';

import { useState } from 'react';
import ImageLightbox from '@/components/ImageLightbox';
import { optimizedImageSrc } from '@/lib/imageUrl';
import { STRINGS } from '@/lib/strings';
import { SCREENING_UI, type QuestionInfo } from '@/lib/screening';
import type { Lang } from '@/lib/languages';
import styles from './screening.module.css';

/**
 * The guide's own pictures for this question, always visible as a swipeable strip (tap to enlarge),
 * with the longer text behind "Learn more". Pictures are shown up front because a collapsed link gets missed.
 */
export default function QuestionHelp({ lang, info }: { lang: Lang; info: QuestionInfo }) {
  const [zoom, setZoom] = useState<number | null>(null);
  const t = STRINGS[lang];
  const label = SCREENING_UI[lang].learnMore;

  return (
    <div className={styles.help}>
      {info.images.length > 0 && (
        <>
          <div className={styles.helpStrip}>
            {info.images.map((src, n) => (
              <button key={src} type="button" className={styles.helpThumb} onClick={() => setZoom(n)} aria-label={`${t.enlarge} ${n + 1} / ${info.images.length}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={optimizedImageSrc(src, 828)} alt="" loading="lazy" className={styles.helpImage} />
              </button>
            ))}
          </div>
          <p className={styles.helpHint}>🔍 {t.enlarge}</p>
        </>
      )}
      {info.text && (
        <details className={styles.helpDetails}>
          <summary className={styles.helpSummary}>{label}</summary>
          <p className={styles.helpText}>{info.text}</p>
        </details>
      )}
      {zoom !== null && (
        <ImageLightbox
          images={info.images}
          index={zoom}
          alt={label}
          labels={{ close: t.close, previous: t.previousImage, next: t.nextImage }}
          onIndexChange={setZoom}
          onClose={() => setZoom(null)}
        />
      )}
    </div>
  );
}
