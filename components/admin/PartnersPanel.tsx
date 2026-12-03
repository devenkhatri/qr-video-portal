'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { LANGUAGES } from '@/lib/languages';
import type { Partner, PublicToken } from '@/lib/partnerApi/partners';
import PartnerEditor from './PartnerEditor';
import TokenActionDialog, { type TokenAction } from './TokenActionDialog';
import TokenRevealDialog, { type RevealedToken } from './TokenRevealDialog';
import { IconEdit, IconKey, IconPlus } from './icons';
import ui from '../ui.module.css';
import styles from './PartnersPanel.module.css';

type Token = PublicToken & { lastUsedAt: string | null };

interface AuditRow {
  ts: string;
  action: string;
  target_type: string;
  target_id: string;
  details: Record<string, unknown>;
  ip: string | null;
}

interface PartnersData {
  partners: Partner[];
  tokens: Token[];
  audit: AuditRow[];
  loggingEnabled: boolean;
}

type TokenState = 'active' | 'expiring' | 'expired' | 'revoked';

const DAY = 86_400_000;

function tokenState(t: Token, now: number): TokenState {
  if (t.revokedAt) return 'revoked';
  if (t.expiresAt) {
    const left = Date.parse(t.expiresAt) - now;
    if (left <= 0) return 'expired';
    if (left < 14 * DAY) return 'expiring';
  }
  return 'active';
}

function relative(iso: string | null, now: number): string {
  if (!iso) return 'never';
  const diff = Date.parse(iso) - now;
  const abs = Math.abs(diff);
  const fmt = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (abs < 60_000) return 'just now';
  if (abs < 3_600_000) return fmt.format(Math.round(diff / 60_000), 'minute');
  if (abs < DAY) return fmt.format(Math.round(diff / 3_600_000), 'hour');
  return fmt.format(Math.round(diff / DAY), 'day');
}

const ACTION_LABELS: Record<string, string> = {
  'partner.create': 'Partner added',
  'partner.update': 'Partner edited',
  'partner.suspend': 'Partner suspended',
  'partner.reactivate': 'Partner reactivated',
  'token.create': 'Token created',
  'token.rotate': 'Token rotated',
  'token.revoke': 'Token revoked',
};

export default function PartnersPanel({ refreshKey, onFetchingChange }: { refreshKey: number; onFetchingChange: (b: boolean) => void }) {
  const [data, setData] = useState<PartnersData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Partner | 'new' | null>(null);
  const [tokenAction, setTokenAction] = useState<TokenAction | null>(null);
  const [revealed, setRevealed] = useState<RevealedToken | null>(null);
  const [toast, setToast] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    onFetchingChange(true);
    try {
      const res = await fetch(`/api/admin/partners?t=${Date.now()}`, { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not load partners.');
      setData(body);
      setNow(Date.now());
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load partners.');
    } finally {
      setLoading(false);
      onFetchingChange(false);
    }
  }, [onFetchingChange]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const tokensByPartner = useMemo(() => {
    const map = new Map<string, Token[]>();
    for (const t of data?.tokens ?? []) map.set(t.partnerId, [...(map.get(t.partnerId) ?? []), t]);
    // Newest first
    map.forEach(list => list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    return map;
  }, [data]);

  const partnerName = (id: string) => data?.partners.find(p => p.id === id)?.name ?? id;

  if (loading) {
    return (
      <div aria-busy="true">
        <div className={`${ui.skeleton} ${styles.skelHead}`} />
        {[0, 1, 2].map(i => <div key={i} className={`${ui.skeleton} ${styles.skelCard}`} />)}
      </div>
    );
  }

  const partners = data?.partners ?? [];

  return (
    <div className={ui.fadeUp}>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>Partners</h1>
          <p className={styles.pageSub}>
            Hospitals and organisations that fetch guide content through the API. API docs to share: <a href="/developers" target="_blank" rel="noreferrer">/developers</a>
          </p>
        </div>
        <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} onClick={() => setEditing('new')}>
          <IconPlus size={18} /> Add partner
        </button>
      </div>

      {data && !data.loggingEnabled && (
        <div className={`${ui.notice} ${ui.noticeInfo} ${styles.gap}`}>
          <span><strong>API calls aren&apos;t being logged.</strong> Supabase isn&apos;t configured, so usage, &quot;last used&quot; and rate limits are off.</span>
        </div>
      )}
      {error && <div className={`${ui.notice} ${ui.noticeError} ${styles.gap}`} role="alert"><span>{error}</span></div>}

      {partners.length === 0 && !error ? (
        <div className={ui.empty}>
          <p>No partners yet. Add a hospital, then create a token to send them.</p>
          <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} onClick={() => setEditing('new')}>
            <IconPlus size={18} /> Add your first partner
          </button>
        </div>
      ) : (
        <ul className={styles.list}>
          {partners.map(p => {
            const all = tokensByPartner.get(p.id) ?? [];
            const live = all.filter(t => ['active', 'expiring'].includes(tokenState(t, now)));
            const visible = showOld ? all : live;
            return (
              <li key={p.id} className={`${ui.card} ${styles.partner} ${p.status === 'suspended' ? styles.dim : ''}`}>
                <div className={styles.partnerHead}>
                  <div className={styles.partnerInfo}>
                    <h2 className={styles.partnerName}>
                      {p.name}
                      {p.status === 'suspended'
                        ? <span className={`${ui.pill} ${ui.pillWarn}`}>Suspended</span>
                        : live.length === 0 && <span className={`${ui.pill} ${ui.pillWarn}`}>No working token</span>}
                    </h2>
                    <p className={styles.partnerMeta}>
                      <code>{p.id}</code>
                      {p.contactName && <> · {p.contactName}</>}
                      {p.contactEmail && <> · <a href={`mailto:${p.contactEmail}`}>{p.contactEmail}</a></>}
                    </p>
                    <p className={styles.chips}>
                      {LANGUAGES.filter(l => p.allowedLangs.includes(l.code)).map(l => (
                        <span key={l.code} className={ui.pill}>{l.english}</span>
                      ))}
                      <span className={ui.pill}>{p.ratePerMin}/min · {p.ratePerDay.toLocaleString()}/day</span>
                      <span className={ui.pill} title={p.ipAllowlist.join(', ') || undefined}>
                        {p.ipAllowlist.length ? `${p.ipAllowlist.length} IP rule${p.ipAllowlist.length > 1 ? 's' : ''}` : 'Any IP'}
                      </span>
                    </p>
                  </div>
                  <div className={styles.partnerActions}>
                    <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} onClick={() => setEditing(p)}>
                      <IconEdit size={16} /> Edit
                    </button>
                    <button
                      type="button"
                      className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`}
                      onClick={() => setTokenAction({ kind: 'create', partnerId: p.id, partnerName: p.name })}
                    >
                      <IconKey size={16} /> New token
                    </button>
                  </div>
                </div>

                {visible.length > 0 ? (
                  <table className={styles.tokens}>
                    <thead>
                      <tr><th>Token</th><th>Label</th><th>Status</th><th>Last used</th><th>Expires</th><th><span className={ui.srOnly}>Actions</span></th></tr>
                    </thead>
                    <tbody>
                      {visible.map(t => {
                        const state = tokenState(t, now);
                        const usable = state === 'active' || state === 'expiring';
                        return (
                          <tr key={t.id} className={usable ? '' : styles.dim}>
                            <td data-label="Token"><code>{t.prefix}…</code></td>
                            <td data-label="Label">{t.label}</td>
                            <td data-label="Status">
                              <span className={`${ui.pill} ${state === 'active' ? ui.pillOk : ui.pillWarn}`}>
                                {state === 'expiring' ? 'Expires soon' : state[0].toUpperCase() + state.slice(1)}
                              </span>
                            </td>
                            <td data-label="Last used" title={t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleString() : undefined}>
                              {relative(t.lastUsedAt, now)}
                            </td>
                            <td data-label="Expires" title={t.expiresAt ? new Date(t.expiresAt).toLocaleString() : undefined}>
                              {t.revokedAt ? `revoked ${relative(t.revokedAt, now)}` : t.expiresAt ? relative(t.expiresAt, now) : 'never'}
                            </td>
                            <td className={styles.rowActions}>
                              {usable && (
                                <>
                                  <button type="button" className={`${ui.btn} ${ui.btnGhost} ${ui.btnSm}`} onClick={() => setTokenAction({ kind: 'rotate', partnerName: p.name, token: t })}>
                                    Rotate
                                  </button>
                                  <button type="button" className={`${ui.btn} ${ui.btnGhost} ${ui.btnSm} ${styles.dangerText}`} onClick={() => setTokenAction({ kind: 'revoke', partnerName: p.name, token: t })}>
                                    Revoke
                                  </button>
                                </>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <p className={styles.noTokens}>No working tokens. Create one to give them access.</p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {(data?.tokens.length ?? 0) > 0 && (
        <label className={styles.showOld}>
          <input type="checkbox" checked={showOld} onChange={e => setShowOld(e.target.checked)} /> Show revoked and expired tokens
        </label>
      )}

      {(data?.audit.length ?? 0) > 0 && (
        <section className={`${ui.card} ${styles.audit}`}>
          <h2 className={ui.cardTitle}>Recent admin activity</h2>
          <ol>
            {data!.audit.map((a, i) => (
              <li key={i}>
                <span className={styles.auditWhat}>{ACTION_LABELS[a.action] ?? a.action}</span>
                <span className={styles.auditTarget}>
                  {a.target_type === 'partner' ? partnerName(a.target_id) : <code>{String(a.details?.prefix ?? a.target_id)}</code>}
                </span>
                <time className={styles.auditWhen} dateTime={a.ts} title={new Date(a.ts).toLocaleString()}>
                  {relative(a.ts, now)}{a.ip ? ` · ${a.ip}` : ''}
                </time>
              </li>
            ))}
          </ol>
        </section>
      )}

      {toast && <div className={`${ui.notice} ${ui.noticeSuccess} ${styles.toast}`} role="status">{toast}</div>}

      {editing && (
        <PartnerEditor
          key={editing === 'new' ? 'new' : editing.id}
          partner={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={async (id, created, name) => {
            setEditing(null);
            await load();
            if (created) {
              // Next step for a new partner is almost always a token
              setTokenAction({ kind: 'create', partnerId: id, partnerName: name });
            } else {
              setToast('Saved. Changes reach the API within a minute.');
            }
          }}
        />
      )}

      {tokenAction && (
        <TokenActionDialog
          action={tokenAction}
          onClose={() => setTokenAction(null)}
          onDone={async next => {
            const wasRevoke = tokenAction.kind === 'revoke';
            setTokenAction(null);
            if (next) setRevealed(next);
            if (wasRevoke) setToast('Token revoked. It stops working within a minute.');
            await load();
          }}
        />
      )}

      {revealed && <TokenRevealDialog data={revealed} onDone={() => setRevealed(null)} />}
    </div>
  );
}
