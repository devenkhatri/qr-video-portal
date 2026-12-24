'use client';

import { useEffect, useId, useState } from 'react';
import { LANGUAGES, type Lang } from '@/lib/languages';
import { changeWarnings, diffQuestion } from '@/lib/screeningDiff';
import type { AdminScreeningQuestion, QuestionInput } from '@/types/screeningAdmin';
import { QUESTION_HINT, type PendingChange } from './ConfirmChange';
import { IconClose } from './icons';
import ui from '../ui.module.css';
import styles from './ContentEditor.module.css';

interface Props {
  /** Null to add a new question. */
  question: AdminScreeningQuestion | null;
  points: { id: string; label: string }[];
  /** True while the confirm step is on top, so Escape is left to it. */
  confirming: boolean;
  onClose: () => void;
  onReview: (change: PendingChange) => void;
}

const langs = <T,>(value: T) => Object.fromEntries(LANGUAGES.map(l => [l.code, value])) as Record<Lang, T>;

export default function ScreeningQuestionEditor({ question, points, confirming, onClose, onReview }: Props) {
  const uid = useId();
  const [tab, setTab] = useState<Lang>(() => LANGUAGES.find(l => question?.text[l.code])?.code ?? 'gu');
  const [weight, setWeight] = useState(question?.weight ?? '');
  const [text, setText] = useState(question?.text ?? langs(''));
  const [pointId, setPointId] = useState(question?.pointId ?? '');
  const [imagesOnly, setImagesOnly] = useState(question?.imagesOnly ?? false);
  // One link per line while typing
  const [images, setImages] = useState<Record<Lang, string>>(
    () => Object.fromEntries(LANGUAGES.map(l => [l.code, (question?.imageUrls[l.code] ?? []).join('\n')])) as Record<Lang, string>
  );
  const [videoUrls, setVideoUrls] = useState(question?.videoUrls ?? langs(''));
  const [error, setError] = useState('');

  const data = (): QuestionInput => ({
    weight: Number(weight),
    text,
    pointId,
    imagesOnly: Boolean(pointId) && imagesOnly,
    imageUrls: Object.fromEntries(
      LANGUAGES.map(l => [l.code, images[l.code].split('\n').map(u => u.trim()).filter(Boolean)])
    ) as QuestionInput['imageUrls'],
    videoUrls,
  });

  const dirty = diffQuestion(question, data()).length > 0 && (question !== null || Boolean(weight || Object.values(text).some(Boolean)));

  const requestClose = () => {
    if (dirty && !window.confirm('Discard your changes?')) return;
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !confirming && requestClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const review = (e: React.FormEvent) => {
    e.preventDefault();
    const next = data();
    const rows = diffQuestion(question, next);
    if (!LANGUAGES.some(l => next.text[l.code].trim())) return setError('Enter the question in at least one language.');
    if (rows.length === 0) return setError('Nothing has changed.');
    setError('');
    onReview({
      title: question ? `Save question ${question.id}?` : 'Add this question?',
      rows,
      url: '/api/admin/screening/questions',
      hint: QUESTION_HINT,
      warnings: changeWarnings(question, next),
      method: question ? 'PUT' : 'POST',
      body: question ? { id: question.id, data: next, expected: question } : { data: next },
    });
  };

  const filled = (lang: Lang) => Boolean(text[lang] || images[lang] || videoUrls[lang]);

  return (
    <div className={styles.overlay} role="presentation">
      <form className={styles.editor} onSubmit={review} role="dialog" aria-modal="true" aria-labelledby={`${uid}-title`}>
        <header className={styles.editorHeader}>
          <h2 id={`${uid}-title`} className={styles.editorTitle}>{question ? `Edit question ${question.id}` : 'Add question'}</h2>
          <button type="button" className={`${ui.btn} ${ui.btnGhost} ${ui.btnIcon}`} onClick={requestClose} aria-label="Close"><IconClose size={20} /></button>
        </header>

        <div className={styles.editorBody}>
          <div className={styles.field}>
            <label htmlFor={`${uid}-weight`}>Weight (points added for a “Yes”)</label>
            <input id={`${uid}-weight`} type="number" min={1} step={1} required value={weight} onChange={e => setWeight(e.target.value)} />
          </div>

          <div role="tablist" aria-label="Language" className={styles.tabs}>
            {LANGUAGES.map(l => (
              <button
                key={l.code}
                type="button"
                role="tab"
                aria-selected={tab === l.code}
                className={`${styles.tab} ${tab === l.code ? styles.tabActive : ''}`}
                onClick={() => setTab(l.code)}
              >
                {l.label}
                {filled(l.code) && <span className={styles.dot} aria-label="has content" />}
              </button>
            ))}
          </div>

          <div role="tabpanel" className={styles.panel} lang={tab}>
            <div className={styles.field}>
              <label htmlFor={`${uid}-text`}>Question</label>
              <textarea id={`${uid}-text`} rows={4} maxLength={500} value={text[tab]} onChange={e => setText({ ...text, [tab]: e.target.value })} />
              {!text[tab] && <p className={styles.hint}>Left empty, this language shows the first language that has text.</p>}
            </div>
            <div className={styles.field}>
              <label htmlFor={`${uid}-images`}>Images for “Learn more”, one link per line (optional)</label>
              <textarea id={`${uid}-images`} rows={2} value={images[tab]} onChange={e => setImages({ ...images, [tab]: e.target.value })} placeholder="https://…" />
            </div>
            <div className={styles.field}>
              <label htmlFor={`${uid}-video`}>YouTube link for “Learn more” (optional)</label>
              <input id={`${uid}-video`} inputMode="url" value={videoUrls[tab]} onChange={e => setVideoUrls({ ...videoUrls, [tab]: e.target.value })} placeholder="https://youtu.be/…" />
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor={`${uid}-point`}>Guide point shown under “Learn more” (optional)</label>
            <select id={`${uid}-point`} value={pointId} onChange={e => setPointId(e.target.value)}>
              <option value="">None</option>
              {pointId && !points.some(p => p.id === pointId) && <option value={pointId}>{pointId} (no longer exists)</option>}
              {points.map(p => (
                <option key={p.id} value={p.id}>{p.label} ({p.id})</option>
              ))}
            </select>
          </div>
          {pointId && (
            <label className={styles.check}>
              <input type="checkbox" checked={imagesOnly} onChange={e => setImagesOnly(e.target.checked)} />
              <span>Show only that point’s pictures, not its text</span>
            </label>
          )}
        </div>

        <footer className={styles.editorFooter}>
          {error && <p className={`${ui.notice} ${ui.noticeError} ${styles.footNotice}`} role="alert">{error}</p>}
          <div className={styles.footerActions}>
            <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={requestClose}>Cancel</button>
            <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`}>Review change</button>
          </div>
        </footer>
      </form>
    </div>
  );
}
