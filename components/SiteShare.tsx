'use client';

import { useState } from 'react';
import type { Lang } from '@/lib/languages';
import { SHARE } from '@/lib/shareStrings';
import { siteShareTarget } from '@/lib/siteShare';
import { useSiteName } from '@/components/SiteNameProvider';
import QrModal, { type QrTarget } from './QrModal';
import { IconQr } from './admin/icons';
import styles from './SiteShare.module.css';

/** "Share with someone": opens the QR dialog for the home page. */
export default function SiteShare({ lang }: { lang: Lang }) {
  const siteName = useSiteName();
  const [target, setTarget] = useState<QrTarget | null>(null);

  return (
    <>
      {/* The origin is read on click, so it always matches the address the sharer is on */}
      <button type="button" className={styles.button} lang={lang} onClick={() => setTarget(siteShareTarget(window.location.origin, lang, siteName))}>
        <IconQr size={18} />
        {SHARE[lang].shareSite}
      </button>
      {target && <QrModal target={target} onClose={() => setTarget(null)} shareLang={lang} />}
    </>
  );
}
