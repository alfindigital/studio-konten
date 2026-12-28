// Halaman Cek Takarir.
import { h, fill, button, hint, actions, pageHead, section, field, textInput, textArea, fileInput, toast, download, confirmDialog } from './ui.js';
import { store, commit, hooks, say } from './ctx.js';
import * as T from './takarir.js';
import { MAX_TERMS } from './backup.js';
import { sampleTakarir } from './sample.js';

const TOOL = 'takarir';
const AUTO = ['tumpang', 'urutan', 'kosong', 'baris', 'panjang', 'istilah'];
const SHOWN = 60;
// per mode (asli atau contoh): riwayat untuk Batalkan dan berkas video
const sessions = new Map();
const sessionFor = (mode) => {
  if (!sessions.has(mode)) sessions.set(mode, { undo: [], video: null, encoding: '' });
  return sessions.get(mode);
};
export const forget = () => sessions.clear();

export function view() {
  const data = store.data(TOOL);
  const mode = store.isSample(TOOL);
  const session = sessionFor(mode);
  const results = h('div', {});
  const videoBox = h('div', {});
  let video = null;
  let url = '';
  let doc = null;

  hooks.cleanup(() => { if (video) { video.pause(); video.removeAttribute('src'); video.load(); } if (url) URL.revokeObjectURL(url); });

  const settings = () => ({ maxChars: data.maxChars, maxCps: data.maxCps, terms: data.terms });

  const change = (text, message, name = data.name) => {
    session.undo.push({ text: data.text, name: data.name });
    if (session.undo.length > 50) session.undo.shift();
    data.text = text;
    data.name = name;
    commit(TOOL);
    refresh();
    say(message);
    results.querySelector('h2')?.focus();
  };
  const apply = (next, message) => change(T.serialize(next), message);

  const load = (text, name, encoding) => {
    if (text.length > T.MAX_CAPTION_CHARS) return toast('Teksnya terlalu panjang. Batasnya sekitar 1,5 juta karakter.');
    if (!T.cuesOf(T.parseCaptions(text)).length) return toast('Tidak ada baris waktu SRT atau VTT yang terbaca.');
    session.encoding = encoding;
    change(text, 'Takarir dibaca.', name);
    return true;
  };

  const seek = (ms) => {
    if (!video) return;
    video.currentTime = ms / 1000;
    videoBox.scrollIntoView({ block: 'nearest' });
  };

  function showVideo() {
    if (url) URL.revokeObjectURL(url);
    url = '';
    video = null;
    const picker = fileInput('Video pendamping (opsional)', 'video/*', ([file]) => { session.video = file; showVideo(); refresh(); });
    if (!session.video) { fill(videoBox, picker, hint('Videonya hanya diputar di sini. Tidak disimpan, jadi dipilih lagi sesudah halaman dimuat ulang.')); return; }
    url = URL.createObjectURL(session.video);
    const caption = h('div', { class: 'overlay', 'aria-hidden': 'true' });
    video = h('video', { controls: true, playsinline: true, preload: 'metadata', src: url, class: 'player' });
    video.addEventListener('error', () => toast('Browser ini tidak bisa memutar video itu. Coba MP4.'));
    video.addEventListener('timeupdate', () => {
      const ms = video.currentTime * 1000;
      const now = doc ? T.cuesOf(doc).filter((c) => ms >= c.start && ms < c.end) : [];
      caption.textContent = now.map((c) => T.visible(c.lines.join('\n'))).join('\n');
    });
    fill(videoBox, h('div', { class: 'screen' }, video, caption),
      h('p', { class: 'hint' }, `Diputar: ${session.video.name}`), actions(button('Lepas video', () => { session.video = null; showVideo(); refresh(); }, 'btn--small')));
  }

  function editor(cue, box) {
    const start = textInput(T.formatStamp(cue.start, doc.format), () => {}, { inputmode: 'numeric' });
    const end = textInput(T.formatStamp(cue.end, doc.format), () => {}, { inputmode: 'numeric' });
    const text = textArea(cue.lines.join('\n'), () => {}, { rows: 3 });
    const message = h('p', { class: 'field-msg', role: 'alert' });
    fill(box, h('div', { class: 'pair' }, field('Mulai', start), field('Selesai', end)), field('Teks', text), message,
      actions(button('Simpan cue', () => {
        const a = T.parseStamp(start.value);
        const b = T.parseStamp(end.value);
        if (a === null || b === null) { message.textContent = 'Tulis waktu seperti 00:01:02,500.'; return; }
        const original = [T.formatStamp(cue.start, doc.format), T.formatStamp(cue.end, doc.format)];
        try {
          let next = doc;
          if (start.value !== original[0] || end.value !== original[1]) next = T.setTimes(next, cue.uid, a, b);
          if (text.value !== cue.lines.join('\n')) next = T.setText(next, cue.uid, text.value);
          if (next === doc) { fill(box); return; }
          apply(next, 'Cue disimpan.');
        } catch (err) {
          message.textContent = err.message;
        }
      }, 'btn--primary btn--small'), button('Tutup', () => fill(box), 'btn--small')));
    text.focus();
  }

  const beforeAfter = (p) => h('div', { class: 'diff' },
    h('div', {}, h('strong', {}, 'Sebelum'), h('pre', {}, p.before)),
    h('div', {}, h('strong', {}, 'Sesudah'), h('pre', {}, p.now)));

  function findingItem(finding, findings, numbers) {
    const cue = doc.items.find((x) => x.uid === finding.uid);
    const box = h('div', {});
    const buttons = [];
    if (finding.kind === 'ejaan') {
      for (const form of finding.forms) {
        buttons.push(button(`"${form}" yang benar`, () => {
          const others = finding.forms.filter((f) => f.toLowerCase() !== form.toLowerCase());
          if (!others.length) return toast('Bedanya hanya huruf besar. Edit cue-nya sendiri.');
          if (data.terms.length >= MAX_TERMS) return toast('Daftar istilah sudah penuh.');
          data.terms.push({ right: form, wrong: others.join(', ') });
          commit(TOOL);
          drawTerms();
          refresh();
          return say(`"${form}" masuk daftar istilah. Periksa perbaikannya di bawah.`);
        }, 'btn--small'));
      }
    } else if (AUTO.includes(finding.kind)) {
      buttons.push(button('Lihat perbaikan', () => {
        const p = T.propose(doc, settings(), finding, findings);
        if (!p.ok) { fill(box, h('p', { class: 'note' }, `Perlu diedit manual. ${p.reason}`)); return; }
        fill(box, h('p', {}, h('strong', {}, p.label)), beforeAfter(p), actions(button('Terapkan', () => apply(p.doc, 'Diperbaiki.'), 'btn--primary btn--small'), button('Batal', () => fill(box), 'btn--small')));
      }, 'btn--small'));
    } else {
      box.append(h('p', { class: 'hint' }, 'Perlu diedit manual.'));
    }
    buttons.push(button('Edit cue', () => editor(cue, box), 'btn--small'));
    if (session.video) buttons.push(button('Lompat di video', () => seek(cue.start), 'btn--small'));
    return h('li', { class: 'finding' },
      h('p', { class: 'stamp' }, `Cue ${numbers.get(cue.uid)}, ${T.formatStamp(cue.start, doc.format)} - ${T.formatStamp(cue.end, doc.format)}`),
      h('p', { class: 'cuetext' }, cue.lines.join('\n') || '(kosong)'),
      h('p', {}, finding.message), actions(buttons), box);
  }

  function previewAll(kind) {
    const all = T.fixAll(doc, settings(), kind);
    if (!all.changes.length) return toast('Tidak ada yang bisa diperbaiki otomatis di kategori ini. Edit sendiri.');
    const list = h('div', { class: 'scroll' }, all.changes.slice(0, 200).map(beforeAfter),
      all.changes.length > 200 ? hint(`Ditampilkan 200 dari ${all.changes.length} perubahan.`) : null);
    return confirmDialog(`Perbaiki semua: ${T.KINDS[kind]}`,
      h('div', {}, h('p', {}, `${all.changes.length} perubahan.${all.left ? ` ${all.left} sisanya perlu diedit manual.` : ''} Bisa dibatalkan sesudahnya.`), list),
      'Terapkan semua', () => apply(all.doc, `${all.changes.length} perubahan diterapkan.`));
  }

  function badBlocks() {
    const bad = T.badOf(doc);
    if (!bad.length) return null;
    return section(`Blok tidak terbaca (${bad.length})`,
      h('p', {}, 'Blok ini tidak punya baris waktu yang sah. Tidak dibuang, dan ikut diekspor apa adanya sampai kamu memperbaiki atau membuangnya.'),
      h('ul', { class: 'findings' }, bad.slice(0, SHOWN).map((item) => {
        const text = textArea(item.raw, () => {}, { rows: 3, 'aria-label': `Isi blok di baris ${item.line}` });
        return h('li', { class: 'finding' }, h('p', { class: 'stamp' }, item.line ? `Mulai di baris ${item.line} berkas` : 'Blok rusak'), text, actions(
          button('Baca ulang blok ini', () => apply(T.replaceBlock(doc, item.uid, text.value), 'Blok dibaca ulang.'), 'btn--small'),
          button('Buang blok', () => apply(T.removeItem(doc, item.uid), 'Blok dibuang. Bisa dibatalkan.'), 'btn--small btn--danger')));
      })));
  }

  function exportSection() {
    const save = (format) => {
      const base = (data.name || 'takarir').replace(/\.[^.]*$/, '') || 'takarir';
      const out = () => {
        download(`${base}-diperiksa.${format}`, T.serialize(doc, format), format === 'vtt' ? 'text/vtt' : 'application/x-subrip');
        toast(T.badOf(doc).length ? `Diunduh. Masih ada ${T.badOf(doc).length} blok rusak di dalamnya.` : 'Diunduh.');
      };
      const notes = T.exportNotes(doc, format);
      if (!notes.length) return out();
      return confirmDialog(`Ekspor ${format.toUpperCase()}`, h('ul', {}, notes.map((n) => h('li', {}, n))), 'Unduh saja', out);
    };
    return section('Ekspor',
      hint('Cue yang tidak kamu ubah ditulis dengan teks dan waktu aslinya. Hasilnya UTF-8.'),
      T.badOf(doc).length ? h('p', { class: 'note' }, `Masih ada ${T.badOf(doc).length} blok rusak. Ikut diekspor apa adanya.`) : null,
      actions(button('Unduh SRT', () => save('srt'), 'btn--primary'), button('Unduh VTT', () => save('vtt'), 'btn--primary')));
  }

  function refresh() {
    doc = data.text ? T.parseCaptions(data.text) : null;
    const undo = session.undo.length ? button('Batalkan perubahan terakhir', () => {
      const previous = session.undo.pop();
      data.text = previous.text;
      data.name = previous.name;
      commit(TOOL);
      refresh();
      say('Dibatalkan.');
      results.querySelector('h2')?.focus();
    }, 'btn--small') : null;
    if (!doc) {
      fill(results, h('div', { class: 'empty' }, h('p', {}, 'Belum ada takarir. Pilih berkas, tempel teksnya, atau coba contoh.'), undo));
      return;
    }
    const findings = T.analyze(doc, settings());
    const cues = T.cuesOf(doc);
    const numbers = new Map(cues.map((c, i) => [c.uid, i + 1]));
    const groups = Object.keys(T.KINDS).map((kind) => [kind, findings.filter((f) => f.kind === kind)]).filter(([, list]) => list.length);
    fill(results,
      section('', h('h2', { tabindex: '-1' }, findings.length ? `${findings.length} temuan di ${cues.length} cue` : `${cues.length} cue, tidak ada temuan`),
        h('p', { class: 'hint' }, `${data.name || 'Teks tempelan'} (${doc.format.toUpperCase()}${session.encoding && session.encoding !== 'UTF-8' ? `, dibaca sebagai ${session.encoding}. Cek huruf beraksen dan emoji` : ''})`),
        doc.joined ? hint(`${doc.joined} cue tidak dipisah baris kosong. Tetap dibaca.`) : null,
        findings.length ? null : h('p', { class: 'ok' }, 'Lolos pemeriksaan otomatis. Ejaan dan isi tetap perlu kamu baca.'),
        actions(undo)),
      groups.map(([kind, list]) => section(`${T.KINDS[kind]} (${list.length})`,
        AUTO.includes(kind) ? actions(button('Perbaiki semua', () => previewAll(kind), 'btn--small', { 'aria-label': `Perbaiki semua: ${T.KINDS[kind]}` })) : null,
        h('ul', { class: 'findings' }, list.slice(0, SHOWN).map((f) => findingItem(f, findings, numbers))),
        list.length > SHOWN ? hint(`Ditampilkan ${SHOWN} dari ${list.length}. Sisanya muncul setelah yang di atas beres.`) : null)),
      badBlocks(),
      exportSection());
  }

  const termBox = h('div', {});
  function drawTerms() {
    fill(termBox,
      data.terms.map((term, i) => h('div', { class: 'term' },
        field('Penulisan benar', textInput(term.right, () => {}, { maxlength: 100, onchange: (e) => { term.right = e.target.value; commit(TOOL); refresh(); } })),
        field('Penulisan salah (pisahkan dengan koma)', textInput(term.wrong, () => {}, { maxlength: 500, onchange: (e) => { term.wrong = e.target.value; commit(TOOL); refresh(); } })),
        button('Hapus', () => { data.terms.splice(i, 1); commit(TOOL); drawTerms(); refresh(); }, 'btn--small', { 'aria-label': `Hapus istilah ${term.right}` }))),
      actions(button('Tambah istilah', () => {
        if (data.terms.length >= MAX_TERMS) return toast('Daftar istilah sudah penuh.');
        data.terms.push({ right: '', wrong: '' });
        commit(TOOL);
        drawTerms();
        return termBox.querySelectorAll('.term input')[(data.terms.length - 1) * 2].focus();
      }, 'btn--small')));
  }

  const limit = (label, key, lo, hi) => field(label, h('input', {
    type: 'number', inputmode: 'numeric', min: lo, max: hi, value: String(data[key]),
    onchange: (e) => {
      const v = Math.round(Number(e.target.value));
      if (!(v >= lo && v <= hi)) { e.target.value = String(data[key]); return toast(`Isi angka ${lo} sampai ${hi}.`); }
      data[key] = v;
      commit(TOOL);
      return refresh();
    },
  }));

  const paste = textArea('', () => {}, { rows: 4, class: 'code', placeholder: '1\n00:00:01,000 --> 00:00:03,000\nTeks takarir' });

  drawTerms();
  showVideo();
  refresh();

  return [
    pageHead('Cek Takarir', actions(
      h('a', { class: 'btn btn--small', href: '#/takarir/geser' }, 'Geser waktu'),
      mode ? null : button('Coba contoh', () => { sessions.delete(true); store.startSample(TOOL, sampleTakarir()); hooks.render(); }, 'btn--small'))),
    h('p', {}, 'Cari waktu yang bertabrakan, baris kepanjangan, dan istilah yang salah tulis. Tidak ada yang berubah tanpa kamu tekan.'),
    fileInput('Berkas takarir (SRT atau VTT)', '.srt,.vtt,text/vtt,application/x-subrip', async ([file]) => {
      if (file.size > T.MAX_CAPTION_CHARS * 3) return toast('Berkasnya terlalu besar untuk takarir.');
      const { text, encoding } = T.decodeBytes(new Uint8Array(await file.arrayBuffer()));
      return load(text, file.name.slice(0, 300), encoding);
    }),
    h('details', {}, h('summary', {}, 'Atau tempel teksnya'), field('Isi SRT atau VTT', paste),
      actions(button('Periksa tempelan', () => { if (load(paste.value, '', 'UTF-8')) paste.value = ''; }, 'btn--primary'))),
    videoBox,
    h('details', {}, h('summary', {}, 'Batas dan daftar istilah'),
      h('div', { class: 'pair' }, limit('Karakter per baris', 'maxChars', 10, 200), limit('Karakter per detik', 'maxCps', 5, 60)),
      hint('42 karakter dan 17 karakter per detik itu titik awal yang umum, bukan standar. Sesuaikan dengan penontonmu.'),
      h('p', {}, 'Contoh istilah: benar "login", salah "log in, log-in". Hanya kata utuh yang dicocokkan.'),
      termBox),
    results,
  ];
}
