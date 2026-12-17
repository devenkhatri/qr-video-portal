/**
 * The `whatsapp_sends` table in Supabase: what each reader has been sent (DRNT-37). Server only.
 * Every function throws when Supabase is missing or fails, so an unreadable history is never taken as empty.
 */
import { getSupabase } from '../supabase';
import type { SentPoint } from './schedule';

export type SendKind = 'scheduled' | 'selected' | 'default' | 'broadcast';
export type SendStatus = 'claimed' | 'sent' | 'failed';

export interface SendRecord {
  mobile: string;
  userId: string;
  userType: string;
  pointId: string;
  kind: SendKind;
  /** India date */
  sendDate: string;
}

export interface SendRow extends SendRecord {
  status: SendStatus;
  createdAt: string;
}

const TABLE = 'whatsapp_sends';
const BATCH = 1000; // the most rows Supabase returns at once
const PAGE_SIZE = 50;
const DUPLICATE = '23505';

function db() {
  const client = getSupabase();
  if (!client) throw new Error('Supabase is not configured, so WhatsApp sends cannot be recorded.');
  return client;
}

function check(error: { message: string } | null) {
  if (error) throw new Error(`whatsapp_sends: ${error.message}`);
}

const toDb = (r: SendRecord, status: SendStatus) => ({
  mobile: r.mobile,
  user_id: r.userId,
  user_type: r.userType,
  point_id: r.pointId,
  kind: r.kind,
  send_date: r.sendDate,
  status,
});

/** Everything sent to this number, failures included: a failed send is never retried. */
export async function historyFor(mobile: string): Promise<{ sent: SentPoint[]; lastScheduled: string | null }> {
  const sent: SentPoint[] = [];
  let lastScheduled: string | null = null;
  for (let from = 0; ; from += BATCH) {
    const { data, error } = await db()
      .from(TABLE)
      .select('id, point_id, kind, send_date, created_at')
      .eq('mobile', mobile)
      .order('id')
      .range(from, from + BATCH - 1);
    check(error);
    for (const r of data ?? []) {
      sent.push({ pointId: r.point_id, at: r.created_at });
      if (r.kind === 'scheduled' && (!lastScheduled || r.send_date > lastScheduled)) lastScheduled = r.send_date;
    }
    if ((data?.length ?? 0) < BATCH) return { sent, lastScheduled };
  }
}

/** Reserves a scheduled or broadcast send before it goes out. Null when another run already has it. */
export async function claimSend(r: SendRecord): Promise<number | null> {
  const { data, error } = await db().from(TABLE).insert(toDb(r, 'claimed')).select('id').single();
  if (error?.code === DUPLICATE) return null;
  check(error);
  return (data as { id: number }).id;
}

export async function finishSend(id: number, status: 'sent' | 'failed'): Promise<void> {
  const { error } = await db().from(TABLE).update({ status, updated_at: new Date().toISOString() }).eq('id', id);
  check(error);
}

/** For chat sends, which need no claim: records them once they have gone out. */
export async function recordSent(records: SendRecord[]): Promise<void> {
  const { error } = await db().from(TABLE).insert(records.map(r => toDb(r, 'sent')));
  check(error);
}

const STOPS = 'whatsapp_stops';

export async function markStopped(mobiles: string[]): Promise<void> {
  const { error } = await db().from(STOPS).upsert(mobiles.map(mobile => ({ mobile })));
  check(error);
}

export async function clearStopped(mobile: string): Promise<void> {
  const { error } = await db().from(STOPS).delete().eq('mobile', mobile);
  check(error);
}

export async function hasStopped(mobile: string): Promise<boolean> {
  const { data, error } = await db().from(STOPS).select('mobile').eq('mobile', mobile).range(0, 0);
  check(error);
  return Boolean(data?.length);
}

/** The latest scheduled send date of every number that has one on or after `since`. */
export async function lastScheduledSince(since: string): Promise<Map<string, string>> {
  const latest = new Map<string, string>();
  for (let from = 0; ; from += BATCH) {
    const { data, error } = await db()
      .from(TABLE)
      .select('mobile, send_date')
      .eq('kind', 'scheduled')
      .gte('send_date', since)
      .order('id')
      .range(from, from + BATCH - 1);
    check(error);
    for (const r of data ?? []) {
      if (r.send_date > (latest.get(r.mobile) ?? '')) latest.set(r.mobile, r.send_date);
    }
    if ((data?.length ?? 0) < BATCH) return latest;
  }
}

/** What was sent on or after `since`, for the figures on the Sends tab. A claim with no outcome is counted apart. */
export async function sendStatsSince(since: string): Promise<{ sent: number; failed: number; unknown: number; readers: number }> {
  const reached = new Set<string>();
  const counts = { sent: 0, failed: 0, unknown: 0 };
  for (let from = 0; ; from += BATCH) {
    const { data, error } = await db()
      .from(TABLE)
      .select('mobile, status')
      .gte('created_at', since)
      .order('id')
      .range(from, from + BATCH - 1);
    check(error);
    for (const r of data ?? []) {
      if (r.status === 'sent') {
        counts.sent += 1;
        reached.add(r.mobile);
      } else if (r.status === 'failed') counts.failed += 1;
      else counts.unknown += 1;
    }
    if ((data?.length ?? 0) < BATCH) return { ...counts, readers: reached.size };
  }
}

/** Newest first, for Admin. `page` starts at 0. */
export async function listSends(f: { userType?: string; status?: SendStatus; page: number }): Promise<{ rows: SendRow[]; more: boolean }> {
  let query = db().from(TABLE).select('mobile, user_id, user_type, point_id, kind, send_date, status, created_at');
  if (f.userType) query = query.eq('user_type', f.userType);
  if (f.status) query = query.eq('status', f.status);
  const from = f.page * PAGE_SIZE;
  // One row more than a page, to know whether there is another
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, from + PAGE_SIZE);
  check(error);
  const rows = (data ?? []).map(r => ({
    mobile: r.mobile,
    userId: r.user_id,
    userType: r.user_type,
    pointId: r.point_id,
    kind: r.kind as SendKind,
    sendDate: r.send_date,
    status: r.status as SendStatus,
    createdAt: r.created_at,
  }));
  return { rows: rows.slice(0, PAGE_SIZE), more: rows.length > PAGE_SIZE };
}
