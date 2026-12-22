// Beranda dan menu Data.
import { h, button, hint, actions, pageHead, section, field, select, fileInput, toast, download, confirmDialog } from './ui.js';
import { store, hooks, theme } from './ctx.js';
import { MAX_BACKUP_CHARS } from './backup.js';
import { BERANDA, TOOLS } from './beranda.js';

export function viewHome() {
  return [
    h('h1', { class: 'welcome' }, BERANDA.h1),
    h('p', {}, BERANDA.p),
    h('ul', { class: 'reel' }, TOOLS.map(([href, name, line, tag]) => h('li', {}, h('a', { href: '#/' + href },
      h('span', { class: 'tape', 'aria-hidden': 'true' }, tag), h('strong', {}, name), h('span', {}, line))))),
    hint(BERANDA.hint),
  ];
}

export function downloadBackup() {
  download(`studio-konten-cadangan-${new Date().toISOString().slice(0, 10)}.json`, store.backup(), 'application/json');
  toast('Cadangan diunduh.');
}

function restore([file]) {
  if (file.size > MAX_BACKUP_CHARS) return toast('Berkas terlalu besar untuk cadangan Studio Konten.');
  return confirmDialog('Pulihkan cadangan?', 'Teks dan pengaturan di browser ini diganti dengan isi berkas. Kalau pemulihan gagal, yang sekarang tetap utuh.', 'Pulihkan', async () => {
    try {
      store.restore(await file.text());
      hooks.reset();
      toast('Cadangan dipulihkan.');
    } catch (err) {
      toast(err.message);
    }
  });
}

export function viewData() {
  const damaged = store.damagedKeys();
  return [
    pageHead('Data'),
    section('Cadangan',
      h('p', {}, 'Satu berkas JSON berisi takarir, daftar istilah, isian angka, catatan cek tanpa suara, dan pengaturan. Video, foto, dan audio tidak ikut. Isi contoh juga tidak.'),
      actions(button('Unduh cadangan', downloadBackup, 'btn--primary')),
      fileInput('Pulihkan dari berkas cadangan', '.json,application/json', restore)),
    damaged.length ? section('Data yang tidak terbaca', actions(damaged.map((k) => button(`Unduh salinan ${k.split(':').slice(2).join(' ')}`, () => download('studio-konten-data-asli.txt', store.raw(k) || '', 'text/plain'))))) : null,
    section('Tampilan', field('Tema', select(theme.get(), [['', 'Ikut perangkat'], ['terang', 'Terang'], ['gelap', 'Gelap']], (v) => theme.set(v)))),
    section('Hapus semua',
      hint('Menghapus teks dan pengaturan Studio Konten di browser ini. Berkas yang sudah kamu unduh tidak tersentuh.'),
      actions(button('Hapus semua data', () => confirmDialog('Hapus semua data?', 'Tidak bisa dibatalkan. Unduh cadangan dulu kalau masih perlu.', 'Hapus semua', () => {
        store.wipe();
        hooks.reset();
        toast('Semua data dihapus.');
      }), 'btn--danger'))),
  ];
}
