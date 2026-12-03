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

export async function logAdminAudit(entry: {
  action: string;
  targetType: 'partner' | 'token';
  targetId: string;
  details?: Record<string, unknown>;
  ip: string | null;
}): Promise<void> {
  const db = getSupabase();
  if (!db) return;
  const { error } = await db.from('admin_audit').insert({
    action: entry.action,
    target_type: entry.targetType,
    target_id: entry.targetId,
    details: entry.details ?? {},
    ip: entry.ip,
  });
  if (error) console.error('[apiLog] Failed to write admin_audit row:', error.message);
}
