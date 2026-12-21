// Angka Bergerak. Hitungan memakai bilangan bulat (BigInt), bukan pecahan biner,
// dan tiap bingkai animasi hanya fungsi dari detiknya. Tanpa DOM.

export const DURATION = 15;
export const SIZES = { '9:16': [720, 1280], '1:1': [720, 720], '16:9': [1280, 720] };
export const UNITS = { rupiah: 'Rupiah', angka: 'Angka biasa', persen: 'Persen', kata: 'Kata sendiri' };

// Penulisan Indonesia: titik pemisah ribuan, koma desimal.
export function parseNumber(input) {
  const s = String(input ?? '').trim().replace(/^Rp\s*/i, '').replace(/\s*%$/, '').replace(/\u2212/g, '-');
  if (!s) return { error: 'Isi angkanya.' };
  const m = s.match(/^(-)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/);
  if (!m) return { error: 'Pakai koma untuk desimal dan titik hanya untuk ribuan, misalnya 1.250.000 atau 4,5.' };
  const whole = m[2].replaceAll('.', '').replace(/^0+(?=\d)/, '');
  const frac = m[3] || '';
  if (whole.length > 15 || frac.length > 6) return { error: 'Maksimal 15 angka di depan koma dan 6 di belakangnya.' };
  const n = BigInt(whole + frac);
  return { value: { n: m[1] ? -n : n, scale: frac.length } };
}

const abs = (n) => (n < 0n ? -n : n);
const pow = (k) => 10n ** BigInt(k);
const group = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function formatNumber({ n, scale }) {
  const digits = String(abs(n)).padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  return `${n < 0n ? '-' : ''}${group(whole)}${scale ? ',' + digits.slice(digits.length - scale) : ''}`;
}

export function toNumber({ n, scale }) { return Number(n) / 10 ** scale; }

export function withUnit(value, unit, word = '') {
  const text = formatNumber(value);
  if (unit === 'rupiah') return text.startsWith('-') ? `-Rp ${text.slice(1)}` : `Rp ${text}`;
  if (unit === 'persen') return `${text}%`;
  if (unit === 'kata' && word.trim()) return `${text} ${word.trim()}`;
  return text;
}

// Bulatkan setengah ke atas; -> bilangan dalam perseratus.
function hundredths(numerator, denominator) {
  const scaled = numerator * 100n;
  const q = scaled / denominator;
  const r = scaled % denominator;
  return { q: r * 2n >= denominator ? q + 1n : q, exact: r === 0n };
}

const trimmed = (q) => formatNumber({ n: q, scale: 2 }).replace(/,?0+$/, '');

const SCALES = [[pow(12), 'triliun'], [pow(9), 'miliar'], [pow(6), 'juta']];

// Bentuk ringkas untuk nilai sejuta ke atas, misalnya "sekitar Rp 1,25 miliar".
export function shortForm(value, unit, word = '') {
  const size = abs(value.n);
  const base = pow(value.scale);
  let at = SCALES.findIndex(([v]) => size >= v * base);
  if (at < 0) return '';
  let r = hundredths(size, SCALES[at][0] * base);
  if (r.q >= 100000n && at > 0) { at -= 1; r = hundredths(size, SCALES[at][0] * base); }
  const body = `${trimmed(r.q)} ${SCALES[at][1]}`;
  const sign = value.n < 0n ? '-' : '';
  const out = unit === 'rupiah' ? `${sign}Rp ${body}` : `${sign}${body}${unit === 'kata' && word.trim() ? ' ' + word.trim() : ''}`;
  return r.exact ? out : `sekitar ${out}`;
}

export function compare(before, after, unit, word = '') {
  const scale = Math.max(before.scale, after.scale);
  const a = before.n * pow(scale - before.scale);
  const b = after.n * pow(scale - after.scale);
  const diff = { n: b - a, scale };
  const dir = diff.n > 0n ? 'naik' : diff.n < 0n ? 'turun' : 'tetap';
  const size = { n: abs(diff.n), scale };
  const out = { dir, diff, percent: null, headline: '', detail: '' };
  if (unit === 'persen') {
    out.headline = dir === 'tetap' ? 'Tidak berubah' : `${dir === 'naik' ? 'Naik' : 'Turun'} ${formatNumber(size)} poin persen`;
    return out;
  }
  const amount = withUnit(size, unit, word);
  if (a <= 0n) {
    out.headline = dir === 'tetap' ? 'Tidak berubah' : `${dir === 'naik' ? 'Naik' : 'Turun'} ${amount}`;
    out.detail = `Persentase tidak bisa disebut karena angka awalnya ${a === 0n ? 'nol' : 'di bawah nol'}.`;
    return out;
  }
  if (dir === 'tetap') { out.percent = '0%'; out.headline = 'Tidak berubah'; return out; }
  const r = hundredths(size.n * 100n, a);
  out.percent = r.q === 0n ? 'kurang dari 0,01%' : `${r.exact ? '' : 'sekitar '}${trimmed(r.q)}%`;
  out.headline = `${dir === 'naik' ? 'Naik' : 'Turun'} ${out.percent}`;
  out.detail = `Selisih ${amount}`;
  return out;
}

export const emptyFields = () => ({ title: '', beforeLabel: 'Sebelum', beforeValue: '', afterLabel: 'Sesudah', afterValue: '', unit: 'rupiah', word: '', period: '', source: '', frame: '9:16' });

// -> { errors: {field: pesan}, chart }
export function buildChart(f) {
  const errors = {};
  const before = parseNumber(f.beforeValue);
  const after = parseNumber(f.afterValue);
  if (before.error) errors.beforeValue = before.error;
  if (after.error) errors.afterValue = after.error;
  if (!f.title.trim()) errors.title = 'Isi judulnya.';
  if (!f.beforeLabel.trim()) errors.beforeLabel = 'Isi labelnya.';
  if (!f.afterLabel.trim()) errors.afterLabel = 'Isi labelnya.';
  if (f.unit === 'kata' && !f.word.trim()) errors.word = 'Isi kata satuannya, misalnya porsi.';
  if (!f.period.trim()) errors.period = 'Periode wajib diisi.';
  if (!f.source.trim()) errors.source = 'Sumber wajib diisi.';
  if (Object.keys(errors).length) return { errors, chart: null };
  const bar = (label, value) => ({ label: label.trim(), value: toNumber(value), text: withUnit(value, f.unit, f.word), short: shortForm(value, f.unit, f.word) });
  return {
    errors,
    chart: {
      title: f.title.trim(), period: `Periode: ${f.period.trim()}`, source: `Sumber: ${f.source.trim()}`,
      bars: [bar(f.beforeLabel, before.value), bar(f.afterLabel, after.value)],
      change: compare(before.value, after.value, f.unit, f.word),
    },
  };
}

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - (1 - x) ** 3);

// Keadaan animasi pada detik t. Angka baru tampil setelah batangnya penuh,
// jadi tidak ada bingkai yang memperlihatkan angka antara.
export function timeline(t) {
  return {
    grow: [ease((t - 1) / 3), ease((t - 5) / 3.5)],
    value: [t >= 4, t >= 8.5],
    change: ease((t - 9.5) / 1),
  };
}

const COLORS = { bg: '#14161a', ink: '#f7f5ef', muted: '#b9bcc4', before: '#8f96a3', after: '#f5c400', line: '#4a4f59' };
const FONT = '"Bahnschrift", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif';

function wrap(g, text, width, maxLines) {
  const words = text.split(/\s+/);
  const lines = [''];
  for (const word of words) {
    let rest = word;
    const joined = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${rest}` : rest;
    if (g.measureText(joined).width <= width) { lines[lines.length - 1] = joined; continue; }
    if (lines[lines.length - 1]) lines.push('');
    while (g.measureText(rest).width > width && rest.length > 1) {
      let n = rest.length - 1;
      while (n > 1 && g.measureText(rest.slice(0, n)).width > width) n -= 1;
      lines[lines.length - 1] = rest.slice(0, n);
      lines.push('');
      rest = rest.slice(n);
    }
    lines[lines.length - 1] = rest;
  }
  return lines.length <= maxLines ? lines : null;
}

// Teks diperkecil sampai muat; tidak pernah dipotong.
function block(g, text, { x, y, width, size, maxLines, weight = 700, color, align = 'left' }) {
  let s = size;
  let lines = null;
  for (; s >= 8; s -= 1) {
    g.font = `${weight} ${s}px ${FONT}`;
    lines = wrap(g, text, width, maxLines);
    if (lines) break;
  }
  if (!lines) { s = 8; lines = wrap(g, text, width, 99); }
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'top';
  lines.forEach((line, i) => g.fillText(line, x, y + i * s * 1.18));
  return lines.length * s * 1.18;
}

export function drawFrame(g, chart, t, W, H) {
  const state = timeline(t);
  // bingkai pendek dikecilkan supaya batang tetap punya ruang
  const u = Math.min(W / 720, H / 1000);
  const pad = 44 * u;
  const inner = W - pad * 2;
  g.fillStyle = COLORS.bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = COLORS.after;
  g.fillRect(pad, pad, 90 * u, 12 * u);

  const titleH = block(g, chart.title, { x: pad, y: pad + 30 * u, width: inner, size: 54 * u, maxLines: 3, color: COLORS.ink });

  // kaki: periode dan sumber selalu tampil
  g.font = `400 ${24 * u}px ${FONT}`;
  const footTop = H - pad - 108 * u;
  block(g, chart.period, { x: pad, y: footTop, width: inner, size: 26 * u, maxLines: 1, weight: 700, color: COLORS.ink });
  block(g, chart.source, { x: pad, y: footTop + 38 * u, width: inner, size: 24 * u, maxLines: 2, weight: 400, color: COLORS.muted });

  const changeTop = footTop - 150 * u;
  if (state.change > 0) {
    g.globalAlpha = state.change;
    const h = block(g, chart.change.headline, { x: pad, y: changeTop, width: inner, size: 58 * u, maxLines: 2, color: COLORS.after });
    if (chart.change.detail) block(g, chart.change.detail, { x: pad, y: changeTop + h + 6 * u, width: inner, size: 26 * u, maxLines: 2, weight: 400, color: COLORS.muted });
    g.globalAlpha = 1;
  }

  const top = pad + 30 * u + titleH + 30 * u;
  const bottom = changeTop - 20 * u;
  const values = chart.bars.map((b) => b.value);
  const hi = Math.max(0, ...values);
  const lo = Math.min(0, ...values);
  const span = hi - lo || 1;
  const column = inner / 2;
  const labelH = 40 * u;
  const valueH = 92 * u;
  const plotTop = top + valueH;
  const plotH = Math.max(40 * u, bottom - plotTop - labelH - (lo < 0 ? valueH : 0));
  const zero = plotTop + (hi / span) * plotH;
  chart.bars.forEach((bar, i) => {
    const x = pad + i * column;
    const width = column - 24 * u;
    const full = (Math.abs(bar.value) / span) * plotH;
    const h = full * state.grow[i];
    g.fillStyle = i ? COLORS.after : COLORS.before;
    g.fillRect(x, bar.value >= 0 ? zero - h : zero, width, h);
    if (state.value[i]) {
      const vy = bar.value >= 0 ? zero - full - valueH : zero + full + 8 * u;
      const used = block(g, bar.text, { x, y: vy, width, size: 46 * u, maxLines: 1, color: COLORS.ink });
      if (bar.short) block(g, bar.short, { x, y: vy + used + 2 * u, width, size: 26 * u, maxLines: 1, weight: 400, color: COLORS.muted });
    }
    block(g, bar.label, { x, y: bottom - labelH + 8 * u, width, size: 28 * u, maxLines: 1, color: i ? COLORS.after : COLORS.muted });
  });
  g.fillStyle = COLORS.line;
  g.fillRect(pad, zero - u, inner, 2 * u);
}
