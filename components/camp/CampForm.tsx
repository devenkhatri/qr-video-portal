'use client';

import { useState } from 'react';
import { CAMP_TYPES, type CampFields, type CampType } from '@/lib/campFields';
import { CAMP_TYPE_NAMES } from './CampList';
import styles from './StaffPanel.module.css';

interface Props {
  initial: CampFields;
  title: string;
  districts: string[];
  /** Why it was not saved, or null once it is on the device */
  onSave: (fields: CampFields) => Promise<string | null>;
  onCancel: () => void;
}

type TextKey = Exclude<keyof CampFields, 'id' | 'campType'>;

const TEXT: [TextKey, string, { required?: boolean; maxLength?: number; type?: string; list?: string }][] = [
  ['date', 'Date', { required: true, type: 'date' }],
  ['country', 'Country', { required: true, maxLength: 60 }],
  ['state', 'State', { required: true, maxLength: 60 }],
  ['district', 'District', { required: true, maxLength: 60, list: 'camp-districts' }],
  ['taluka', 'Taluka', { required: true, maxLength: 60 }],
  ['phc', 'PHC', { required: true, maxLength: 60 }],
  ['village', 'Village (optional)', { maxLength: 60 }],
  ['organiser', 'Organiser (optional)', { maxLength: 100 }],
  ['supporter', 'Supporter (optional)', { maxLength: 100 }],
];

export default function CampForm({ initial, title, districts, onSave, onCancel }: Props) {
  const [fields, setFields] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    // Nothing is cleared when it fails, so what was typed is still there to try again
    const failed = await onSave(fields);
    if (failed) {
      setError(failed);
      setBusy(false);
    }
  };

  return (
    <form className={styles.card} onSubmit={submit}>
      <h2 className={styles.heading}>{title}</h2>
      <div className={styles.fields}>
        {TEXT.map(([key, label, props]) => (
          <label key={key} className={styles.field}>
            {label}
            <input
              {...props}
              className={styles.input}
              value={fields[key]}
              onChange={e => setFields({ ...fields, [key]: e.target.value })}
              autoComplete="off"
            />
          </label>
        ))}
        <label className={styles.field}>
          Camp type
          <select
            className={styles.input}
            value={fields.campType}
            onChange={e => setFields({ ...fields, campType: e.target.value as CampType })}
          >
            {CAMP_TYPES.map(type => <option key={type} value={type}>{CAMP_TYPE_NAMES[type]}</option>)}
          </select>
        </label>
        <datalist id="camp-districts">
          {districts.map(d => <option key={d} value={d} />)}
        </datalist>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.row}>
        <button type="submit" className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className={styles.btn} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
