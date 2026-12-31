import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSignedIn, sessionOptions, staffSessionLive, type SessionData } from '@/lib/session';

const HOUR = 3_600_000;
const signedIn = { id: 'u1', email: 'a@x.in', signedInAt: 0, lastSeenAt: 0 };

afterEach(() => vi.unstubAllEnvs());

describe('staff session limits', () => {
  it('ends after 2 hours idle', () => {
    expect(staffSessionLive(signedIn, 2 * HOUR - 1)).toBe(true);
    expect(staffSessionLive(signedIn, 2 * HOUR)).toBe(false);
  });

  it('ends 8 hours after sign-in, however busy it was', () => {
    expect(staffSessionLive({ ...signedIn, lastSeenAt: 8 * HOUR - 1 }, 8 * HOUR - 1)).toBe(true);
    expect(staffSessionLive({ ...signedIn, lastSeenAt: 8 * HOUR }, 8 * HOUR)).toBe(false);
  });

  it('is not live without a staff sign-in', () => {
    expect(staffSessionLive(undefined)).toBe(false);
  });

  it('shows the admin link for a live staff sign-in only', () => {
    expect(isSignedIn({})).toBe(false);
    expect(isSignedIn({ isAdmin: true } as SessionData)).toBe(false); // the old password cookie
    expect(isSignedIn({ staff: signedIn }, HOUR)).toBe(true);
    expect(isSignedIn({ staff: signedIn }, 3 * HOUR)).toBe(false);
  });
});

describe('session secret', () => {
  it('never uses the built-in default in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SESSION_SECRET', '');
    const password = sessionOptions.password as string;
    expect(password).not.toBe('complex_password_at_least_32_characters_long_default');
    // Read when used, not when the module loaded
    expect(password).not.toBe('test_session_secret_at_least_32_characters');
    expect(password.length).toBeGreaterThanOrEqual(32);
    // The same for the life of the process, or no session could be read back
    expect(sessionOptions.password).toBe(password);
  });

  it('uses SESSION_SECRET when it is set', () => {
    vi.stubEnv('SESSION_SECRET', 'a-configured-secret-of-32-characters!!');
    expect(sessionOptions.password).toBe('a-configured-secret-of-32-characters!!');
  });
});
