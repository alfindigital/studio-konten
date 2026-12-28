import test from 'node:test';
import assert from 'node:assert/strict';
import { cuesOf, formatStamp, parseCaptions, MAX_CAPTION_CHARS } from '../js/takarir.js';
import { random } from './helpers.js';
import { readTrack, parseSeconds, planShift } from '../js/geser.js';

const srt = '1\n00:00:03,000 --> 00:00:05,500\nPagi!\n\n2\n00:00:07,900 --> 00:00:10,100\nBaris dua\nlanjut.\n';

test('pratinjau dan unduhan sama, 3 detik jadi 1,5 tanpa mengubah teks, durasi atau jarak', () => {
  const track = readTrack(srt);
  const plan = planShift(track, -1500);
  const expected = [[1500, 4000], [6400, 8600]];
  assert.deepEqual(track.cues.map((_, i) => plan.range(i)), expected);
  assert.deepEqual(cuesOf(parseCaptions(plan.exportText())).map(c => [c.start, c.end]), expected);
  assert.equal(plan.exportText(), '1\n00:00:01,500 --> 00:00:04,000\nPagi!\n\n2\n00:00:06,400 --> 00:00:08,600\nBaris dua\nlanjut.\n');
  assert.deepEqual(planShift(track, 2500).range(0), [5500, 8000]);
  assert.deepEqual(planShift(track, -3000).range(0), [0, 2500]);
  assert.equal(track.text, srt);
  assert.equal(track.cues[0].start, 3000);
});

test('batas dihitung dari semua waktu, termasuk urutan acak dan entri terakhir', () => {
  const track = readTrack(srt + '\n3\n00:00:00,400 --> 00:00:02,000\nPembuka');
  assert.deepEqual(planShift(track, -401), { error: 'negative', limit: 400 });
  assert.equal(planShift(track, -400).range(2)[0], 0);
  const late = readTrack('9999:59:58,000 --> 9999:59:59,998\nA');
  assert.match(planShift(late, 1).exportText(), /9999:59:59,999/);
  assert.equal(planShift(late, 2).error, 'overflow');
  for (const n of [0, 0.1, NaN, Infinity, '2000', undefined]) assert.equal(planShift(track, n).error, 'amount');
});

test('koma dan titik setara, waktu presisi milidetik tanpa pembulatan diam-diam', () => {
  for (const [value, ms] of [['1,5', 1500], [' 1.500 ', 1500], ['.025', 25], ['0,001', 1], ['90', 90000], ['59.999', 59999]]) {
    assert.equal(parseSeconds(value), ms);
  }
  for (const invalid of ['', ' ', '0', '0,000', '1,', '-1', '1.2.3', '1e2', '+1.5', '3.0001', '1 2', 'Infinity', '9'.repeat(50)]) {
    assert.equal(parseSeconds(invalid), null, invalid);
  }
});

test('VTT menjaga pengenal, posisi, catatan dan baris kosong. Penanda waktu kata ikut bergeser', () => {
  const input = '\uFEFFWEBVTT - Catatan\r\n\r\nNOTE abc\r\nMulai 00:03.000\r\n\r\nSTYLE\r\n::cue {color:red;}\r\n\r\nb\r\n00:03.000  -->  00:04.000 align:start position:40%\r\n<v Sari>Satu <00:03.400>dua</v>\r\n\r\n';
  const expected = input.replace('00:03.000  -->  00:04.000', '00:00:01.500  -->  00:00:02.500').replace('<00:03.400>', '<00:00:01.900>');
  const track = readTrack(input);
  assert.equal(track.format, 'vtt');
  assert.equal(track.cues.length, 1);
  assert.equal(planShift(track, -1500).exportText(), expected);
});

test('ekspor SRT hanya mengganti waktu, termasuk saat berkas tanpa nomor dan akhir baris campur', () => {
  const input = '\uFEFF  00:59:59,800 --> 01:00:01,099 X1:20 X2:50\r\n<i>Café</i>  \n\n009\r00:00:07,000 --> 00:00:08,000\r2026';
  const output = planShift(readTrack(input), 1000).exportText();
  assert.equal(output, input.replace('00:59:59,800 --> 01:00:01,099', '01:00:00,800 --> 01:00:02,099').replace('00:00:07,000 --> 00:00:08,000', '00:00:08,000 --> 00:00:09,000'));
});

test('blok rusak, durasi terbalik dan penanda kata di luar durasi mencegah unduhan parsial', () => {
  for (const text of [srt + '\nrusak', srt + '00:99:00,000 --> 00:00:20,000\nB', '00:04 --> 00:03\nX',
    '00:03 --> 00:03\nX', 'WEBVTT\n\n00:03.000 --> 00:05.000\n<00:01.000>halo']) {
    assert.equal(readTrack(text).error, 'broken', text);
  }
  for (const text of ['', 'WEBVTT\n\nNOTE test', 'teks']) assert.equal(readTrack(text).error, 'empty');
  assert.equal(readTrack('a'.repeat(MAX_CAPTION_CHARS + 1)).error, 'large');
});

test('waktu rusak yang terbaca sebagai nomor atau kepala berkas tidak ikut terlewat', () => {
  const id = '00:00:0a,100 --> 00:00:01,000\n00:00:04,000 --> 00:00:05,000\nB';
  const head = 'WEBVTT\n00:xx.00 --> 00:09.000\nHalo\n\n00:09.000 --> 00:10.000\nKedua';
  assert.deepEqual(readTrack(id), { error: 'broken', line: 1 });
  assert.deepEqual(readTrack(head), { error: 'broken', line: 2 });
});

test('pengenal VTT yang menyerupai metadata ikut dihitung, metadata sebenarnya tetap', () => {
  const meta = 'WEBVTT\n\nREGION\nid:north\n\nSTYLE\n::cue {color:yellow}\n\nNOTE keterangan\n00:00.400 sampai 00:01.000\n\n';
  for (const id of ['REGION North', 'STYLE 02', 'NOTE text', 'REGION', 'STYLE', 'NOTE']) {
    const head = meta + id + '\n';
    const input = head + '00:00.400 --> 00:01.000\nA\n\n00:03.000 --> 00:04.000\nB';
    const track = readTrack(input);
    assert.equal(track.cues.length, 2, id);
    assert.equal(track.cues[0].id, id);
    assert.deepEqual(planShift(track, -1500), { error: 'negative', limit: 400 });
    assert.equal(planShift(track, -400).exportText(),
      head + '00:00:00.000 --> 00:00:00.600\nA\n\n00:00:02.600 --> 00:00:03.600\nB');
    assert.equal(cuesOf(parseCaptions(input)).length, 2);
  }
});

test('tolak dua rentang waktu dalam satu baris, termasuk di pengaturan posisi VTT', () => {
  const two = '00:03.000 --> 00:04.000 align:start 00:08.000 --> 00:09.000\nTeks';
  assert.deepEqual(readTrack(two), { error: 'broken', line: 1 });
  assert.deepEqual(readTrack('WEBVTT\n\n' + two), { error: 'broken', line: 3 });
});

test('NOTE tepat sebelum baris waktu menjadi pengenal walau teks takarir kosong', () => {
  const head = 'WEBVTT\n\nNOTE abc\n';
  const input = readTrack(head + '00:03.000 --> 00:04.000\n\n');
  assert.equal(input.cues[0].id, 'NOTE abc');
  assert.equal(planShift(input, -1500).exportText(), head + '00:00:01.500 --> 00:00:02.500\n\n');
});

test('teks SRT yang memakai tanda panah tetap sama', () => {
  const text = 'File --> Save\nLangkah 1 --> langkah 2\n1: File --> Save\nLangkah 1 --> 2: Simpan';
  const input = '1\n00:00:03,000 --> 00:00:04,000\n' + text;
  const plan = planShift(readTrack(input), -1500);
  assert.equal(plan.error, undefined);
  assert.equal(plan.exportText(), '1\n00:00:01,500 --> 00:00:02,500\n' + text);
});

test('500 entri acak tiap format kembali persis setelah digeser lalu dikembalikan', () => {
  const rng = random(273);
  for (const format of ['srt', 'vtt']) {
    const stamp = ms => formatStamp(ms, format);
    const times = Array.from({ length: 500 }, () => {
      const start = rng.int(10000, 9000000);
      return [start, start + rng.int(1, 20000)];
    });
    const body = times.map(([a, b], i) => [i + 1, stamp(a) + ' --> ' + stamp(b), 'A & B ' + i].join('\n')).join('\n\n');
    const input = (format === 'srt' ? '' : 'WEBVTT\n\n') + body;
    const shifted = readTrack(planShift(readTrack(input), -9321).exportText());
    assert.deepEqual(shifted.cues.map(c => [c.start, c.end]), times.map(pair => pair.map(t => t - 9321)));
    assert.equal(planShift(shifted, 9321).exportText(), input);
  }
});
