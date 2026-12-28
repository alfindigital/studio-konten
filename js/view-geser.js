import { actions, button, download, field, fill, h, hint, pageHead, textArea, textInput } from './ui.js';
import { decodeBytes, formatStamp, MAX_CAPTION_CHARS, visible } from './takarir.js';
import { parseSeconds, planShift, readTrack } from './geser.js';

const PAGE = 3;
let session;
export function forgetShift() { session = null; }

function sample(english) {
  const lines = english
    ? ['One dough, two flavors.', 'Mix cocoa into one half.', 'Add pandan to the rest.']
    : ['Satu adonan, dua rasa.', 'Separuhnya pakai cokelat.', 'Sisanya pakai pandan.'];
  return readTrack(lines.map((line, i) => {
    const start = 3000 + 3000 * i;
    return [i + 1, formatStamp(start) + ' --> ' + formatStamp(start + 2500), line].join('\n');
  }).join('\n\n') + '\n');
}

export function viewShift(english, current) {
  const t = (id, en) => english ? en : id;
  const number = (ms) => String(ms / 1000).replace('.', t(',', '.'));
  const initial = () => ({ demo: true, name: '', earlier: true, amount: t('1,5', '1.5'), page: 0, paste: '', pending: false });
  const s = session ??= { ...initial(), request: 0 };
  if (s.demo) s.track = sample(english);
  if (parseSeconds(s.amount)) s.amount = s.amount.replace(/[.,]/, t(',', '.'));
  const title = h('h2', {}, t('Pratinjau', 'Preview'));
  const source = h('p', { class: 'hint' });
  const status = h('p', { class: 'field-msg', role: 'alert', id: 'shift-error' });
  const summary = h('p', { class: 'shift-summary', role: 'status' });
  const preview = h('div', { class: 'shift-list' });
  const amount = textInput(s.amount, value => { s.amount = value; refresh(); },
    { inputmode: 'decimal', spellcheck: 'false', 'aria-describedby': 'shift-error' });
  const earlier = button(t('Lebih awal', 'Earlier'), () => direction(true));
  const later = button(t('Lebih lambat', 'Later'), () => direction(false));
  const save = button('', () => {
    const plan = getPlan();
    if (plan.error) return;
    const format = s.track.format;
    const base = s.name.replace(/\.(srt|vtt)$/i, '') || t('takarir', 'subtitles');
    download(base + t('-digeser.', '-shifted.') + format, plan.exportText(), format === 'vtt' ? 'text/vtt' : 'application/x-subrip');
  }, 'btn--primary');
  const previous = button(t('Sebelumnya', 'Previous'), () => { s.page -= 1; refresh(); }, 'btn--small');
  const next = button(t('Berikutnya', 'Next'), () => { s.page += 1; refresh(); }, 'btn--small');
  const pages = actions(previous, next);

  function direction(value) {
    s.earlier = value;
    refresh();
  }

  function getPlan() {
    if (s.pending) return { error: 'pending' };
    const ms = parseSeconds(s.amount);
    return planShift(s.track, s.earlier ? -ms : ms);
  }

  function explain(plan) {
    switch (plan.error) {
      case 'large': return t('Pilih berkas dengan maksimal 1,5 juta karakter.', 'Choose a file with up to 1.5 million characters.');
      case 'empty': return t('Tidak ada waktu yang terbaca. Pilih SRT atau VTT.', 'No timestamps found. Choose an SRT or VTT file.');
      case 'broken': return t('Periksa waktu atau pemisah di baris ', 'Check the timing or separator on line ') + plan.line + '.';
      case 'file': return t('Berkas tidak bisa dibaca. Pilih lagi atau tempel teksnya.', 'Could not read the file. Choose it again or paste your text.');
      case 'amount': return t('Isi detik lebih dari nol, hingga 3 angka di belakang koma.', 'Enter a positive number of seconds with up to 3 decimal places.');
      case 'overflow': return t('Waktu akhir melewati 9999 jam. Kurangi pergeseran.', 'The end time exceeds 9999 hours. Use a smaller shift.');
      case 'negative': return plan.limit === 0
        ? t('Takarir sudah mulai pada detik nol. Pilih Lebih lambat.', 'Subtitles already start at zero. Choose Later.')
        : t('Ada takarir yang akan mulai sebelum detik nol. Batasnya ', 'A subtitle would start before zero. The maximum shift is ') + number(plan.limit) + t(' detik.', ' s.');
      default: return '';
    }
  }

  function row(cue, index, plan) {
    const [start, end] = plan.range(index);
    const clocks = (label, a, b, cls) => h('div', { class: cls },
      h('span', { class: 'hint' }, label),
      h('strong', {}, formatStamp(a, s.track.format)),
      h('span', {}, t('hingga ', 'to ') + formatStamp(b, s.track.format)));
    return h('div', { class: 'shift-row' },
      h('div', { class: 'shift-caption' }, h('span', { class: 'hint' }, '#' + (index + 1)),
        h('p', { dir: 'auto' }, visible(cue.lines.join('\n')) || t('(kosong)', '(empty)'))),
      clocks(t('Semula', 'Original'), cue.start, cue.end, 'shift-old'),
      clocks(t('Sesudah', 'Shifted'), start, end, 'shift-new'));
  }

  function refresh() {
    const { track } = s;
    const plan = getPlan();
    const count = track.cues?.length || 0;
    const from = s.page * PAGE;
    const format = track.format?.toUpperCase() || '';
    earlier.setAttribute('aria-pressed', String(s.earlier));
    later.setAttribute('aria-pressed', String(!s.earlier));
    const invalid = ['amount', 'negative', 'overflow'].includes(plan.error);
    amount.setAttribute('aria-invalid', String(invalid));
    status.textContent = explain(plan);
    source.textContent = s.pending ? '' : s.demo ? t('Contoh SRT', 'Sample SRT') : s.name || t('Teks tempelan', 'Pasted text');
    if (!s.pending && s.encoding && s.encoding !== 'UTF-8') source.textContent += ' · ' + s.encoding;
    save.disabled = Boolean(plan.error);
    save.textContent = t('Unduh ', 'Download ') + (s.pending || !format ? t('salinan', 'copy') : format);
    pages.hidden = count <= PAGE || Boolean(plan.error);
    previous.disabled = from === 0;
    next.disabled = from + PAGE >= count;
    if (plan.error) {
      fill(preview);
      summary.textContent = plan.error === 'loading' ? t('Membaca berkas…', 'Reading file…') : '';
      if (s.pending) summary.textContent = t('Pilih Gunakan teks untuk melihat hasilnya.', 'Select Use text to preview your changes.');
      return;
    }
    const end = Math.min(from + PAGE, count);
    const range = count > PAGE ? (from + 1) + (end > from + 1 ? '–' + end : '') + t(' dari ', ' of ') : '';
    summary.textContent = range + count + t(' takarir', count === 1 ? ' subtitle' : ' subtitles') + ' · ' +
      number(parseSeconds(s.amount)) + t(' detik ', ' s ') + (s.earlier ? t('lebih awal', 'earlier') : t('lebih lambat', 'later'));
    fill(preview, track.cues.slice(from, end).map((cue, i) => row(cue, from + i, plan)));
  }
  s.refresh = refresh;

  function useText(text, name, encoding = '') {
    Object.assign(s, { demo: false, pending: false, track: readTrack(text), name, encoding, page: 0, request: s.request + 1 });
    s.refresh();
  }

  const picker = h('input', { type: 'file', hidden: true, accept: '.srt,.vtt,text/vtt,application/x-subrip',
    onchange: async () => {
      const [file] = picker.files;
      if (!file) return;
      picker.value = '';
      const request = ++s.request;
      const large = file.size > MAX_CAPTION_CHARS * 3;
      editor.open = false;
      Object.assign(s, { demo: false, pending: false, name: file.name, encoding: '', track: { error: large ? 'large' : 'loading' }, page: 0 });
      refresh();
      if (large) return;
      try {
        const bytes = await file.arrayBuffer();
        if (s !== session || request !== s.request) return;
        const { text, encoding } = decodeBytes(new Uint8Array(bytes));
        useText(text, file.name, encoding);
      } catch {
        if (s !== session || request !== s.request) return;
        s.track = { error: 'file' };
        s.refresh();
      }
    } });
  const paste = textArea(s.paste, value => {
    s.paste = value;
    s.pending = true;
    s.request += 1;
    refresh();
  }, { rows: 5, class: 'code', spellcheck: 'false' });
  const editor = h('details', { open: s.pending },
    h('summary', {}, t('Tempel teks', 'Paste text')), field(t('Isi SRT atau VTT', 'SRT or VTT text'), paste),
    actions(button(t('Gunakan teks', 'Use text'), () => {
      useText(paste.value, '');
      if (!s.track.error) { editor.open = false; amount.focus(); }
    }, 'btn--small')));
  const reset = button(t('Pakai contoh', 'Use sample'), () => {
    Object.assign(s, initial(), { track: sample(english), encoding: '', request: s.request + 1 });
    paste.value = '';
    editor.open = false;
    amount.value = s.amount;
    refresh();
  }, 'btn--small');
  refresh();
  return [
    pageHead(t('Geser waktu takarir', 'Shift subtitles'),
      h('a', { class: 'btn btn--small', href: t('#/takarir/shift', '#/takarir/geser'), lang: t('en', 'id') }, t('English', 'Indonesia'))),
    h('p', {}, t('Kalau teks terlambat muncul, pilih Lebih awal. Durasi tiap takarir tetap.', 'If subtitles appear late, choose Earlier. Each subtitle keeps its duration.')),
    picker,
    actions(button(t('Pilih SRT atau VTT', 'Choose SRT or VTT'), () => picker.click(), 'btn--small'),
      current.text ? button(t('Ambil dari Cek Takarir', 'Use current subtitles'), () => {
        editor.open = false;
        useText(current.text, current.name || t('Cek Takarir', 'Current subtitles'));
      }, 'btn--small') : null, reset),
    editor,
    h('div', { class: 'shift-controls' },
      h('div', { class: 'field' }, h('span', { id: 'shift-label' }, t('Tampilkan teks', 'Show subtitles')),
        h('div', { class: 'shift-direction', role: 'group', 'aria-labelledby': 'shift-label' }, earlier, later)),
      field(t('Detik', 'Seconds'), amount)),
    status,
    h('section', { class: 'shift-preview' },
      h('div', { class: 'shift-head' }, h('div', {}, title, source), save),
      summary, preview, pages,
      hint(t('Berkas tetap di perangkatmu. Unduh salinan UTF-8 sebelum meninggalkan halaman.', 'Your file stays on this device. Download a UTF-8 copy before leaving this page.'))),
  ];
}
