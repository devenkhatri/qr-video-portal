'use client';

import { useEffect, useRef } from 'react';
import { IconClose } from './admin/icons';
import { optimizedImageSrc } from '@/lib/imageUrl';
import styles from './ImageLightbox.module.css';

interface ImageLightboxProps {
  images: string[];
  index: number;
  alt: string;
  labels: { close: string; previous: string; next: string };
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

const SWIPE_PX = 50;

/**
 * Full-screen image viewer. Dismiss with a tap, Escape or the close button.
 * With several images: arrow buttons, Left/Right keys and swipe move between them.
 */
export default function ImageLightbox({ images, index, alt, labels, onIndexChange, onClose }: ImageLightboxProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const touchStartX = useRef<number | null>(null);
  const total = images.length;
  const hasMany = total > 1;
  const hasPrev = index > 0;
  const hasNext = index < total - 1;

  // Keep the latest values for the key handler without re-running the focus/scroll-lock effect
  const nav = useRef({ index, total, onIndexChange, onClose });
  nav.current = { index, total, onIndexChange, onClose };

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    // Stop the page behind from scrolling while the viewer is open
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      const { index: i, total: n, onIndexChange: go, onClose: close } = nav.current;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight' && i < n - 1) go(i + 1);
      else if (e.key === 'ArrowLeft' && i > 0) go(i - 1);
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = original;
      previouslyFocused?.focus?.();
    };
  }, []);

  const step = (e: React.MouseEvent, delta: number) => {
    e.stopPropagation(); // don't let the overlay's tap-to-close fire
    onIndexChange(index + delta);
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartX.current;
    touchStartX.current = null;
    if (start === null || !hasMany) return;
    const dx = e.changedTouches[0].clientX - start;
    if (dx <= -SWIPE_PX && hasNext) onIndexChange(index + 1);
    else if (dx >= SWIPE_PX && hasPrev) onIndexChange(index - 1);
  };

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={hasMany ? `${alt} (${index + 1} / ${total})` : alt}
      onClick={onClose}
      onTouchStart={e => (touchStartX.current = e.touches[0].clientX)}
      onTouchEnd={onTouchEnd}
    >
      <button ref={closeRef} type="button" className={styles.close} onClick={onClose} aria-label={labels.close}>
        <IconClose size={22} />
      </button>

      {hasMany && (
        <>
          <button
            type="button"
            className={`${styles.nav} ${styles.prev}`}
            onClick={e => step(e, -1)}
            disabled={!hasPrev}
            aria-label={labels.previous}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <button
            type="button"
            className={`${styles.nav} ${styles.next}`}
            onClick={e => step(e, 1)}
            disabled={!hasNext}
            aria-label={labels.next}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          </button>
          <span className={styles.counter} aria-live="polite">{index + 1} / {total}</span>
        </>
      )}

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={images[index]} src={optimizedImageSrc(images[index], 1920)} alt={alt} className={styles.image} />
    </div>
  );
}
