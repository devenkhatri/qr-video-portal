import { currentActor } from './staffAuth';
import { getSupabase } from './supabase';

/** One row in Supabase `api_calls`. Never contains the token itself. */
export interface ApiCallLog {
  requestId: string;
  partnerId: string | null;
  tokenId: string | null;
  method: string;
  path: string;
  endpoint: string;
  lang: string | null;
  status: number;
  latencyMs: number;
  ip: string | null;
  userAgent: string | null;
  errorCode: string | null;
  bytes: number | null;
}

export async function logApiCall(entry: ApiCallLog): Promise<void> {
  const db = getSupabase();
  if (!db) return;
  const { error } = await db.from('api_calls').insert({
    request_id: entry.requestId,
    partner_id: entry.partnerId,
    token_id: entry.tokenId,
    method: entry.method,
    path: entry.path,
    endpoint: entry.endpoint,
    lang: entry.lang,
    status: entry.status,
    latency_ms: Math.round(entry.latencyMs),
    ip: entry.ip,
    user_agent: entry.userAgent?.slice(0, 300) ?? null,
    error_code: entry.errorCode,
    bytes: entry.bytes,
  });
  // Logging must never break an API response, but a silent failure would leave the dashboard empty
  if (error) console.error('[apiLog] Failed to write api_calls row:', error.message);
}

export interface RateCount {
  minCount: number;
  minReset: Date;
  dayCount: number;
  dayReset: Date;
}

/**
 * Counts this call against the partner's per-minute and per-day windows.
 * Returns null when the counter store is unavailable (not configured, or the call failed),
 * so the caller can decide what an outage means.
 */
export async function hitRateLimit(partnerId: string): Promise<RateCount | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db.rpc('hit_rate_limit', { p_partner: partnerId });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) {
    if (error) console.error('[apiLog] hit_rate_limit failed:', error.message);
    return null;
  }
  return {
    minCount: row.min_count,
    minReset: new Date(row.min_reset),
    dayCount: row.day_count,
    dayReset: new Date(row.day_reset),
  };
}

interface AuditEntry {
  action: string;
  targetType:
    | 'partner' | 'token' | 'screening_question' | 'screening_tests' | 'screening_settings'
    | 'chapter' | 'point' | 'quiz' | 'settings' | 'whatsapp_plan' | 'whatsapp' | 'staff' | 'camp' | 'camp_person' | 'camp_report';
  targetId: string;
  details?: Record<string, unknown>;
  ip: string | null;
  /** Who did it. Filled in from the session unless given, as at sign-in, before there is one. */
  actor?: { actorId: string | null; actorEmail: string | null };
}

async function auditRow(entry: AuditEntry) {
  const { actorId, actorEmail } = entry.actor ?? (await currentActor());
  return {
  action: entry.action,
  target_type: entry.targetType,
  target_id: entry.targetId,
  details: entry.details ?? {},
  ip: entry.ip,
    actor_id: actorId,
    actor_email: actorEmail,
  };
}

/**
 * For changes that must not happen unrecorded (screening questions are medical content):
 * throws when the entry cannot be written, so call it before making the change.
 */
export async function writeRequiredAudit(entry: AuditEntry): Promise<void> {
  const { error } = await requireDb().from('admin_audit').insert(await auditRow(entry));
  if (error) {
    console.error('[apiLog] Failed to write admin_audit row:', error.message);
    throw new LogStoreError('The change could not be recorded in the audit log, so nothing was saved. Try again.');
  }
}

export async function logAdminAudit(entry: AuditEntry): Promise<void> {
  const db = getSupabase();
  if (!db) return;
  const { error } = await db.from('admin_audit').insert(await auditRow(entry));
  if (error) console.error('[apiLog] Failed to write admin_audit row:', error.message);
}

// ---------- Admin dashboard reads ----------

export class LogStoreError extends Error {}

function requireDb() {
  const db = getSupabase();
  if (!db) throw new LogStoreError('Supabase is not configured, so API usage is not being recorded.');
  return db;
}

export interface UsageFilters {
  from: Date;
  to: Date;
  partnerId: string | null;
}

/** KPI totals, time series and breakdowns, aggregated in Postgres (see 0002_api_usage.sql). */
export async function getUsageSummary(f: UsageFilters): Promise<Record<string, unknown>> {
  const { data, error } = await requireDb().rpc('api_usage_summary', {
    p_from: f.from.toISOString(),
    p_to: f.to.toISOString(),
    p_partner: f.partnerId,
  });
  if (error) throw new LogStoreError(`Could not load usage: ${error.message}`);
  return data as Record<string, unknown>;
}

export interface RecentCallFilters extends UsageFilters {
  /** '2xx' | '4xx' | '5xx' | a specific code like '429' */
  status: string | null;
  endpoint: string | null;
  limit: number;
}

export async function getRecentCalls(f: RecentCallFilters) {
  let q = requireDb()
    .from('api_calls')
    .select('ts, request_id, partner_id, token_id, method, path, endpoint, lang, status, latency_ms, ip, error_code')
    .gte('ts', f.from.toISOString())
    .lt('ts', f.to.toISOString())
    .order('ts', { ascending: false })
    .limit(f.limit);
  if (f.partnerId) q = q.eq('partner_id', f.partnerId);
  if (f.endpoint) q = q.eq('endpoint', f.endpoint);
  if (f.status && /^[2-5]xx$/.test(f.status)) {
    const base = Number(f.status[0]) * 100;
    q = q.gte('status', base).lt('status', base + 100);
  } else if (f.status && /^\d{3}$/.test(f.status)) {
    q = q.eq('status', Number(f.status));
  }
  const { data, error } = await q;
  if (error) throw new LogStoreError(`Could not load recent calls: ${error.message}`);
  return data ?? [];
}

/** token id -> ISO time of its last successful call. Empty when Supabase isn't configured. */
export async function getTokenLastUsed(): Promise<Record<string, string>> {
  const db = getSupabase();
  if (!db) return {};
  const { data, error } = await db.rpc('api_token_last_used');
  if (error) {
    console.error('[apiLog] api_token_last_used failed:', error.message);
    return {};
  }
  return Object.fromEntries(((data ?? []) as { token_id: string; last_used: string }[]).map(r => [r.token_id, r.last_used]));
}

let lastPruneAt = 0;

/**
 * Deletes call logs older than 90 days and stale rate counters, at most once a day per server
 * instance. Run from the admin usage page instead of a scheduler, so there's nothing extra to host.
 * If nobody opens the dashboard for a while, old logs just wait until the next visit.
 */
export async function pruneOldLogsDaily(): Promise<void> {
  const db = getSupabase();
  if (!db || Date.now() - lastPruneAt < 24 * 60 * 60 * 1000) return;
  lastPruneAt = Date.now();
  const { error } = await db.rpc('prune_api_data');
  if (error) {
    lastPruneAt = 0; // try again on the next visit
    console.error('[apiLog] prune_api_data failed:', error.message);
  }
}

export async function getRecentAudit(limit = 30) {
  const db = getSupabase();
  if (!db) return [];
  const { data, error } = await db
    .from('admin_audit')
    .select('ts, action, target_type, target_id, details, ip')
    // Shown on the Partners screen; screening changes are not partner activity
    .in('target_type', ['partner', 'token'])
    .order('ts', { ascending: false })
    .limit(limit);
  if (error) {
    console.error('[apiLog] admin_audit read failed:', error.message);
    return [];
  }
  return data ?? [];
}
