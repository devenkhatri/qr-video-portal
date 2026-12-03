import { getSupabase } from '@/lib/supabase';
import { listPartners, type Partner, type PublicToken } from './partners';

/**
 * "Needs attention" checks for the admin API usage tab. Computed on demand each time the tab
 * loads, so nothing runs in the background and nothing is sent anywhere. The checks always look at
 * the recent past (15 minutes / 1 hour / next 7 days), whatever range the dashboard is showing.
 */

export type Severity = 'critical' | 'warning' | 'info';
export type AlertKind = 'error-spike' | 'auth-failures' | 'rate-limited' | 'token-expiring';

export interface Alert {
  kind: AlertKind;
  severity: Severity;
  title: string;
  detail: string;
  /** Set for partner-specific alerts, so the dashboard can link to that partner's calls. */
  partnerId?: string;
}

export interface AlertStats {
  recent: { calls: number; serverErrors: number };
  rateLimited: { partnerId: string; count: number }[];
  authFailures: { ip: string; count: number }[];
}

/** Thresholds. Tune here. */
export const RULES = {
  /** 5xx share of calls in the last 15 minutes... */
  errorRate: 0.05,
  /** ...only judged once there is enough traffic for a percentage to mean something. */
  errorMinCalls: 20,
  /** 429 responses for one partner in the last hour. */
  rateLimitedPerHour: 50,
  /** Failed token checks from one IP in the last 15 minutes. */
  authFailuresPerIp: 50,
  /** Warn this many days before a partner's last working token expires. */
  tokenExpiryDays: 7,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

export function detectAlerts(
  stats: AlertStats,
  directory: { partners: Partner[]; tokens: PublicToken[] } | null,
  now: Date
): Alert[] {
  const alerts: Alert[] = [];
  const nameOf = (id: string) => directory?.partners.find(p => p.id === id)?.name ?? id;

  const { calls, serverErrors } = stats.recent;
  if (calls >= RULES.errorMinCalls && serverErrors / calls > RULES.errorRate) {
    alerts.push({
      kind: 'error-spike',
      severity: 'critical',
      title: 'Server errors are high',
      detail: `${serverErrors} of ${calls} calls (${pct(serverErrors / calls)}) failed with a 5xx in the last 15 minutes.`,
    });
  }

  for (const { ip, count } of stats.authFailures) {
    if (count < RULES.authFailuresPerIp) continue;
    alerts.push({
      kind: 'auth-failures',
      severity: 'warning',
      title: `Repeated bad tokens from ${ip}`,
      detail: `${count} calls with an invalid or expired token in the last 15 minutes. A partner may be using an old token, or someone may be guessing.`,
    });
  }

  for (const { partnerId, count } of stats.rateLimited) {
    if (count < RULES.rateLimitedPerHour) continue;
    alerts.push({
      kind: 'rate-limited',
      severity: 'warning',
      partnerId,
      title: `${nameOf(partnerId)} is hitting its rate limit`,
      detail: `${count} calls were rejected with 429 in the last hour. Their integration may be looping, or their limit may be too low.`,
    });
  }

  if (directory) {
    const live = (t: PublicToken) => !t.revokedAt && (!t.expiresAt || Date.parse(t.expiresAt) > now.getTime());
    const soon = now.getTime() + RULES.tokenExpiryDays * DAY_MS;
    for (const p of directory.partners) {
      if (p.status !== 'active') continue;
      const tokens = directory.tokens.filter(t => t.partnerId === p.id && live(t));
      if (!tokens.length) continue;
      // Only the partner's longest-lived token matters: an old token running out its rotation grace
      // period, next to a fresh one, is expected and not worth flagging.
      const lastExpiry = Math.max(...tokens.map(t => (t.expiresAt ? Date.parse(t.expiresAt) : Infinity)));
      if (lastExpiry > soon) continue;
      const days = Math.max(0, Math.ceil((lastExpiry - now.getTime()) / DAY_MS));
      alerts.push({
        kind: 'token-expiring',
        severity: 'info',
        partnerId: p.id,
        title: `${p.name}'s API access expires in ${days} day${days === 1 ? '' : 's'}`,
        detail: `Their last working token expires on ${new Date(lastExpiry).toUTCString()}. Create or rotate a token and send it to them before then.`,
      });
    }
  }

  return alerts.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

/** Current alerts, or null when the call logs aren't available (Supabase not configured). */
export async function getActiveAlerts(now = new Date()): Promise<Alert[] | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db.rpc('api_alert_stats');
  if (error) throw new Error(`Could not check alerts: ${error.message}`);

  // Sheets being down shouldn't hide log-based alerts; only the expiry check needs it
  const directory = await listPartners().catch(err => {
    console.error('[alerts] skipped token-expiry check:', (err as Error).message);
    return null;
  });
  return detectAlerts(data as AlertStats, directory, now);
}
