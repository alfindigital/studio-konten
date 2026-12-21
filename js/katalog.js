// Potongan, cahaya, dan nama berkas Foto Katalog. Murni, tanpa DOM.

export const MAX_PHOTOS = 10;
export const RATIOS = { asli: null, '1:1': 1, '4:5': 4 / 5, '3:4': 3 / 4 };
export const SIZES = [800, 1080, 1600, 2048];
export const SLIDERS = [
  ['terang', 'Terang', -50, 50],
  ['kontras', 'Kontras', -50, 50],
  ['bayangan', 'Angkat bayangan', 0, 100],
  ['hangat', 'Kehangatan', -50, 50],
];
export const neutral = () => ({ terang: 0, kontras: 0, bayangan: 0, hangat: 0 });

// posX dan posY 0 sampai 100: letak potongan di sisi yang berlebih.
export function cropRect(width, height, ratio, posX = 50, posY = 50) {
  const r = RATIOS[ratio];
  if (!r) return { x: 0, y: 0, width, height };
  let w = width;
  let h = Math.round(width / r);
  if (h > height) { h = height; w = Math.round(height * r); }
  return { x: Math.round((width - w) * (posX / 100)), y: Math.round((height - h) * (posY / 100)), width: w, height: h };
}

// Sisi terpanjang dibatasi; foto kecil tidak diperbesar.
export function outputSize(width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function curve(adj, channel) {
  const lut = new Uint8ClampedArray(256);
  const warm = channel === 0 ? 1 + adj.hangat / 500 : channel === 2 ? 1 - adj.hangat / 500 : 1;
  for (let i = 0; i < 256; i += 1) {
    let v = i / 255;
    v += (adj.bayangan / 100) * 0.6 * v * (1 - v) * (1 - v);
    v += adj.terang / 200;
    v = (v - 0.5) * (1 + adj.kontras / 100) + 0.5;
    lut[i] = Math.round(v * warm * 255);
  }
  return lut;
}

export function adjustPixels(data, adj) {
  if (!SLIDERS.some(([k]) => adj[k])) return data;
  const [r, g, b] = [0, 1, 2].map((c) => curve(adj, c));
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r[data[i]];
    data[i + 1] = g[data[i + 1]];
    data[i + 2] = b[data[i + 2]];
  }
  return data;
}

// Usulan sederhana dari sebaran terang foto. Sengaja kecil, dan hasilnya terlihat di penggeser.
export function autoLight(data) {
  const hist = new Array(256).fill(0);
  let total = 0;
  let sum = 0;
  for (let i = 0; i < data.length; i += 16) {
    const y = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    hist[y] += 1;
    sum += y;
    total += 1;
  }
  const at = (p) => { let n = 0; for (let i = 0; i < 256; i += 1) { n += hist[i]; if (n >= total * p) return i; } return 255; };
  const mean = sum / (total || 1);
  const spread = at(0.98) - at(0.02);
  const dark = hist.slice(0, 60).reduce((a, b) => a + b, 0) / (total || 1);
  const clamp = (v, lo, hi) => Math.round(Math.min(hi, Math.max(lo, v)));
  let lift = clamp((125 - mean) / 4, -10, 16);
  if (at(0.98) > 245 && lift > 0) lift = Math.min(lift, 4);
  return { terang: lift, kontras: clamp((170 - spread) / 6, 0, 12), bayangan: dark > 0.12 ? clamp(dark * 60, 8, 25) : 0, hangat: 0 };
}

export function baseName(name) {
  const stem = String(name || '').replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[.\s-]+|[.\s]+$/g, '');
  return [...(stem || 'foto')].slice(0, 80).join('');
}

// Nama sama (tanpa membedakan huruf besar) diberi nomor, jadi tidak saling menimpa.
export function outputName(source, format, used) {
  const ext = format === 'png' ? 'png' : 'jpg';
  const stem = `${baseName(source)}-katalog`;
  let name = `${stem}.${ext}`;
  for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${stem}-${n}.${ext}`;
  used.add(name.toLowerCase());
  return name;
}

export function unreadableReason(name, type) {
  if (/\.hei[cf]$/i.test(name) || /hei[cf]/i.test(type)) return 'Format HEIC tidak bisa dibaca browser ini. Ubah dulu ke JPEG, atau atur kamera HP ke "Paling kompatibel".';
  if (type && !type.startsWith('image/')) return 'Ini bukan berkas gambar.';
  return 'Berkas rusak atau formatnya tidak didukung browser ini.';
}

// Satu foto gagal tidak menghentikan yang lain. render(item) mengembalikan Uint8Array.
export async function exportAll(items, format, render) {
  const used = new Set();
  const done = [];
  const failed = [];
  for (const item of items) {
    try {
      done.push({ name: outputName(item.name, format, used), data: await render(item) });
    } catch {
      failed.push({ name: item.name, reason: unreadableReason(item.name, item.type || '') });
    }
  }
  return { done, failed };
}
