/* 離線快取：網路優先，連不上才用快取（避免更新被舊快取卡住）。
   CACHE 的 __BUILD__ 會在部署時（.github/workflows/pages.yml）換成 commit 短碼，每次部署就是新快取。
   本機開發時維持 __BUILD__ 即可。 */
const CACHE = 'jhq-__BUILD__';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('jhq-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, {ignoreSearch: true}).then(hit => hit
        || (req.mode === 'navigate' ? caches.match(new URL('index.html', self.registration.scope).href, {ignoreSearch: true}) : undefined)
        || Response.error()))
  );
});
