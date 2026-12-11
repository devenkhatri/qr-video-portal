'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { SETTING_DEFS, type SettingDef, type Settings } from '@/lib/settingKeys';
import { saveChangedSettings } from '@/lib/settingsClient';
import { extractYouTubeId, getYouTubeThumbnail } from '@/lib/youtube';
import ui from '../ui.module.css';
import styles from './SettingsPanel.module.css';

const GROUPS = Array.from(new Set(SETTING_DEFS.map(d => d.group)));

interface PanelProps {
  refreshKey: number;
  onFetchingChange: (fetching: boolean) => void;
}

export default function SettingsPanel({ refreshKey, onFetchingChange }: PanelProps) {
  const router = useRouter();
  const [values, setValues] = useState<Settings | null>(null);
  const [saved, setSaved] = useState<Settings | null>(null);
  const [demo, setDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    onFetchingChange(true);
    try {
      const res = await fetch('/api/admin/settings', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not load settings.');
      setValues(body.settings);
      setSaved(body.settings);
      setDemo(Boolean(body.isDemoData));
      setLoadError('');
      setResult(null);
    } catch (err) {
      // No form on failure: saving stand-in values would overwrite the real ones
      setValues(null);
      setLoadError(err instanceof Error ? err.message : 'Could not load settings.');
    } finally {
      setLoading(false);
      onFetchingChange(false);
    }
  }, [onFetchingChange]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const change = (def: SettingDef, value: string) => {
    setValues(v => (v ? { ...v, [def.key]: value } : v));
    setResult(null);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!values || !saved) return;
    setSaving(true);
    setResult(null);
    try {
      const settings = await saveChangedSettings(saved, values, router.refresh);
      if (settings) {
        setValues(settings);
        setSaved(settings);
      }
      setResult({ ok: true, text: settings ? 'Saved. The site updates within a minute.' : 'Nothing has changed.' });
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : 'Could not save settings.' });
    } finally {
      setSaving(false);
    }
  };

  const field = (def: SettingDef, value: string) => {
    const id = `setting-${def.key}`;
    const videoId = def.kind === 'youtube' ? extractYouTubeId(value) : null;
    const common = {
      id,
      value,
      maxLength: def.max,
      className: styles.input,
      'aria-describedby': value.trim() ? undefined : `${id}-hint`,
    };
    return (
      <div key={def.key} className={styles.field}>
        <label htmlFor={id}>{def.label}</label>
        {def.kind === 'list' ? (
          <textarea {...common} rows={4} onChange={e => change(def, e.target.value)} />
        ) : (
          <input {...common} type={def.kind === 'phone' ? 'tel' : 'text'} onChange={e => change(def, e.target.value)} />
        )}
        {!value.trim() && (
          <p id={`${id}-hint`} className={styles.hint}>
            {def.blank === 'off' ? 'Hidden on the site.' : 'The default will be used.'}
          </p>
        )}
        {videoId && (
          // eslint-disable-next-line @next/next/no-img-element -- a YouTube thumbnail, already sized
          <img className={styles.thumb} src={getYouTubeThumbnail(videoId)} alt={`Preview: ${def.label}`} />
        )}
      </div>
    );
  };

  return (
    <div className={ui.fadeUp}>
      <div className={styles.pageHead}>
        <h1 className={styles.pageTitle}>Settings</h1>
        <p className={styles.pageSub}>Values used across the whole site. Page text in each language is not here.</p>
      </div>

      {demo && <p className={`${ui.notice} ${ui.noticeInfo} ${styles.gap}`}>Google Sheets is not connected: these are the defaults and cannot be saved.</p>}
      {loadError && <p className={`${ui.notice} ${ui.noticeError}`} role="alert">{loadError}</p>}
      {loading && <div className={`${ui.skeleton} ${styles.skeleton}`} aria-label="Loading settings" />}

      {values && (
        <form onSubmit={save} className={styles.form}>
          {GROUPS.map(group => (
            <fieldset key={group} className={`${ui.card} ${styles.group}`}>
              <legend className={styles.legend}>{group}</legend>
              {SETTING_DEFS.filter(d => d.group === group).map(d => field(d, values[d.key]))}
            </fieldset>
          ))}

          <div className={styles.saveBar}>
            {result && (
              <p className={`${ui.notice} ${result.ok ? ui.noticeSuccess : ui.noticeError}`} role={result.ok ? 'status' : 'alert'}>
                {result.text}
              </p>
            )}
            <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`} disabled={saving || demo}>
              {saving ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
