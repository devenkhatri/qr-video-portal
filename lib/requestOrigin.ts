import { headers } from 'next/headers';

/**
 * The origin the visitor is actually on (e.g. https://example.org or http://localhost:3000),
 * read from the request, so docs and links stay correct on previews, custom domains and
 * other hosts. Server components only; calling it makes the page dynamic.
 * Falls back to NEXT_PUBLIC_APP_URL when there is no Host header.
 */
export async function getRequestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  if (!host) return (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const proto = h.get('x-forwarded-proto')?.split(',')[0].trim() || (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}
