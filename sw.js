// Offline support. App files: network first, so updates arrive. Firebase SDK: cache first.
const CACHE = 'planner-v1';
const FILES = ['./', 'index.html', 'styles.css', 'manifest.json', 'icon-192.png', 'icon-512.png',
  ...['app', 'db', 'dates', 'deen', 'deen-more', 'dunya', 'dunya-more', 'views', 'menu', 'pin', 'backup', 'cloud', 'firebase-config'].map(n => `${n}.js`)];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

async function save(request, response) {
  if (response.ok) await (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

self.addEventListener('fetch', e => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET') return;
  if (url.href.startsWith('https://www.gstatic.com/firebasejs/')) {
    e.respondWith(caches.match(request).then(hit => hit ?? fetch(request).then(r => save(request, r))));
  } else if (url.origin === location.origin) {
    e.respondWith(fetch(request.url, { cache: 'no-cache', signal: AbortSignal.timeout(4000) })
      .then(r => save(request, r))
      .catch(async () => await caches.match(request, { ignoreSearch: true }) ?? Response.error()));
  }
});
