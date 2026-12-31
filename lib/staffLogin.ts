import { hitRateLimit, logAdminAudit } from '@/lib/apiLog';
import { isActiveSuperAdmin } from '@/lib/staffAuth';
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
const UNKNOWN_EMAIL = ['otp_disabled', 'signup_disabled'];

function cleanEmail(value: unknown): string {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new LoginError('Enter a valid email address.', 400);
  }
  return email;
}

async function limit(key: string, perMinute: number, perDay: number, unavailable: string) {
  const count = await hitRateLimit(key);
  if (!count) throw new LoginError(unavailable, 503);
  if (count.minCount > perMinute || count.dayCount > perDay) throw new LoginError(TOO_MANY, 429);
}

export async function sendCode(emailInput: unknown, ip: string | null): Promise<void> {
  const email = cleanEmail(emailInput);
  const auth = createAuthClient();
  if (!auth || !getSupabase()) throw new LoginError(CANT_SEND, 503);
  await limit(`otp:${email}`, 3, 20, CANT_SEND);
  if (ip) await limit(`otp-ip:${ip}`, 10, 50, CANT_SEND);

  const { error } = await auth.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error && !UNKNOWN_EMAIL.includes(error.code ?? '')) {
    console.error('[staffLogin] Could not send a code:', error.message);
    throw new LoginError(CANT_SEND, 503);
  }
}

export async function verifyCode(emailInput: unknown, codeInput: unknown, ip: string | null): Promise<{ id: string; email: string }> {
  const email = cleanEmail(emailInput);
  const token = typeof codeInput === 'string' ? codeInput.replace(/\s/g, '') : '';
  if (!/^\d{6,10}$/.test(token)) throw new LoginError('Enter the code from the email.', 400);
  const auth = createAuthClient();
  if (!auth || !getSupabase()) throw new LoginError(CANT_SIGN_IN, 503);
  await limit(`otp-try:${email}`, 5, 30, CANT_SIGN_IN);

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
  if (!(await isActiveSuperAdmin(id))) throw new LoginError("This account doesn't have admin access.", 403);
  await logAdminAudit({
    action: 'staff.sign_in',
    targetType: 'staff',
    targetId: id,
    ip,
    actor: { actorId: id, actorEmail: email },
  });
  return { id, email };
}
