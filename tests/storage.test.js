// Cadangan, pemulihan, dan penyimpanan yang penuh, diblokir, atau rusak.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBackup, readState, emptyState, makeBackup } from '../js/backup.js';
import { KEY, DAMAGED_PREFIX } from '../js/store.js';
import { sampleTakarir, sampleAngka } from '../js/sample.js';
import { freshStore, memoryLocal, blockedLocal } from './helpers.js';

function filled() {
  const env = freshStore();
  Object.assign(env.store.data('takarir'), sampleTakarir());
  Object.assign(env.store.data('angka'), sampleAngka());
  env.store.data('pembuka').slots.A.marks.harga = 2.5;
  env.store.data('katalog').adj.terang = 7;
  for (const t of env.store.tools) assert.ok(env.store.save(t));
  return env;
}
const all = (store) => store.tools.map((t) => store.data(t));

test('cadangan, hapus semua, pulihkan, muat ulang: keempat alat kembali', () => {
  const { store, local } = filled();
  const before = structuredClone(all(store));
  const text = store.backup();
  store.wipe();
  assert.equal(local.keys().length, 0);
  store.restore(text);
  assert.deepEqual(all(freshStore(local).store), before);
});

test('pemulihan menolak berkas rusak dan data sekarang tetap utuh', () => {
  const { store, local } = filled();
  const good = store.backup();
  const current = local.getItem(KEY);
  const change = (fn) => { const o = JSON.parse(good); fn(o); return JSON.stringify(o); };
  const bad = [
    'bukan json', '{}', 'null', change((o) => { o.app = 'kit-pengajar'; }), change((o) => { o.version = 2; }),
    change((o) => { delete o.data.angka; }), change((o) => { o.data.takarir.text = 5; }),
    change((o) => { o.data.takarir.terms = [{ right: 'a' }]; }), change((o) => { o.data.takarir.maxChars = -1; }),
    change((o) => { o.data.pembuka.frame = '2:1'; }), change((o) => { o.data.pembuka.slots.A.marks.harga = 'x'; }),
    change((o) => { o.data.katalog.adj.terang = 999; }), change((o) => { o.data.katalog.size = 5000; }),
    change((o) => { o.data.angka.unit = '<img>'; }), change((o) => { o.data.angka.source = 'x'.repeat(121); }),
    'x'.repeat(9 * 1024 * 1024),
  ];
  for (const text of bad) {
    assert.throws(() => store.restore(text), Error, text.slice(0, 80));
    assert.equal(local.getItem(KEY), current);
  }
});

test('field asing tidak ikut dipulihkan', () => {
  const o = JSON.parse(makeBackup(emptyState()));
  o.data.takarir.jahat = 'x';
  o.data.__proto__x = 1;
  assert.equal('jahat' in parseBackup(JSON.stringify(o)).takarir, false);
});

test('penyimpanan penuh: ditandai belum tersimpan, dicoba lagi, cadangan tetap berisi', () => {
  const { store, local } = filled();
  local.full = true;
  store.data('takarir').name = 'baru.srt';
  assert.equal(store.save('takarir'), false);
  assert.equal(store.unsaved, true);
  assert.ok(store.backup().includes('baru.srt'));
  assert.throws(() => store.restore(store.backup()), /tetap utuh/);
  local.full = false;
  store.data('angka').title = 'ganti';
  assert.ok(store.save('angka'));
  assert.equal(store.unsaved, false);
  const again = freshStore(local).store;
  assert.equal(again.data('takarir').name, 'baru.srt');
});

test('penyimpanan diblokir: ada peringatan, tidak ada yang meledak', () => {
  const { store } = freshStore(blockedLocal());
  assert.match(store.warning, /memblokir/);
  assert.equal(store.save('angka'), false);
  assert.equal(store.unsaved, true);
  assert.deepEqual(store.damagedKeys(), []);
  store.wipe();
});

test('data rusak disisihkan; kalau tidak bisa disisihkan, tidak ditimpa', () => {
  const local = memoryLocal();
  local.setItem(KEY, '{rusak');
  const { store } = freshStore(local);
  assert.match(store.warning, /disisihkan/);
  assert.equal(local.getItem(store.damagedKeys()[0]), '{rusak');
  assert.ok(store.damagedKeys()[0].startsWith(DAMAGED_PREFIX));

  const stuck = memoryLocal();
  stuck.setItem(KEY, '{rusak');
  stuck.full = true;
  const other = freshStore(stuck).store;
  stuck.full = false;
  assert.equal(other.save('angka'), false);
  assert.equal(stuck.getItem(KEY), '{rusak');
});

test('isi contoh tidak pernah tersimpan atau ikut cadangan', () => {
  const { store, local } = filled();
  const current = local.getItem(KEY);
  store.startSample('angka', { ...sampleAngka(), title: 'KHUSUS CONTOH' });
  store.data('angka').title = 'diubah di contoh';
  assert.ok(store.save('angka'));
  assert.equal(local.getItem(KEY), current);
  assert.doesNotMatch(store.backup(), /diubah di contoh/);
  store.endSample('angka');
  assert.equal(store.data('angka').title, sampleAngka().title);
});

test('menyimpan satu alat tidak menimpa alat lain dari tab lain', () => {
  const local = memoryLocal();
  const one = freshStore(local).store;
  const two = freshStore(local).store;
  one.data('angka').title = 'dari tab satu';
  one.save('angka');
  two.data('takarir').name = 'dari tab dua';
  two.save('takarir');
  assert.equal(readState(JSON.parse(local.getItem(KEY))).state.angka.title, 'dari tab satu');
});
