'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AdminScreeningQuestion } from '@/types/screeningAdmin';
import ConfirmChange, { QUESTION_HINT, type PendingChange } from './ConfirmChange';
import ScreeningQuestionEditor from './ScreeningQuestionEditor';
import { IconEdit, IconEye, IconEyeOff, IconPlus } from './icons';
import ui from '../ui.module.css';
import styles from './ScreeningQuestions.module.css';

interface Props {
  refreshKey: number;
  onFetchingChange: (fetching: boolean) => void;
}

interface Data {
  questions: AdminScreeningQuestion[];
  points: { id: string; label: string }[];
  readOnlyReason?: string;
}

const nameOf = (q: AdminScreeningQuestion) => q.text.en || q.text.gu || q.text.hi || '(no text)';

/** The screening questions in the order they are asked: add, edit, turn off and on. */
export default function ScreeningQuestions({ refreshKey, onFetchingChange }: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  // undefined: editor closed. null: adding a question.
  const [editing, setEditing] = useState<AdminScreeningQuestion | null | undefined>(undefined);
  const [pending, setPending] = useState<PendingChange | null>(null);

  const load = useCallback(async () => {
    onFetchingChange(true);
    setError('');
    try {
      const res = await fetch('/api/admin/screening/questions', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Failed to load questions.');
      setData(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load questions.');
    } finally {
      onFetchingChange(false);
    }
  }, [onFetchingChange]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  if (error) return <div className={`${ui.notice} ${ui.noticeError}`}>{error}</div>;
  if (!data) return <p className={ui.empty}>Loading…</p>;

  const { questions, points, readOnlyReason } = data;
  const readOnly = Boolean(readOnlyReason);

  const toggle = (q: AdminScreeningQuestion) =>
    setPending({
      title: `Turn question ${q.id} ${q.active ? 'off' : 'on'}?`,
      rows: [
        { label: 'Question', before: nameOf(q), after: nameOf(q) },
        { label: 'Asked to readers', before: q.active ? 'Yes' : 'No', after: q.active ? 'No' : 'Yes' },
      ],
      url: '/api/admin/screening/questions',
      hint: QUESTION_HINT,
      method: 'PATCH',
      body: { id: q.id, active: !q.active, expected: q },
    });

  return (
    <section className={`${ui.card} ${styles.wrap}`}>
      <div className={styles.head}>
        <div>
          <h3 className={ui.cardTitle}>Screening questions</h3>
          <p className={ui.cardSub}>In the order readers are asked. Questions and weights are medical decisions; every change is recorded.</p>
        </div>
        <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} onClick={() => setEditing(null)} disabled={readOnly}>
          <IconPlus size={18} /> Add question
        </button>
      </div>
      {readOnlyReason && <p className={`${ui.notice} ${ui.noticeInfo}`}>{readOnlyReason}</p>}

      <ol className={styles.list}>
        {questions.map((q, i) => {
          const locked = readOnly || Boolean(q.locked);
          const button = `${ui.btn} ${ui.btnGhost} ${ui.btnIcon} ${ui.btnSm}`;
          return (
            <li key={`${q.id}-${i}`} className={`${styles.item} ${q.active ? '' : styles.off}`}>
              <div className={styles.text}>
                <p>{nameOf(q)}</p>
                <p className={styles.meta}>
                  <span className={ui.pill}>Id {q.id || '?'}</span>
                  <span className={ui.pill}>{q.weight || '?'} {q.weight === '1' ? 'pt' : 'pts'}</span>
                  {!q.active && <span className={`${ui.pill} ${ui.pillWarn}`}>Off</span>}
                  {q.problem && <span className={`${ui.pill} ${ui.pillWarn}`}>Not shown: {q.problem}</span>}
                </p>
              </div>
              <div className={styles.actions}>
                <button type="button" className={button} onClick={() => toggle(q)} disabled={locked} aria-label={`Turn question ${q.id} ${q.active ? 'off' : 'on'}`}>
                  {q.active ? <IconEye size={18} /> : <IconEyeOff size={18} />}
                </button>
                <button type="button" className={button} onClick={() => setEditing(q)} disabled={locked} aria-label={`Edit question ${q.id}`}><IconEdit size={18} /></button>
              </div>
            </li>
          );
        })}
      </ol>

      {editing !== undefined && (
        <ScreeningQuestionEditor
          question={editing}
          points={points}
          confirming={pending !== null}
          onClose={() => setEditing(undefined)}
          onReview={setPending}
        />
      )}
      {pending && (
        <ConfirmChange
          change={pending}
          onCancel={() => setPending(null)}
          onSaved={() => {
            setPending(null);
            setEditing(undefined);
            load();
          }}
        />
      )}
    </section>
  );
}
