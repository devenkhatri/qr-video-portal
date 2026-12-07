/**
 * Runs before every test file. Its job is to make sure no test can touch real data:
 * Google Sheets is replaced by an in-memory fake, Supabase is unconfigured and the network is blocked.
 */
import { beforeEach, vi } from 'vitest';
import { fakeSheet } from './helpers/fakeSheets';

process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = 'test@example.invalid';
process.env.GOOGLE_PRIVATE_KEY = 'not-a-key';
process.env.GOOGLE_SHEET_ID = 'test-sheet';
process.env.ADMIN_PASSWORD = 'test-password';
process.env.SESSION_SECRET = 'test_session_secret_at_least_32_characters';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.CLIENT_IP_HEADER;

vi.mock('@/lib/sheets', async importOriginal => {
  const real = await importOriginal<typeof import('@/lib/sheets')>();
  const { fakeSheet } = await import('./helpers/fakeSheets');
  return { ...real, SHEET_ID: 'test-sheet', getSheetsClient: () => fakeSheet.client };
});

beforeEach(() => {
  fakeSheet.reset();
  vi.stubGlobal('fetch', () => Promise.reject(new Error('Tests must not use the network')));
  // The app logs expected failures; keep the test output readable
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
