import { randomBytes } from 'crypto';
import { SessionOptions } from 'iron-session';

/** Who signed in with their own account, and when. Times are in milliseconds. */
export interface StaffSession {
  id: string;
  email: string;
  signedInAt: number;
  lastSeenAt: number;
}

export interface SessionData {
  isAdmin?: boolean; // the shared password; removed once every admin signs in by email
  staff?: StaffSession;
}

export const SESSION_MAX_MS = 8 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;

export function staffSessionLive(s: StaffSession | undefined, now = Date.now()): boolean {
  return Boolean(s) && now - s!.signedInAt < SESSION_MAX_MS && now - s!.lastSeenAt < SESSION_IDLE_MS;
}

/** For showing the admin link only. Anything that reads or changes data uses isAdminRequest(). */
export function isSignedIn(data: SessionData, now = Date.now()): boolean {
  return Boolean(data.isAdmin) || staffSessionLive(data.staff, now);
}

let fallbackSecret: string | undefined;

/**
 * Does not throw without SESSION_SECRET: reader pages read the session too. In production it uses a
 * random secret instead, so nobody can forge a session (admins are signed out on each restart).
 */
function secret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.NODE_ENV !== 'production') return 'complex_password_at_least_32_characters_long_default';
  if (!fallbackSecret) {
    console.error('[session] SESSION_SECRET is not set. Admin sign-ins will not survive a restart.');
    fallbackSecret = randomBytes(32).toString('hex');
  }
  return fallbackSecret;
}

export const sessionOptions: SessionOptions = {
  get password() {
    return secret();
  },
  cookieName: 'qr_portal_admin_session',
  cookieOptions: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: SESSION_MAX_MS / 1000,
  },
};
