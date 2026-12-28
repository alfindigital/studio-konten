// Aturan keras proyek, diperiksa otomatis.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const list = (dir) => readdirSync(new URL(dir + '/', root)).map((f) => `${dir}/${f}`);
const js = list('js');
const src = readdirSync(new URL('src/', root), { recursive: true }).filter((f) => /\.\w+$/.test(f)).map((f) => `src/${f.replaceAll('\\', '/')}`);
// Halaman jadi. Alamat situs sendiri dan schema.org di dalamnya cuma keterangan, bukan permintaan keluar.
const HALAMAN = 'dist/index.html';
const tanpaAlamatSendiri = (f) => read(f).replaceAll(/https:\/\/studio-konten\.pages\.dev|https:\/\/schema\.org/g, '');
const all = [...js, ...src, 'astro.config.mjs', HALAMAN, ...list('css'), ...list('tests'), ...list('tools'), 'sw.js', 'manifest.webmanifest', '_headers', 'README.md', 'package.json', 'LICENSE'];

test('tidak ada innerHTML, eval, penulisan HTML mentah, atau atribut style', () => {
  for (const f of js) assert.doesNotMatch(read(f), /innerHTML|outerHTML|insertAdjacentHTML|DOMParser|document\.write|\beval\(|new Function|[{,]\s*style:|setAttribute\(['"]style/, f);
});

test('tidak ada em dash di berkas mana pun', () => {
  for (const f of all) assert.ok(!read(f).includes('\u2014'), f);
});

test('tidak ada permintaan keluar, alamat luar, huruf luar, atau pelacak', () => {
  for (const f of [...js, ...list('css'), HALAMAN, 'manifest.webmanifest']) {
    assert.deepEqual(tanpaAlamatSendiri(f).match(/https?:\/\/[^\s'"`)]+/g) || [], [], f);
    assert.doesNotMatch(read(f), /XMLHttpRequest|sendBeacon|WebSocket|EventSource|\bfetch\(|@import|url\(/, f);
  }
});

test('CSP ketat di halaman dan header', () => {
  const want = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'";
  assert.ok(read(HALAMAN).includes(`content="${want}"`));
  assert.ok(read('_headers').includes(`Content-Security-Policy: ${want}; frame-ancestors 'none'`));
  assert.doesNotMatch(read(HALAMAN), /<script(?![^>]*(?:src=|ld\+json))|\son\w+=|\sstyle=/);
});

test('service worker menyimpan semua berkas aplikasi', () => {
  const sw = read('sw.js');
  for (const f of [...js, 'css/style.css', 'manifest.webmanifest', ...list('icons')]) assert.ok(sw.includes(`'/${f}'`), f);
});

test('logika murni tidak menyentuh halaman atau penyimpanan', () => {
  for (const f of ['takarir', 'geser', 'pembuka', 'katalog', 'angka', 'zip', 'webm', 'mp4', 'backup', 'store']) {
    assert.doesNotMatch(read(`js/${f}.js`), /\bdocument\.|\bwindow\.|\blocalStorage\.\w|from '\.\/(ui|ctx|view-|engine)/, f);
  }
});

test('geser waktu hanya membuat salinan unduhan, tanpa penyimpanan atau unggahan', () => {
  for (const f of ['js/geser.js', 'js/view-geser.js']) {
    assert.doesNotMatch(read(f), /\b(commit|localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|sendBeacon|WebSocket|caches|store)\b/, f);
  }
  assert.match(read('js/view-geser.js'), /\bdownload\(/);
});

test('foto dan video tidak pernah ditulis ke penyimpanan', () => {
  for (const f of js) {
    assert.doesNotMatch(read(f), /indexedDB|caches\.|toDataURL|readAsDataURL/, f);
    if (f !== 'js/ctx.js') assert.doesNotMatch(read(f), /localStorage\.setItem/, f);
  }
});

test('pesan singkat tidak menutupi tombol di bawahnya', () => {
  assert.match(read('css/style.css'), /\.toast\s*\{[^}]*pointer-events: none/);
});
