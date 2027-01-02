'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip, Legend, type ChartOptions } from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { useChartColours } from './useChartColours';
import ui from '../ui.module.css';
import styles from './ApiUsagePanel.module.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

type Range = '24h' | '7d' | '30d' | '90d';
const RANGES: { id: Range; label: string }[] = [
  { id: '24h', label: '24 h' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
  { id: '90d', label: '90 days' },
];

interface Summary {
  totals: {
    calls: number; ok: number; clientErrors: number; serverErrors: number; rateLimited: number; authFailures: number;
    p50: number; p95: number; activePartners: number; bytes: number;
  };
  bucket: 'hour' | 'day';
  series: { t: string; ok: number; clientErrors: number; serverErrors: number }[];
  byPartner: { partnerId: string; calls: number; errors: number; p95: number }[];
  byEndpoint: { endpoint: string; calls: number; errors: number; p95: number }[];
  byStatus: { status: number; errorCode: string | null; calls: number }[];
  byLang: { lang: string; calls: number }[];
}

interface Call {
  ts: string; request_id: string; partner_id: string | null; token_id: string | null; method: string; path: string;
  endpoint: string; lang: string | null; status: number; latency_ms: number; ip: string | null; error_code: string | null;
}

interface Alert {
  kind: 'error-spike' | 'auth-failures' | 'rate-limited' | 'token-expiring';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  partnerId?: string;
}

/** `alerts` is null when the check couldn't run (logs not configured, or the query failed). */
interface UsageResponse { from: string; to: string; summary: Summary; recent: Call[]; alerts: Alert[] | null }

const SEVERITY_LABEL: Record<Alert['severity'], string> = { critical: 'Critical', warning: 'Warning', info: 'Heads-up' };

// ---------- Time buckets (IST, matching the SQL) ----------

const IST = 'Asia/Kolkata';

/** "YYYY-MM-DDTHH:00:00" in IST, the same shape Postgres returns for the bucket timestamps. */
function bucketKey(d: Date, unit: 'hour' | 'day'): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map(x => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}T${unit === 'hour' ? p.hour : '00'}:00:00`;
}

/** Every bucket from `from` to `to`, so hours or days with no calls show as zero instead of vanishing. */
function fillSeries(s: Summary, from: string, to: string) {
  const step = s.bucket === 'hour' ? 3_600_000 : 86_400_000;
  const byKey = new Map(s.series.map(r => [r.t.slice(0, 19), r]));
  const out: { key: string; label: string; ok: number; clientErrors: number; serverErrors: number }[] = [];
  const endKey = bucketKey(new Date(to), s.bucket);
  // IST has no daylight saving, so a fixed step always lands in the next bucket.
  // Keys are zero-padded "YYYY-MM-DDTHH", so string comparison is chronological.
  for (let t = Date.parse(from); ; t += step) {
    const d = new Date(t);
    const key = bucketKey(d, s.bucket);
    if (key > endKey) break;
    const row = byKey.get(key);
    const label =
      s.bucket === 'hour'
        ? new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false }).format(d)
        : new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: 'numeric', month: 'short' }).format(d);
    out.push({ key, label, ok: row?.ok ?? 0, clientErrors: row?.clientErrors ?? 0, serverErrors: row?.serverErrors ?? 0 });
  }
  return out;
}

const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(n / d < 0.1 ? 1 : 0)}%` : '–');
const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${Math.round(n)} ms`);
const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(iso));

function statusClass(s: number) {
  if (s >= 500) return styles.s5;
  if (s >= 400) return styles.s4;
  return styles.s2;
}

export default function ApiUsagePanel({ refreshKey, onFetchingChange }: { refreshKey: number; onFetchingChange: (b: boolean) => void }) {
  const colours = useChartColours();
  const [range, setRange] = useState<Range>('7d');
  const [partner, setPartner] = useState('');
  const [status, setStatus] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [data, setData] = useState<UsageResponse | null>(null);
  const [partnerNames, setPartnerNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Partner names for labels and the filter; loaded once (they come from Sheets)
  useEffect(() => {
    fetch('/api/admin/partners', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(b => b && setPartnerNames(Object.fromEntries((b.partners as { id: string; name: string }[]).map(p => [p.id, p.name]))))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    onFetchingChange(true);
    try {
      const q = new URLSearchParams({ range });
      if (partner) q.set('partner', partner);
      if (status) q.set('status', status);
      if (endpoint) q.set('endpoint', endpoint);
      const res = await fetch(`/api/admin/api-usage?${q}`, { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not load API usage.');
      setData(body);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load API usage.');
    } finally {
      setLoading(false);
      onFetchingChange(false);
    }
  }, [range, partner, status, endpoint, onFetchingChange]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const name = (id: string | null) => (id ? partnerNames[id] ?? id : '—');
  const s = data?.summary;
  const series = useMemo(() => (data && s ? fillSeries(s, data.from, data.to) : []), [data, s]);

  const chartData = {
    labels: series.map(r => r.label),
    datasets: [
      { label: 'OK', data: series.map(r => r.ok), backgroundColor: colours.green, stack: 'a', borderRadius: 3 },
      { label: 'Rejected (4xx)', data: series.map(r => r.clientErrors), backgroundColor: colours.amber, stack: 'a', borderRadius: 3 },
      { label: 'Server errors (5xx)', data: series.map(r => r.serverErrors), backgroundColor: colours.red, stack: 'a', borderRadius: 3 },
    ],
  };
  const chartOptions: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } } },
    scales: {
      x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } },
      y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } },
    },
  };

  const t = s?.totals;

  /** Narrows the dashboard to the calls behind an alert. */
  const investigate = (a: Alert) => {
    setRange('24h');
    setEndpoint('');
    if (a.kind === 'error-spike') { setPartner(''); setStatus('5xx'); }
    if (a.kind === 'auth-failures') { setPartner(''); setStatus('401'); }
    if (a.kind === 'rate-limited') { setPartner(a.partnerId ?? ''); setStatus('429'); }
    document.getElementById('recent-calls')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className={ui.fadeUp}>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>API usage</h1>
          <p className={styles.pageSub}>Every call partners make to the content API, including rejected ones. Times are IST.</p>
        </div>
        <div className={ui.segmented} role="group" aria-label="Time range">
          {RANGES.map(r => (
            <button key={r.id} type="button" className={`${ui.segment} ${range === r.id ? ui.segmentActive : ''}`} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.filters}>
        <label>
          <span>Partner</span>
          <select value={partner} onChange={e => setPartner(e.target.value)}>
            <option value="">All partners</option>
            {Object.entries(partnerNames).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
        </label>
      </div>

      {error && <div className={`${ui.notice} ${ui.noticeError} ${styles.gap}`} role="alert"><span>{error}</span></div>}

      {loading && !data ? (
        <div aria-busy="true" className={styles.kpis}>
          {[0, 1, 2, 3].map(i => <div key={i} className={`${ui.skeleton} ${styles.skelKpi}`} />)}
        </div>
      ) : t && s ? (
        <>
          {data!.alerts === null ? null : data!.alerts.length === 0 ? (
            <p className={styles.allClear} role="status">
              <span aria-hidden="true">✓</span> No issues right now. Checks the last 15 minutes and hour, and tokens expiring within 7 days.
            </p>
          ) : (
            <section className={`${ui.card} ${styles.alertsCard}`} aria-labelledby="alerts-h">
              <h2 id="alerts-h" className={ui.cardTitle}>Needs attention ({data!.alerts.length})</h2>
              <ul className={styles.alerts}>
                {data!.alerts.map(a => (
                  <li key={`${a.kind}-${a.partnerId ?? a.title}`} className={`${styles.alert} ${styles[`alert_${a.severity}`]}`}>
                    <div className={styles.alertText}>
                      <span className={styles.alertSeverity}>{SEVERITY_LABEL[a.severity]}</span>
                      <strong>{a.title}</strong>
                      <span>{a.detail}</span>
                    </div>
                    {a.kind === 'token-expiring' ? (
                      <Link href="/admin?tab=partners" className={`${ui.btn} ${ui.btnSecondary} ${styles.alertAction}`}>Manage tokens</Link>
                    ) : (
                      <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${styles.alertAction}`} onClick={() => investigate(a)}>
                        Show calls
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className={styles.kpis}>
            <div className={`${ui.card} ${styles.kpi}`}>
              <span className={styles.kpiLabel}>Calls</span>
              <span className={styles.kpiValue}>{t.calls.toLocaleString()}</span>
              <span className={styles.kpiSub}>{t.ok.toLocaleString()} successful</span>
            </div>
            <div className={`${ui.card} ${styles.kpi}`}>
              <span className={styles.kpiLabel}>Server errors</span>
              <span className={`${styles.kpiValue} ${t.serverErrors ? styles.bad : ''}`}>{pct(t.serverErrors, t.calls)}</span>
              <span className={styles.kpiSub}>{t.serverErrors} calls failed on our side</span>
            </div>
            <div className={`${ui.card} ${styles.kpi}`}>
              <span className={styles.kpiLabel}>Rejected</span>
              <span className={`${styles.kpiValue} ${t.clientErrors ? styles.warn : ''}`}>{pct(t.clientErrors, t.calls)}</span>
              <span className={styles.kpiSub}>{t.authFailures} auth · {t.rateLimited} rate-limited</span>
            </div>
            <div className={`${ui.card} ${styles.kpi}`}>
              <span className={styles.kpiLabel}>Response time</span>
              <span className={styles.kpiValue}>{ms(t.p95)}</span>
              <span className={styles.kpiSub}>95% faster than this · typical {ms(t.p50)}</span>
            </div>
            <div className={`${ui.card} ${styles.kpi}`}>
              <span className={styles.kpiLabel}>Active partners</span>
              <span className={styles.kpiValue}>{t.activePartners}</span>
              <span className={styles.kpiSub}>with at least one successful call</span>
            </div>
          </div>

          <section className={`${ui.card} ${styles.chartCard}`}>
            <h2 className={ui.cardTitle}>Calls per {s.bucket}</h2>
            {t.calls === 0 ? <p className={styles.empty}>No API calls in this period.</p> : (
              <div className={styles.chart}><Bar key={colours.text} data={chartData} options={chartOptions} /></div>
            )}
          </section>

          {t.calls > 0 && (
            <div className={styles.grid2}>
              {!partner && (
                <section className={`${ui.card} ${styles.tableCard}`}>
                  <h2 className={ui.cardTitle}>By partner</h2>
                  <table className={styles.table}>
                    <thead><tr><th>Partner</th><th>Calls</th><th>Errors</th><th>p95</th></tr></thead>
                    <tbody>
                      {s.byPartner.map(r => (
                        <tr key={r.partnerId}>
                          <td><button type="button" className={styles.linkBtn} onClick={() => setPartner(r.partnerId)}>{name(r.partnerId)}</button></td>
                          <td>{r.calls.toLocaleString()}</td>
                          <td>{pct(r.errors, r.calls)}</td>
                          <td>{ms(r.p95)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
              <section className={`${ui.card} ${styles.tableCard}`}>
                <h2 className={ui.cardTitle}>By endpoint</h2>
                <table className={styles.table}>
                  <thead><tr><th>Endpoint</th><th>Calls</th><th>Errors</th><th>p95</th></tr></thead>
                  <tbody>
                    {s.byEndpoint.map(r => (
                      <tr key={r.endpoint}>
                        <td><code>{r.endpoint}</code></td>
                        <td>{r.calls.toLocaleString()}</td>
                        <td>{pct(r.errors, r.calls)}</td>
                        <td>{ms(r.p95)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
              <section className={`${ui.card} ${styles.tableCard}`}>
                <h2 className={ui.cardTitle}>Responses</h2>
                <table className={styles.table}>
                  <thead><tr><th>Status</th><th>Reason</th><th>Calls</th></tr></thead>
                  <tbody>
                    {s.byStatus.map(r => (
                      <tr key={`${r.status}-${r.errorCode}`}>
                        <td><span className={`${styles.status} ${statusClass(r.status)}`}>{r.status}</span></td>
                        <td>{r.errorCode ?? 'ok'}</td>
                        <td>{r.calls.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
              {s.byLang.length > 0 && (
                <section className={`${ui.card} ${styles.tableCard}`}>
                  <h2 className={ui.cardTitle}>By language</h2>
                  <table className={styles.table}>
                    <thead><tr><th>Language</th><th>Calls</th></tr></thead>
                    <tbody>
                      {s.byLang.map(r => <tr key={r.lang}><td>{r.lang.toUpperCase()}</td><td>{r.calls.toLocaleString()}</td></tr>)}
                    </tbody>
                  </table>
                </section>
              )}
            </div>
          )}

          <section id="recent-calls" className={`${ui.card} ${styles.tableCard} ${styles.anchor}`}>
            <div className={styles.recentHead}>
              <h2 className={ui.cardTitle}>Recent calls</h2>
              <div className={styles.filters}>
                <label>
                  <span>Status</span>
                  <select value={status} onChange={e => setStatus(e.target.value)}>
                    <option value="">Any</option>
                    <option value="2xx">Successful (2xx)</option>
                    <option value="4xx">Rejected (4xx)</option>
                    <option value="5xx">Server errors (5xx)</option>
                    <option value="401">401 unauthorized / expired</option>
                    <option value="403">403 forbidden</option>
                    <option value="429">429 rate-limited</option>
                  </select>
                </label>
                <label>
                  <span>Endpoint</span>
                  <select value={endpoint} onChange={e => setEndpoint(e.target.value)}>
                    <option value="">Any</option>
                    {s.byEndpoint.map(r => <option key={r.endpoint} value={r.endpoint}>{r.endpoint}</option>)}
                  </select>
                </label>
              </div>
            </div>
            {data!.recent.length === 0 ? <p className={styles.empty}>No calls match these filters.</p> : (
              <div className={styles.scroll}>
                <table className={`${styles.table} ${styles.recent}`}>
                  <thead>
                    <tr><th>Time</th><th>Partner</th><th>Request</th><th>Status</th><th>Time taken</th><th>IP</th></tr>
                  </thead>
                  <tbody>
                    {data!.recent.map(c => (
                      <tr key={c.request_id}>
                        <td className={styles.nowrap}>{fmtTime(c.ts)}</td>
                        <td>{name(c.partner_id)}</td>
                        <td className={styles.path} title={`Request id: ${c.request_id}`}><code>{c.method} {c.path}</code></td>
                        <td>
                          <span className={`${styles.status} ${statusClass(c.status)}`}>{c.status}</span>
                          {c.error_code && <span className={styles.code}> {c.error_code}</span>}
                        </td>
                        <td>{ms(c.latency_ms)}</td>
                        <td className={styles.nowrap}>{c.ip ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {data!.recent.length === 100 && <p className={styles.more}>Showing the latest 100. Narrow the filters to see others.</p>}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
