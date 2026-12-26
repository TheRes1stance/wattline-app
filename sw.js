/**
 * The service worker: Wattline without the internet after the first load (spec, «Платформа и технологии»).
 * Plain JavaScript, not built by Vite: tools/pwa.mjs copies it to build/pages/sw.js after the build, with the
 * build's files and a cache name that changes with any of their bytes, so a new build is a new service worker.
 *
 * - install: every file of the build into its own cache (past the browser's HTTP cache: GitHub Pages keeps files
 *   for 10 minutes);
 * - activate: at once, without waiting for the open windows to close. A page already open keeps the code it has
 *   loaded (one script, one style sheet; the fonts keep their names from build to build), and a ride is never
 *   changed under the rider: the next load takes the new build. Caches of older builds go; only the app's own
 *   (`wattline-`): the origin is shared with the owner's other apps;
 * - the page (navigation): the network first, so a reload while online always takes the latest build; offline,
 *   or no answer in 3 s, the cached one;
 * - everything else of this origin: the cache first, then the network.
 */
const CACHE = "wattline-0.38.1-3fe85de195";
const FILES = ["assets/index-BumBQ7sM.css","assets/index-EckkHkeD.js","demo/index.html","favicon.svg","fonts/LICENSE.md","fonts/barlow-condensed-500.woff2","fonts/barlow-condensed-600.woff2","fonts/inter-cyrillic.woff2","fonts/inter-latin.woff2","icons/icon-192.png","icons/icon-512.png","icons/maskable-192.png","icons/maskable-512.png","index.html","manifest.webmanifest"];
/** How long a page load waits for the network before taking the cached page. */
const NETWORK_WAIT_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((name) => name.startsWith('wattline-') && name !== CACHE);
      await Promise.all(old.map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(request.mode === 'navigate' ? page(request) : file(request));
});

/** The page: the network's if it answers in time, else the cached index.html. */
async function page(request) {
  // …/demo has a little page of its own (public/demo/), which sends on to the app: the app's page would not load there.
  const name = /\/demo\/?$/.test(new URL(request.url).pathname) ? 'demo/index.html' : 'index.html';
  const cached = () => caches.match(new URL(name, self.registration.scope).href, { cacheName: CACHE });
  const network = fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(
    // A page that came through a redirect cannot answer a navigation as it is.
    (response) => (response.redirected ? new Response(response.body, response) : response),
  );
  let timer;
  const late = new Promise((resolve) => (timer = setTimeout(resolve, NETWORK_WAIT_MS, null)));
  try {
    const response = await Promise.race([network.catch(() => null), late]);
    // A server error is no page either: offline-like, the cached one is better.
    if (response && response.ok) return response;
    return (await cached()) ?? response ?? network;
  } finally {
    clearTimeout(timer);
  }
}

/** A file: from any of the app's caches (a page of the build before keeps its fonts), else from the network. */
async function file(request) {
  return (await caches.match(request)) ?? fetch(request);
}
