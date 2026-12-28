import { badOf, cuesOf, formatStamp, MAX_CAPTION_CHARS, parseCaptions, parseStamp } from './takarir.js';

const LAST_TIME = parseStamp('9999:59:59.999');
const WORD_TIME = /<((?:\d{2,}:\d{2}:|\d{2}:)\d{2}\.\d{3})>/g;

export function parseSeconds(value) {
  const input = String(value).trim();
  if (!/^(?:\d{1,8}|\d{0,8}[.,]\d{1,3})$/.test(input)) return null;
  const [whole, fraction = ''] = input.split(/[.,]/);
  return Number(whole) * 1000 + Number(fraction.padEnd(3, '0')) || null;
}

export function readTrack(text) {
  if (text.length > MAX_CAPTION_CHARS) return { error: 'large' };
  const doc = parseCaptions(text);
  const cues = cuesOf(doc);
  if (!cues.length) return { error: 'empty' };
  const [bad] = badOf(doc);
  if (bad) return { error: 'broken', line: bad.line };
  const damagedHeader = doc.header.split('\n').findIndex(line => line.includes('-->'));
  if (damagedHeader >= 0) return { error: 'broken', line: damagedHeader + 1 };
  let first = LAST_TIME;
  let last = 0;
  for (const cue of cues) {
    if (cue.id?.includes('-->')) return { error: 'broken', line: cue.line - 1 };
    if (cue.end <= cue.start || cue.settings.includes('-->')) return { error: 'broken', line: cue.line };
    first = Math.min(first, cue.start);
    last = Math.max(last, cue.end);
    let previous = cue.start;
    for (const [i, line] of cue.lines.entries()) {
      if (line.includes('-->') && (doc.format === 'vtt' || /^\s*[+-]?\d+:\d[\d:.,]*\s*-->|-->\s*[+-]?\d+:\d/.test(line))) {
        return { error: 'broken', line: cue.line + i + 1 };
      }
      if (doc.format !== 'vtt') continue;
      for (const [, stamp] of line.matchAll(WORD_TIME)) {
        const time = parseStamp(stamp);
        if (time === null || time <= previous || time >= cue.end) return { error: 'broken', line: cue.line + i + 1 };
        previous = time;
      }
    }
  }
  return { text, format: doc.format, cues, first, last };
}

export function planShift(track, offset) {
  if (track.error) return track;
  if (!Number.isSafeInteger(offset) || !offset) return { error: 'amount' };
  if (track.first + offset < 0) return { error: 'negative', limit: track.first };
  if (track.last + offset > LAST_TIME) return { error: 'overflow' };
  const { cues, format } = track;
  const range = (i) => [cues[i].start + offset, cues[i].end + offset];

  function exportText() {
    // Salin baris asli agar nomor, spasi, posisi, dan akhir baris tetap persis seperti sumber.
    const lines = track.text.split(/(\r\n|\r|\n)/);
    for (const [i, cue] of cues.entries()) {
      const index = (cue.line - 1) * 2;
      const raw = lines[index];
      const start = raw.indexOf(cue.startRaw);
      const end = raw.indexOf(cue.endRaw, start + cue.startRaw.length);
      const [a, b] = range(i).map(t => formatStamp(t, format));
      lines[index] = raw.slice(0, start) + a + raw.slice(start + cue.startRaw.length, end) + b + cue.settings;
      if (format === 'vtt') {
        cue.lines.forEach((line, row) => {
          lines[index + (row + 1) * 2] = line.replace(WORD_TIME, (_, t) => '<' + formatStamp(parseStamp(t) + offset, format) + '>');
        });
      }
    }
    return lines.join('');
  }

  return { range, exportText };
}
