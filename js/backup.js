// Membaca data dari penyimpanan atau berkas cadangan. Bentuk apa pun tidak dipercaya:
// hanya field yang dikenal yang disalin, dan yang tidak sah dilaporkan.
import { MAX_CAPTION_CHARS, DEFAULT_LIMITS } from './takarir.js';
import { FRAMES, MARKS, MAX_CLIP_SECONDS } from './pembuka.js';
import { RATIOS, SIZES, SLIDERS, neutral } from './katalog.js';
import { emptyFields, UNITS, SIZES as CHART_SIZES } from './angka.js';

export const APP = 'studio-konten';
export const MAX_BACKUP_CHARS = 8 * 1024 * 1024;
export const TOOLS = ['takarir', 'pembuka', 'katalog', 'angka'];
export const SLOTS = ['A', 'B', 'C', 'isi'];
export const MAX_TERMS = 100;

export const emptySlot = () => ({ name: '', start: '', end: '', marks: { produk: null, harga: null, ajakan: null } });
export const emptyTool = {
  takarir: () => ({ name: '', text: '', terms: [], ...DEFAULT_LIMITS }),
  pembuka: () => ({ frame: '9:16', fit: 'pas', slots: Object.fromEntries(SLOTS.map((s) => [s, emptySlot()])) }),
  katalog: () => ({ ratio: '1:1', format: 'jpeg', size: 1600, adj: neutral() }),
  angka: emptyFields,
};
export const emptyState = () => Object.fromEntries(TOOLS.map((t) => [t, emptyTool[t]()]));

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const bad = () => { throw new Error('tidak sah'); };
const str = (max) => (v) => (typeof v === 'string' && v.length <= max ? v : bad());
const int = (lo, hi) => (v) => (Number.isSafeInteger(v) && v >= lo && v <= hi ? v : bad());
const oneOf = (...list) => (v) => (list.includes(v) ? v : bad());
const nullable = (check) => (v) => (v === null ? null : check(v));
const list = (check, max) => (v) => (Array.isArray(v) && v.length <= max ? v.map(check) : bad());
const shape = (spec) => (v) => {
  if (!isObj(v)) bad();
  const out = {};
  for (const [key, check] of Object.entries(spec)) out[key] = check(v[key]);
  return out;
};
const seconds = (v) => (typeof v === 'number' && v >= 0 && v <= MAX_CLIP_SECONDS * 10 ? v : bad());

const slot = shape({ name: str(300), start: str(12), end: str(12), marks: shape(Object.fromEntries(MARKS.map(([k]) => [k, nullable(seconds)]))) });

const FIELDS = {
  takarir: {
    name: str(300), text: str(MAX_CAPTION_CHARS * 2), terms: list(shape({ right: str(100), wrong: str(500) }), MAX_TERMS),
    maxChars: int(10, 200), maxCps: int(5, 60),
  },
  pembuka: { frame: oneOf(...Object.keys(FRAMES)), fit: oneOf('pas', 'penuh'), slots: shape(Object.fromEntries(SLOTS.map((s) => [s, slot]))) },
  katalog: {
    ratio: oneOf(...Object.keys(RATIOS)), format: oneOf('jpeg', 'png'), size: oneOf(...SIZES),
    adj: shape(Object.fromEntries(SLIDERS.map(([k, , lo, hi]) => [k, int(lo, hi)]))),
  },
  angka: {
    title: str(80), beforeLabel: str(30), beforeValue: str(40), afterLabel: str(30), afterValue: str(40),
    unit: oneOf(...Object.keys(UNITS)), word: str(20), period: str(60), source: str(120), frame: oneOf(...Object.keys(CHART_SIZES)),
  },
};

const LABELS = { takarir: 'Cek Takarir', pembuka: 'Banding Pembuka', katalog: 'Foto Katalog', angka: 'Angka Bergerak' };

// Mengembalikan { state, problems }. problems kosong berarti semua data terbaca utuh.
export function readState(raw) {
  const state = emptyState();
  const problems = [];
  if (!isObj(raw)) return { state, problems: ['Isi data tidak dikenali.'] };
  for (const tool of TOOLS) {
    if (!isObj(raw[tool])) { problems.push(`Bagian ${LABELS[tool]} tidak ada.`); continue; }
    for (const [field, check] of Object.entries(FIELDS[tool])) {
      try { state[tool][field] = check(raw[tool][field]); } catch { problems.push(`${LABELS[tool]}: isian "${field}" tidak sah.`); }
    }
  }
  return { state, problems };
}

export const makeBackup = (state, now = new Date()) => JSON.stringify({ app: APP, version: 1, exportedAt: now.toISOString(), data: state });

// Pemulihan bersifat semua atau tidak sama sekali: berkas yang sebagian rusak ditolak.
export function parseBackup(text) {
  if (text.length > MAX_BACKUP_CHARS) throw new Error('Berkas terlalu besar untuk cadangan Studio Konten.');
  let obj;
  try { obj = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('Berkas ini bukan JSON yang valid.'); }
  if (!isObj(obj) || obj.app !== APP || !isObj(obj.data)) throw new Error('Berkas ini bukan cadangan Studio Konten.');
  if (obj.version !== 1) throw new Error('Versi cadangan ini belum dikenali.');
  const { state, problems } = readState(obj.data);
  if (problems.length) throw new Error(`Cadangan tidak dipulihkan karena ada ${problems.length} data rusak. ${problems[0]}`);
  return state;
}
