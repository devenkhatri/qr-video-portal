import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The real lib/sheets.ts with a counting stand-in for googleapis: no network, no real credentials
const created: unknown[] = [];

async function loadSheets() {
  vi.resetModules();
  created.length = 0;
  vi.doMock('googleapis', () => ({
    google: {
      auth: { GoogleAuth: class { constructor(public options: unknown) { created.push(this); } } },
      sheets: ({ auth }: { auth: unknown }) => ({ auth }),
    },
  }));
  return vi.importActual<typeof import('@/lib/sheets')>('@/lib/sheets');
}

describe('the Google Sheets sign-in', () => {
  beforeEach(() => {
    vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_EMAIL', 'bot@example.invalid');
    vi.stubEnv('GOOGLE_PRIVATE_KEY', 'line1\\nline2');
  });
  afterEach(() => {
    vi.doUnmock('googleapis');
    vi.unstubAllEnvs();
  });

  it('reuses one auth client, so its access token is reused until it expires', async () => {
    const { getSheetsClient } = await loadSheets();
    const first = getSheetsClient() as unknown as { auth: unknown };
    const second = getSheetsClient() as unknown as { auth: unknown };
    expect(created).toHaveLength(1);
    expect(second.auth).toBe(first.auth);
  });

  it('signs in with the service account and turns the key\'s \\n into line breaks', async () => {
    const { getSheetsClient } = await loadSheets();
    getSheetsClient();
    expect((created[0] as { options: unknown }).options).toEqual({
      credentials: { client_email: 'bot@example.invalid', private_key: 'line1\nline2' },
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
  });
});
