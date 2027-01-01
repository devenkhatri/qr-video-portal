'use client';

import { useState } from 'react';
import {
  asksOutcome, effective, FIELD_NAMES, FOLLOW_FIELDS, hasResult, needsFollowUp, OUTCOME_NAMES, outcomeOf, overrides, RESULT_NAMES,
  scoreDisagrees, TEXT_LIMITS, type FollowField, type FollowUp, type Outcome,
} from '@/lib/followUp';
import type { Sex } from '@/lib/personFields';
import styles from './StaffPanel.module.css';

interface Props {
  name: string;
  sex: Sex | '';
  score: number;
  checkScore: boolean;
  initial: FollowUp;
  /** Why the last change was refused, and what the server holds now */
  refused?: string;
  saved?: FollowUp;
  /** `shown` is what the screen was showing as recorded; why it was not saved, or null once it is on the device */
  onSave: (chosen: FollowUp, shown: FollowUp) => Promise<string | null>;
  onClose: () => void;
}

const valueName = (field: FollowField, value: string) => {
  if (field === 'followUp') return value === 'yes' ? 'Needed' : value === 'no' ? 'Not needed' : 'Not set';
  if (field === 'outcome') return value ? OUTCOME_NAMES[value as Outcome] : 'Not set';
  if (field === 'testsDone' || field === 'site' || field === 'remarks') return value || 'Blank';
  return RESULT_NAMES[value as keyof typeof RESULT_NAMES] ?? value;
};

function Choices({ label, value, options, onPick }: {
  label: string;
  value: string;
  options: [string, string][];
  onPick: (value: string) => void;
}) {
  return (
    <div className={styles.question}>
      <span>{label}</span>
      <span className={styles.row} role="group" aria-label={label}>
        {options.map(([key, text]) => (
          <button key={key} type="button" className={styles.choice} aria-pressed={value === key} onClick={() => onPick(key)}>
            {text}
          </button>
        ))}
      </span>
    </div>
  );
}

export default function FollowUpForm(props: Props) {
  const { name, sex, score, initial, saved } = props;
  const [chosen, setChosen] = useState(initial);
  const [shown, setShown] = useState(initial);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const current = effective(chosen);
  const needed = needsFollowUp(current, score);
  // Also while a result is recorded, or it could not be set back to Pending
  const showExams = needed || hasResult(chosen);
  const showVia = sex === 'female' || Boolean(chosen.via || initial.via);
  const change = (field: FollowField, value: string) => setChosen(c => ({ ...c, [field]: value }));

  const save = async (next: FollowUp) => {
    setBusy(true);
    setError('');
    const ask = asksOutcome(next, shown, score);
    // Nothing is cleared when it fails, so what was chosen is still there to try again
    const failed = await props.onSave(next, shown);
    setBusy(false);
    if (failed) return setError(failed);
    if (!ask) return props.onClose();
    const kept = overrides(next, score);
    setChosen(kept);
    setShown(kept);
    setAsking(true);
  };

  // A refusal arriving meanwhile goes back to the whole form, which shows it and what the server holds
  if (asking && !props.refused) {
    return (
      <div className={styles.card}>
        <h2 className={styles.heading}>Saved. Final outcome for {name}?</h2>
        <div className={styles.row}>
          {(['normal', 'pre_cancer', 'cancer'] as const).map(outcome => (
            <button key={outcome} type="button" className={styles.btn} disabled={busy} onClick={() => void save({ ...chosen, outcome })}>
              {OUTCOME_NAMES[outcome]}
            </button>
          ))}
          <button type="button" className={styles.primary} disabled={busy} onClick={props.onClose}>Leave pending</button>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
    );
  }

  const result = (field: 'via' | 'breast' | 'oral' | 'tests' | 'opinion') => (
    <Choices label={FIELD_NAMES[field]} value={chosen[field]} options={Object.entries(RESULT_NAMES)} onPick={v => change(field, v)} />
  );
  const text = (field: keyof typeof TEXT_LIMITS) => (
    <label className={styles.field}>
      {FIELD_NAMES[field]}
      <input className={styles.input} autoComplete="off" maxLength={TEXT_LIMITS[field]} value={chosen[field]} onChange={e => change(field, e.target.value)} />
    </label>
  );

  return (
    <form
      className={styles.card}
      onSubmit={e => {
        e.preventDefault();
        void save(chosen);
      }}
    >
      <h2 className={styles.heading}>Follow-up: {name}</h2>
      <p>
        Score: <strong>{score}</strong>
        {props.checkScore && <span className={styles.off}> Check score</span>}
      </p>
      {props.refused && (
        <div>
          <p className={styles.error} role="alert">{props.refused}</p>
          {saved && FOLLOW_FIELDS.filter(f => saved[f] !== initial[f]).map(f => (
            <p key={f} className={styles.meta}>Saved on the server: {FIELD_NAMES[f]} — {valueName(f, saved[f])}</p>
          ))}
        </div>
      )}

      <div className={styles.questions}>
        <Choices label="Follow-up" value={needed ? 'yes' : 'no'} options={[['yes', 'Needed'], ['no', 'Not needed']]} onPick={v => change('followUp', v)} />
        {scoreDisagrees(current, score) && (
          <p className={styles.off}>The score suggests {score >= 1 ? 'follow-up' : 'no follow-up'}.</p>
        )}
        {showExams && (
          <>
            {showVia && result('via')}
            {result('breast')}
            {result('oral')}
            {result('tests')}
          </>
        )}
        {/* Also whenever it holds text, which must not be out of sight while it is still saved */}
        {(showExams || chosen.testsDone || initial.testsDone) && text('testsDone')}
        {showExams && result('opinion')}
        <Choices label="Final outcome" value={outcomeOf(current, score)} options={Object.entries(OUTCOME_NAMES)} onPick={v => change('outcome', v)} />
        {text('site')}
        {text('remarks')}
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.row}>
        <button type="submit" className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className={styles.btn} onClick={props.onClose}>Cancel</button>
      </div>
    </form>
  );
}
