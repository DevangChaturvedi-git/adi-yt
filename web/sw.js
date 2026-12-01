/* adi@yt service worker. The app shell (code, styles, fonts) opens straight from this device;
   only the page itself checks the server for a new version. Never caches API calls or media. */
const V = 'adiyt-shell-79';
const ART = 'adiyt-art-2'; let artN = 0;
const trimArt = (c) => { if (++artN % 200) return; c.keys().then((ks) => { if (ks.length > 6000) ks.slice(0, ks.length - 5000).forEach((k) => c.delete(k)); }); };
const PRE = ['fonts/Geist-Variable.woff2', 'fonts/GeistMono-Variable.woff2', 'icon-192.png', 'manifest.webmanifest', 'vendor/shaka-ui.js'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(PRE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== ART).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
const put = (req, r) => { if (r && r.ok) { const c = r.clone(); caches.open(V).then((x) => x.put(req, c)); } return r; };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // album art, artist pictures and your playlist covers: kept on this device like a native player does, so each one crosses the network once
  if (e.request.method === 'GET' && u.origin === location.origin && (u.pathname === '/nd/rest/getCoverArt' || u.pathname.startsWith('/store/img/'))) {
    e.respondWith(caches.open(ART).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) { c.put(e.request, r.clone()); trimArt(c); } return r; }))));
    return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith('/adi/')) return;
  const page = e.request.mode === 'navigate' || /\/adi\/(index\.html)?$/.test(u.pathname);
  if (page) {
    // the page: fresh from the server when it answers within 2.5 s, otherwise the copy on this device
    const net = fetch(e.request).then((r) => put(e.request, r));
    e.respondWith(Promise.race([net, new Promise((res) => setTimeout(res, 2500))]).then((r) => r || caches.match(e.request, { ignoreSearch: true }).then((c) => c || net)).catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  // versioned files (?v=N), fonts and vendor code never change under the same URL: serve from this device
  e.respondWith(caches.match(e.request).then((c) => c || fetch(e.request).then((r) => put(e.request, r))));
});
