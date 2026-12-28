// Kerangka aplikasi: rute, spanduk status, mulai.
import { h, fill, button, link, pageHead, toast } from './ui.js';
import { store, hooks, theme } from './ctx.js';
import * as takarir from './view-takarir.js';
import { viewShift, forgetShift } from './view-geser.js';
import * as pembuka from './view-pembuka.js';
import * as katalog from './view-katalog.js';
import * as angka from './view-angka.js';
import { viewHome, viewData, downloadBackup } from './view-home.js';

const main = document.getElementById('main');
const banners = document.getElementById('banners');
const siteTitle = document.title;
const labels = [...document.querySelectorAll('[data-en]')].map(a => [a, a.textContent]);
const TOOLS = { takarir, pembuka, katalog, angka };
const ROUTES = { '': ['', viewHome], takarir: ['takarir', takarir.view], pembuka: ['pembuka', pembuka.view], foto: ['katalog', katalog.view], angka: ['angka', angka.view], data: ['', viewData] };

let currentHash = null;
let tool = '';
let cleanups = [];
hooks.cleanup = (fn) => cleanups.push(fn);

function render() {
  for (const fn of cleanups.splice(0)) fn();
  const path = location.hash.replace(/^#\/?/, '');
  const name = path.split('/')[0];
  const english = path === 'takarir/shift';
  const shifting = english || path === 'takarir/geser';
  if (!shifting) forgetShift();
  const route = shifting ? ['', () => viewShift(english, store.data('takarir'))] : ROUTES[name];
  document.documentElement.lang = english ? 'en' : 'id';
  document.title = shifting ? (english ? 'Shift subtitles | Studio Konten' : 'Geser waktu takarir | Studio Konten') : siteTitle;
  for (const [a, original] of labels) a.textContent = english ? a.dataset.en : original;
  document.querySelector('.tabs').setAttribute('aria-label', english ? 'Main menu' : 'Menu utama');
  tool = route ? route[0] : '';
  for (const a of document.querySelectorAll('[data-tab]')) {
    if (a.dataset.tab === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const first = currentHash === null; // saat pertama dibuka, fokus tetap di atas
  const moved = currentHash !== location.hash;
  currentHash = location.hash;
  const y = window.scrollY;
  fill(main, route ? route[1]() : [pageHead('Halaman tidak ada'), link('Ke beranda', '#/', 'btn--primary')]);
  renderBanners();
  document.getElementById('terang').hidden = name !== '';
  window.scrollTo(0, moved ? 0 : y);
  if (moved && !first) main.focus({ preventScroll: true });
}

function renderBanners() {
  const list = [];
  if (tool && store.isSample(tool)) {
    const current = tool;
    list.push(h('div', { class: 'banner' }, h('span', {}, 'Ini isi contoh, semuanya karangan. Pekerjaan aslimu tidak tersentuh.'),
      button('Tutup contoh', () => { store.endSample(current); render(); toast('Contoh ditutup.'); }, 'btn--small')));
  }
  if (store.unsaved) {
    list.push(h('div', { class: 'banner banner--bad', role: 'alert' },
      h('span', {}, 'Perubahan terakhir BELUM tersimpan. Penyimpanan browser penuh atau diblokir. Unduh cadangan sebelum menutup halaman.'),
      button('Unduh cadangan', downloadBackup, 'btn--small')));
  }
  if (store.warning) list.push(h('div', { class: 'banner banner--bad', role: 'alert' }, h('span', {}, store.warning), link('Buka menu Data', '#/data', 'btn--small')));
  fill(banners, list);
}

hooks.render = render;
hooks.banners = renderBanners;
// sesudah pulihkan atau hapus semua: berkas di memori ikut dilepas
hooks.reset = () => { for (const t of Object.values(TOOLS)) t.forget(); forgetShift(); render(); };

document.getElementById('skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
theme.apply();
store.load();
window.addEventListener('hashchange', () => { const d = document.getElementById('dlg'); if (d.open) d.close(); render(); });
window.addEventListener('storage', (e) => {
  if (!e.key || !e.key.startsWith('studiokonten:')) return;
  if (e.key === 'studiokonten:tema') { theme.apply(); return; }
  if (store.unsaved || document.getElementById('dlg').open) return;
  store.load();
  // jangan memutus ekspor yang sedang berjalan
  if (!document.querySelector('progress')) render();
});
window.addEventListener('beforeunload', (e) => { if (store.unsaved) e.preventDefault(); });
render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* mode offline itu bonus */ });
}
