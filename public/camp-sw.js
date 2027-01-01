/*
 * Keeps the camp screen openable without internet (DRNT-56). It covers /camp only, and stores the
 * page and the built files it names. Nothing from /api/ is ever stored: camp data is kept by the app.
 */
const CACHE = 'camp-shell-v1';
const SHELL = '/camp';

const filesNamedIn = text => [...new Set(text.match(/\/_next\/static\/[^"'\\)\s]+/g) ?? [])];

async function keep(cache, file) {
  const stored = await cache.match(file);
  if (stored) return stored;
  const response = await fetch(file);
  if (!response.ok) throw new Error(`Could not fetch ${file}`);
  await cache.put(file, response.clone());
  return response;
}

/** The page is stored last, so a half-finished update never replaces a copy that works. */
async function storeShell() {
  const page = await fetch(SHELL, { cache: 'reload' });
  if (!page.ok || page.redirected) return;
  const files = filesNamedIn(await page.clone().text());
  // The sign-in page of a public Wi-Fi also answers 200, and names none of our files
  if (!files.length) return;
  const cache = await caches.open(CACHE);
  for (const file of files) {
    const response = await keep(cache, file);
    // Fonts are named in the stylesheets, not in the page
    if (file.endsWith('.css')) {
      for (const font of filesNamedIn(await response.text())) await keep(cache, font);
    }
  }
  await cache.put(SHELL, page);
}

/**
 * The stored page, at once: it is complete. A newer one from the network could arrive while its files
 * still cannot, on a weak signal, so it is used only after all of it has been stored.
 */
async function openShell(request) {
  const stored = await (await caches.open(CACHE)).match(SHELL);
  return stored ?? fetch(request);
}

async function storedFirst(request) {
  return keep(await caches.open(CACHE), request);
}

self.addEventListener('install', event => {
  event.waitUntil(storeShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(names => Promise.all(names.filter(n => n.startsWith('camp-shell-') && n !== CACHE).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(storedFirst(request));
  } else if (request.mode === 'navigate' && url.pathname === SHELL) {
    event.respondWith(openShell(request));
    // Refresh the stored copy for next time; a failure leaves the old one
    event.waitUntil(storeShell().catch(() => {}));
  }
});
