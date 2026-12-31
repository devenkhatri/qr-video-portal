import { cookies } from 'next/headers';
import { getIronSession } from 'iron-session';
import { sessionOptions, staffSessionLive, type SessionData, type StaffSession } from '@/lib/session';
import { getSupabase } from '@/lib/supabase';

/** Who is using the admin. `id` and `email` are null for the shared password. */
export interface Staff {
  id: string | null;
  email: string | null;
  role: 'super_admin';
}

// The session cookie is rewritten at most once a minute
const TOUCH_AFTER_MS = 60_000;

/** Read on every request, so disabling or demoting an account works at once. No answer means no access. */
export async function isActiveSuperAdmin(id: string): Promise<boolean> {
  const db = getSupabase();
  if (!db) return false;
  const { data, error } = await db.from('profiles').select('role, disabled_at').eq('id', id).maybeSingle();
  if (error) {
    console.error('[staffAuth] Could not read the profile:', error.message);
    return false;
  }
  return data?.role === 'super_admin' && !data.disabled_at;
}

/**
 * For the audit log: the account behind this request, without another database read (the route has
 * already checked access). Never throws; no name for the shared password or outside a request.
 */
export async function currentActor(): Promise<{ actorId: string | null; actorEmail: string | null }> {
  try {
    const { staff } = await getIronSession<SessionData>(await cookies(), sessionOptions);
    if (staff && staffSessionLive(staff)) return { actorId: staff.id, actorEmail: staff.email };
  } catch {
    // no request to read from
  }
  return { actorId: null, actorEmail: null };
}

/** `touch: false` for checks that are not the person doing something, so they don't reset the idle clock. */
export async function getStaff({ touch = true }: { touch?: boolean } = {}): Promise<Staff | null> {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  const staff: StaffSession | undefined = session.staff;

  if (staff && staffSessionLive(staff)) {
    if (!(await isActiveSuperAdmin(staff.id))) return null;
    if (touch && Date.now() - staff.lastSeenAt >= TOUCH_AFTER_MS) {
      staff.lastSeenAt = Date.now();
      try {
        await session.save();
      } catch {
        // Server components cannot write cookies; the next API call will
      }
    }
    return { id: staff.id, email: staff.email, role: 'super_admin' };
  }

  return session.isAdmin ? { id: null, email: null, role: 'super_admin' } : null;
}
