// Service worker: simpan berkas aplikasi supaya bisa dibuka tanpa internet.
// Naikkan VERSI setiap kali berkas aplikasi berubah.
const VERSI = 'studio-konten-v3';
const BERKAS = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest',
  'js/angka.js', 'js/app.js', 'js/backup.js', 'js/ctx.js', 'js/engine.js', 'js/katalog.js', 'js/mp4.js', 'js/pembuka.js', 'js/sample.js', 'js/store.js', 'js/takarir.js', 'js/ui.js', 'js/view-angka.js', 'js/view-home.js', 'js/view-katalog.js', 'js/view-pembuka.js', 'js/view-takarir.js', 'js/webm.js', 'js/zip.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSI)
      .then((c) => c.addAll(BERKAS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('studio-konten-') && k !== VERSI).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Jaringan dulu supaya versi baru cepat sampai; jatuh ke cache saat offline.
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSI).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html')))
  );
});
