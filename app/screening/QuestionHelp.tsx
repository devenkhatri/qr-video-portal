'use client';

import { useState } from 'react';
import ImageLightbox from '@/components/ImageLightbox';
import { optimizedImageSrc } from '@/lib/imageUrl';
import { STRINGS } from '@/lib/strings';
import { SCREENING_UI, type QuestionInfo } from '@/lib/screening';
import type { Lang } from '@/lib/languages';
import styles from './screening.module.css';

/**
 * The question's video (if any), its pictures (a swipeable strip, tap to enlarge), then the
 * explanation text. Both are always visible: a collapsed "Learn more" link got missed. The screen
 * renders this under the Yes/No buttons.
 */
export default function QuestionHelp({ lang, info }: { lang: Lang; info: QuestionInfo }) {
  const [zoom, setZoom] = useState<number | null>(null);
  const t = STRINGS[lang];
  const label = SCREENING_UI[lang].learnMore;

  return (
    <div className={styles.help}>
      {info.videoId && (
        <div className={styles.video}>
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${info.videoId}?rel=0&modestbranding=1&playsinline=1`}
            title={label}
            loading="lazy"
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}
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
      {info.text && <p className={styles.helpText}>{info.text}</p>}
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
