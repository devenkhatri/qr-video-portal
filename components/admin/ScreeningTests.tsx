'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { LANGUAGES, type Lang } from '@/lib/languages';
import { diffTests } from '@/lib/screeningDiff';
import type { AdminTest } from '@/types/screeningAdmin';
import ConfirmChange, { type PendingChange } from './ConfirmChange';
import { IconClose, IconDown, IconEdit, IconPlus, IconUp } from './icons';
import ui from '../ui.module.css';
import dialog from './ContentEditor.module.css';
import styles from './ScreeningQuestions.module.css';

interface Props {
  refreshKey: number;
  onFetchingChange: (fetching: boolean) => void;
  /** So leaving this view can ask before the draft is lost. */
  onUnsavedChange: (unsaved: boolean) => void;
}

interface Data {
  tests: AdminTest[];
  readOnlyReason?: string;
}

const nameOf = (t: AdminTest) => t.text.en || t.text.gu || t.text.hi;

/** One test's wording in each language. */
function TestForm({ test, title, onClose, onDone }: { test: AdminTest | null; title: string; onClose: () => void; onDone: (text: AdminTest['text']) => void }) {
  const uid = useId();
  const [text, setText] = useState(
    () => Object.fromEntries(LANGUAGES.map(l => [l.code, test?.text[l.code] ?? ''])) as Record<Lang, string>
  );
  const [error, setError] = useState('');

  const requestClose = () => {
    const changed = LANGUAGES.some(l => text[l.code] !== (test?.text[l.code] ?? ''));
    if (!changed || window.confirm('Discard your changes?')) onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && requestClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const done = (e: React.FormEvent) => {
    e.preventDefault();
    const next = Object.fromEntries(LANGUAGES.map(l => [l.code, text[l.code].trim()])) as AdminTest['text'];
    if (!LANGUAGES.some(l => next[l.code])) return setError('Enter the test in at least one language.');
    onDone(next);
  };

  return (
    <div className={dialog.overlay} role="presentation">
      <form className={dialog.editor} onSubmit={done} role="dialog" aria-modal="true" aria-labelledby={`${uid}-title`}>
        <header className={dialog.editorHeader}>
          <h2 id={`${uid}-title`} className={dialog.editorTitle}>{title}</h2>
          <button type="button" className={`${ui.btn} ${ui.btnGhost} ${ui.btnIcon}`} onClick={requestClose} aria-label="Close"><IconClose size={20} /></button>
        </header>
        <div className={dialog.editorBody}>
          {LANGUAGES.map(l => (
            <div key={l.code} className={dialog.field}>
              <label htmlFor={`${uid}-${l.code}`}>{l.english}</label>
              <input id={`${uid}-${l.code}`} lang={l.code} maxLength={500} value={text[l.code]} onChange={e => setText({ ...text, [l.code]: e.target.value })} />
            </div>
          ))}
          <p className={dialog.hint}>A language left empty shows the first language that has text.</p>
        </div>
        <footer className={dialog.editorFooter}>
          {error && <p className={`${ui.notice} ${ui.noticeError} ${dialog.footNotice}`} role="alert">{error}</p>}
          <div className={dialog.footerActions}>
            <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={requestClose}>Cancel</button>
            <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`}>Done</button>
          </div>
        </footer>
      </form>
    </div>
  );
}

/** The recommended tests in the order readers see them. Changes stay in a draft until reviewed and saved. */
export default function ScreeningTests({ refreshKey, onFetchingChange, onUnsavedChange }: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [draft, setDraft] = useState<AdminTest[]>([]);
  const [error, setError] = useState('');
  // undefined: form closed. null: adding a test. Otherwise the position being edited.
  const [editing, setEditing] = useState<number | null | undefined>(undefined);
  const [pending, setPending] = useState<PendingChange | null>(null);

  const changes = data ? diffTests(data.tests, draft) : [];
  const unsaved = changes.length > 0;
  const unsavedRef = useRef(unsaved);
  unsavedRef.current = unsaved;

  useEffect(() => {
    onUnsavedChange(unsaved);
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved, onUnsavedChange]);

  const load = useCallback(async () => {
    onFetchingChange(true);
    setError('');
    try {
      const res = await fetch('/api/admin/screening/tests', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Failed to load tests.');
      setData(body);
      setDraft(body.tests);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load tests.');
    } finally {
      onFetchingChange(false);
    }
  }, [onFetchingChange]);

  useEffect(() => {
    if (unsavedRef.current && !window.confirm('Reload and discard your unsaved changes to the tests?')) return;
    load();
  }, [load, refreshKey]);

  if (error) return <div className={`${ui.notice} ${ui.noticeError}`}>{error}</div>;
  if (!data) return <p className={ui.empty}>Loading…</p>;

  const readOnly = Boolean(data.readOnlyReason);

  const move = (from: number, to: number) => {
    const next = [...draft];
    next.splice(to, 0, ...next.splice(from, 1));
    setDraft(next);
  };

  const done = (text: AdminTest['text']) => {
    setDraft(editing === null ? [...draft, { text }] : draft.map((t, i) => (i === editing ? { ...t, text } : t)));
    setEditing(undefined);
  };

  const review = () =>
    setPending({
      title: 'Save the recommended tests?',
      rows: changes,
      warnings: draft.length ? [] : ['The list is empty. Readers will see the built-in tests.'],
      hint: 'Readers see this list with their screening result.',
      url: '/api/admin/screening/tests',
      method: 'PUT',
      body: { tests: draft, expected: data.tests },
    });

  const button = `${ui.btn} ${ui.btnGhost} ${ui.btnIcon} ${ui.btnSm}`;

  return (
    <section className={`${ui.card} ${styles.wrap}`}>
      <div className={styles.head}>
        <div>
          <h3 className={ui.cardTitle}>Recommended tests</h3>
          <p className={ui.cardSub}>In the order readers see them. This is medical advice; every change is recorded.</p>
          <p className={ui.cardSub}>If this list is empty, readers see the built-in tests. The section is not hidden.</p>
        </div>
        <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} onClick={() => setEditing(null)} disabled={readOnly}>
          <IconPlus size={18} /> Add test
        </button>
      </div>
      {data.readOnlyReason && <p className={`${ui.notice} ${ui.noticeInfo}`}>{data.readOnlyReason}</p>}

      <ol className={styles.list}>
        {draft.map((t, i) => (
          <li key={i} className={styles.item}>
            <div className={styles.text}>
              <p>{i + 1}. {nameOf(t)}</p>
              {LANGUAGES.some(l => !t.text[l.code]) && (
                <p className={styles.meta}>
                  <span className={`${ui.pill} ${ui.pillWarn}`}>No {LANGUAGES.filter(l => !t.text[l.code]).map(l => l.english).join(' or ')}</span>
                </p>
              )}
            </div>
            <div className={styles.actions}>
              <button type="button" className={button} onClick={() => move(i, i - 1)} disabled={readOnly || i === 0} aria-label={`Move test ${i + 1} up`}><IconUp size={18} /></button>
              <button type="button" className={button} onClick={() => move(i, i + 1)} disabled={readOnly || i === draft.length - 1} aria-label={`Move test ${i + 1} down`}><IconDown size={18} /></button>
              <button type="button" className={button} onClick={() => setEditing(i)} disabled={readOnly} aria-label={`Edit test ${i + 1}`}><IconEdit size={18} /></button>
              <button type="button" className={button} onClick={() => setDraft(draft.filter((_, j) => j !== i))} disabled={readOnly} aria-label={`Remove test ${i + 1}`}><IconClose size={18} /></button>
            </div>
          </li>
        ))}
      </ol>

      {unsaved && (
        <div className={styles.head}>
          <p className={ui.cardSub}>Not saved yet. Readers still see the old list.</p>
          <div className={styles.actions}>
            <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={() => setDraft(data.tests)}>Discard</button>
            <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} onClick={review}>Review &amp; save</button>
          </div>
        </div>
      )}

      {editing !== undefined && (
        <TestForm
          test={editing === null ? null : draft[editing]}
          title={editing === null ? 'Add test' : `Edit test ${editing + 1}`}
          onClose={() => setEditing(undefined)}
          onDone={done}
        />
      )}
      {pending && (
        <ConfirmChange
          change={pending}
          onCancel={() => setPending(null)}
          onSaved={() => {
            setPending(null);
            load();
          }}
        />
      )}
    </section>
  );
}
