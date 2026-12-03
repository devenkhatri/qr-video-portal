import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-only Supabase client for the partner API's logs, rate counters and audit log.
 * Uses the service-role key, so it must never be imported into client components.
 * (The env vars have no NEXT_PUBLIC_ prefix, so a client bundle would get undefined, not the key.)
 *
 * Returns null when Supabase isn't configured, so local development without it still works:
 * calls are served but not logged.
 */
let client: SupabaseClient | null | undefined;

export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return client;
}
