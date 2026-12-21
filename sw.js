/* Service Worker: Schul-Handbuch, Version 6
   - App-Dateien: sofort aus dem Cache, im Hintergrund aktualisieren.
   - Tailwind und Lucide (feste Versionen): Pflicht-Cache, Cache zuerst.
   Bei neuer App-Version den Namen von CACHE erhöhen (z. B. v7). */
const CACHE = 'schul-handbuch-v6';

const CORE = ['./', 'index.html'];
const OPTIONAL = ['manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

const CDN = [
  'https://cdn.tailwindcss.com/3.4.17',
  'https://cdn.jsdelivr.net/npm/lucide@0.468.0/dist/umd/lucide.min.js'
];

/* Holt eine CDN-Datei (erst mit CORS, dann ohne) und legt sie fest im Cache ab. */
async function cacheCdn(cache, url) {
  for (const mode of ['cors', 'no-cors']) {
    try {
      const res = await fetch(url, { mode, cache: 'reload' });
      if (res.ok || res.type === 'opaque') {
        await cache.put(url, res);
        return true;
      }
    } catch (e) { /* nächster Versuch */ }
  }
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map((u) => cache.add(new Request(u, { cache: 'reload' }))));
    await Promise.allSettled(OPTIONAL.map((u) => cache.add(new Request(u, { cache: 'reload' }))));
    const ok = await Promise.all(CDN.map((u) => cacheCdn(cache, u)));
    /* Ohne Tailwind und Lucide wäre die App offline unbrauchbar:
       Installation abbrechen, die alte Version bleibt aktiv, nächster Versuch beim nächsten Start. */
    if (ok.includes(false)) throw new Error('CDN-Dateien konnten nicht gespeichert werden');
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  /* Feste CDN-Versionen: immer zuerst aus dem Cache */
  if (CDN.includes(req.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req.url);
      if (hit) return hit;
      const res = await fetch(req).catch(() => null);
      if (res && (res.ok || res.type === 'opaque')) cache.put(req.url, res.clone());
      return res || Response.error();
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });

    const network = fetch(req)
      .then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(network);
      return cached;
    }

    const res = await network;
    if (res) return res;

    if (req.mode === 'navigate') {
      return (await cache.match('index.html')) || (await cache.match('./')) || Response.error();
    }
    return Response.error();
  })());
});
