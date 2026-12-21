// Perhitungan Banding Pembuka: potongan, susunan versi, bingkai, format rekaman. Murni, tanpa DOM.

export const VERSIONS = ['A', 'B', 'C'];
export const FRAMES = { '9:16': [720, 1280], '1:1': [720, 720], '4:5': [720, 900], '16:9': [1280, 720] };
export const MARKS = [['produk', 'Produk'], ['harga', 'Harga'], ['ajakan', 'Ajakan']];
export const MAX_CLIP_SECONDS = 600;

export function parseSeconds(value) {
  const s = String(value ?? '').trim().replace(',', '.');
  if (!/^\d{1,5}(\.\d{1,3})?$/.test(s)) return null;
  return Number(s);
}

export const formatSecs = (n) => `${String(Math.round(n * 10) / 10).replace('.', ',')} detik`;

// Titik potong: kosong berarti dari awal / sampai habis.
export function trimRange(startText, endText, duration) {
  const from = String(startText ?? '').trim() ? parseSeconds(startText) : 0;
  const to = String(endText ?? '').trim() ? parseSeconds(endText) : duration;
  if (from === null || to === null) return { error: 'Isi detik dengan angka, misalnya 2 atau 7,5.' };
  if (to > duration + 0.05) return { error: `Klip ini hanya ${formatSecs(duration)}.` };
  if (to - from < 0.2) return { error: 'Titik akhir harus sesudah titik awal, minimal 0,2 detik.' };
  return { from, to: Math.min(to, duration) };
}

export function versionPlan(opener, body) {
  const lead = opener.to - opener.from;
  return [
    { role: 'pembuka', from: opener.from, to: opener.to, at: 0 },
    { role: 'isi', from: body.from, to: body.to, at: lead },
  ];
}

export const planLength = (plan) => plan.reduce((sum, s) => sum + (s.to - s.from), 0);

// Detik ke-t di versi menunjuk ke klip mana, detik berapa.
export function sourceAt(plan, t) {
  const seg = plan.find((s) => t >= s.at && t < s.at + (s.to - s.from)) || plan[plan.length - 1];
  return { role: seg.role, time: Math.min(seg.to, seg.from + (t - seg.at)) };
}

// Argumen drawImage. "pas" menampilkan semuanya (ada bidang kosong), "penuh" memotong tepi.
// Skala lebar dan tinggi selalu sama, jadi gambar tidak pernah gepeng.
export function fitRect(sw, sh, dw, dh, mode) {
  if (mode === 'penuh') {
    const scale = Math.max(dw / sw, dh / sh);
    const w = dw / scale;
    const h = dh / scale;
    return { sx: (sw - w) / 2, sy: (sh - h) / 2, sw: w, sh: h, dx: 0, dy: 0, dw, dh };
  }
  const scale = Math.min(dw / sw, dh / sh);
  const w = sw * scale;
  const h = sh * scale;
  return { sx: 0, sy: 0, sw, sh, dx: (dw - w) / 2, dy: (dh - h) / 2, dw: w, dh: h };
}

export const MIME_CHOICES = [
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export const pickMime = (supported) => MIME_CHOICES.find((m) => supported(m)) || '';
export const extensionFor = (mime) => (mime.startsWith('video/mp4') ? 'mp4' : 'webm');
export const formatName = (mime) => (extensionFor(mime) === 'mp4' ? 'MP4' : 'WebM');

export const MAX_FRAME_GAP = 0.5;
export const MAX_LATE_START = 0.7;

// Diperiksa dari berkas jadi: gambar yang membeku lama berarti hasilnya rusak.
export const framesStalled = (longest, lateStart) => longest > MAX_FRAME_GAP || lateStart > MAX_LATE_START;

export function longestGap(times) {
  let longest = 0;
  for (let i = 1; i < times.length; i += 1) longest = Math.max(longest, times[i] - times[i - 1]);
  return longest;
}
