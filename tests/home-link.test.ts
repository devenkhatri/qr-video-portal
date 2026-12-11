import { afterEach, describe, expect, it, vi } from 'vitest';
import { homeHref } from '@/lib/homeLink';
import { readRegistered } from '@/lib/useRegistrationGate';

/** A reader's device: its cookie string and what localStorage holds ('blocked' = storage throws). */
const device = (cookie: string, stored: string | null) => {
  vi.stubGlobal('document', { cookie });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => {
      if (stored === 'blocked') throw new Error('blocked');
      return key === 'user_registered' ? stored : null;
    },
  });
};

afterEach(() => vi.unstubAllGlobals());

describe('homeHref', () => {
  it('sends signed-in readers to /start in their language', () => {
    expect(homeHref(true, 'hi')).toBe('/start?lang=hi');
    expect(homeHref(true)).toBe('/start');
  });

  it('keeps everyone else on the home page', () => {
    expect(homeHref(false, 'hi')).toBe('/');
    expect(homeHref(false)).toBe('/');
  });
});

describe('readRegistered', () => {
  it.each([
    ['cookie only', 'qr_user_registered=true', null, true],
    ['localStorage only', '', 'true', true],
    ['neither', '', null, false],
    ['values other than true', 'qr_user_registered=false', '', false],
    ['storage blocked, cookie set', 'qr_user_registered=true', 'blocked', true],
    ['storage blocked, no cookie', '', 'blocked', false],
    ['admin session only', 'qr_portal_admin_session=abc', null, false],
  ])('%s', (_, cookie, stored, expected) => {
    device(cookie, stored);
    expect(readRegistered()).toBe(expected);
  });
});
