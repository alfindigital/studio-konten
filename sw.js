// Service worker: simpan berkas aplikasi supaya bisa dibuka tanpa internet.
// Naikkan VERSI setiap kali berkas aplikasi atau daftar halaman berubah.
const VERSI = 'studio-konten-v5';
const BERKAS = [
  '/', '/cek-takarir-srt/', '/banding-pembuka-video/', '/foto-katalog-produk/',
  '/animasi-perbandingan-angka/',
  '/manifest.webmanifest', '/css/style.css', '/js/angka.js', '/js/app.js', '/js/backup.js',
  '/js/beranda.js', '/js/ctx.js', '/js/engine.js', '/js/geser.js', '/js/katalog.js', '/js/mp4.js',
  '/js/view-geser.js',
  '/js/pembuka.js', '/js/sample.js', '/js/store.js', '/js/takarir.js', '/js/ui.js',
  '/js/view-angka.js', '/js/view-home.js', '/js/view-katalog.js', '/js/view-pembuka.js', '/js/view-takarir.js',
  '/js/webm.js', '/js/zip.js',
  '/icons/apple-touch-icon.png', '/icons/favicon-32.png', '/icons/icon-192.png', '/icons/icon-512.png',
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
      .catch(async () => {
        // Hanya dari versi ini, supaya halaman dan skripnya selalu sepasang.
        const c = await caches.open(VERSI);
        return (await c.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' && (await c.match('/'))) || Response.error();
      })
  );
});
