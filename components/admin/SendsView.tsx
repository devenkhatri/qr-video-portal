'use client';

import { useCallback, useEffect, useState } from 'react';
import { USER_TYPES } from '@/lib/registrationStrings';
import { sendFigures, type SendStats } from '@/lib/whatsapp/figures';
import type { SendListRow } from '@/lib/whatsapp/sendList';
import FigureCards from './FigureCards';
import ui from '../ui.module.css';
import base from './AnalyticsPanel.module.css';
import styles from './UsersPanel.module.css';
import own from './WhatsAppPanel.module.css';

interface SendsViewProps {
  refreshKey: number;
  onFetchingChange: (busy: boolean) => void;
}

const KIND_LABEL: Record<SendListRow['kind'], string> = {
  scheduled: 'Scheduled',
  selected: 'Chosen in chat',
  default: 'Default item',
  broadcast: 'Send now',
};
const STATUS_LABEL: Record<SendListRow['status'], string> = { sent: 'Sent', failed: 'Failed', unknown: 'Unknown' };

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: 'numeric', minute: '2-digit' });

export default function SendsView({ refreshKey, onFetchingChange }: SendsViewProps) {
  const [data, setData] = useState<{ rows: SendListRow[]; more: boolean; off?: boolean } | null>(null);
  const [error, setError] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  // The figures are over the last 7 days whatever the filters say, so they load apart from the list
  const [stats, setStats] = useState<SendStats | null>(null);

  const load = useCallback(async () => {
    onFetchingChange(true);
    setError('');
    try {
      const query = new URLSearchParams({ userType: type, status, page: String(page) });
      const res = await fetch(`/api/admin/whatsapp/sends?${query}`, { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not load the sends.');
      setData(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the sends.');
    } finally {
      onFetchingChange(false);
    }
  }, [onFetchingChange, type, status, page]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  useEffect(() => {
    let current = true;
    fetch('/api/admin/whatsapp/sends/stats', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      // Without the figures the list is still useful, so a failure just leaves the cards out
      .then(body => current && setStats(body && !body.off ? body : null))
      .catch(() => current && setStats(null));
    return () => {
      current = false;
    };
  }, [refreshKey]);

  if (error) {
    return (
      <div className={`${ui.notice} ${ui.noticeError}`} role="alert">
        <span>{error}</span>
        <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} onClick={load}>Try again</button>
      </div>
    );
  }
  if (!data) return <div className={`${ui.skeleton} ${base.chartSkeleton}`} aria-busy="true" />;

  if (data.off) {
    return (
      <div className={`${ui.notice} ${ui.noticeInfo}`}>
        <span><strong>No record of sends.</strong> Supabase isn&apos;t set up on this server, so nothing can be sent or recorded.</span>
      </div>
    );
  }

  const { rows, more } = data;

  return (
    <div className={own.stack}>
      {stats && <FigureCards figures={sendFigures(stats)} label="Send figures" />}

      <section className={`${ui.card} ${styles.filters}`} aria-label="Filter sends">
        <div className={styles.selects}>
          <select className={styles.input} aria-label="User type" value={type} onChange={e => { setType(e.target.value); setPage(0); }}>
            <option value="">All user types</option>
            {USER_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
          <select className={styles.input} aria-label="Status" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>
            <option value="">All statuses</option>
            {Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </section>

      {rows.length === 0 ? (
        <p className={ui.empty}>{type || status || page ? 'No sends match these filters.' : 'Nothing has been sent yet.'}</p>
      ) : (
        <>
          {/* Phones: one card per send */}
          <ul className={styles.cards}>
            {rows.map((r, i) => (
              <li key={i}>
                <div className={`${ui.card} ${styles.cardBtn}`}>
                  <span className={styles.cardTop}>
                    <strong>{r.name || '—'}</strong>
                    <span className={styles.points}>{STATUS_LABEL[r.status]}</span>
                  </span>
                  <span>{r.point}</span>
                  <span className={styles.meta}>{[fmtDateTime(r.at), KIND_LABEL[r.kind], r.userType, r.maskedMobile].join(' · ')}</span>
                </div>
              </li>
            ))}
          </ul>

          {/* Tablet and up: table */}
          <div className={`${ui.card} ${styles.tableCard}`}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Name</th>
                  <th scope="col">Mobile</th>
                  <th scope="col">Type</th>
                  <th scope="col">Point</th>
                  <th scope="col">How</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td>{fmtDateTime(r.at)}</td>
                    <td>{r.name || '—'}</td>
                    <td className={styles.mono}>{r.maskedMobile}</td>
                    <td>{r.userType}</td>
                    <td>{r.point}</td>
                    <td>{KIND_LABEL[r.kind]}</td>
                    <td>{STATUS_LABEL[r.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {(page > 0 || more) && (
        <nav className={styles.pager} aria-label="Pagination">
          <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page + 1}</span>
          <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} disabled={!more} onClick={() => setPage(page + 1)}>Next</button>
        </nav>
      )}
    </div>
  );
}
