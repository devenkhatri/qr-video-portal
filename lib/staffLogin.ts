import { hitRateLimit, logAdminAudit } from '@/lib/apiLog';
import { readStaffProfile, type Role } from '@/lib/staffAuth';
import { createAuthClient, getSupabase } from '@/lib/supabase';

/** Staff sign-in with a code Supabase emails. No account is ever created here. */
export class LoginError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const CANT_SEND = "We couldn't send the code. Try again in a few minutes.";
const CANT_SIGN_IN = "We couldn't sign you in. Try again in a few minutes.";
const TOO_MANY = 'Too many attempts. Wait a while and try again.';

// What Supabase answers for an email with no account. Treated as sent, so nobody can test who is staff.
// The last one is Supabase's one-code-a-minute rule, which only an existing account can run into.
const SAME_AS_SENT = ['otp_disabled', 'signup_disabled', 'over_email_send_rate_limit'];

function cleanEmail(value: unknown): string {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new LoginError('Enter a valid email address.', 400);
  }
  return email;
}

type Limit = [perMinute: number, perDay: number];

/**
 * Counted in this order, stopping at the first one over: the address, the email from that address,
 * then the email overall. A blocked address so never counts against the person it is aiming at, and
 * one address alone cannot use up their allowance.
 */
async function limit(
  name: string,
  email: string,
  ip: string | null,
  limits: { address: Limit; emailFromAddress: Limit; email: Limit },
  unavailable: string
) {
  const checks: [string, Limit][] = [
    ...(ip ? [[`${name}-ip:${ip}`, limits.address] as [string, Limit]] : []),
    // Each counter has its own prefix, and an email cannot contain a space: no input can name another's counter
    [`${name}-from:${email} ${ip ?? 'unknown'}`, limits.emailFromAddress],
    [`${name}-to:${email}`, limits.email],
  ];
  for (const [key, [perMinute, perDay]] of checks) {
    const count = await hitRateLimit(key);
    if (!count) throw new LoginError(unavailable, 503);
    if (count.minCount > perMinute || count.dayCount > perDay) throw new LoginError(TOO_MANY, 429);
  }
}

const SEND_LIMITS = { address: [10, 50] as Limit, emailFromAddress: [3, 20] as Limit, email: [10, 60] as Limit };
const TRY_LIMITS = { address: [10, 100] as Limit, emailFromAddress: [5, 30] as Limit, email: [20, 100] as Limit };

export async function sendCode(emailInput: unknown, ip: string | null): Promise<void> {
  const email = cleanEmail(emailInput);
  const auth = createAuthClient();
  if (!auth || !getSupabase()) throw new LoginError(CANT_SEND, 503);
  await limit('otp', email, ip, SEND_LIMITS, CANT_SEND);

  const { error } = await auth.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (!error) return;
  // Logged either way: this is also how Supabase reports its own hourly email limit
  console.error('[staffLogin] No code sent:', error.message);
  if (!SAME_AS_SENT.includes(error.code ?? '')) throw new LoginError(CANT_SEND, 503);
}

export async function verifyCode(emailInput: unknown, codeInput: unknown, ip: string | null): Promise<{ id: string; email: string; role: Role }> {
  const email = cleanEmail(emailInput);
  const token = typeof codeInput === 'string' ? codeInput.replace(/\s/g, '') : '';
  if (!/^\d{6,10}$/.test(token)) throw new LoginError('Enter the code from the email.', 400);
  const auth = createAuthClient();
  if (!auth || !getSupabase()) throw new LoginError(CANT_SIGN_IN, 503);
  await limit('otp-try', email, ip, TRY_LIMITS, CANT_SIGN_IN);

  const { data, error } = await auth.auth.verifyOtp({ email, token, type: 'email' });
  if (error || !data.user) {
    // No status, or a 5xx, is Supabase failing, not a wrong code
    if (error && !(error.status && error.status < 500)) {
      console.error('[staffLogin] Could not check a code:', error.message);
      throw new LoginError(CANT_SIGN_IN, 503);
    }
    if (error?.status === 429) throw new LoginError(TOO_MANY, 429);
    throw new LoginError('That code is wrong or has expired.', 401);
  }

  const { id } = data.user;
  const profile = await readStaffProfile(id);
  if (!profile) throw new LoginError("This account doesn't have staff access.", 403);
  await logAdminAudit({
    action: 'staff.sign_in',
    targetType: 'staff',
    targetId: id,
    ip,
    actor: { actorId: id, actorEmail: email },
  });
  return { id, email, role: profile.role };
}
