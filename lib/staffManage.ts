import { hitRateLimit, writeRequiredAudit } from '@/lib/apiLog';
import { normalizeDistrict, sameDistrict } from '@/lib/district';
import { isValidMobile, normalizeMobile } from '@/lib/mobile';
import { ROLES, type Role, type Staff } from '@/lib/staffAuth';
import { createAuthClient, getSupabase } from '@/lib/supabase';

/** Adding and managing staff accounts: who may do what to whom. */
export class StaffError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export interface StaffRow {
  id: string;
  email: string;
  fullName: string;
  mobile: string | null;
  role: Role;
  district: string | null;
  disabled: boolean;
}

export interface StaffInput {
  email: string;
  fullName: string;
  mobile?: string;
  role: Role;
  district?: string;
}

const NOT_ALLOWED = "You can't manage staff.";
const ONLY_OWN_CREATORS = 'You can only add and manage camp creators in your own district.';
const EXISTS = 'That email already has a staff account.';
const CANT_SAVE = "We couldn't save that. Try again in a few minutes.";
const CANT_INVITE = "We couldn't send the invite. Try again in a few minutes.";

const TOO_MANY = 'Too many emails sent. Wait a while and try again.';
const CHANGED = 'Someone else changed this account. Reload and try again.';
// The first super admin, and any other, is added by hand in Supabase
const NO_NEW_SUPER = "Super admins can't be added here.";

/**
 * Supabase sends only a few dozen emails an hour, shared with sign-in codes, so one account must not
 * be able to use them up. Refuses when the count cannot be read.
 */
async function limitEmail(key: string, perMinute: number, perDay: number) {
  const count = await hitRateLimit(key);
  if (!count) throw new StaffError(CANT_INVITE, 503);
  if (count.minCount > perMinute || count.dayCount > perDay) throw new StaffError(TOO_MANY, 429);
}
const limitSender = (actor: Staff) => limitEmail(`staff-mail:${actor.id}`, 5, 30);

interface ProfileRecord {
  id: string;
  email: string | null;
  full_name: string;
  mobile: string | null;
  role: Role;
  district: string | null;
  disabled_at: string | null;
  updated_at: string;
}

const toRow = (p: ProfileRecord): StaffRow => ({
  id: p.id,
  email: p.email ?? '',
  fullName: p.full_name,
  mobile: p.mobile,
  role: p.role,
  district: p.district,
  disabled: Boolean(p.disabled_at),
});

function requireManager(actor: Staff) {
  if (actor.role === 'camp_creator') throw new StaffError(NOT_ALLOWED, 403);
}

const canSee = (actor: Staff, target: ProfileRecord) =>
  actor.role === 'super_admin' || (target.role === 'camp_creator' && sameDistrict(actor.district, target.district));

function database() {
  const db = getSupabase();
  if (!db) throw new StaffError(CANT_SAVE, 503);
  return db;
}

async function readProfiles(): Promise<ProfileRecord[]> {
  const { data, error } = await database().from('profiles').select('id, email, full_name, mobile, role, district, disabled_at, updated_at');
  if (error) {
    console.error('[staffManage] Could not read profiles:', error.message);
    throw new StaffError("We couldn't load the staff list. Try again in a few minutes.", 503);
  }
  return (data ?? []) as ProfileRecord[];
}

async function findManaged(actor: Staff, id: string): Promise<ProfileRecord> {
  requireManager(actor);
  const target = (await readProfiles()).find(p => p.id === id);
  // The same answer for "not yours" and "not there"
  if (!target || !canSee(actor, target)) throw new StaffError('No such staff account.', 404);
  return target;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

/** The checked name, mobile, role and district of a profile. */
function cleanDetails(input: { fullName: unknown; mobile: unknown; role: unknown; district: unknown }) {
  const fullName = text(input.fullName);
  if (!fullName || fullName.length > 100) throw new StaffError('Enter a name of up to 100 characters.', 400);

  const mobileText = text(input.mobile);
  if (mobileText && !isValidMobile(mobileText)) throw new StaffError('Enter a 10-digit mobile number, or leave it empty.', 400);

  const role = input.role as Role;
  if (!ROLES.includes(role)) throw new StaffError('Choose a role.', 400);

  // Only a district admin must have one: it decides which staff and camps they can see
  const district = role === 'super_admin' ? null : text(input.district) || null;
  if ((role === 'district_admin' && !district) || (district?.length ?? 0) > 60) throw new StaffError('Enter the district.', 400);

  return { full_name: fullName, mobile: mobileText ? normalizeMobile(mobileText) : null, role, district };
}

async function record(actor: Staff, action: string, targetId: string, details: Record<string, unknown>, ip: string | null) {
  await writeRequiredAudit({
    action,
    targetType: 'staff',
    targetId,
    details,
    ip,
    actor: { actorId: actor.id, actorEmail: actor.email },
  });
}

export async function listStaff(actor: Staff): Promise<{ staff: StaffRow[]; districts: string[] }> {
  requireManager(actor);
  const visible = (await readProfiles()).filter(p => canSee(actor, p));
  const districts = new Map<string, string>();
  for (const { district } of visible) {
    if (district && !districts.has(normalizeDistrict(district))) districts.set(normalizeDistrict(district), district);
  }
  return {
    staff: visible.map(toRow).sort((a, b) => a.fullName.localeCompare(b.fullName)),
    districts: [...districts.values()].sort((a, b) => a.localeCompare(b)),
  };
}

/**
 * The id of a sign-in account that has no staff profile: left by an invite that failed and could not
 * be cleaned up, or one still being made. Null when there is none.
 */
async function leftoverAccount(email: string): Promise<string | null> {
  const { data, error } = await database().auth.admin.listUsers({ perPage: 1000 });
  if (error) {
    console.error('[staffManage] Could not list accounts:', error.message);
    return null;
  }
  return data.users.find(u => u.email?.toLowerCase() === email)?.id ?? null;
}

export async function inviteStaff(actor: Staff, input: unknown, ip: string | null): Promise<StaffRow> {
  requireManager(actor);
  const body = (input ?? {}) as Record<string, unknown>;

  const email = text(body.email).toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new StaffError('Enter a valid email address.', 400);

  const districtAdmin = actor.role === 'district_admin';
  if (districtAdmin && body.role !== 'camp_creator') throw new StaffError(ONLY_OWN_CREATORS, 403);
  if (body.role === 'super_admin') throw new StaffError(NO_NEW_SUPER, 403);
  const details = cleanDetails({
    fullName: body.fullName,
    mobile: body.mobile,
    role: body.role,
    district: districtAdmin ? actor.district : body.district,
  });

  if ((await readProfiles()).some(p => p.email?.toLowerCase() === email)) throw new StaffError(EXISTS, 409);
  await limitSender(actor);
  await record(actor, 'staff.invite', email, { role: details.role, district: details.district }, ip);

  const db = database();
  const { data, error } = await db.auth.admin.inviteUserByEmail(email);
  // A leftover account is finished rather than refused, so a retry always works
  const made = !error && data.user;
  const id = made ? data.user!.id : error?.code === 'email_exists' ? await leftoverAccount(email) : null;
  if (!id) {
    console.error('[staffManage] Invite failed:', error?.message);
    throw new StaffError(CANT_INVITE, 503);
  }

  // A confirmed account can ask for an ordinary sign-in code; the invite link is never used
  const confirmed = await db.auth.admin.updateUserById(id, { email_confirm: true });
  const saved = confirmed.error
    ? confirmed
    : await db.from('profiles').insert({ id, email, ...details, created_by: actor.id });
  if (saved.error) {
    // The profile is already there: a second request for the same person got in first. Keep the account
    if ((saved.error as { code?: string }).code === '23505') throw new StaffError(EXISTS, 409);
    console.error('[staffManage] Could not finish an invite:', saved.error.message);
    // Only an account this request made is removed
    if (made) {
      const removed = await db.auth.admin.deleteUser(id);
      if (removed.error) console.error('[staffManage] Could not remove the unfinished account:', removed.error.message);
    }
    throw new StaffError(CANT_INVITE, 503);
  }
  return toRow({ id, email, ...details, disabled_at: null, updated_at: '' });
}

export async function updateStaff(actor: Staff, id: string, input: unknown, ip: string | null): Promise<StaffRow> {
  const target = await findManaged(actor, id);
  const body = (input ?? {}) as Record<string, unknown>;

  const changesRole = body.role !== undefined && body.role !== target.role;
  const changesDistrict = body.district !== undefined && !sameDistrict(text(body.district), target.district);
  if (id === actor.id && (changesRole || body.disabled === true)) throw new StaffError("You can't change your own access.", 403);
  if (actor.role === 'district_admin' && (changesRole || changesDistrict)) throw new StaffError(ONLY_OWN_CREATORS, 403);
  if (changesRole && body.role === 'super_admin') throw new StaffError(NO_NEW_SUPER, 403);

  const details = cleanDetails({
    fullName: body.fullName ?? target.full_name,
    mobile: body.mobile ?? target.mobile ?? '',
    role: body.role ?? target.role,
    district: body.district ?? target.district,
  });
  const disabled_at =
    typeof body.disabled !== 'boolean' ? target.disabled_at : body.disabled ? target.disabled_at ?? new Date().toISOString() : null;

  const action =
    Boolean(disabled_at) === Boolean(target.disabled_at) ? 'staff.update' : disabled_at ? 'staff.disable' : 'staff.enable';
  await record(actor, action, id, { email: target.email, role: details.role, district: details.district }, ip);

  // Only what was asked for: writing back what was read would undo changes made since
  const changes: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.fullName !== undefined) changes.full_name = details.full_name;
  if (body.mobile !== undefined) changes.mobile = details.mobile;
  if (body.role !== undefined || body.district !== undefined) Object.assign(changes, { role: details.role, district: details.district });
  if (typeof body.disabled === 'boolean') changes.disabled_at = disabled_at;

  // The permission check above holds only for the account as it was read
  const { data, error } = await database()
    .from('profiles')
    .update(changes)
    .eq('id', id)
    .eq('updated_at', target.updated_at)
    .select('id');
  if (error) {
    if (error.message.includes('last_super_admin')) throw new StaffError('Keep at least one active super admin.', 409);
    console.error('[staffManage] Could not update a profile:', error.message);
    throw new StaffError(CANT_SAVE, 503);
  }
  if (!data?.length) throw new StaffError(CHANGED, 409);
  return toRow({ ...target, ...details, disabled_at });
}

/** Emails a fresh sign-in code; the template also carries the sign-in page address. */
export async function resendInvite(actor: Staff, id: string, ip: string | null): Promise<void> {
  const target = await findManaged(actor, id);
  if (target.disabled_at) throw new StaffError('Enable the account first.', 409);
  const auth = createAuthClient();
  if (!auth || !target.email) throw new StaffError(CANT_INVITE, 503);
  await limitSender(actor);
  // The same counter as sign-in codes for this address
  await limitEmail(`otp-to:${target.email}`, 10, 60);
  await record(actor, 'staff.resend', id, { email: target.email }, ip);
  const { error } = await auth.auth.signInWithOtp({ email: target.email, options: { shouldCreateUser: false } });
  if (error) {
    console.error('[staffManage] Resend failed:', error.message);
    throw new StaffError(CANT_INVITE, 503);
  }
}
