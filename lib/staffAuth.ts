import { cookies } from 'next/headers';
import { getIronSession } from 'iron-session';
import { sessionOptions, staffSessionLive, type SessionData, type StaffSession } from '@/lib/session';
import { getSupabase } from '@/lib/supabase';

export const ROLES = ['super_admin', 'district_admin', 'camp_creator'] as const;
export type Role = (typeof ROLES)[number];

/** Who is signed in to the staff screens. */
export interface Staff {
  id: string;
  email: string;
  role: Role;
  district: string | null;
}

/** Where each role starts. Only super admins may open the guidebook admin. */
export const homeFor = (role: Role): '/admin' | '/camp' => (role === 'super_admin' ? '/admin' : '/camp');

// The session cookie is rewritten at most once a minute
const TOUCH_AFTER_MS = 60_000;

/** Read on every request, so disabling or demoting an account works at once. No answer means no access. */
export async function readStaffProfile(id: string): Promise<{ role: Role; district: string | null } | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db.from('profiles').select('role, district, disabled_at').eq('id', id).maybeSingle();
  if (error) {
    console.error('[staffAuth] Could not read the profile:', error.message);
    return null;
  }
  if (!data || data.disabled_at || !ROLES.includes(data.role)) return null;
  return { role: data.role, district: data.district ?? null };
}

/**
 * For the audit log: the account behind this request, without another database read (the route has
 * already checked access). Never throws; no name outside a request.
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

  if (!staff || !staffSessionLive(staff)) return null;
  const profile = await readStaffProfile(staff.id);
  if (!profile) return null;
  if (touch && Date.now() - staff.lastSeenAt >= TOUCH_AFTER_MS) {
    staff.lastSeenAt = Date.now();
    try {
      await session.save();
    } catch {
      // Server components cannot write cookies; the next API call will
    }
  }
  return { id: staff.id, email: staff.email, ...profile };
}
