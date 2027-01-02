'use client';

import { useState } from 'react';
import type { DevicePerson } from '@/lib/campDevice';
import { LANGUAGES, type Lang } from '@/lib/languages';
import { sameMobile, scoreOf, SEX_NAMES, SEXES, type PersonFields, type ScreeningSet, type Sex } from '@/lib/personFields';
import styles from './StaffPanel.module.css';

/** Shown in the language chosen for the questions. Approved wording: ask before changing any of it. */
export const CONSENT: Record<Lang, string> = {
  gu:
    'હું સંમત છું કે મારી વિગતો અને જવાબો આ આરોગ્ય કેમ્પ માટે નોંધવામાં આવે, ફોલો-અપ બાબતે મારો સંપર્ક કરવા માટે વપરાય, ' +
    'અને આ વેબસાઇટ પર મારું એકાઉન્ટ બનાવવા માટે વપરાય, જે મારા મોબાઇલ નંબરથી ખૂલે છે.',
  hi:
    'मैं सहमत हूँ कि मेरी जानकारी और उत्तर इस स्वास्थ्य शिविर के लिए दर्ज किए जाएँ, फ़ॉलो-अप के बारे में मुझसे संपर्क करने के लिए उपयोग किए जाएँ, ' +
    'और इस वेबसाइट पर मेरा खाता बनाने के लिए उपयोग किए जाएँ, जो मेरे मोबाइल नंबर से खुलता है।',
  en:
    'I agree that my details and answers are recorded for this health camp, used to contact me about follow-up, ' +
    'and used to create my account on this website, which is opened with my mobile number.',
};

interface Props {
  /** With `answers`, they are part of what is saved; without, the stored ones stay unless one is changed */
  initial: PersonFields;
  isNew: boolean;
  set: ScreeningSet;
  lang: Lang;
  /** Answers fetched to be looked at: saved only if one of them is changed */
  loaded?: Record<number, boolean>;
  /** Why the questions are not shown */
  answersNote: string;
  /** The score as stored, shown when the answers are not here */
  score?: number;
  /** For the shared-mobile warning */
  others: DevicePerson[];
  onLang: (lang: Lang) => void;
  /** Every change, to be kept as a draft */
  onChange: (fields: PersonFields, consent: boolean) => void;
  /** Why it was not saved, or null once it is on the device */
  onSave: (fields: PersonFields, consent: boolean, addNext: boolean) => Promise<string | null>;
  onCancel: () => void;
}

/**
 * A ref for the form: run as each one appears. The next person's form replaces the last one, and the
 * page would otherwise stay at the bottom, where "Save and add next" was pressed.
 */
export const showFromStart = (form: HTMLFormElement | null) => form?.scrollIntoView({ block: 'start' });

export default function PersonForm(props: Props) {
  const { initial, isNew, set, lang, loaded, answersNote, others } = props;
  const [fields, setFields] = useState(initial);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const answers = fields.answers ?? loaded;
  const score = answers ? scoreOf(set, answers) : props.score ?? null;
  const shared = sameMobile(others.map(o => ({ id: o.id, name: o.person.name, mobile: o.person.mobile })), fields.mobile, fields.id);

  const change = (next: Partial<PersonFields>, agreed = consent) => {
    const all = { ...fields, ...next };
    setFields(all);
    setConsent(agreed);
    props.onChange(all, agreed);
  };

  const save = async (addNext: boolean) => {
    setBusy(true);
    setError('');
    // Nothing is cleared when it fails, so what was typed is still there to try again
    const failed = await props.onSave(fields, consent, addNext);
    if (failed) {
      setError(failed);
      setBusy(false);
    }
  };

  return (
    <form
      ref={showFromStart}
      className={styles.card}
      onSubmit={e => {
        e.preventDefault();
        void save(false);
      }}
    >
      <h2 className={styles.heading}>{isNew ? 'Add person' : 'Edit person'}</h2>
      <div className={styles.fields}>
        <label className={styles.field}>
          Screening date
          <input type="date" required className={styles.input} value={fields.screeningDate} onChange={e => change({ screeningDate: e.target.value })} />
        </label>
        <label className={styles.field}>
          Name
          <input required maxLength={100} className={styles.input} autoComplete="off" value={fields.name} onChange={e => change({ name: e.target.value })} />
        </label>
        <label className={styles.field}>
          Age
          <input type="number" inputMode="numeric" min={1} max={120} required className={styles.input} value={fields.age || ''} onChange={e => change({ age: Number(e.target.value) })} />
        </label>
        <label className={styles.field}>
          Sex
          <select required className={styles.input} value={fields.sex} onChange={e => change({ sex: e.target.value as Sex })}>
            <option value="" disabled>Choose</option>
            {SEXES.map(sex => <option key={sex} value={sex}>{SEX_NAMES[sex]}</option>)}
          </select>
        </label>
        <label className={styles.field}>
          Mobile
          <input type="tel" inputMode="numeric" required className={styles.input} autoComplete="off" value={fields.mobile} onChange={e => change({ mobile: e.target.value })} />
        </label>
      </div>
      {shared && <p className={styles.off} role="status">This mobile number is already used by {shared}.</p>}

      <div className={styles.row} role="group" aria-label="Language of the questions">
        {LANGUAGES.map(l => (
          <button key={l.code} type="button" className={styles.choice} aria-pressed={lang === l.code} onClick={() => props.onLang(l.code)}>
            {l.label}
          </button>
        ))}
      </div>

      {answers ? (
        <ol className={styles.questions}>
          {set.questions.map(q => (
            <li key={q.id} className={styles.question}>
              <span lang={lang}>{q.text[lang]}</span>
              <span className={styles.row} role="group" aria-label={q.text[lang]}>
                {[false, true].map(yes => (
                  <button
                    key={String(yes)}
                    type="button"
                    className={styles.choice}
                    aria-pressed={answers[q.id] === yes}
                    onClick={() => change({ answers: { ...answers, [q.id]: yes } })}
                  >
                    {yes ? 'Yes' : 'No'}
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.meta}>{answersNote}</p>
      )}
      <p>Score: <strong>{score ?? '—'}</strong></p>

      {isNew && (
        <label className={styles.consent}>
          <input type="checkbox" checked={consent} onChange={e => change({}, e.target.checked)} />
          <span lang={lang}>{CONSENT[lang]}</span>
        </label>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.row}>
        <button type="submit" className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        {isNew && (
          <button type="button" className={styles.btn} disabled={busy} onClick={() => void save(true)}>Save and add next</button>
        )}
        <button type="button" className={styles.btn} onClick={props.onCancel}>Cancel</button>
      </div>
    </form>
  );
}
