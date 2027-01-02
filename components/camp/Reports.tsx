'use client';

import { useCallback, useEffect, useState } from 'react';
import { localDate, type Camp } from '@/lib/campFields';
import type { ReportData, ReportScope } from '@/lib/campReportData';
import { normalizeDistrict } from '@/lib/district';
import ReportView from './ReportView';
import panel from './StaffPanel.module.css';

const OFFLINE = 'Reports need internet. Check your connection and try again.';

const NO_ANSWER = 'The server did not answer in time. Please try again.';
/** The report's buttons wait for the record of a copy or download, so that wait has an end */
const RECORD_MS = 20_000;

/** The reply, or why there is none. With `ms`, gives up after that long. */
export async function ask<T>(path: string, body?: unknown, ms?: number): Promise<{ data: T } | { error: string }> {
  const giveUp = new AbortController();
  const timer = ms ? setTimeout(() => giveUp.abort(), ms) : undefined;
  try {
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: giveUp.signal,
    });
    const data = await res.json().catch(() => null);
    return res.ok && data ? { data: data as T } : { error: data?.error || 'Something went wrong. Please try again.' };
  } catch {
    return { error: giveUp.signal.aborted ? NO_ANSWER : OFFLINE };
  } finally {
    clearTimeout(timer);
  }
}

/** One camp's report when `campId` is given; otherwise a district's, for the dates asked. */
export default function Reports({ userId, district, campId }: { userId: string; district: string; campId?: string }) {
  const [report, setReport] = useState<ReportData & { scope: ReportScope }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [districts, setDistricts] = useState<string[]>([]);
  const [form, setForm] = useState({ district, from: '', to: '' });

  const load = useCallback(async (scope: ReportScope) => {
    setBusy(true);
    setError('');
    setReport(undefined);
    const reply = await ask<ReportData>('/api/camp/reports', { as: userId, scope });
    setBusy(false);
    if ('error' in reply) setError(reply.error);
    else setReport({ ...reply.data, scope });
  }, [userId]);

  useEffect(() => {
    if (campId) {
      void load({ campId });
      return;
    }
    // Here rather than as the first value: the server's day may not be the device's
    const today = localDate(new Date());
    setForm(f => ({ ...f, from: f.from || `${today.slice(0, 8)}01`, to: f.to || today }));
    // The districts camps have been held in, to choose from
    void ask<{ camps: Camp[] }>(`/api/camp/camps?as=${encodeURIComponent(userId)}`).then(reply => {
      if ('error' in reply) return;
      const names = new Map(reply.data.camps.map(c => [normalizeDistrict(c.district), c.district]));
      setDistricts([...names.values()].sort((a, b) => a.localeCompare(b)));
    });
  }, [campId, load, userId]);

  // A blank district takes every camp the person may see
  const field = (label: string, name: keyof typeof form, type: string) => (
    <label className={panel.field}>
      {label}
      <input
        className={panel.input} type={type} value={form[name]}
        required={name !== 'district'}
        placeholder={name === 'district' ? 'All' : undefined}
        list={name === 'district' ? 'report-districts' : undefined}
        onChange={e => setForm(f => ({ ...f, [name]: e.target.value }))}
      />
    </label>
  );

  return (
    <>
      {!campId && (
        <form
          className={panel.card}
          data-print="no"
          onSubmit={e => {
            e.preventDefault();
            void load(form);
          }}
        >
          <div className={panel.fields}>
            {field('District', 'district', 'text')}
            {field('Camps from', 'from', 'date')}
            {field('Camps to', 'to', 'date')}
          </div>
          <datalist id="report-districts">
            {districts.map(name => <option key={name} value={name} />)}
          </datalist>
          <div className={panel.row}>
            <button type="submit" className={panel.primary} disabled={busy}>Show report</button>
          </div>
        </form>
      )}
      {busy && <p className={panel.meta}>Loading…</p>}
      {error && <p className={panel.error} role="alert">{error}</p>}
      {report && (
        <ReportView
          key={JSON.stringify(report.scope)}
          {...report}
          onRecord={async kind => {
            const reply = await ask('/api/camp/reports/download', { as: userId, scope: report.scope, kind }, RECORD_MS);
            return 'error' in reply ? reply.error : null;
          }}
        />
      )}
    </>
  );
}
