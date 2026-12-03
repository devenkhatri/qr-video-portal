'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { IconAlert, IconCheck, IconCopy } from './icons';
import ui from '../ui.module.css';
import dialog from './ContentEditor.module.css';
import styles from './PartnersPanel.module.css';

export interface RevealedToken {
  token: string;
  partnerName: string;
  label: string;
  prefix: string;
  expiresAt: string | null;
  /** Set when this token replaces an older one. */
  rotatedFrom?: { prefix: string; oldExpiresAt: string };
}

/**
 * The only moment a partner token exists in plain text. Losing it means rotating and
 * re-coordinating with the hospital's IT team, so this dialog is deliberately hard to leave:
 *  - no close on backdrop click or Escape, and no X button
 *  - "Done" stays disabled until the token was copied or the admin confirms they saved it
 *  - the browser warns before a refresh or tab close while it's open
 */
export default function TokenRevealDialog({ data, onDone }: { data: RevealedToken; onDone: () => void }) {
  const uid = useId();
  const [copied, setCopied] = useState<'none' | 'token' | 'curl'>('none');
  const [everCopied, setEverCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [nudge, setNudge] = useState(false);
  const tokenRef = useRef<HTMLElement>(null);
  const copyBtnRef = useRef<HTMLButtonElement>(null);

  const canClose = everCopied || confirmed;
  const base = typeof window === 'undefined' ? '' : window.location.origin;
  const curl = `curl -H "Authorization: Bearer ${data.token}" "${base}/api/v1/chapters?lang=gu"`;

  useEffect(() => {
    copyBtnRef.current?.focus();
  }, []);

  // Warn before refresh / tab close: the token can't be shown again
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Escape doesn't close; it points at what's needed instead
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setNudge(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (copied === 'none') return;
    const t = setTimeout(() => setCopied('none'), 2500);
    return () => clearTimeout(t);
  }, [copied]);

  const selectToken = () => {
    const el = tokenRef.current;
    if (!el) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  };

  const copy = async (what: 'token' | 'curl') => {
    try {
      await navigator.clipboard.writeText(what === 'token' ? data.token : curl);
      setCopied(what);
      setEverCopied(true);
      setCopyError(false);
      setNudge(false);
    } catch {
      // Clipboard can be blocked (permissions, non-secure context): fall back to manual copy
      setCopyError(true);
      selectToken();
    }
  };

  return (
    <div className={dialog.overlay} role="presentation">
      <div
        className={`${dialog.editor} ${styles.reveal}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        aria-describedby={`${uid}-warn`}
      >
        <header className={dialog.editorHeader}>
          <h2 id={`${uid}-title`} className={dialog.editorTitle}>
            {data.rotatedFrom ? 'New token after rotation' : 'New API token'} · {data.partnerName}
          </h2>
        </header>

        <div className={dialog.editorBody}>
          <div id={`${uid}-warn`} className={`${ui.notice} ${styles.warnNotice}`}>
            <IconAlert size={20} />
            <span>
              <strong>Copy this token now. It will not be shown again.</strong> We only keep a fingerprint of it, so if it&apos;s
              lost you&apos;ll need to rotate it and send the hospital a new one.
            </span>
          </div>

          <div className={styles.tokenBox}>
            <code ref={tokenRef} className={styles.tokenText} onClick={selectToken} aria-label="API token">
              {data.token}
            </code>
            <button
              ref={copyBtnRef}
              type="button"
              className={`${ui.btn} ${copied === 'token' ? styles.btnCopied : ui.btnPrimary} ${styles.copyBtn}`}
              onClick={() => copy('token')}
              aria-live="polite"
            >
              {copied === 'token' ? <><IconCheck size={18} /> Copied ✓</> : <><IconCopy size={18} /> {everCopied ? 'Copy again' : 'Copy token'}</>}
            </button>
          </div>
          {copyError && (
            <p className={`${ui.notice} ${ui.noticeError}`} role="alert">
              Your browser blocked copying. The token is selected: press ⌘C (Mac) or Ctrl+C (Windows) to copy it.
            </p>
          )}

          <dl className={styles.facts}>
            <div><dt>Label</dt><dd>{data.label}</dd></div>
            <div><dt>Shown in the list as</dt><dd><code>{data.prefix}…</code></dd></div>
            <div><dt>Expires</dt><dd>{data.expiresAt ? new Date(data.expiresAt).toLocaleString() : 'Never (until revoked)'}</dd></div>
            {data.rotatedFrom && (
              <div>
                <dt>Old token <code>{data.rotatedFrom.prefix}…</code></dt>
                <dd>keeps working until {new Date(data.rotatedFrom.oldExpiresAt).toLocaleString()}</dd>
              </div>
            )}
          </dl>

          <details className={styles.curl}>
            <summary>Example request to send the hospital</summary>
            <pre>{curl}</pre>
            <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} onClick={() => copy('curl')}>
              {copied === 'curl' ? <><IconCheck size={16} /> Copied ✓</> : <><IconCopy size={16} /> Copy example</>}
            </button>
          </details>

          <label className={dialog.check}>
            <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
            <span>I have stored this token somewhere safe (e.g. a password manager), or sent it to the hospital securely.</span>
          </label>
        </div>

        <footer className={dialog.editorFooter}>
          {nudge && !canClose && (
            <p className={`${ui.notice} ${ui.noticeInfo} ${dialog.footNotice}`} role="status">
              Copy the token or tick the box above before closing.
            </p>
          )}
          <div className={styles.revealActions}>
            <button
              type="button"
              className={`${ui.btn} ${ui.btnPrimary}`}
              disabled={!canClose}
              onClick={onDone}
              title={canClose ? undefined : 'Copy the token or confirm you saved it first'}
            >
              Done, I&apos;ve saved it
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
