import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const vercelConfig = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8'));

describe('Vercel deployment config', () => {
  // The Supabase database is in Mumbai. Without this, Vercel runs server code in Washington DC (iad1):
  // every database call crosses the world twice, and reader data passes through the US.
  it('runs server functions in Mumbai, next to the database', () => {
    expect(vercelConfig.regions).toEqual(['bom1']);
  });

  it('keeps the daily WhatsApp schedule', () => {
    expect(vercelConfig.schedules?.['whatsapp-send-due']?.path).toBe('/api/whatsapp/send-due');
  });
});
