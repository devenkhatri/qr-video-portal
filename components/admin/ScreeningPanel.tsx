'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ScreeningSummary } from '@/app/api/admin/screening/route';
import { IconAlert, IconCheck, IconHeart, IconUsers } from './icons';
import ui from '../ui.module.css';
import styles from './AnalyticsPanel.module.css';

interface Props {
  refreshKey: number;
  onFetchingChange: (busy: boolean) => void;
}

const fmtDate = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' }) : '—';

/** Self-screening results from the registrations Sheet (columns N:Q). */
export default function ScreeningPanel({ refreshKey, onFetchingChange }: Props) {
  const [data, setData] = useState<ScreeningSummary | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    onFetchingChange(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/screening?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load screening data.');
      setData(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load screening data.');
    } finally {
      onFetchingChange(false);
    }
  }, [onFetchingChange]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  if (error) return <div className={`${ui.notice} ${ui.noticeError}`}>{error}</div>;
  if (!data) return <p className={ui.empty}>Loading…</p>;

  const pending = Math.max(0, data.eligible - data.eligibleTaken);
  const kpis = [
    { label: 'Completed', value: data.taken, Icon: IconCheck, tone: '#4F9CF9' },
    { label: 'Pending (Normal / Relative)', value: pending, Icon: IconUsers, tone: '#9CA3AF' },
    { label: 'Score 1–3: get screened', value: data.bands.screen, Icon: IconHeart, tone: '#F39C12' },
    { label: 'Score 4+: see a doctor', value: data.bands.doctor, Icon: IconAlert, tone: '#E74C3C' },
  ];

  return (
    <div className={ui.fadeUp}>
      <div className={styles.pageHead}>
        <div>
          <h2 className={styles.pageTitle}>Self-screening</h2>
          <p className={styles.pageSub}>
            {data.bands.none} with no risk factors · {data.eligibleTaken} of {data.eligible} Normal Person / Relative users completed
          </p>
        </div>
      </div>

      {data.isDemoData && (
        <div className={`${ui.notice} ${ui.noticeInfo} ${styles.demo}`}>
          <span><strong>Demo preview.</strong> Google Sheets isn&apos;t configured here, so there is no data.</span>
        </div>
      )}

      <div className={styles.kpis}>
        {kpis.map(({ label, value, Icon, tone }, i) => (
          <div key={label} className={`${ui.card} ${styles.kpi}`} style={{ ['--tone' as string]: tone, animationDelay: `${i * 60}ms` }}>
            <span className={styles.kpiIcon}><Icon size={20} /></span>
            <span className={styles.kpiValue}>{value.toLocaleString('en-IN')}</span>
            <span className={styles.kpiLabel}>{label}</span>
          </div>
        ))}
      </div>

      <section className={`${ui.card} ${styles.recent}`}>
        <h3 className={ui.cardTitle}>High risk (score 4 or more)</h3>
        <p className={ui.cardSub}>Newest first. Call these people back to guide them to a doctor.</p>
        {data.highRisk.length === 0 ? (
          <p className={ui.empty}>No high-risk results yet.</p>
        ) : (
          <ul className={styles.people}>
            {data.highRisk.map(r => (
              <li key={`${r.mobile}-${r.at}`} className={styles.person}>
                <div className={styles.personTop}>
                  <strong>{r.name || '—'}</strong>
                  <span className={styles.personTime}>{fmtDate(r.at)}</span>
                </div>
                <span className={styles.personMeta}>
                  <a href={`tel:${r.mobile}`}>{r.mobile}</a>
                  {r.district && ` · ${r.district}`} · Score {r.score}
                </span>
                {r.userType && <span className={ui.pill}>{r.userType}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
