'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ConsentDetail, ConsentSummary, ListStatus } from '@/lib/whatsapp/consentList';
import { matchesSearch } from '@/lib/whatsapp/consentSearch';
import { consentStats } from '@/lib/whatsapp/consentStats';
import { IconClose } from './icons';
import ui from '../ui.module.css';
import base from './AnalyticsPanel.module.css';
import styles from './UsersPanel.module.css';
import own from './WhatsAppPanel.module.css';

interface ConsentsViewProps {
  refreshKey: number;
  onFetchingChange: (busy: boolean) => void;
}

const PAGE_SIZE = 25;
const STATUS_LABEL: Record<ListStatus, string> = {
  not_asked: 'Not asked',
  sent: 'Sent (awaiting reply)',
  awaiting_number: 'Awaiting new number',
  accepted: 'Accepted',
  stopped: 'Stopped',
  invalid: 'Invalid number',
  send_failed: 'Send failed',
  verified_sheet: 'Verified in Sheet',
  unknown: 'Unknown',
};
const LANGUAGE_LABEL: Record<string, string> = { gu: 'Gujarati', hi: 'Hindi', en: 'English' };

const languageName = (code: string) => (code ? LANGUAGE_LABEL[code] ?? code : '—');

const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  if (!iso) return '—';
  // A date typed into the Sheet by hand is shown as it is
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: 'numeric', minute: '2-digit' });
};

export default function ConsentsView({ refreshKey, onFetchingChange }: ConsentsViewProps) {
  const [rows, setRows] = useState<ConsentSummary[] | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(0);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    onFetchingChange(true);
    setError('');
    try {
      const res = await fetch('/api/admin/whatsapp/consents', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Failed to load consents.');
      setRows(body.users);
      setIsDemo(Boolean(body.isDemoData));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load consents.');
    } finally {
      onFetchingChange(false);
    }
  }, [onFetchingChange]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  // Over everyone, not just the filtered list
  const stats = useMemo(() => consentStats(rows ?? []), [rows]);
  const types = useMemo(() => Array.from(new Set((rows ?? []).map(r => r.userType))).sort(), [rows]);
  const filtered = useMemo(() => {
    return (rows ?? []).filter(r => (!status || r.status === status) && (!type || r.userType === type) && matchesSearch(r, q));
  }, [rows, q, status, type]);

  // Any filter change returns to the first page
  useEffect(() => setPage(0), [q, status, type]);

  const close = useCallback(() => setOpenKey(null), []);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  if (error) {
    return (
      <div className={`${ui.notice} ${ui.noticeError}`} role="alert">
        <span>{error}</span>
        <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} onClick={load}>Try again</button>
      </div>
    );
  }
  if (!rows) return <div className={`${ui.skeleton} ${base.chartSkeleton}`} aria-busy="true" />;

  return (
    <div className={own.stack}>
      {isDemo && (
        <div className={`${ui.notice} ${ui.noticeInfo}`}>
          <span><strong>Demo preview.</strong> Google Sheets isn&apos;t configured here, so there are no consents to show.</span>
        </div>
      )}

      <section className={base.kpis} aria-label="WhatsApp figures">
        {[
          { label: 'Accepted', value: stats.accepted.toLocaleString('en-IN'), note: `${stats.acceptedPercent}% of ${stats.total.toLocaleString('en-IN')} users`, tone: '#2ECC71' },
          { label: 'Awaiting reply', value: stats.awaiting.toLocaleString('en-IN'), note: 'Asked, not answered yet', tone: '#F39C12' },
          { label: 'Stopped', value: stats.stopped.toLocaleString('en-IN'), note: 'Opted out with STOP', tone: '#E74C3C' },
          {
            label: 'Top language',
            value: stats.languages.length ? languageName(stats.languages[0].lang) : '—',
            note: stats.languages.length ? stats.languages.map(l => `${languageName(l.lang)} ${l.count}`).join(' · ') : 'No one has chosen yet',
            tone: '#4F9CF9',
          },
        ].map(({ label, value, note, tone }, i) => (
          <div key={label} className={`${ui.card} ${base.kpi}`} style={{ ['--tone' as string]: tone, animationDelay: `${i * 60}ms` }}>
            <span className={base.kpiValue}>{value}</span>
            <span className={base.kpiLabel}>{label}</span>
            <span className={own.kpiNote}>{note}</span>
          </div>
        ))}
      </section>

      <section className={`${ui.card} ${styles.filters}`} aria-label="Filter consents">
        <input type="search" className={styles.input} placeholder="Search name or mobile…" aria-label="Search consents" value={q} onChange={e => setQ(e.target.value)} />
        <div className={styles.selects}>
          <select className={styles.input} aria-label="Status" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select className={styles.input} aria-label="User type" value={type} onChange={e => setType(e.target.value)}>
            <option value="">All user types</option>
            {types.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div className={styles.summary}>
          <span>{filtered.length} of {rows.length} users</span>
          {(q || status || type) && (
            <button type="button" className={styles.clear} onClick={() => { setQ(''); setStatus(''); setType(''); }}>Clear filters</button>
          )}
        </div>
      </section>

      {filtered.length === 0 ? (
        <p className={ui.empty}>{rows.length === 0 ? 'No registrations yet.' : 'No users match these filters.'}</p>
      ) : (
        <>
          {/* Phones: one card per person */}
          <ul className={styles.cards}>
            {visible.map(r => (
              <li key={r.key}>
                <button type="button" className={`${ui.card} ${styles.cardBtn}`} onClick={() => setOpenKey(r.key)}>
                  <span className={styles.cardTop}>
                    <strong>{r.name || '—'}</strong>
                    <span className={styles.points}>{STATUS_LABEL[r.status]}</span>
                  </span>
                  <span className={styles.meta}>{[r.userType, r.maskedMobile, r.language && languageName(r.language)].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>

          {/* Tablet and up: table */}
          <div className={`${ui.card} ${styles.tableCard}`}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Type</th>
                  <th scope="col">Mobile</th>
                  <th scope="col">Status</th>
                  <th scope="col">Language</th>
                  <th scope="col">Accepted</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(r => (
                  <tr key={r.key} onClick={() => setOpenKey(r.key)} className={styles.row}>
                    <td>
                      <button type="button" className={styles.nameBtn} onClick={e => { e.stopPropagation(); setOpenKey(r.key); }}>{r.name || '—'}</button>
                    </td>
                    <td>{r.userType}</td>
                    <td className={styles.mono}>{r.maskedMobile || '—'}</td>
                    <td>{STATUS_LABEL[r.status]}</td>
                    <td>{languageName(r.language)}</td>
                    <td>{fmtDateTime(r.acceptedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <nav className={styles.pager} aria-label="Pagination">
              <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
              <span>Page {current + 1} of {pages}</span>
              <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</button>
            </nav>
          )}
        </>
      )}

      {openKey && <ConsentDrawer personKey={openKey} onClose={close} />}
    </div>
  );
}

function ConsentDrawer({ personKey, onClose }: { personKey: string; onClose: () => void }) {
  const [user, setUser] = useState<ConsentDetail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    fetch(`/api/admin/whatsapp/consents?key=${encodeURIComponent(personKey)}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error('Could not load this user.'))))
      .then(body => current && setUser(body.user))
      .catch(e => current && setError(e instanceof Error ? e.message : 'Could not load this user.'));
    return () => {
      current = false;
    };
  }, [personKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className={styles.overlay} onClick={onClose}>
      <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label="Consent details" onClick={e => e.stopPropagation()}>
        <header className={styles.drawerHead}>
          <div>
            <h2 className={styles.drawerTitle}>{user?.name || 'User'}</h2>
            {user && <p className={styles.meta}>{user.userType} · {STATUS_LABEL[user.status]}</p>}
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close"><IconClose size={20} /></button>
        </header>

        {error && <div className={`${ui.notice} ${ui.noticeError}`} role="alert">{error}</div>}
        {!user && !error && <div className={`${ui.skeleton} ${base.chartSkeleton}`} aria-busy="true" />}

        {user && (
          <div className={styles.drawerBody}>
            <dl className={styles.facts}>
              <div><dt>Registered number</dt><dd className={styles.mono}>{user.registeredMobile || '—'}</dd></div>
              <div><dt>Number messaged</dt><dd className={styles.mono}>{user.consentMobile || '—'}</dd></div>
              <div><dt>Sent</dt><dd>{fmtDateTime(user.sentAt)}</dd></div>
              <div><dt>Accepted</dt><dd>{fmtDateTime(user.acceptedAt)}</dd></div>
              <div><dt>Language</dt><dd>{languageName(user.language)}</dd></div>
            </dl>
            <h3 className={styles.sub}>Consent text</h3>
            {user.consentText ? <p className={own.consentText}>{user.consentText}</p> : <p className={ui.empty}>No consent message on record.</p>}
          </div>
        )}
      </aside>
    </div>
  );
}
