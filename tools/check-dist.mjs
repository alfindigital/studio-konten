// Gagal kalau halaman publik tidak terbaca mesin pencari, tautan putus, aturan keamanan longgar, atau daftar offline basi.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { HALAMAN, SITUS } from '../src/data/halaman.mjs';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const galat = [];
const cek = (ok, pesan) => { if (!ok) galat.push(pesan); };
const berkas = (jalur) => join(dist, jalur.endsWith('/') ? `${jalur}index.html` : jalur);
const baca = (jalur) => (existsSync(berkas(jalur)) ? readFileSync(berkas(jalur), 'utf8') : '');
const kata = (h) => h.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
const MIN_KATA = 200;

const jalurSemua = ['/', ...HALAMAN.map((h) => h.jalur)];
const offline = [.../const BERKAS = \[([\s\S]*?)\]/.exec(baca('/sw.js'))[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const csp = /Content-Security-Policy: (.+); frame-ancestors 'none'/.exec(baca('/_headers'))[1];
const rute = new Set([readFileSync(berkas('/'), 'utf8'), ...readdirSync(join(dist, 'js')).map((f) => baca(`/js/${f}`))].flatMap((s) => [...s.matchAll(/href="(#\/[^"$]*)"/g)].map((m) => m[1])));
const judul = new Set();
const deskripsi = new Set();
for (const jalur of [...jalurSemua, '/404.html']) {
  const h = baca(jalur);
  if (!h) { galat.push(`${jalur}: tidak ada`); continue; }
  const t = /<title>([^<]+)<\/title>/.exec(h)?.[1];
  cek(t && t.length <= 65 && !judul.has(t), `${jalur}: judul kosong, kembar, atau lebih dari 65 huruf (${t?.length})`);
  judul.add(t);
  cek((h.match(/<h1[ >]/g) || []).length === 1, `${jalur}: h1 harus tepat satu`);
  cek(h.includes('<link rel="stylesheet" href="/css/style.css"'), `${jalur}: gaya tidak dipasang`);
  cek(/<main id="main"/.test(h), `${jalur}: id="main" hilang`);
  cek(!h.includes('\u2014'), `${jalur}: ada tanda pisah panjang`);
  cek(!/undefined|\bNaN\b|\[object/.test(h), `${jalur}: ada nilai rusak`);
  cek(h.includes(`content="${csp}"`), `${jalur}: CSP beda dengan _headers`);
  cek(!/unsafe-|\son\w+=/.test(h), `${jalur}: skrip inline`);
  for (const [, atribut] of h.matchAll(/<script\b([^>]*)>/g)) cek(/src=|ld\+json/.test(atribut), `${jalur}: skrip inline ditolak CSP`);
  cek(!/<style|\sstyle=/.test(h), `${jalur}: gaya inline ditolak CSP`);
  for (const [u] of h.matchAll(/https?:\/\/[^\s"'<)]+/g)) cek(u.startsWith(SITUS) || u === 'https://schema.org' || u.startsWith('https://wa.me/'), `${jalur}: alamat luar ${u}`);
  for (const [, tujuan] of h.matchAll(/(?:href|src)="([^"]*)"/g)) {
    if (tujuan.startsWith(SITUS)) continue;
    if (tujuan.includes('#/')) { cek(rute.has(tujuan.replace(/^\//, '')), `${jalur}: rute aplikasi tidak dikenal ${tujuan}`); continue; }
    if (tujuan.startsWith('#')) { cek(h.includes(`id="${tujuan.slice(1)}"`), `${jalur}: jangkar putus ${tujuan}`); continue; }
    cek(tujuan.startsWith('/') && existsSync(berkas(tujuan)), `${jalur}: tautan putus ${tujuan}`);
  }
  if (jalur === '/404.html') { cek(h.includes('noindex'), '404: harus noindex'); continue; }
  cek(kata(h) >= MIN_KATA, `${jalur}: cuma ${kata(h)} kata, minimal ${MIN_KATA}`);
  cek(h.includes(`<link rel="canonical" href="${SITUS}${jalur}"`), `${jalur}: canonical salah`);
  const d = /<meta name="description" content="([^"]+)"/.exec(h)?.[1] || '';
  cek(d.length >= 70 && d.length <= 170 && !deskripsi.has(d), `${jalur}: deskripsi kembar atau ${d.length} huruf`);
  deskripsi.add(d);
  for (const [, j] of h.matchAll(/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(j);
  cek(baca('/sitemap.xml').includes(`<loc>${SITUS}${jalur}</loc>`), `${jalur}: tidak ada di sitemap`);
  console.log(`[check] ${jalur} ${kata(h)} kata`);
}
// Tanpa ini halaman depan tampil, tapi aplikasinya mati.
const depan = baca('/');
cek(depan.includes('<script type="module" src="/js/app.js">'), '/: skrip aplikasi tidak dipasang');
for (const id of ['skip', 'terang']) cek(depan.includes(`id="${id}"`), `/: id="${id}" hilang`);
cek(baca('/js/app.js').includes("getElementById('skip')"), 'js/app.js: tautan "Lewati ke isi" belum ditangani, nanti dibaca sebagai rute');
cek(baca('/css/style.css').trim().length > 0, 'css/style.css: tidak ada atau kosong');
for (const f of readdirSync(join(dist, 'js')).filter((n) => n.endsWith('.js'))) {
  const jalur = join(dist, 'js', f);
  try { execFileSync(process.execPath, ['--check', jalur], { stdio: 'pipe' }); } catch (e) { galat.push(`js/${f}: tidak bisa dibaca browser\n${e.stderr}`); }
  for (const [, impor] of readFileSync(jalur, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) cek(existsSync(join(dirname(jalur), impor)), `js/${f}: berkas ${impor} tidak ada`);
}
cek(baca('/robots.txt').includes(`Sitemap: ${SITUS}/sitemap.xml`) && !/^Disallow: *\/\s*$/m.test(baca('/robots.txt')), 'robots.txt: tidak ada, tanpa sitemap, atau menutup situs');
for (const jalur of jalurSemua) cek(baca('/llms.txt').includes(`(${SITUS}${jalur})`), `llms.txt: ${jalur} tidak ada`);
// Daftar offline harus persis sama dengan halaman dan berkas yang dipakai aplikasi.
const wajib = [...jalurSemua, '/manifest.webmanifest', ...['css', 'js', 'icons'].flatMap((d) => readdirSync(join(dist, d)).map((f) => `/${d}/${f}`))];
for (const b of wajib) cek(offline.includes(b), `sw.js: ${b} belum masuk daftar offline`);
for (const b of offline) cek(wajib.includes(b), `sw.js: ${b} tidak ada di dist`);

if (galat.length) { console.error(galat.join('\n')); process.exit(1); }
console.log('[check] OK');
