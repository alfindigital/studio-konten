// Halaman Angka Bergerak.
import { h, fill, button, hint, actions, pageHead, section, field, select, textInput, toast, downloadBlob } from './ui.js';
import { store, commit, hooks } from './ctx.js';
import * as N from './angka.js';
import { recordVideo, supportedMime, drawnRuntime } from './engine.js';
import { extensionFor, formatName, formatSecs } from './pembuka.js';
import { sampleAngka } from './sample.js';

const TOOL = 'angka';
export const forget = () => {};

export function view() {
  const data = store.data(TOOL);
  const mode = store.isSample(TOOL);
  const canvas = h('canvas', { class: 'stage-canvas', role: 'img', 'aria-label': 'Pratinjau animasi' });
  const summary = h('p', { role: 'status' });
  const exportBox = h('div', {});
  const errorsFor = {};
  const readings = {};
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let chart = null;
  let loop = 0;
  let exporting = null;

  const stop = () => { cancelAnimationFrame(loop); loop = 0; };
  hooks.cleanup(() => { stop(); exporting?.abort(new Error('Ekspor dibatalkan karena kamu pindah halaman.')); });

  const size = () => N.SIZES[data.frame];
  const paint = (t) => {
    if (exporting) return;
    [canvas.width, canvas.height] = size();
    const g = canvas.getContext('2d');
    if (chart) N.drawFrame(g, chart, t, canvas.width, canvas.height);
    else g.clearRect(0, 0, canvas.width, canvas.height);
  };

  const play = () => {
    stop();
    if (!chart) return toast('Lengkapi isian yang bertanda dulu.');
    if (exporting) return toast('Tunggu ekspor selesai.');
    const startedAt = performance.now();
    const step = () => {
      const t = Math.min(N.DURATION, (performance.now() - startedAt) / 1000);
      paint(t);
      loop = t < N.DURATION ? requestAnimationFrame(step) : 0;
    };
    step();
    return null;
  };

  function update(showErrors = true) {
    stop();
    const made = N.buildChart(data);
    chart = made.chart;
    for (const [key, el] of Object.entries(errorsFor)) el.textContent = showErrors ? made.errors[key] || '' : '';
    for (const key of ['beforeValue', 'afterValue']) {
      const parsed = N.parseNumber(data[key]);
      readings[key].textContent = parsed.value ? `Dibaca: ${N.withUnit(parsed.value, data.unit, data.word)}` : '';
    }
    summary.textContent = chart
      ? `${chart.bars[0].label}: ${chart.bars[0].text}. ${chart.bars[1].label}: ${chart.bars[1].text}. ${chart.change.headline}. ${chart.change.detail}`
      : 'Animasi muncul setelah semua isian wajib terisi.';
    paint(N.DURATION);
    if (!exporting) fill(exportBox);
  }

  const input = (key, label, attrs = {}) => {
    errorsFor[key] = h('p', { class: 'field-msg' });
    const el = textInput(data[key], (v) => { data[key] = v; commit(TOOL); update(); }, attrs);
    return h('div', {}, field(label, el), errorsFor[key]);
  };
  const number = (key, label) => {
    readings[key] = h('p', { class: 'hint' });
    return h('div', {}, input(key, label, { inputmode: 'decimal', maxlength: 40 }), readings[key]);
  };

  const wordBox = input('word', 'Kata satuan', { maxlength: 20, placeholder: 'porsi' });
  wordBox.hidden = data.unit !== 'kata';

  async function exportVideo() {
    if (exporting) return toast('Ekspor masih berjalan.');
    if (!chart) return toast('Lengkapi isian yang bertanda dulu.');
    stop();
    const abort = new AbortController();
    exporting = abort;
    const fixed = chart;
    const [width, height] = size();
    const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Kemajuan ekspor video' });
    fill(exportBox, h('p', { class: 'note', role: 'status' }, 'Merekam 15 detik waktu nyata. Biarkan tab ini terlihat sampai selesai.'), bar,
      actions(button('Batalkan ekspor', () => abort.abort(new Error('Ekspor dibatalkan.')), 'btn--small')));
    try {
      const { blob, mime, seconds } = await recordVideo({
        make: (audio, output) => [{ rt: drawnRuntime({ duration: N.DURATION, paint: (g, t, W, H) => N.drawFrame(g, fixed, t, W, H) }, audio, output), from: 0, to: N.DURATION }],
        width, height, fit: 'pas', canvas, signal: abort.signal, onProgress: (done, total) => { bar.value = done / total; },
      });
      const name = `angka-bergerak.${extensionFor(mime)}`;
      downloadBlob(name, blob);
      fill(exportBox, h('p', { class: 'ok', role: 'status' }, `Video jadi: ${name}, ${formatName(mime)}, ${formatSecs(seconds)}. Suaranya senyap.`),
        actions(button('Unduh lagi', () => downloadBlob(name, blob), 'btn--small')));
    } catch (err) {
      fill(exportBox, h('p', { class: 'field-msg', role: 'alert' }, err.message || 'Ekspor gagal.'));
    } finally {
      exporting = null;
    }
    return null;
  }

  const exportPng = () => {
    if (!chart) return toast('Lengkapi isian yang bertanda dulu.');
    if (exporting) return toast('Tunggu ekspor video selesai.');
    stop();
    paint(N.DURATION);
    return canvas.toBlob((blob) => (blob ? downloadBlob('angka-bergerak.png', blob) : toast('PNG gagal dibuat.')), 'image/png');
  };

  const mime = supportedMime();
  const form = [
    input('title', 'Judul', { maxlength: 80 }),
    field('Satuan', select(data.unit, Object.entries(N.UNITS), (v) => { data.unit = v; wordBox.hidden = v !== 'kata'; commit(TOOL); update(); })),
    wordBox,
    h('div', { class: 'pair' }, input('beforeLabel', 'Label sebelum', { maxlength: 30 }), number('beforeValue', 'Angka sebelum')),
    h('div', { class: 'pair' }, input('afterLabel', 'Label sesudah', { maxlength: 30 }), number('afterValue', 'Angka sesudah')),
    input('period', 'Periode (wajib)', { maxlength: 60, placeholder: 'Januari sampai Maret' }),
    input('source', 'Sumber (wajib)', { maxlength: 120, placeholder: 'Catatan kasir toko' }),
    field('Bingkai', select(data.frame, Object.keys(N.SIZES).map((k) => [k, k]), (v) => { data.frame = v; commit(TOOL); update(); })),
  ];
  update(Boolean(data.beforeValue || data.title));
  if (chart && !still.matches) play();

  return [
    pageHead('Angka Bergerak', mode ? null : button('Coba contoh', () => { store.startSample(TOOL, sampleAngka()); hooks.render(); }, 'btn--small')),
    h('p', {}, 'Dua angka jadi perbandingan bergerak 15 detik. Perubahannya dihitung dari angka persis yang kamu ketik.'),
    hint('Ribuan pakai titik, desimal pakai koma: 1.250.000 atau 4,5.'),
    form,
    section('Pratinjau',
      h('div', { class: 'stage' }, canvas),
      summary,
      still.matches ? hint('Perangkatmu meminta gerak dikurangi, jadi yang tampil gambar diam. Animasi hanya jalan kalau kamu tekan.') : null,
      actions(button('Putar animasi', play, 'btn--primary'), button('Gambar diam', () => { stop(); paint(N.DURATION); }))),
    section('Ekspor',
      h('p', {}, mime ? `Video di browser ini berbentuk ${formatName(mime)}. PNG berisi bingkai terakhir.` : 'Browser ini tidak bisa merekam video dari halaman. PNG tetap bisa.'),
      actions(mime ? button('Ekspor video', exportVideo, 'btn--primary') : null, button('Unduh PNG', exportPng)),
      exportBox),
  ];
}
