'use client';

import { useCallback, useEffect, useState } from 'react';
import { USER_TYPES } from '@/lib/registrationStrings';
import { FREQUENCIES, movePoint, togglePoint, type Frequency, type Plan } from '@/lib/whatsapp/planKeys';
import { FREQUENCY_LABEL, planFigures } from '@/lib/whatsapp/figures';
import type { PlanScreen, UserType } from '@/lib/whatsapp/plan';
import FigureCards from './FigureCards';
import ui from '../ui.module.css';
import base from './AnalyticsPanel.module.css';
import fields from './UsersPanel.module.css';
import styles from './WhatsAppPanel.module.css';

type Screen = PlanScreen & { isDemoData: boolean };

interface ContentPlanViewProps {
  refreshKey: number;
  onFetchingChange: (busy: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
}

export default function ContentPlanView({ refreshKey, onFetchingChange, onDirtyChange }: ContentPlanViewProps) {
  const [screen, setScreen] = useState<Screen | null>(null);
  const [userType, setUserType] = useState<UserType>(USER_TYPES[0]);
  // Unsaved changes are kept apart from what was loaded, so a refresh cannot overwrite them
  const [edit, setEdit] = useState<Plan | null>(null);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    onFetchingChange(true);
    setLoadError('');
    try {
      const res = await fetch('/api/admin/whatsapp/plan', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not load the content plan.');
      setScreen(body);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load the content plan.');
    } finally {
      onFetchingChange(false);
    }
  }, [onFetchingChange]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const headings = new Map(screen?.chapters.flatMap(c => c.points.map(p => [p.id, p.heading] as const)));
  const saved = screen?.plans[userType];
  const plan = edit ?? saved;
  // A point hidden since it was ticked is left out
  const ids = plan?.pointIds.filter(id => headings.has(id)) ?? [];
  const dirty = Boolean(edit && saved && (edit.frequency !== saved.frequency || edit.pointIds.join('\n') !== saved.pointIds.join('\n')));

  // Braces matter: whatever an effect returns is treated as its cleanup
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const change = (next: Partial<Plan>) => {
    if (!plan) return;
    setEdit({ frequency: plan.frequency, pointIds: ids, ...next });
    setResult(null);
  };

  const chooseType = (next: UserType) => {
    if (dirty && !window.confirm('Discard your unsaved changes?')) return;
    setUserType(next);
    setEdit(null);
    setResult(null);
  };

  const save = async () => {
    if (!plan) return;
    setSaving(true);
    setResult(null);
    try {
      const res = await fetch('/api/admin/whatsapp/plan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userType, frequency: plan.frequency, pointIds: ids }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) throw new Error('Please sign in again.');
      if (!res.ok) throw new Error(body.error || 'Could not save the plan.');
      setScreen(s => s && { ...s, plans: { ...s.plans, [userType]: body.plan } });
      setEdit(null);
      setResult({ ok: true, text: `Saved the plan for ${userType}.` });
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : 'Could not save the plan.' });
    } finally {
      setSaving(false);
    }
  };

  const error = loadError && (
    <div className={`${ui.notice} ${ui.noticeError}`} role="alert">
      <span>{loadError}</span>
      <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} onClick={load}>Try again</button>
    </div>
  );

  // No form until the real plan has loaded: saving a stand-in would overwrite it
  if (!screen || !plan) {
    return error || <div className={`${ui.skeleton} ${base.chartSkeleton}`} aria-busy="true" />;
  }

  return (
    <div className={styles.stack}>
      {error}
      {screen.isDemoData && (
        <div className={`${ui.notice} ${ui.noticeInfo}`}>
          <span><strong>Demo preview.</strong> Google Sheets isn&apos;t configured here, so the plan cannot be saved.</span>
        </div>
      )}

      {/* What is saved, so the figures do not move while a plan is being edited */}
      <FigureCards figures={planFigures(screen, userType)} label="Content plan figures" />

      <div className={styles.controls}>
        <label className={styles.field}>
          <span>User type</span>
          <select className={fields.input} value={userType} disabled={saving} onChange={e => chooseType(e.target.value as UserType)}>
            {USER_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className={styles.field}>
          <span>Send</span>
          <select className={fields.input} value={plan.frequency} disabled={saving} onChange={e => change({ frequency: e.target.value as Frequency })}>
            {FREQUENCIES.map(f => <option key={f} value={f}>{FREQUENCY_LABEL[f]}</option>)}
          </select>
        </label>
      </div>

      <section className={ui.card} aria-label="Send order">
        <h2 className={ui.cardTitle}>Send order</h2>
        {ids.length === 0 ? (
          <p className={ui.empty}>No points selected for {userType} yet.</p>
        ) : (
          <ol className={styles.order}>
            {ids.map((id, i) => (
              <li key={id}>
                <span>{i + 1}. {headings.get(id)}</span>
                <span className={styles.moves}>
                  <button type="button" className={`${ui.btn} ${ui.btnGhost} ${ui.btnIcon}`} aria-label="Move up" disabled={saving || i === 0} onClick={() => change({ pointIds: movePoint(ids, id, -1) })}>↑</button>
                  <button type="button" className={`${ui.btn} ${ui.btnGhost} ${ui.btnIcon}`} aria-label="Move down" disabled={saving || i === ids.length - 1} onClick={() => change({ pointIds: movePoint(ids, id, 1) })}>↓</button>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {screen.chapters.map(chapter => (
        <details key={chapter.id} className={`${ui.card} ${styles.chapter}`}>
          <summary>
            <span>{chapter.title}</span>
            <small>{chapter.points.filter(p => ids.includes(p.id)).length} of {chapter.points.length} selected</small>
          </summary>
          {chapter.points.map(point => (
            <label key={point.id} className={styles.point}>
              <input type="checkbox" checked={ids.includes(point.id)} disabled={saving} onChange={() => change({ pointIds: togglePoint(ids, point.id) })} />
              <span>{point.heading}</span>
            </label>
          ))}
        </details>
      ))}

      <div className={styles.saveBar}>
        {result && (
          <p className={`${ui.notice} ${result.ok ? ui.noticeSuccess : ui.noticeError}`} role={result.ok ? 'status' : 'alert'}>{result.text}</p>
        )}
        <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} disabled={!dirty || saving} onClick={save}>
          {saving ? 'Saving…' : 'Save plan'}
        </button>
      </div>
    </div>
  );
}
