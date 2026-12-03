'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { LANGUAGES, type Lang } from '@/lib/languages';
import type { Partner } from '@/lib/partnerApi/partners';
import { IconClose } from './icons';
import ui from '../ui.module.css';
import dialog from './ContentEditor.module.css';
import styles from './PartnersPanel.module.css';

interface Props {
  partner?: Partner;
  onClose: () => void;
  onSaved: (partnerId: string, created: boolean, name: string) => void;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export default function PartnerEditor({ partner, onClose, onSaved }: Props) {
  const uid = useId();
  const initial = useRef({
    name: partner?.name ?? '',
    contactName: partner?.contactName ?? '',
    contactEmail: partner?.contactEmail ?? '',
    status: partner?.status ?? 'active',
    allowedLangs: partner?.allowedLangs ?? (LANGUAGES.map(l => l.code) as Lang[]),
    ratePerMin: String(partner?.ratePerMin ?? 60),
    ratePerDay: String(partner?.ratePerDay ?? 10000),
    ipAllowlist: (partner?.ipAllowlist ?? []).join('\n'),
    notes: partner?.notes ?? '',
  }).current;

  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dirty = !same(form, initial);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm(f => ({ ...f, [key]: value }));
  const toggleLang = (code: Lang) =>
    set('allowedLangs', form.allowedLangs.includes(code) ? form.allowedLangs.filter(l => l !== code) : [...form.allowedLangs, code]);

  const requestClose = () => {
    if (dirty && !window.confirm('Discard your changes?')) return;
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && requestClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetch(partner ? `/api/admin/partners/${encodeURIComponent(partner.id)}` : '/api/admin/partners', {
        method: partner ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          ratePerMin: Number(form.ratePerMin),
          ratePerDay: Number(form.ratePerDay),
          ipAllowlist: form.ipAllowlist,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not save.');
      onSaved(partner?.id ?? body.partner.id, !partner, form.name.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
      setSaving(false);
    }
  };

  return (
    <div className={dialog.overlay} role="presentation">
      <form className={dialog.editor} onSubmit={save} role="dialog" aria-modal="true" aria-labelledby={`${uid}-title`}>
        <header className={dialog.editorHeader}>
          <h2 id={`${uid}-title`} className={dialog.editorTitle}>{partner ? `Edit ${partner.name}` : 'Add partner'}</h2>
          <button type="button" className={`${ui.btn} ${ui.btnGhost} ${ui.btnIcon}`} onClick={requestClose} aria-label="Close">
            <IconClose size={20} />
          </button>
        </header>

        <div className={dialog.editorBody}>
          <div className={dialog.field}>
            <label htmlFor={`${uid}-name`}>Organisation name</label>
            <input id={`${uid}-name`} value={form.name} onChange={e => set('name', e.target.value)} maxLength={120} required placeholder="e.g. City Cancer Hospital" />
            {!partner && <p className={dialog.hint}>The partner id is made from this name and can&apos;t be changed later.</p>}
          </div>

          <div className={styles.twoCol}>
            <div className={dialog.field}>
              <label htmlFor={`${uid}-cname`}>Contact person</label>
              <input id={`${uid}-cname`} value={form.contactName} onChange={e => set('contactName', e.target.value)} maxLength={120} />
            </div>
            <div className={dialog.field}>
              <label htmlFor={`${uid}-cemail`}>Contact email</label>
              <input id={`${uid}-cemail`} type="email" value={form.contactEmail} onChange={e => set('contactEmail', e.target.value)} maxLength={200} />
            </div>
          </div>

          <fieldset className={styles.fieldset}>
            <legend>Languages they can fetch</legend>
            <div className={styles.langChecks}>
              {LANGUAGES.map(l => (
                <label key={l.code} className={dialog.check}>
                  <input type="checkbox" checked={form.allowedLangs.includes(l.code)} onChange={() => toggleLang(l.code)} />
                  <span>{l.english} ({l.label})</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className={styles.twoCol}>
            <div className={dialog.field}>
              <label htmlFor={`${uid}-rpm`}>Max calls per minute</label>
              <input id={`${uid}-rpm`} type="number" min={1} max={10000} value={form.ratePerMin} onChange={e => set('ratePerMin', e.target.value)} required />
            </div>
            <div className={dialog.field}>
              <label htmlFor={`${uid}-rpd`}>Max calls per day</label>
              <input id={`${uid}-rpd`} type="number" min={1} max={10000000} value={form.ratePerDay} onChange={e => set('ratePerDay', e.target.value)} required />
            </div>
          </div>
          <p className={dialog.hint}>A hospital syncing the whole guide once a day needs about 20 calls. The defaults (60/min, 10,000/day) leave plenty of room.</p>

          <div className={dialog.field}>
            <label htmlFor={`${uid}-ips`}>Allowed IP addresses (optional)</label>
            <textarea
              id={`${uid}-ips`}
              rows={3}
              value={form.ipAllowlist}
              onChange={e => set('ipAllowlist', e.target.value)}
              placeholder={'203.0.113.10\n198.51.100.0/24'}
              className={styles.mono}
            />
            <p className={dialog.hint}>One IP or CIDR range per line. Leave empty to allow calls from anywhere. Ask the hospital&apos;s IT team for their server&apos;s outgoing IP.</p>
          </div>

          <div className={dialog.field}>
            <label htmlFor={`${uid}-notes`}>Notes</label>
            <textarea id={`${uid}-notes`} rows={2} value={form.notes} onChange={e => set('notes', e.target.value)} maxLength={1000} placeholder="Agreement reference, purpose, renewal date…" />
          </div>

          {partner && (
            <label className={dialog.check}>
              <input type="checkbox" checked={form.status === 'suspended'} onChange={e => set('status', e.target.checked ? 'suspended' : 'active')} />
              <span><strong>Suspend access.</strong> All of this partner&apos;s tokens stop working within a minute, without being revoked.</span>
            </label>
          )}
        </div>

        <footer className={dialog.editorFooter}>
          {error && <p className={`${ui.notice} ${ui.noticeError} ${dialog.footNotice}`} role="alert">{error}</p>}
          <div className={dialog.footerActions}>
            <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={requestClose}>Cancel</button>
            <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`} disabled={saving || !dirty || form.allowedLangs.length === 0}>
              {saving ? 'Saving…' : partner ? 'Save changes' : 'Add partner'}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}
