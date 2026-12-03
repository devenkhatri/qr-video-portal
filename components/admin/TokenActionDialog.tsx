'use client';

import { useEffect, useId, useState } from 'react';
import type { PublicToken } from '@/lib/partnerApi/partners';
import type { RevealedToken } from './TokenRevealDialog';
import { IconClose } from './icons';
import ui from '../ui.module.css';
import dialog from './ContentEditor.module.css';
import styles from './PartnersPanel.module.css';

export type TokenAction =
  | { kind: 'create'; partnerId: string; partnerName: string }
  | { kind: 'rotate'; partnerName: string; token: PublicToken }
  | { kind: 'revoke'; partnerName: string; token: PublicToken };

interface Props {
  action: TokenAction;
  onClose: () => void;
  /** create/rotate: the new plaintext to reveal. revoke: null. */
  onDone: (revealed: RevealedToken | null) => void;
}

const EXPIRY = [
  { value: '', label: 'Never (until revoked)' },
  { value: '90', label: '90 days' },
  { value: '180', label: '6 months' },
  { value: '365', label: '1 year' },
];

export default function TokenActionDialog({ action, onClose, onDone }: Props) {
  const uid = useId();
  const [label, setLabel] = useState('Production');
  const [expiryDays, setExpiryDays] = useState('365');
  const [graceDays, setGraceDays] = useState('7');
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      let res: Response;
      if (action.kind === 'create') {
        const expiresAt = expiryDays ? new Date(Date.now() + Number(expiryDays) * 86_400_000).toISOString() : null;
        res = await fetch(`/api/admin/partners/${encodeURIComponent(action.partnerId)}/tokens`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ label, expiresAt }),
        });
      } else {
        res = await fetch(`/api/admin/tokens/${encodeURIComponent(action.token.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(action.kind === 'rotate' ? { action: 'rotate', graceDays: Number(graceDays) } : { action: 'revoke' }),
        });
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Something went wrong.');

      if (action.kind === 'revoke') return onDone(null);
      onDone({
        token: body.token,
        partnerName: action.partnerName,
        label: body.record.label,
        prefix: body.record.prefix,
        expiresAt: body.record.expiresAt,
        rotatedFrom: action.kind === 'rotate' ? { prefix: action.token.prefix, oldExpiresAt: body.oldExpiresAt } : undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  };

  const title =
    action.kind === 'create' ? `New token for ${action.partnerName}` : action.kind === 'rotate' ? 'Rotate token' : 'Revoke token';
  const revokeReady = action.kind !== 'revoke' || confirmText.trim().toLowerCase() === 'revoke';

  return (
    <div className={dialog.overlay} role="presentation">
      <form className={`${dialog.editor} ${styles.small}`} onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`}>
        <header className={dialog.editorHeader}>
          <h2 id={`${uid}-t`} className={dialog.editorTitle}>{title}</h2>
          <button type="button" className={`${ui.btn} ${ui.btnGhost} ${ui.btnIcon}`} onClick={onClose} disabled={busy} aria-label="Close">
            <IconClose size={20} />
          </button>
        </header>

        <div className={dialog.editorBody}>
          {action.kind === 'create' && (
            <>
              <div className={dialog.field}>
                <label htmlFor={`${uid}-label`}>Label</label>
                <input id={`${uid}-label`} value={label} onChange={e => setLabel(e.target.value)} maxLength={60} placeholder="Production, Staging…" />
                <p className={dialog.hint}>Helps tell tokens apart, e.g. one for their live system and one for testing.</p>
              </div>
              <div className={dialog.field}>
                <label htmlFor={`${uid}-exp`}>Expires after</label>
                <select id={`${uid}-exp`} value={expiryDays} onChange={e => setExpiryDays(e.target.value)}>
                  {EXPIRY.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <p className={dialog.hint}>Expiring tokens limit the damage if one leaks. You&apos;ll be able to rotate before it runs out.</p>
              </div>
            </>
          )}

          {action.kind === 'rotate' && (
            <>
              <p className={styles.para}>
                A new token is issued for <strong>{action.partnerName}</strong>. The current one (<code>{action.token.prefix}…</code>) keeps
                working for a grace period so their IT team can switch over without downtime.
              </p>
              <div className={dialog.field}>
                <label htmlFor={`${uid}-grace`}>Old token keeps working for</label>
                <select id={`${uid}-grace`} value={graceDays} onChange={e => setGraceDays(e.target.value)}>
                  <option value="0">0 days (stops now; use if it leaked)</option>
                  <option value="1">1 day</option>
                  <option value="7">7 days</option>
                  <option value="14">14 days</option>
                  <option value="30">30 days</option>
                </select>
              </div>
            </>
          )}

          {action.kind === 'revoke' && (
            <>
              <p className={styles.para}>
                <strong>{action.partnerName}</strong>&apos;s token <code>{action.token.prefix}…</code> ({action.token.label}) stops working
                within a minute. This can&apos;t be undone. If they need access again, create a new token.
              </p>
              <div className={dialog.field}>
                <label htmlFor={`${uid}-confirm`}>Type <strong>revoke</strong> to confirm</label>
                <input id={`${uid}-confirm`} value={confirmText} onChange={e => setConfirmText(e.target.value)} autoComplete="off" />
              </div>
            </>
          )}
        </div>

        <footer className={dialog.editorFooter}>
          {error && <p className={`${ui.notice} ${ui.noticeError} ${dialog.footNotice}`} role="alert">{error}</p>}
          <div className={dialog.footerActions}>
            <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={onClose} disabled={busy}>Cancel</button>
            <button
              type="submit"
              className={`${ui.btn} ${action.kind === 'revoke' ? styles.btnDanger : ui.btnPrimary}`}
              disabled={busy || !revokeReady}
            >
              {busy ? 'Working…' : action.kind === 'create' ? 'Create token' : action.kind === 'rotate' ? 'Rotate' : 'Revoke token'}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}
