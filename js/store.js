// Teks dan pengaturan di localStorage. Video, foto, dan audio tidak pernah disimpan.
// Isi contoh hanya ada di memori, jadi tidak mungkin tercampur dengan pekerjaan asli.
// Penyimpanan disuntikkan dari luar supaya kegagalannya bisa diuji.
import { TOOLS, emptyState, readState, makeBackup, parseBackup } from './backup.js';

export const KEY = 'studiokonten:v1';
export const DAMAGED_PREFIX = 'studiokonten:rusak:';

export function createStore({ local }) {
  const get = (k) => { try { return local.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { local.setItem(k, v); return true; } catch { return false; } };
  const remove = (k) => { try { local.removeItem(k); } catch { /* abaikan */ } };

  let real = emptyState();
  const samples = new Map();
  const unsavedTools = new Set();

  const store = {
    warning: '',
    locked: false, // data lama rusak dan tidak bisa disisihkan: jangan menimpanya
    get unsaved() { return unsavedTools.size > 0; },
    isSample: (tool) => samples.has(tool),
    data: (tool) => (samples.has(tool) ? samples.get(tool) : real[tool]),

    load() {
      unsavedTools.clear();
      store.warning = '';
      store.locked = false;
      real = emptyState();
      let raw = null;
      try { raw = local.getItem(KEY); } catch { store.warning = 'Browser memblokir penyimpanan. Pekerjaanmu tidak akan tersimpan.'; }
      if (raw === null) return;
      let parsed = null;
      try { parsed = JSON.parse(raw); } catch { /* ditangani di bawah */ }
      const read = readState(parsed);
      real = read.state;
      if (!read.problems.length) return;
      let copy = DAMAGED_PREFIX + new Date().toISOString().slice(0, 10);
      if (get(copy) !== null && get(copy) !== raw) copy += `:${Date.now()}`;
      const kept = get(copy) === raw || set(copy, raw);
      store.locked = !kept;
      store.warning = kept
        ? 'Sebagian data tersimpan tidak terbaca. Salinan aslinya disisihkan, bisa diunduh di menu Data.'
        : 'Data tersimpan rusak dan penyimpanan penuh, jadi tidak ditimpa. Unduh data aslinya di menu Data.';
    },

    // Menyimpan alat yang disebut saja, supaya tab lain yang mengerjakan alat lain tidak tertimpa.
    save(tool) {
      if (samples.has(tool)) return true;
      let all = null;
      try { all = JSON.parse(get(KEY)); } catch { /* ditimpa dengan yang di layar */ }
      const next = all ? readState(all).state : structuredClone(real);
      for (const t of new Set([tool, ...unsavedTools])) next[t] = real[t];
      const ok = !store.locked && set(KEY, JSON.stringify(next));
      if (ok) unsavedTools.clear(); else unsavedTools.add(tool);
      return ok;
    },

    startSample(tool, data) { samples.set(tool, data); },
    endSample(tool) { samples.delete(tool); },

    // Cadangan selalu berisi data asli, bukan contoh.
    backup: () => makeBackup(real),

    restore(text) {
      const next = parseBackup(text);
      if (store.locked && !set(DAMAGED_PREFIX + 'sebelum-pulihkan', get(KEY) || '')) throw new Error('Cadangan tidak dipulihkan karena penyimpanan penuh atau diblokir. Data sekarang tetap utuh.');
      if (!set(KEY, JSON.stringify(next))) throw new Error('Cadangan tidak dipulihkan karena penyimpanan penuh atau diblokir. Data sekarang tetap utuh.');
      real = next;
      store.locked = false;
      store.warning = '';
      unsavedTools.clear();
      samples.clear();
    },

    wipe() {
      for (const k of [KEY, ...store.damagedKeys()]) remove(k);
      real = emptyState();
      samples.clear();
      unsavedTools.clear();
      store.locked = false;
      store.warning = '';
    },

    damagedKeys() {
      try { return local.keys().filter((k) => k.startsWith(DAMAGED_PREFIX)); } catch { return []; }
    },
    raw: get,
    tools: TOOLS,
  };
  return store;
}
