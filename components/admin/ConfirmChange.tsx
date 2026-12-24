'use client';

import { useEffect, useId, useState } from 'react';
import type { ChangeRow } from '@/lib/screeningDiff';
import ui from '../ui.module.css';
import dialog from './ContentEditor.module.css';
import styles from './ScreeningQuestions.module.css';

export interface PendingChange {
  title: string;
  rows: ChangeRow[];
  warnings?: string[];
  /** What saving affects. */
  hint: string;
  url: string;
  method: 'POST' | 'PUT' | 'PATCH';
  body: Record<string, unknown>;
}

export const QUESTION_HINT = 'This applies to new screenings. Results already saved keep their score.';

interface Props {
  change: PendingChange;
  onCancel: () => void;
  onSaved: () => void;
}

/** Shows old and new values, and saves only when the admin confirms. */
export default function ConfirmChange({ change, onCancel, onSaved }: Props) {
  const uid = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !saving && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const confirm = async () => {
    setError('');
    setSaving(true);
    try {
      const res = await fetch(change.url, {
        method: change.method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(change.body),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not save. Please try again.');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
      setSaving(false);
    }
  };

  return (
    <div className={dialog.overlay} role="presentation">
      <div className={dialog.editor} role="dialog" aria-modal="true" aria-labelledby={`${uid}-title`}>
        <header className={dialog.editorHeader}>
          <h2 id={`${uid}-title`} className={dialog.editorTitle}>{change.title}</h2>
        </header>
        <div className={dialog.editorBody}>
          {change.warnings?.map(w => (
            <p key={w} className={`${ui.notice} ${ui.noticeError}`}>{w}</p>
          ))}
          <dl className={styles.changes}>
            {change.rows.map(row => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd className={styles.before}>{row.before || 'empty'}</dd>
                <dd>{row.after || 'empty'}</dd>
              </div>
            ))}
          </dl>
          <p className={dialog.hint}>{change.hint}</p>
        </div>
        <footer className={dialog.editorFooter}>
          {error && <p className={`${ui.notice} ${ui.noticeError} ${dialog.footNotice}`} role="alert">{error}</p>}
          <div className={dialog.footerActions}>
            <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={onCancel} disabled={saving}>Back</button>
            <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} onClick={confirm} disabled={saving}>
              {saving ? 'Saving…' : 'Confirm and save'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
