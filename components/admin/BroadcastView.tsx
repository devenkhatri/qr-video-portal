'use client';

import { useCallback, useEffect, useState } from 'react';
import type { BroadcastChoices } from '@/lib/whatsapp/broadcast';
import { broadcastFigures } from '@/lib/whatsapp/figures';
import FigureCards from './FigureCards';
import ui from '../ui.module.css';
import base from './AnalyticsPanel.module.css';
import fields from './UsersPanel.module.css';
import styles from './WhatsAppPanel.module.css';

interface BroadcastViewProps {
  refreshKey: number;
  onFetchingChange: (busy: boolean) => void;
}

interface Counts {
  sent: number;
  failed: number;
  skipped: number;
  remaining: number;
}

function outcome({ sent, failed, skipped, remaining }: Counts): string {
  const parts = [`Sent to ${sent}.`];
  if (failed) parts.push(`${failed} failed and will not be retried.`);
  if (skipped) parts.push(`${skipped} had already been tried today.`);
  if (remaining) parts.push(`Send the same point again to reach the other ${remaining}.`);
  return parts.join(' ');
}

export default function BroadcastView({ refreshKey, onFetchingChange }: BroadcastViewProps) {
  const [data, setData] = useState<{ on: boolean; types: BroadcastChoices[] } | null>(null);
  const [userType, setUserType] = useState('');
  const [pointId, setPointId] = useState('');
  const [loadError, setLoadError] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    onFetchingChange(true);
    setLoadError('');
    try {
      const res = await fetch('/api/admin/whatsapp/broadcast', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not load the readers and plans.');
      setData(body);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load the readers and plans.');
    } finally {
      onFetchingChange(false);
    }
  }, [onFetchingChange]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  if (loadError) {
    return (
      <div className={`${ui.notice} ${ui.noticeError}`} role="alert">
        <span>{loadError}</span>
        <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} onClick={load}>Try again</button>
      </div>
    );
  }
  if (!data) return <div className={`${ui.skeleton} ${base.chartSkeleton}`} aria-busy="true" />;

  const type = data.types.find(t => t.userType === userType) ?? data.types[0];
  const point = type?.points.find(p => p.id === pointId);
  const readers = type?.readers ?? 0;

  const send = async () => {
    if (!type || !point) return;
    if (!window.confirm(`Send "${point.heading}" to ${readers} ${type.userType} readers now?`)) return;
    setSending(true);
    setResult(null);
    try {
      const res = await fetch('/api/admin/whatsapp/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userType: type.userType, pointId: point.id }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) throw new Error('Please sign in again.');
      if (!res.ok) throw new Error(body.error || 'Could not send.');
      setResult({ ok: body.failed === 0 && body.remaining === 0, text: outcome(body) });
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : 'Could not send.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={styles.stack}>
      {!data.on && (
        <div className={`${ui.notice} ${ui.noticeInfo}`}>
          <span><strong>Sending is off.</strong> WhatsApp content is not fully set up on this server.</span>
        </div>
      )}

      <FigureCards figures={broadcastFigures(data.types, type?.userType ?? '')} label="Send now figures" />

      <div className={styles.controls}>
        <label className={styles.field}>
          <span>User type</span>
          <select className={fields.input} value={type?.userType ?? ''} disabled={sending} onChange={e => { setUserType(e.target.value); setPointId(''); setResult(null); }}>
            {data.types.map(t => <option key={t.userType} value={t.userType}>{t.userType} ({t.readers})</option>)}
          </select>
        </label>
        <label className={styles.field}>
          <span>Point</span>
          <select className={fields.input} value={point?.id ?? ''} disabled={sending || !type?.points.length} onChange={e => { setPointId(e.target.value); setResult(null); }}>
            <option value="">{type?.points.length ? 'Choose a point…' : 'No points in this plan'}</option>
            {type?.points.map(p => <option key={p.id} value={p.id}>{p.heading}</option>)}
          </select>
        </label>
      </div>

      <p className={ui.empty}>
        {readers} {readers === 1 ? 'reader' : 'readers'} of this type will receive it. Each gets a point from here at most once a day.
      </p>

      <div className={styles.saveBar}>
        {result && (
          <p className={`${ui.notice} ${result.ok ? ui.noticeSuccess : ui.noticeError}`} role={result.ok ? 'status' : 'alert'}>{result.text}</p>
        )}
        <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} disabled={!data.on || !point || !readers || sending} onClick={send}>
          {sending ? 'Sending…' : 'Send now'}
        </button>
      </div>
    </div>
  );
}
