// Keadaan bersama antar halaman.
import { createStore } from './store.js';
import { toast } from './ui.js';

export const hooks = { render: () => {}, banners: () => {}, cleanup: () => {} };

const local = {
  getItem: (k) => localStorage.getItem(k),
  setItem: (k, v) => localStorage.setItem(k, v),
  removeItem: (k) => localStorage.removeItem(k),
  keys: () => Object.keys(localStorage),
};
export const store = createStore({ local });

export function commit(tool) {
  const was = store.unsaved;
  const ok = store.save(tool);
  if (was || !ok) hooks.banners();
  return ok;
}

// jangan bilang berhasil kalau penyimpanan gagal
export const say = (message) => toast(store.unsaved ? 'Belum tersimpan. Lihat peringatan di atas.' : message);

export const theme = {
  get() { try { return localStorage.getItem('studiokonten:tema') || ''; } catch { return ''; } },
  set(value) {
    try { if (value) localStorage.setItem('studiokonten:tema', value); else localStorage.removeItem('studiokonten:tema'); } catch { /* abaikan */ }
    this.apply(value);
  },
  apply(v = this.get()) {
    if (v === 'terang' || v === 'gelap') document.documentElement.dataset.theme = v;
    else delete document.documentElement.dataset.theme;
  },
};
