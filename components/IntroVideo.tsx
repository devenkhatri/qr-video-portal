'use client';

import { useState } from 'react';
import { getYouTubeEmbedUrl, getYouTubeThumbnail } from '@/lib/youtube';
import styles from './IntroVideo.module.css';

/** Shows only the thumbnail until tapped, so the YouTube player never slows down the first load. */
export default function IntroVideo({ youtubeId, label }: { youtubeId: string; label: string }) {
  const [playing, setPlaying] = useState(false);

  return (
    <div className={styles.box}>
      {playing ? (
        <iframe
          className={styles.frame}
          src={getYouTubeEmbedUrl(youtubeId)}
          title={label}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
        />
      ) : (
        <button type="button" className={styles.cover} onClick={() => setPlaying(true)} aria-label={label}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a YouTube thumbnail, already sized */}
          <img src={getYouTubeThumbnail(youtubeId, 'hqdefault')} alt="" />
          <span className={styles.play} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
