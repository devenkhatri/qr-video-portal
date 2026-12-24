'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { LANGUAGES } from '@/lib/languages';
import { DEFAULT_SCREENING_CONFIG, DEFAULT_INTRO_POINTS, INTRO_VIDEO_KEYS } from '@/lib/screening';
import { USER_TYPES } from '@/lib/registrationStrings';
import { diffSettings } from '@/lib/screeningDiff';
import type { AdminSettings, SettingsPoint } from '@/types/screeningAdmin';
import ConfirmChange, { type PendingChange } from './ConfirmChange';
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
  settings: AdminSettings;
  points: SettingsPoint[];
  readOnlyReason?: string;
}

const PICKER_LABEL = { male: 'Intro point for men', female: 'Intro point for women' } as const;

/** A role typed into the Sheet that is not a user type cannot be ticked, so saving drops it. */
const draftOf = (s: AdminSettings): AdminSettings => ({ ...s, roles: USER_TYPES.filter(t => s.roles.includes(t)) });

/** The "who should get tested" line, the intro points and the roles. Changes stay in a draft until reviewed. */
export default function ScreeningSettings({ refreshKey, onFetchingChange, onUnsavedChange }: Props) {
  const uid = useId();
  const [data, setData] = useState<Data | null>(null);
  const [draft, setDraft] = useState<AdminSettings | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<PendingChange | null>(null);

  // Against the draft as loaded, so a role the form cannot show does not count as an unsaved edit
  const unsaved = Boolean(data && draft) && diffSettings(draftOf(data!.settings), draft!, data!.points).length > 0;
  // Against the Sheet, so the review also shows that role being removed
  const changes = data && draft ? diffSettings(data.settings, draft, data.points) : [];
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
      const res = await fetch('/api/admin/screening/settings', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Failed to load settings.');
      setData(body);
      setDraft(draftOf(body.settings));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load settings.');
    } finally {
      onFetchingChange(false);
    }
  }, [onFetchingChange]);

  useEffect(() => {
    if (unsavedRef.current && !window.confirm('Reload and discard your unsaved changes to the settings?')) return;
    load();
  }, [load, refreshKey]);

  if (error) return <div className={`${ui.notice} ${ui.noticeError}`}>{error}</div>;
  if (!data || !draft) return <p className={ui.empty}>Loading…</p>;

  const readOnly = Boolean(data.readOnlyReason);
  const dropped = data.settings.roles.filter(r => !(USER_TYPES as readonly string[]).includes(r));
  const pointLabel = (p: SettingsPoint) => (p.hasVideo ? p.label : `${p.label} (no Gujarati video)`);
  const rolesChanged = changes.some(c => c.label === 'Asked to take the screening');

  const review = () =>
    setPending({
      title: 'Save the screening settings?',
      rows: changes,
      warnings: rolesChanged
        ? ['Changing the roles changes who is asked to take the screening, and the "eligible" figures under Results.']
        : [],
      hint: `${rolesChanged ? 'A role change can take about 10 minutes to reach readers. ' : ''}Results already saved keep their score.`,
      url: '/api/admin/screening/settings',
      method: 'PUT',
      body: { settings: draft, expected: data.settings },
    });

  return (
    <section className={`${ui.card} ${styles.wrap}`}>
      <div>
        <h3 className={ui.cardTitle}>Screening settings</h3>
        <p className={ui.cardSub}>Every change is recorded.</p>
      </div>
      {data.readOnlyReason && <p className={`${ui.notice} ${ui.noticeInfo}`}>{data.readOnlyReason}</p>}

      <fieldset className={styles.fields} disabled={readOnly}>
        {LANGUAGES.map(l => (
          <div key={l.code} className={dialog.field}>
            <label htmlFor={`${uid}-${l.code}`}>&quot;Who should get tested&quot; line ({l.english})</label>
            <textarea
              id={`${uid}-${l.code}`}
              lang={l.code}
              rows={2}
              maxLength={500}
              value={draft.who[l.code] ?? ''}
              onChange={e => setDraft({ ...draft, who: { ...draft.who, [l.code]: e.target.value } })}
            />
            {!draft.who[l.code]?.trim() && (
              <p className={dialog.hint} lang={l.code}>Empty, so readers see: {DEFAULT_SCREENING_CONFIG.tests[l.code].who}</p>
            )}
          </div>
        ))}

        {INTRO_VIDEO_KEYS.map(key => {
          const id = draft.introPoints[key];
          // A blank value opens the built-in point, so that one has to exist too
          const missing = !data.points.some(p => p.id === (id || DEFAULT_INTRO_POINTS[key]));
          const builtIn = data.points.find(p => p.id === DEFAULT_INTRO_POINTS[key]);
          return (
            <div key={key} className={dialog.field}>
              <label htmlFor={`${uid}-${key}`}>{PICKER_LABEL[key]}</label>
              <select
                id={`${uid}-${key}`}
                value={id}
                onChange={e => setDraft({ ...draft, introPoints: { ...draft.introPoints, [key]: e.target.value } })}
              >
                <option value="">Built-in: {builtIn ? pointLabel(builtIn) : DEFAULT_INTRO_POINTS[key]}</option>
                {missing && id && <option value={id}>{id} (hidden or deleted)</option>}
                {data.points.map(p => <option key={p.id} value={p.id}>{pointLabel(p)}</option>)}
              </select>
              {missing && (
                <p className={`${ui.notice} ${ui.noticeError}`}>This point is hidden or deleted, so readers see no intro video. Choose another.</p>
              )}
            </div>
          );
        })}

        <fieldset className={styles.fields}>
          <legend>Asked to take the screening</legend>
          <div className={styles.checks}>
            {USER_TYPES.map(type => (
              <label key={type}>
                <input
                  type="checkbox"
                  checked={draft.roles.includes(type)}
                  onChange={e =>
                    setDraft({ ...draft, roles: USER_TYPES.filter(t => (t === type ? e.target.checked : draft.roles.includes(t))) })
                  }
                />{' '}
                {type}
              </label>
            ))}
          </div>
          <p className={dialog.hint}>With none ticked, the built-in roles apply: {DEFAULT_SCREENING_CONFIG.roles.join(', ')}.</p>
          {dropped.length > 0 && (
            <p className={dialog.hint}>The Sheet also lists {dropped.join(', ')}, which is not a user type. The next save removes it.</p>
          )}
        </fieldset>
      </fieldset>

      {unsaved && (
        <div className={styles.head}>
          <p className={ui.cardSub}>Not saved yet. Readers still see the old settings.</p>
          <div className={styles.actions}>
            <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={() => setDraft(draftOf(data.settings))}>Discard</button>
            <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} onClick={review}>Review &amp; save</button>
          </div>
        </div>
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
