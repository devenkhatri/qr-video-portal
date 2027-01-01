/** Runs the camp screens' service worker (public/camp-sw.js) against a fake network and cache. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://portal.test';
const PAGE = '<link href="/_next/static/css/a.css"><script src="/_next/static/chunks/a.js"></script>';
const CSS = '@font-face{src:url(/_next/static/media/font.woff2)}';
const site: Record<string, () => Response> = {
  '/camp': () => new Response(PAGE),
  '/_next/static/css/a.css': () => new Response(CSS),
  '/_next/static/chunks/a.js': () => new Response('a()'),
  '/_next/static/media/font.woff2': () => new Response('font'),
};

const pathOf = (request: string | { url: string }) => new URL(typeof request === 'string' ? request : request.url, ORIGIN).pathname;

function worker() {
  const listeners: Record<string, (event: any) => void> = {};
  const stored = new Map<string, Response>();
  const network = { answers: { ...site }, down: false, hang: false };
  const cache = {
    match: async (request: any) => stored.get(pathOf(request))?.clone(),
    put: async (request: any, response: Response) => void stored.set(pathOf(request), response),
  };
  const context = createContext({
    URL,
    Response,
    Promise,
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    caches: { open: async () => cache, keys: async () => [], delete: async () => true },
    fetch: (request: any) => {
      if (network.hang) return new Promise(() => {});
      if (network.down) return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(network.answers[pathOf(request)]?.() ?? new Response('', { status: 404 }));
    },
    self: {
      location: new URL(ORIGIN),
      addEventListener: (type: string, listener: (event: any) => void) => (listeners[type] = listener),
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    },
  });
  runInContext(readFileSync(join(process.cwd(), 'public/camp-sw.js'), 'utf8'), context);

  const install = async () => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.install({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  /** What the worker answers with, or null when it leaves the request to the browser. */
  function ask(path: string, { mode = 'navigate', method = 'GET' } = {}) {
    let reply: Promise<Response> | null = null;
    const background: Promise<unknown>[] = [];
    listeners.fetch({
      request: { url: ORIGIN + path, mode, method },
      respondWith: (p: Promise<Response>) => (reply = p),
      waitUntil: (p: Promise<unknown>) => background.push(p),
    });
    return { reply: reply as Promise<Response> | null, settled: () => Promise.all(background) };
  }
  const text = async (path: string) => stored.get(path)?.clone().text();
  return { install, ask, text, stored, network };
}

describe('the camp service worker', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('stores the page and the files it names when installed', async () => {
    const sw = worker();
    await sw.install();
    expect([...sw.stored.keys()].sort()).toEqual(Object.keys(site).sort());
  });

  it('keeps the old page when one new file cannot be fetched', async () => {
    const sw = worker();
    await sw.install();
    sw.network.answers['/camp'] = () => new Response('<script src="/_next/static/chunks/new.js"></script>');
    await sw.ask('/camp').settled();
    expect(await sw.text('/camp')).toBe(PAGE);
  });

  it('replaces the page once all its new files are stored', async () => {
    const sw = worker();
    await sw.install();
    const next = '<script src="/_next/static/chunks/new.js"></script>';
    sw.network.answers['/camp'] = () => new Response(next);
    sw.network.answers['/_next/static/chunks/new.js'] = () => new Response('b()');
    await sw.ask('/camp').settled();
    expect(await sw.text('/camp')).toBe(next);
  });

  it('serves the stored page when the network fails', async () => {
    const sw = worker();
    await sw.install();
    sw.network.down = true;
    expect(await (await sw.ask('/camp?from=home').reply)!.text()).toBe(PAGE);
  });

  it('serves the stored page when the network takes over 4 seconds', async () => {
    const sw = worker();
    await sw.install();
    sw.network.hang = true;
    let answered = '';
    void sw.ask('/camp').reply!.then(async r => (answered = await r.text()));
    await vi.advanceTimersByTimeAsync(3999);
    expect(answered).toBe('');
    await vi.advanceTimersByTimeAsync(1);
    expect(answered).toBe(PAGE);
  });

  it('does not store an error page or the sign-in page of a public Wi-Fi', async () => {
    const sw = worker();
    await sw.install();
    for (const answer of [() => new Response('broken', { status: 500 }), () => new Response('<h1>Log in to Wi-Fi</h1>')]) {
      sw.network.answers['/camp'] = answer;
      await sw.ask('/camp').settled();
      expect(await sw.text('/camp')).toBe(PAGE);
    }
  });

  it('serves a stored file without the network', async () => {
    const sw = worker();
    await sw.install();
    sw.network.down = true;
    const { reply } = sw.ask('/_next/static/chunks/a.js', { mode: 'no-cors' });
    expect(await (await reply)!.text()).toBe('a()');
  });

  it('leaves API calls, other pages and writes alone', async () => {
    const sw = worker();
    for (const path of ['/api/camp/camps?as=u1', '/', '/camp/staff', '/admin/login']) {
      expect(sw.ask(path).reply, path).toBeNull();
    }
    expect(sw.ask('/camp', { method: 'POST' }).reply).toBeNull();
    expect(sw.ask('/api/camp/me', { mode: 'cors' }).reply).toBeNull();
  });
});
