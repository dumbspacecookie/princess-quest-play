/* Princess Quest offline cache (only used when the folder is served over https,
   e.g. installed on a Chromebook). Opening PrincessQuest.html straight off disk
   never touches this file.

   The game page is fetched from the network first so an updated upload is picked
   up on the next launch with internet; with no internet the saved copy is used.
   The saved copy is also used when the host answers with its sign-in page instead
   of the game (a private address whose sign-in has expired), so a child never
   lands on a login screen. Saves live in the browser's localStorage and are
   never touched here. */
const CACHE = 'princess-quest-v2';
const FILES = [
  './',
  'PrincessQuest.html',
  'index.html',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
];

// A response that arrived through a redirect (some hosts send PrincessQuest.html
// to /PrincessQuest) cannot answer a page load; a copy without that mark can.
function clean(res) {
  if (!res.redirected) return res;
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
}
const sameOrigin = res => new URL(res.url).origin === self.location.origin;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      // One missing optional file must not stop the game itself being saved.
      .then(cache => Promise.all(FILES.map(f =>
        fetch(f).then(res => (res.ok && sameOrigin(res)) ? cache.put(f, clean(res)) : null).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function saved(req) {
  return caches.match(req, { ignoreSearch: true })
    .then(hit => hit || (req.mode === 'navigate' ? caches.match('PrincessQuest.html') : undefined));
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const page = req.mode === 'navigate';
  event.respondWith(
    // A page load is fetched by address so redirects are followed here: one that
    // stays on this site is the game, one that leaves it is a sign-in page.
    (page ? fetch(req.url, { credentials: 'same-origin' }) : fetch(req))
      .then(res => {
        if (res && res.ok && sameOrigin(res)) {
          const out = clean(res);
          const copy = out.clone();
          caches.open(CACHE).then(cache => cache.put(req, copy));
          return out;
        }
        if (!page) return res;
        throw new Error('not the game');
      })
      .catch(() => saved(req).then(hit => hit || (page ? fetch(req) : Response.error())))
  );
});
