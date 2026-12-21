// Halaman Banding Pembuka.
import { h, fill, button, hint, actions, pageHead, section, field, select, textInput, fileInput, toast, downloadBlob } from './ui.js';
import { store, commit, hooks } from './ctx.js';
import * as P from './pembuka.js';
import { openVideo, fileRuntime, drawnRuntime, paintClip, createPlayer, recordVideo, supportedMime } from './engine.js';
import { SLOTS, emptySlot } from './backup.js';
import { sampleClips } from './sample.js';

const TOOL = 'pembuka';
// klip hanya hidup di memori: { file, duration } atau { drawn, duration }
const clipSets = new Map();
const clipsFor = (mode) => {
  if (!clipSets.has(mode)) clipSets.set(mode, {});
  return clipSets.get(mode);
};
export const forget = () => clipSets.clear();

const SLOT_NAMES = { A: 'Pembuka A', B: 'Pembuka B', C: 'Pembuka C', isi: 'Klip isi' };

function startSample() {
  clipSets.delete(true);
  const data = { frame: '9:16', fit: 'pas', slots: {} };
  for (const id of SLOTS) {
    data.slots[id] = { ...emptySlot(), name: sampleClips[id].name };
    clipsFor(true)[id] = { drawn: sampleClips[id], duration: sampleClips[id].duration };
  }
  store.startSample(TOOL, data);
  hooks.render();
}

export function view() {
  const data = store.data(TOOL);
  const mode = store.isSample(TOOL);
  const clips = clipsFor(mode);
  const changed = () => commit(TOOL);
  const slotBox = h('div', { class: 'slots' });
  const versionBox = h('div', {});
  const tableBox = h('div', {});
  const canvas = h('canvas', { class: 'stage-canvas', role: 'img', 'aria-label': 'Pratinjau versi' });
  const caption = h('p', { class: 'stamp', role: 'status' }, 'Pratinjau kosong.');
  const player = createPlayer(canvas);
  let previews = [];
  let exporting = null;
  let now = { version: '', time: 0, muted: false };
  let gone = false;

  const releasePreviews = () => { for (const p of previews) p.close(); previews = []; };
  hooks.cleanup(() => {
    gone = true;
    player.stop();
    if (exporting) { exporting.abort(new Error('Ekspor dibatalkan karena kamu pindah halaman.')); }
    releasePreviews();
  });

  const range = (id) => {
    const clip = clips[id];
    if (!clip) return { error: `${SLOT_NAMES[id]} belum dipilih.` };
    return P.trimRange(data.slots[id].start, data.slots[id].end, clip.duration);
  };
  // -> { plan } atau { error }
  const planFor = (version) => {
    const opener = range(version);
    if (opener.error) return { error: opener.error };
    const body = range('isi');
    if (body.error) return { error: body.error };
    return { plan: P.versionPlan(opener, body) };
  };
  const frameSize = () => P.FRAMES[data.frame];
  const resizeStage = () => { if (!exporting) [canvas.width, canvas.height] = frameSize(); };

  const segmentsFor = (versions) => (audio, output) => versions.flatMap((v) => planFor(v).plan.map((seg) => {
    const clip = clips[seg.role === 'pembuka' ? v : 'isi'];
    const rt = clip.file ? fileRuntime(clip.file, audio, output) : drawnRuntime({ duration: clip.duration, tone: clip.drawn.tone, paint: paintClip(clip.drawn) }, audio, output);
    return { rt, from: seg.from, to: seg.to, version: v, role: seg.role };
  }));

  function play(versions, muted) {
    if (exporting) return toast('Tunggu ekspor selesai atau batalkan dulu.');
    resizeStage();
    let segments = [];
    let index = 0;
    return player.play({
      make: (audio, output) => { segments = segmentsFor(versions)(audio, output); return segments; },
      fit: data.fit,
      muted,
      onSwitch: (i) => { index = i; },
      onProgress: (done) => {
        const seg = segments[index];
        const before = segments.slice(0, index).filter((s) => s.version !== seg.version).reduce((n, s) => n + s.to - s.from, 0);
        now = { version: seg.version, time: done - before, muted };
        caption.textContent = `Versi ${seg.version}, ${seg.role === 'pembuka' ? 'pembuka' : 'isi'}, detik ${now.time.toFixed(1).replace('.', ',')}${muted ? ', tanpa suara' : ''}`;
      },
      onEnd: () => { caption.textContent = `Selesai memutar ${versions.join(', ')}.`; },
      onError: (err) => toast(err.message),
    });
  }

  function slotCard(id) {
    const info = data.slots[id];
    const clip = clips[id];
    const body = h('div', { class: 'slot' }, h('h3', {}, SLOT_NAMES[id]));
    body.append(fileInput(`${clip ? 'Ganti' : 'Pilih'} berkas ${SLOT_NAMES[id]}`, 'video/*', async ([file]) => {
      try {
        const video = await openVideo(file);
        const { duration } = video.el;
        video.close();
        if (duration > P.MAX_CLIP_SECONDS) return toast('Klip maksimal 10 menit.');
        player.stop();
        if (info.name !== file.name.slice(0, 300)) data.slots[id] = { ...emptySlot(), name: file.name.slice(0, 300) };
        clips[id] = { file, duration };
        changed();
        return draw();
      } catch (err) {
        return toast(`${file.name}: ${err.message}`);
      }
    }));
    if (!clip) {
      if (info.name) body.append(h('p', { class: 'note' }, `Terakhir kamu memakai "${info.name}". Pilih lagi berkasnya: video tidak disimpan.`));
      return body;
    }
    let element = null;
    if (clip.file) {
      openVideo(clip.file).then((video) => {
        if (gone) return video.close();
        previews.push(video);
        element = video.el;
        element.controls = true;
        element.className = 'player';
        element.setAttribute('aria-label', `Pemutar ${SLOT_NAMES[id]}`);
        holder.append(element);
        return null;
      }).catch((err) => toast(err.message));
    }
    const holder = h('div', {});
    const problem = h('p', { class: 'field-msg', role: 'alert' });
    const check = () => { problem.textContent = range(id).error || ''; };
    const trim = (key, label, placeholder) => {
      const input = textInput(info[key], (v) => { info[key] = v.slice(0, 12); changed(); check(); drawVersions(); }, { inputmode: 'decimal', placeholder, maxlength: 12 });
      return h('div', {}, field(label, input), element === null && !clip.file ? null : button(`${key === 'start' ? 'Awal' : 'Akhir'} dari pemutar`, () => {
        if (!element) return;
        info[key] = String(Math.round(element.currentTime * 10) / 10).replace('.', ',');
        input.value = info[key];
        changed();
        check();
        drawVersions();
      }, 'btn--small'));
    };
    body.append(h('p', {}, `${clip.file ? clip.file.name : clip.drawn.name}, ${P.formatSecs(clip.duration)}`), holder,
      h('div', { class: 'pair' }, trim('start', 'Mulai di detik', '0'), trim('end', 'Selesai di detik', String(Math.round(clip.duration * 10) / 10).replace('.', ','))),
      problem, actions(button('Lepas klip', () => { player.stop(); delete clips[id]; data.slots[id] = emptySlot(); changed(); draw(); }, 'btn--small')));
    check();
    return body;
  }

  async function exportVersion(version, box) {
    if (exporting) return toast('Satu ekspor dulu. Tunggu atau batalkan.');
    const made = planFor(version);
    if (made.error) return toast(made.error);
    player.stop();
    const abort = new AbortController();
    exporting = abort;
    const bar = h('progress', { max: 1, value: 0, 'aria-label': `Kemajuan ekspor versi ${version}` });
    fill(box, h('p', { class: 'note', role: 'status' }, `Merekam versi ${version}, ${P.formatSecs(P.planLength(made.plan))} waktu nyata. Biarkan tab ini terlihat sampai selesai.`),
      bar, actions(button('Batalkan ekspor', () => abort.abort(new Error('Ekspor dibatalkan.')), 'btn--small')));
    const [width, height] = frameSize();
    caption.textContent = `Merekam versi ${version}.`;
    try {
      const { blob, mime, seconds } = await recordVideo({
        make: segmentsFor([version]), width, height, fit: data.fit, canvas, signal: abort.signal,
        onProgress: (done, total) => { bar.value = done / total; },
      });
      const name = `versi-${version}.${P.extensionFor(mime)}`;
      downloadBlob(name, blob);
      fill(box, h('p', { class: 'ok', role: 'status' }, `Versi ${version} jadi: ${name}, ${P.formatName(mime)}, ${P.formatSecs(seconds)}.`),
        actions(button('Unduh lagi', () => downloadBlob(name, blob), 'btn--small')));
    } catch (err) {
      fill(box, h('p', { class: 'field-msg', role: 'alert' }, err.message || 'Ekspor gagal.'));
      toast(err.message || 'Ekspor gagal.');
    } finally {
      exporting = null;
      caption.textContent = 'Siap.';
    }
    return null;
  }

  function drawVersions() {
    // jangan membuang tombol batal dan kemajuan yang sedang berjalan
    if (exporting) return;
    const mime = supportedMime();
    const ready = P.VERSIONS.filter((v) => !planFor(v).error);
    fill(versionBox,
      h('p', {}, mime ? `Ekspor di browser ini menghasilkan ${P.formatName(mime)}, ukuran ${frameSize().join(' x ')}.` : 'Browser ini tidak bisa merekam video dari halaman, jadi ekspor tidak tersedia. Coba Chrome atau Edge terbaru.'),
      hint('Isi direkam ulang dari rentang sumber yang sama di tiap versi. Bukan salinan berkas yang identik.'),
      h('ul', { class: 'versions' }, P.VERSIONS.map((v) => {
        const made = planFor(v);
        const out = h('div', {});
        return h('li', {}, h('h3', {}, `Versi ${v}`),
          h('p', {}, made.error ? made.error : `Total ${P.formatSecs(P.planLength(made.plan))}: pembuka ${P.formatSecs(made.plan[0].to - made.plan[0].from)}, isi ${P.formatSecs(made.plan[1].to - made.plan[1].from)}.`),
          made.error ? null : actions(button(`Putar ${v}`, () => play([v], false), 'btn--primary btn--small'),
            mime ? button(`Ekspor video ${v}`, () => exportVersion(v, out), 'btn--small') : null), out);
      })),
      ready.length > 1 ? actions(button(`Putar ${ready.join(', ')} berurutan`, () => play(ready, false))) : null);
    drawMarks();
  }

  function drawMarks() {
    const ready = P.VERSIONS.filter((v) => !planFor(v).error);
    if (!ready.length) { fill(tableBox, hint('Siapkan minimal satu versi dulu.')); return; }
    const mark = (key, label) => button(`${label} sudah paham`, () => {
      if (!player.playing || !now.version || !now.muted) return toast('Putar tanpa suara dulu, lalu tekan saat kamu paham.');
      data.slots[now.version].marks[key] = Math.round(now.time * 10) / 10;
      changed();
      return drawMarks();
    });
    fill(tableBox,
      h('p', {}, 'Tonton tanpa suara. Tekan tombolnya di detik pertama kamu paham apa produknya, berapa harganya, dan harus berbuat apa.'),
      actions(ready.map((v) => button(`Putar ${v} tanpa suara`, () => play([v], true), 'btn--small'))),
      actions(P.MARKS.map(([key, label]) => mark(key, label))),
      h('div', { class: 'tablewrap' }, h('table', {},
        h('caption', {}, 'Detik pertama dipahami tanpa suara'),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Versi'), P.MARKS.map(([, label]) => h('th', { scope: 'col' }, label)))),
        h('tbody', {}, ready.map((v) => h('tr', {}, h('th', { scope: 'row' }, v), P.MARKS.map(([key, label]) => {
          const value = data.slots[v].marks[key];
          const input = textInput(value === null ? '' : String(value).replace('.', ','), () => {}, {
            inputmode: 'decimal', size: 5, 'aria-label': `${label}, versi ${v}, detik`, placeholder: '-',
            onchange: (e) => {
              const n = e.target.value.trim() ? P.parseSeconds(e.target.value) : null;
              if (e.target.value.trim() && (n === null || n > 600)) return toast('Isi detik dengan angka.');
              data.slots[v].marks[key] = n;
              return changed();
            },
          });
          return h('td', {}, input);
        })))))),
      hint('Angka ini catatanmu sendiri, bukan ramalan versi mana yang lebih laku.'));
  }

  function draw() {
    releasePreviews();
    fill(slotBox, SLOTS.map(slotCard));
    resizeStage();
    drawVersions();
  }

  draw();

  return [
    pageHead('Banding Pembuka', mode ? null : button('Coba contoh', startSample, 'btn--small')),
    h('p', {}, 'Tiga pembuka, satu isi. Jadikan versi A, B, dan C, tonton, lalu ekspor. Video tidak diunggah dan tidak disimpan.'),
    h('div', { class: 'pair' },
      field('Bingkai', select(data.frame, Object.keys(P.FRAMES).map((k) => [k, k]), (v, el) => { if (exporting) { el.value = data.frame; toast('Tunggu ekspor selesai dulu.'); return; } data.frame = v; changed(); player.stop(); resizeStage(); drawVersions(); })),
      field('Ukuran beda dari bingkai', select(data.fit, [['pas', 'Pas: utuh, ada bidang hitam'], ['penuh', 'Penuh: tepi terpotong']], (v) => { data.fit = v; changed(); }))),
    section('Klip', slotBox),
    section('Pratinjau', h('div', { class: 'stage' }, canvas), caption, actions(button('Berhenti', () => { player.stop(); caption.textContent = 'Dihentikan.'; }, 'btn--small'))),
    section('Versi', versionBox),
    section('Cek tanpa suara', tableBox),
  ];
}
