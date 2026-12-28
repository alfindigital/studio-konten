// Pemeriksa takarir SRT dan VTT. Murni, tanpa DOM. Waktu dalam milidetik.
// Aturan utama: cue yang tidak disentuh ditulis ulang persis seperti aslinya,
// dan blok yang tidak terbaca tetap disimpan apa adanya di tempatnya.

export const MAX_CAPTION_CHARS = 1500000;
export const DEFAULT_LIMITS = { maxChars: 42, maxCps: 17 };

const STAMP = String.raw`(?:\d{1,4}:)?[0-5]?\d:[0-5]\d(?:[.,]\d{1,3})?`;
const TIMING = new RegExp(String.raw`^\s*(${STAMP})\s*-->\s*(${STAMP})((?:\s.*)?)$`);
const TAG = /<\/?[A-Za-z0-9][^<>]*>|\{\\[^}]*\}/g;

export function parseStamp(str) {
  const m = String(str ?? '').trim().match(/^(?:(\d{1,4}):)?([0-5]?\d):([0-5]\d)(?:[.,](\d{1,3}))?$/);
  if (!m) return null;
  const [, h = '0', min, sec, ms = ''] = m;
  return ((Number(h) * 60 + Number(min)) * 60 + Number(sec)) * 1000 + Number((ms + '00').slice(0, 3));
}

export function formatStamp(ms, format = 'srt') {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  const s = Math.floor(ms / 1000);
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}${format === 'vtt' ? '.' : ','}${p(ms % 1000, 3)}`;
}

export const formatSeconds = (ms) => `${String(Math.round(ms) / 1000).replace('.', ',')} detik`;

// Berkas lama sering bukan UTF-8. Membacanya sebagai UTF-8 akan merusak huruf tanpa terasa.
export function decodeBytes(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'UTF-16' };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes), encoding: 'UTF-16' };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes), encoding: 'UTF-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'Windows-1252' };
  }
}

let uidCounter = 0;
const nextUid = () => `c${(uidCounter += 1)}`;

export function parseCaptions(input) {
  let text = String(input ?? '');
  const bom = text.startsWith('\uFEFF');
  if (bom) text = text.slice(1);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r\n|\r|\n/);
  const format = /^WEBVTT(\s|$)/.test(lines[0] || '') ? 'vtt' : 'srt';
  const doc = { format, bom, eol, header: '', items: [], joined: 0 };

  const blocks = [];
  let block = null;
  lines.forEach((line, i) => {
    if (line === '') { block = null; return; }
    if (!block) {
      if (!line.trim()) return;
      block = { at: i + 1, lines: [] };
      blocks.push(block);
    }
    block.lines.push(line);
  });

  const bad = (rows, at) => doc.items.push({ type: 'bad', uid: nextUid(), raw: rows.join('\n'), line: at });

  blocks.forEach((b, n) => {
    let rows = b.lines;
    let at = b.at;
    if (n === 0 && format === 'vtt') {
      const first = rows.findIndex((l) => TIMING.test(l));
      if (first < 0) { doc.header = rows.join('\n'); return; }
      const cut = first > 1 && !rows[first - 1].includes(':') ? first - 1 : first;
      doc.header = rows.slice(0, cut).join('\n');
      rows = rows.slice(cut);
      at += cut;
    }
    // NOTE, STYLE, dan REGION juga bisa jadi pengenal cue bila diikuti baris waktu.
    if (format === 'vtt' && /^(NOTE|STYLE|REGION)(\s|$)/.test(rows[0]) && !rows.some(line => line.includes('-->'))) {
      doc.items.push({ type: 'other', raw: rows.join('\n') });
      return;
    }
    const marks = rows.map((l, i) => (TIMING.test(l) ? i : -1)).filter((i) => i >= 0);
    if (!marks.length) { bad(rows, at); return; }
    // nomor atau pengenal cue ada tepat di atas baris waktu
    const idAt = marks.map((i, k) => (i > 0 && (k === 0 || /^\s*\d+\s*$/.test(rows[i - 1])) ? i - 1 : i));
    if (idAt[0] > 0) bad(rows.slice(0, idAt[0]), at);
    marks.forEach((i, k) => {
      const m = rows[i].match(TIMING);
      const body = rows.slice(i + 1, k + 1 < marks.length ? idAt[k + 1] : rows.length);
      while (body.length && !body[body.length - 1].trim()) body.pop();
      if (k > 0) doc.joined += 1;
      doc.items.push({
        type: 'cue', uid: nextUid(), line: at + i, id: idAt[k] < i ? rows[idAt[k]] : null,
        start: parseStamp(m[1]), end: parseStamp(m[2]), startRaw: m[1], endRaw: m[2], settings: m[3], timing: rows[i], lines: body,
      });
    });
  });
  return doc;
}

export const cuesOf = (doc) => doc.items.filter((x) => x.type === 'cue');
export const badOf = (doc) => doc.items.filter((x) => x.type === 'bad');

function stampFor(cue, which, format, sameFormat) {
  const raw = cue[which + 'Raw'];
  if (raw !== null && sameFormat) return raw;
  return formatStamp(cue[which], format);
}

export function serialize(doc, format = doc.format) {
  const same = format === doc.format;
  const out = [];
  if (format === 'vtt') out.push(same && doc.header ? doc.header : 'WEBVTT');
  let number = 0;
  for (const item of doc.items) {
    if (item.type === 'bad') { out.push(item.raw); continue; }
    if (item.type === 'other') { if (format === 'vtt') out.push(item.raw); continue; }
    number += 1;
    const rows = [];
    if (format === 'srt') rows.push(item.id !== null && /^\s*\d+\s*$/.test(item.id) && !doc.renumber ? item.id : String(number));
    else if (item.id !== null && !item.id.includes('-->')) rows.push(item.id);
    rows.push(same && item.timing !== null
      ? item.timing
      : `${stampFor(item, 'start', format, same)} --> ${stampFor(item, 'end', format, same)}${format === 'vtt' ? item.settings : ''}`);
    rows.push(...item.lines);
    out.push(rows.join('\n'));
  }
  const text = out.join('\n\n') + '\n';
  return (doc.bom ? '\uFEFF' : '') + (doc.eol === '\n' ? text : text.replaceAll('\n', doc.eol));
}

// Apa yang tidak bisa ikut kalau diekspor ke format lain.
export function exportNotes(doc, format) {
  const notes = [];
  const broken = badOf(doc).length;
  if (broken) notes.push(`${broken} blok yang tidak terbaca masih ada dan ikut ditulis apa adanya. Pemutar bisa menolak atau menampilkannya.`);
  if (doc.format === 'vtt' && format === 'srt') {
    if (cuesOf(doc).some((c) => c.settings.trim())) notes.push('Pengaturan posisi cue VTT tidak bisa dibawa ke SRT.');
    if (doc.items.some((x) => x.type === 'other') || doc.header.includes('\n')) notes.push('Catatan, gaya, dan isi kepala VTT tidak ikut ke SRT.');
  }
  if (doc.joined) notes.push('Ada cue yang tadinya tanpa baris kosong pemisah. Ekspor menambahkannya.');
  return notes;
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&quot;': '"', '&#39;': "'" };
export const visible = (s) => s.replace(TAG, '').replace(/&(amp|lt|gt|nbsp|quot|#39);/g, (e) => ENTITIES[e]);
export const visibleLength = (s) => [...visible(s)].length;
export const readingSpeed = (cue) => (cue.end > cue.start ? visibleLength(cue.lines.join(' ')) / ((cue.end - cue.start) / 1000) : 0);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const upperFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

export function cleanTerms(terms) {
  return (terms || []).map((t) => ({
    right: String(t.right || '').trim(),
    wrong: String(t.wrong || '').split(',').map((w) => w.trim()).filter(Boolean),
  })).filter((t) => t.right && t.wrong.length);
}

// Cocok hanya untuk kata utuh. Isi tag tidak pernah disentuh.
export function termMatches(text, terms) {
  const masked = text.replace(TAG, (t) => '\u0001'.repeat(t.length));
  const found = [];
  for (const term of cleanTerms(terms)) {
    for (const wrong of term.wrong) {
      const body = wrong.split(/\s+/).map(escapeRe).join('\\s+');
      const re = new RegExp(`(?<![\\p{L}\\p{N}_]|[\\p{L}\\p{N}_]-)(?:${body})(?![\\p{L}\\p{N}_]|-[\\p{L}\\p{N}_])`, 'giu');
      for (const m of masked.matchAll(re)) {
        const got = m[0];
        if (got === term.right || got === upperFirst(term.right)) continue;
        found.push({ start: m.index, end: m.index + got.length, found: got, right: term.right });
      }
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  return found.filter((m, i) => !found.slice(0, i).some((p) => m.start < p.end && p.start < m.end));
}

function replaceMatches(text, matches) {
  let out = text;
  for (const m of matches.slice().sort((a, b) => b.start - a.start)) {
    const keepCapital = m.right === m.right.toLowerCase() && m.found.charAt(0) !== m.found.charAt(0).toLowerCase();
    out = out.slice(0, m.start) + (keepCapital ? upperFirst(m.right) : m.right) + out.slice(m.end);
  }
  return out;
}

// Satu istilah yang ditulis beberapa cara: beda huruf besar, spasi, atau tanda hubung.
// Huruf besar di awal kata saja tidak dihitung (awal kalimat).
const WORD = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu;
// Cue tidak pernah diubah di tempat (yang berubah jadi objek baru), jadi hasil bacanya boleh diingat.
// Tanpa ini "Perbaiki semua" di berkas panjang membekukan halaman beberapa detik.
const wordCache = new WeakMap();
const wordsOf = (cue) => {
  if (!wordCache.has(cue)) {
    const text = visible(cue.lines.join(' '));
    wordCache.set(cue, { uid: cue.uid, text, words: [...text.matchAll(WORD)] });
  }
  return wordCache.get(cue);
};
const matchCache = new WeakMap();
const matchesOf = (cue, terms) => {
  const key = JSON.stringify(terms || []);
  const seen = matchCache.get(cue);
  if (seen?.key === key) return seen.matches;
  const matches = termMatches(cue.lines.join('\n'), terms);
  matchCache.set(cue, { key, matches });
  return matches;
};

export function variants(doc) {
  const cues = cuesOf(doc).map(wordsOf);
  const groups = new Map();
  const keyOf = (form) => form.toLowerCase().replace(/[-\s]/g, '');
  const add = (key, form, uid) => {
    const forms = groups.get(key);
    const norm = form.split(' ').map(lowerFirst).join(' ');
    const seen = forms.get(norm);
    if (seen) seen.count += 1; else forms.set(norm, { form: norm, count: 1, uid });
  };
  for (const c of cues) for (const w of c.words) { const k = keyOf(w[0]); if (k.length >= 4) { if (!groups.has(k)) groups.set(k, new Map()); add(k, w[0], c.uid); } }
  for (const c of cues) {
    for (let i = 1; i < c.words.length; i += 1) {
      const a = c.words[i - 1];
      const b = c.words[i];
      if (c.text.slice(a.index + a[0].length, b.index).trim()) continue;
      const k = keyOf(a[0] + b[0]);
      if (groups.has(k)) add(k, `${a[0]} ${b[0]}`, c.uid);
    }
  }
  const out = [];
  for (const [key, forms] of groups) {
    if (forms.size < 2) continue;
    const list = [...forms.values()].sort((a, b) => b.count - a.count);
    out.push({ key, forms: list.map((f) => f.form), uid: list[1].uid });
  }
  return out;
}

export const KINDS = {
  waktu: 'Selesai tidak sesudah mulai',
  tumpang: 'Waktu tumpang tindih',
  urutan: 'Urutan cue',
  kosong: 'Cue kosong',
  baris: 'Lebih dari dua baris',
  panjang: 'Baris terlalu panjang',
  cepat: 'Terlalu cepat dibaca',
  istilah: 'Istilah salah tulis',
  ejaan: 'Istilah ditulis beberapa cara',
};

export function analyze(doc, settings = {}) {
  const { maxChars, maxCps } = { ...DEFAULT_LIMITS, ...settings };
  const cues = cuesOf(doc);
  const found = [];
  const add = (kind, cue, message, extra = {}) => found.push({ kind, uid: cue.uid, key: `${cue.uid}:${kind}${extra.right ? ':' + extra.right : ''}`, message, ...extra });

  const overlaps = new Map();
  let holder = null;
  for (const cue of cues.filter((c) => c.end > c.start).sort((a, b) => a.start - b.start)) {
    if (holder && holder.end > cue.start) overlaps.set(cue.uid, { partner: holder.uid, amount: Math.min(holder.end, cue.end) - cue.start });
    if (!holder || cue.end > holder.end) holder = cue;
  }

  cues.forEach((cue, i) => {
    if (cue.end <= cue.start) add('waktu', cue, cue.end === cue.start ? 'Waktu selesai sama dengan waktu mulai.' : `Waktu selesai ${formatSeconds(cue.start - cue.end)} lebih awal dari waktu mulai.`);
    const o = overlaps.get(cue.uid);
    if (o) add('tumpang', cue, `Tumpang tindih ${formatSeconds(o.amount)} dengan cue lain yang belum selesai.`, o);
    if (i > 0 && cue.start < cues[i - 1].start) add('urutan', cue, 'Mulainya lebih awal dari cue di atasnya.');
    if (!visible(cue.lines.join('')).trim()) add('kosong', cue, 'Tidak ada teks.');
    if (cue.lines.length > 2) add('baris', cue, `${cue.lines.length} baris.`);
    const longest = Math.max(0, ...cue.lines.map(visibleLength));
    if (longest > maxChars) add('panjang', cue, `Baris terpanjang ${longest} karakter, batasmu ${maxChars}.`, { amount: longest });
    const cps = readingSpeed(cue);
    if (cps > maxCps + 1e-9) add('cepat', cue, `${String(Math.ceil(cps * 10) / 10).replace('.', ',')} karakter per detik, batasmu ${maxCps}.`, { amount: cps });
    const matches = matchesOf(cue, settings.terms);
    for (const right of new Set(matches.map((m) => m.right))) {
      const words = [...new Set(matches.filter((m) => m.right === right).map((m) => m.found.replace(/\s+/g, ' ')))];
      add('istilah', cue, `"${words.join('", "')}" seharusnya "${right}".`, { right });
    }
  });
  const listed = cleanTerms(settings.terms);
  // sudah ditangani daftar istilah: tidak perlu dilaporkan dua kali
  const covered = (v) => listed.some((t) => {
    const known = [t.right, ...t.wrong].map((w) => w.toLowerCase().replace(/\s+/g, ' '));
    return t.right.toLowerCase().replace(/[-\s]/g, '') === v.key && v.forms.every((f) => known.includes(f.toLowerCase()));
  });
  for (const v of variants(doc)) if (!covered(v)) found.push({ kind: 'ejaan', uid: v.uid, key: `ejaan:${v.key}`, message: `Ditulis beberapa cara: "${v.forms.join('", "')}".`, forms: v.forms });
  return found;
}

const patch = (doc, uid, changes) => ({ ...doc, items: doc.items.map((x) => (x.uid === uid ? { ...x, ...changes } : x)) });

export function setTimes(doc, uid, start, end) {
  const cue = doc.items.find((x) => x.uid === uid);
  const changes = {};
  if (start !== cue.start) Object.assign(changes, { start, startRaw: null, timing: null });
  if (end !== cue.end) Object.assign(changes, { end, endRaw: null, timing: null });
  return patch(doc, uid, changes);
}

// Baris kosong dan "-->" akan merusak berkas, jadi ditolak atau dibuang.
export function setText(doc, uid, text) {
  const lines = String(text).split(/\r\n|\r|\n/).filter((l) => l.trim());
  if (lines.some((l) => l.includes('-->'))) throw new Error('Teks takarir tidak boleh berisi "-->".');
  return patch(doc, uid, { lines });
}

export const removeItem = (doc, uid) => ({ ...doc, renumber: true, items: doc.items.filter((x) => x.uid !== uid) });

export function replaceBlock(doc, uid, raw) {
  const at = doc.items.findIndex((x) => x.uid === uid);
  const parsed = parseCaptions(raw).items;
  const items = doc.items.slice();
  items.splice(at, 1, ...parsed);
  return { ...doc, items };
}

function sortCues(doc) {
  const sorted = cuesOf(doc).slice().sort((a, b) => a.start - b.start);
  let i = 0;
  return { ...doc, renumber: true, items: doc.items.map((x) => (x.type === 'cue' ? sorted[i++] : x)) };
}

export function rewrap(lines, maxChars) {
  if (lines.some((l) => /^\s*[-\u2013]/.test(visible(l)))) return { reason: 'Barisnya terlihat seperti dialog dua orang, jadi tidak digabung otomatis.' };
  const tokens = lines.join(' ').match(/(?:<[^<>]*>|\{[^}]*\}|[^ \t<{]|[<{])+/g) || [];
  let best = null;
  for (let i = 1; i < tokens.length; i += 1) {
    const pair = [tokens.slice(0, i).join(' '), tokens.slice(i).join(' ')];
    const sizes = pair.map(visibleLength);
    const score = [Math.max(...sizes), Math.abs(sizes[0] - sizes[1])];
    if (!best || score[0] < best.score[0] || (score[0] === best.score[0] && score[1] < best.score[1])) best = { pair, score };
  }
  if (!best || best.score[0] > maxChars) return { reason: `Tidak muat dalam dua baris ${maxChars} karakter. Pendekkan teksnya atau pecah cue-nya.` };
  return { lines: best.pair };
}

const describe = (cue, format) => `${formatStamp(cue.start, format)} - ${formatStamp(cue.end, format)}\n${cue.lines.join('\n')}`;
const countKeys = (list) => list.reduce((m, f) => m.set(f.key, (m.get(f.key) || 0) + 1), new Map());
const manual = (reason) => ({ ok: false, reason });

// Menyusun satu perbaikan. Perbaikan yang memunculkan masalah baru tidak ditawarkan.
export function propose(doc, settings, finding, before = analyze(doc, settings)) {
  const { maxChars } = { ...DEFAULT_LIMITS, ...settings };
  const cue = doc.items.find((x) => x.uid === finding.uid);
  const fmt = doc.format;
  let next;
  let label;
  let shown = finding.uid;
  if (finding.kind === 'tumpang') {
    const earlier = doc.items.find((x) => x.uid === finding.partner);
    if (cue.start <= earlier.start) return manual('Keduanya mulai bersamaan. Atur waktunya sendiri.');
    next = setTimes(doc, earlier.uid, earlier.start, cue.start);
    label = 'Akhiri cue sebelumnya saat cue ini mulai';
    shown = earlier.uid;
  } else if (finding.kind === 'urutan') {
    next = sortCues(doc);
    label = 'Urutkan semua cue menurut waktu mulai';
  } else if (finding.kind === 'kosong') {
    if (cue.lines.join('').trim()) return manual('Cue ini berisi tag tanpa teks. Edit atau hapus sendiri.');
    next = removeItem(doc, cue.uid);
    label = 'Hapus cue kosong';
  } else if (finding.kind === 'baris' || finding.kind === 'panjang') {
    const wrapped = rewrap(cue.lines, maxChars);
    if (!wrapped.lines) return manual(wrapped.reason);
    next = patch(doc, cue.uid, { lines: wrapped.lines });
    label = 'Bagi jadi dua baris seimbang';
  } else if (finding.kind === 'istilah') {
    const text = cue.lines.join('\n');
    const matches = termMatches(text, settings.terms).filter((m) => m.right === finding.right);
    next = patch(doc, cue.uid, { lines: replaceMatches(text, matches).split('\n') });
    label = `Ganti jadi "${finding.right}"`;
  } else {
    return manual('Perlu diedit sendiri.');
  }

  const after = analyze(next, settings);
  const had = countKeys(before);
  const created = [...countKeys(after)].find(([key, n]) => n > (had.get(key) || 0));
  if (created) {
    const kind = after.find((f) => f.key === created[0]).kind;
    return manual(`Perbaikan otomatisnya akan memunculkan masalah baru (${KINDS[kind].toLowerCase()}). Edit sendiri.`);
  }
  const still = after.find((f) => f.key === finding.key);
  if (still && !(still.amount < finding.amount)) return manual('Perbaikan otomatis tidak menyelesaikannya. Edit sendiri.');

  const old = doc.items.find((x) => x.uid === shown);
  const now = next.items.find((x) => x.uid === shown);
  if (finding.kind === 'urutan') {
    const order = (d) => cuesOf(d).map((c) => formatStamp(c.start, fmt)).slice(0, 12).join('\n');
    return { ok: true, doc: next, after, label, uid: shown, before: order(doc), now: order(next) };
  }
  return { ok: true, doc: next, after, label, uid: shown, before: describe(old, fmt), now: now ? describe(now, fmt) : '(cue dihapus)' };
}

export function fixAll(doc, settings, kind) {
  let current = doc;
  let findings = analyze(current, settings);
  const changes = [];
  const tried = new Set();
  for (;;) {
    const finding = findings.find((f) => f.kind === kind && !tried.has(f.key));
    if (!finding) break;
    tried.add(finding.key);
    const p = propose(current, settings, finding, findings);
    if (!p.ok) continue;
    current = p.doc;
    findings = p.after;
    changes.push(p);
  }
  return { doc: current, changes, left: findings.filter((f) => f.kind === kind).length };
}
