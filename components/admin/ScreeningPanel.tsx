'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import type { ScreeningRow, ScreeningSummary } from '@/app/api/admin/screening/route';
import type { BandThresholds, ScreeningQuestion } from '@/lib/screening';
import ScreeningQuestions from './ScreeningQuestions';
import ScreeningSettings from './ScreeningSettings';
import ScreeningTests from './ScreeningTests';
import questionStyles from './ScreeningQuestions.module.css';
import { IconAlert, IconCheck, IconChevron, IconHeart, IconUsers } from './icons';
import ui from '../ui.module.css';
import styles from './AnalyticsPanel.module.css';

interface Props {
  refreshKey: number;
  onFetchingChange: (busy: boolean) => void;
}

const fmtDate = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' }) : '—';

type Filter = 'all' | 'doctor' | 'screen' | 'none';

/** The score ranges of the three bands, written from the cut-offs in the Sheet, e.g. screen "1–3". */
function bandRanges({ screen, doctor }: BandThresholds) {
  const range = (from: number, to: number) => (from === to ? `${from}` : `${from}–${to}`);
  return {
    none: screen <= 0 ? '—' : range(0, screen - 1),
    screen: screen >= doctor ? '—' : range(screen, doctor - 1),
    doctor: `${doctor}+`,
  };
}

const rowKey = (r: ScreeningRow) => `${r.mobile}-${r.at}`;

/**
 * The questions the reader answered, with their Yes/No. Yes answers are the risk factors, so they stand out.
 * Points per question are left out: weights can change later, and the saved score must not look wrong.
 */
function AnswersList({ answers, questions }: { answers: Record<number, boolean>; questions: ScreeningQuestion[] }) {
  if (Object.keys(answers).length === 0) {
    return <p className={styles.personMeta}>No saved answers for this result.</p>;
  }
  return (
    <ol className={styles.answers}>
      {questions.filter(q => answers[q.id] !== undefined).map(q => (
        <li key={q.id} className={styles.answer}>
          <span>{q.text.en}</span>
          <strong className={answers[q.id] ? styles.answerYes : styles.answerNo}>{answers[q.id] ? 'Yes' : 'No'}</strong>
        </li>
      ))}
    </ol>
  );
}

const BAND_LABEL = { none: 'No risk', screen: 'Get screened', doctor: 'See a doctor' } as const;

/** Self-screening results from the registrations Sheet (columns N:Q). */
function ScreeningResults({ refreshKey, onFetchingChange }: Props) {
  const [data, setData] = useState<ScreeningSummary | null>(null);
  const [error, setError] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('doctor');

  const load = useCallback(async () => {
    onFetchingChange(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/screening?t=${Date.now()}`, { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Failed to load screening data.');
      setData(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load screening data.');
    } finally {
      onFetchingChange(false);
    }
  }, [onFetchingChange]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const shown = useMemo(
    () => (data ? data.results.filter(r => filter === 'all' || r.band === filter) : []),
    [data, filter],
  );

  if (error) return <div className={`${ui.notice} ${ui.noticeError}`}>{error}</div>;
  if (!data) return <p className={ui.empty}>Loading…</p>;

  const pending = Math.max(0, data.eligible - data.eligibleTaken);
  const ranges = bandRanges(data.thresholds);
  const filterTitle: Record<Filter, string> = {
    all: 'All completed screenings',
    doctor: `High risk screenings (score ${ranges.doctor.replace('+', ' or more')})`,
    screen: `Medium risk screenings (score ${ranges.screen})`,
    none: `No-risk screenings (score ${ranges.none})`,
  };
  // Completed is the total; the three cards after it split it by risk, so they add up to it.
  // Each card is also the filter for the list below.
  const kpis = [
    { id: 'all' as Filter, label: 'Completed', value: data.taken, Icon: IconUsers, tone: 'var(--chart-1)' },
    { id: 'doctor' as Filter, label: `High risk · see a doctor (${ranges.doctor})`, value: data.bands.doctor, Icon: IconAlert, tone: 'var(--chart-red)' },
    { id: 'screen' as Filter, label: `Medium · get screened (${ranges.screen})`, value: data.bands.screen, Icon: IconHeart, tone: 'var(--chart-4)' },
    { id: 'none' as Filter, label: `No risk (${ranges.none})`, value: data.bands.none, Icon: IconCheck, tone: 'var(--chart-2)' },
  ];

  return (
    <div className={ui.fadeUp}>
      <div className={styles.pageHead}>
        <div>
          <h2 className={styles.pageTitle}>Self-screening</h2>
          <p className={styles.pageSub}>
            {data.roles.join(' / ')} users: {data.eligibleTaken} of {data.eligible} have completed it
          </p>
          <span className={`${styles.pendingChip} ${pending > 0 ? styles.pendingChipOn : ''}`}>
            {pending > 0 ? `${pending} pending: not yet screened` : 'No one pending'}
          </span>
        </div>
      </div>

      {data.isDemoData && (
        <div className={`${ui.notice} ${ui.noticeInfo} ${styles.demo}`}>
          <span><strong>Demo preview.</strong> Google Sheets isn&apos;t configured here, so there is no data.</span>
        </div>
      )}

      <div className={styles.kpis}>
        {kpis.map(({ id, label, value, Icon, tone }, i) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => { setFilter(id); setOpenKey(null); }}
            className={`${ui.card} ${styles.kpi} ${styles.kpiBtn} ${filter === id ? styles.kpiActive : ''}`}
            style={{ ['--tone' as string]: tone, animationDelay: `${i * 60}ms` }}
          >
            <span className={styles.kpiIcon}><Icon size={20} /></span>
            <span className={styles.kpiValue}>{value.toLocaleString('en-IN')}</span>
            <span className={styles.kpiLabel}>{label}</span>
          </button>
        ))}
      </div>

      <section className={`${ui.card} ${styles.recent}`}>
        <h3 className={ui.cardTitle}>{filterTitle[filter]}</h3>
        <p className={ui.cardSub}>Newest first. Tap a card above to change the list. Call high-risk people back to guide them to a doctor.</p>
        {shown.length === 0 ? (
          <p className={ui.empty}>No results for this filter.</p>
        ) : (
          <>
          <ul className={styles.people}>
            {shown.map(r => (
              <li key={rowKey(r)} className={`${styles.person} ${openKey === rowKey(r) ? styles.personOpen : ''}`}>
                <button
                  type="button"
                  className={styles.rowToggle}
                  aria-expanded={openKey === rowKey(r)}
                  onClick={() => setOpenKey(openKey === rowKey(r) ? null : rowKey(r))}
                >
                  <span className={styles.personTop}>
                    <strong>{r.name || '—'}</strong>
                    <span className={styles.personTime}>{fmtDate(r.at)}</span>
                  </span>
                  <span className={styles.personMeta}>
                    {r.mobile}
                    {r.district && ` · ${r.district}`} · Score {r.score} · {BAND_LABEL[r.band]}
                  </span>
                  <span className={styles.rowFoot}>
                    {r.userType && <span className={ui.pill}>{r.userType}</span>}
                    <span className={`${styles.chev} ${openKey === rowKey(r) ? styles.chevOpen : ''}`}><IconChevron size={18} /></span>
                  </span>
                </button>
                {openKey === rowKey(r) && <AnswersList answers={r.answers} questions={data.questions} />}
              </li>
            ))}
          </ul>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Mobile</th>
                  <th scope="col">District</th>
                  <th scope="col">Category</th>
                  <th scope="col">Score</th>
                  <th scope="col">Result</th>
                  <th scope="col">Completed</th>
                  <th scope="col"><span aria-hidden="true" /></th>
                </tr>
              </thead>
              <tbody>
                {shown.map(r => {
                  const open = openKey === rowKey(r);
                  return (
                    <Fragment key={rowKey(r)}>
                      <tr className={`${styles.clickRow} ${open ? styles.openRow : ''}`} onClick={() => setOpenKey(open ? null : rowKey(r))}>
                        <td>{r.name || '—'}</td>
                        <td>{r.mobile}</td>
                        <td>{r.district || '—'}</td>
                        <td>{r.userType || '—'}</td>
                        <td>{r.score}</td>
                        <td>{BAND_LABEL[r.band]}</td>
                        <td>{fmtDate(r.at)}</td>
                        <td>
                          {/* The row's onClick toggles; this button gives keyboard and screen-reader access to the same action */}
                          <button type="button" className={`${styles.chev} ${open ? styles.chevOpen : ''}`} aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} answers for ${r.name || r.mobile}`}>
                            <IconChevron size={18} />
                          </button>
                        </td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={8}><AnswersList answers={r.answers} questions={data.questions} /></td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </div>
  );
}

const VIEWS = [
  { id: 'questions', label: 'Questions' },
  { id: 'tests', label: 'Tests' },
  { id: 'settings', label: 'Settings' },
  { id: 'results', label: 'Results' },
] as const;

/** The Screening tab: the questions readers are asked, the tests recommended to them, the settings, and who has taken it. */
export default function ScreeningPanel({ onUnsavedChange, ...props }: Props & { onUnsavedChange: (unsaved: boolean) => void }) {
  const [view, setView] = useState<(typeof VIEWS)[number]['id']>('questions');
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => {
    onUnsavedChange(unsaved);
    return () => onUnsavedChange(false);
  }, [unsaved, onUnsavedChange]);
  const show = (next: typeof view) => {
    if (next === view || (unsaved && !window.confirm('Discard your unsaved changes?'))) return;
    setUnsaved(false);
    setView(next);
  };
  return (
    <>
      <div className={`${ui.segmented} ${questionStyles.views}`} role="group" aria-label="Screening view">
        {VIEWS.map(v => (
          <button
            key={v.id}
            type="button"
            aria-pressed={view === v.id}
            className={`${ui.segment} ${view === v.id ? ui.segmentActive : ''}`}
            onClick={() => show(v.id)}
          >
            {v.label}
          </button>
        ))}
      </div>
      {view === 'results' && <ScreeningResults {...props} />}
      {view === 'questions' && <ScreeningQuestions {...props} />}
      {view === 'tests' && <ScreeningTests {...props} onUnsavedChange={setUnsaved} />}
      {view === 'settings' && <ScreeningSettings {...props} onUnsavedChange={setUnsaved} />}
    </>
  );
}
