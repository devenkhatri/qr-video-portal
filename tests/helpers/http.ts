import { NextRequest } from 'next/server';

export function request(
  path: string,
  opts: { method?: string; body?: unknown; cookies?: Record<string, string>; headers?: Record<string, string> } = {}
): NextRequest {
  const headers = new Headers(opts.headers);
  if (opts.cookies) {
    headers.set('cookie', Object.entries(opts.cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; '));
  }
  if (opts.body !== undefined) headers.set('content-type', 'application/json');
  return new NextRequest(`http://localhost${path}`, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}
