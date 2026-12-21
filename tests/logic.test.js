import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/takarir.js';
import * as P from '../js/pembuka.js';
import * as K from '../js/katalog.js';
import * as N from '../js/angka.js';
import { fixWebmDuration, videoTimes } from '../js/webm.js';
import { alignTracks } from '../js/mp4.js';
import { crc32 } from '../js/zip.js';
import { sampleTakarir, sampleAngka } from '../js/sample.js';
import { fakeCanvas } from './helpers.js';

const cue = (a, b, text) => `00:00:${a} --> 00:00:${b}\n${text}`;
const parse = (...blocks) => T.parseCaptions(blocks.join('\n\n') + '\n');
const kinds = (doc, settings) => T.analyze(doc, settings).map((f) => f.kind);
const first = (doc, kind, settings) => T.analyze(doc, settings).find((f) => f.kind === kind);

test('pembacaan: blok rusak dicatat, cue tanpa pemisah terpisah, angka saja tetap teks', () => {
  const doc = parse('1\n' + cue('01,000', '02,000', '2024'), 'tanpa waktu', '3\n00:00:aa --> 00:00:04,000\nx');
  assert.equal(T.cuesOf(doc).length, 1);
  assert.deepEqual(T.cuesOf(doc)[0].lines, ['2024']);
  assert.equal(T.badOf(doc).length, 2);
  const joined = T.parseCaptions('1\n00:00:01,000 --> 00:00:02,000\na\n2\n00:00:03,000 --> 00:00:04,000\nb\n');
  assert.deepEqual(T.cuesOf(joined).map((c) => [c.id, c.lines]), [['1', ['a']], ['2', ['b']]]);
  assert.equal(joined.joined, 1);
  assert.ok(T.exportNotes(joined, 'srt').length);
  const stray = T.parseCaptions('halo\nlagi\n1\n00:00:01,000 --> 00:00:02,000\na\n');
  assert.equal(T.badOf(stray)[0].raw, 'halo\nlagi');
});

test('penyandian: UTF-8, UTF-16, dan Windows-1252 tidak merusak huruf', () => {
  assert.equal(T.decodeBytes(new TextEncoder().encode('café')).text, 'café');
  assert.deepEqual(T.decodeBytes(new Uint8Array([0x63, 0xe9])), { text: 'cé', encoding: 'Windows-1252' });
  assert.equal(T.decodeBytes(new Uint8Array([0xff, 0xfe, 0x61, 0])).text, 'a');
});

test('temuan dasar', () => {
  const doc = parse(cue('05,000', '05,000', 'sama'), cue('01,000', '02,000', ''), cue('03,000', '09,000', 'a\nb\nc'), cue('10,000', '10,500', 'x'.repeat(60)));
  for (const kind of ['waktu', 'urutan', 'kosong', 'baris', 'panjang', 'cepat']) assert.ok(kinds(doc).includes(kind), kind);
  assert.ok(!kinds(parse(cue('01,000', '03,000', '<font color="red">' + 'a'.repeat(30) + '</font>'))).includes('panjang'));
  const limits = parse(cue('01,000', '02,000', 'a'.repeat(20)));
  assert.ok(kinds(limits).includes('cepat'));
  assert.ok(!kinds(limits, { maxCps: 20 }).includes('cepat'));
  assert.ok(kinds(limits, { maxChars: 19, maxCps: 20 }).includes('panjang'));
});

test('perbaikan yang membuat masalah baru tidak ditawarkan', () => {
  const doc = parse(cue('00,000', '04,000', 'ini kalimat yang cukup panjang untuk satu detik'), cue('01,000', '03,000', 'b'));
  const p = T.propose(doc, {}, first(doc, 'tumpang'));
  assert.equal(p.ok, false);
  assert.match(p.reason, /masalah baru/);
  const same = parse(cue('01,000', '04,000', 'a'), cue('01,000', '03,000', 'b'));
  assert.equal(T.propose(same, {}, first(same, 'tumpang')).ok, false);
});

test('bagi dua baris: seimbang, dialog dan teks yang tidak muat diserahkan ke pengguna', () => {
  assert.deepEqual(T.rewrap(['satu dua tiga empat lima enam'], 20).lines, ['satu dua tiga', 'empat lima enam']);
  assert.ok(T.rewrap(['- Apa?', '- Ya.'], 42).reason);
  assert.ok(T.rewrap(['a'.repeat(50)], 42).reason);
  assert.ok(T.rewrap(['kata '.repeat(30).trim()], 42).reason);
  assert.deepEqual(T.rewrap(['<font color="red">ab cd</font>'], 10).lines, ['<font color="red">ab', 'cd</font>']);
});

test('istilah: kata utuh saja, huruf besar awal dipertahankan, tag tidak disentuh', () => {
  const terms = [{ right: 'login', wrong: 'log in, log-in' }, { right: 'BPOM', wrong: 'bpom, pom' }];
  assert.deepEqual(T.termMatches('Log in, katalog instan, re-log-in, log-inan', terms).map((m) => m.found), ['Log in']);
  assert.deepEqual(T.termMatches('BPOM Bpom <b class="pom">', terms).map((m) => m.found), ['Bpom']);
  const doc = parse(cue('01,000', '04,000', 'Log in dulu, lalu log-in.'));
  const p = T.propose(doc, { terms }, first(doc, 'istilah', { terms }));
  assert.deepEqual(T.cuesOf(p.doc)[0].lines, ['Login dulu, lalu login.']);
});

test('satu istilah ditulis beberapa cara; huruf besar awal kalimat tidak dihitung', () => {
  const doc = parse(cue('01,000', '03,000', 'Toko online kami. Toko buka.'), cue('04,000', '06,000', 'tokoonline dan e-book'), cue('07,000', '09,000', 'ebook EBOOK'));
  const groups = T.variants(doc).map((v) => v.forms.slice().sort());
  assert.deepEqual(groups.sort(), [['eBOOK', 'e-book', 'ebook'].sort(), ['toko online', 'tokoonline']].sort());
  assert.equal(T.variants(parse(cue('01,000', '03,000', 'Harga murah. harga pas.'))).length, 0);
});

test('perbaiki semua: daftar perubahan sesuai, contoh bawaan punya temuan dan perbaikan', () => {
  const data = sampleTakarir();
  const doc = T.parseCaptions(data.text);
  for (const kind of ['tumpang', 'panjang', 'baris', 'istilah', 'cepat', 'ejaan']) assert.ok(kinds(doc, data).includes(kind), kind);
  for (const kind of ['tumpang', 'baris', 'istilah']) assert.equal(T.fixAll(doc, data, kind).changes.length, 1, kind);
});

test('edit teks dan waktu: baris kosong dibuang, panah ditolak, waktu lain tetap asli', () => {
  const doc = parse(cue('01,000', '02,000', 'a'));
  const [c] = T.cuesOf(doc);
  assert.deepEqual(T.cuesOf(T.setText(doc, c.uid, 'x\n\n  \ny'))[0].lines, ['x', 'y']);
  assert.throws(() => T.setText(doc, c.uid, 'a --> b'));
  assert.match(T.serialize(T.setTimes(doc, c.uid, 1000, 2500)), /00:00:01,000 --> 00:00:02,500\na\n/);
});

test('potong dan bingkai: tidak pernah gepeng', () => {
  for (const [sw, sh] of [[1920, 1080], [1080, 1920], [640, 640]]) {
    for (const [dw, dh] of Object.values(P.FRAMES)) {
      for (const mode of ['pas', 'penuh']) {
        const r = P.fitRect(sw, sh, dw, dh, mode);
        assert.ok(Math.abs(r.dw / r.sw - r.dh / r.sh) < 1e-9);
        assert.ok(r.dx >= 0 && r.dy >= 0 && r.dx + r.dw <= dw + 1e-9 && r.sx >= 0 && r.sx + r.sw <= sw + 1e-9);
      }
    }
  }
  assert.ok(P.trimRange('3', '2', 5).error);
  assert.ok(P.trimRange('', '9', 5).error);
  assert.ok(P.trimRange('a', '', 5).error);
  assert.deepEqual(P.trimRange('1,5', '', 5), { from: 1.5, to: 5 });
  assert.equal(P.pickMime((m) => m.startsWith('video/webm')), 'video/webm;codecs=vp9,opus');
  assert.equal(P.extensionFor(P.pickMime(() => true)), 'mp4');
  assert.equal(P.pickMime(() => false), '');
});

test('foto: potongan, ukuran, cahaya, dan nama tanpa tabrakan', () => {
  assert.deepEqual(K.cropRect(400, 300, '1:1', 0, 50), { x: 0, y: 0, width: 300, height: 300 });
  assert.deepEqual(K.cropRect(400, 300, '1:1', 100, 50), { x: 100, y: 0, width: 300, height: 300 });
  assert.deepEqual(K.cropRect(300, 400, '4:5'), { x: 0, y: 13, width: 300, height: 375 });
  assert.deepEqual(K.cropRect(300, 400, 'asli'), { x: 0, y: 0, width: 300, height: 400 });
  assert.deepEqual(K.outputSize(4000, 3000, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(K.outputSize(400, 300, 1600), { width: 400, height: 300 });
  const px = new Uint8ClampedArray([10, 120, 240, 255]);
  assert.deepEqual([...K.adjustPixels(px.slice(), K.neutral())], [...px]);
  assert.ok(K.adjustPixels(px.slice(), { ...K.neutral(), bayangan: 60 })[0] > 10);
  const lut = K.curve({ ...K.neutral(), bayangan: 100 }, 1);
  assert.ok(lut.every((v, i) => !i || v >= lut[i - 1]));
  const dark = K.autoLight(new Uint8ClampedArray(4000).fill(30));
  for (const [k, , lo, hi] of K.SLIDERS) assert.ok(Number.isInteger(dark[k]) && dark[k] >= Math.max(lo, -25) && dark[k] <= Math.min(hi, 25), k);
  assert.ok(dark.terang > 0);
  const used = new Set();
  assert.deepEqual(['A.jpg', 'a.png', 'a.jpeg', '../x:y.jpg', ''].map((n) => K.outputName(n, 'jpeg', used)), ['A-katalog.jpg', 'a-katalog-2.jpg', 'a-katalog-3.jpg', '-x-y-katalog.jpg'.replace(/^-/, ''), 'foto-katalog.jpg']);
  assert.match(K.unreadableReason('IMG.HEIC', ''), /HEIC/);
});

test('angka: penulisan Indonesia, ringkas, dan kasus tepi', () => {
  const n = (s) => N.parseNumber(s).value;
  assert.equal(N.formatNumber(n('1250000,50')), '1.250.000,50');
  assert.equal(N.formatNumber(n('Rp 1.250')), '1.250');
  for (const bad of ['1.5', '1,2,3', '1e5', '', '12a', '1'.repeat(16)]) assert.ok(N.parseNumber(bad).error, bad);
  assert.equal(N.shortForm(n('1250000000'), 'rupiah'), 'Rp 1,25 miliar');
  assert.equal(N.shortForm(n('1254999999'), 'rupiah'), 'sekitar Rp 1,25 miliar');
  assert.equal(N.shortForm(n('999999999'), 'rupiah'), 'sekitar Rp 1 miliar');
  assert.equal(N.shortForm(n('999999'), 'rupiah'), '');
  assert.equal(N.compare(n('100'), n('80'), 'angka').headline, 'Turun 20%');
  assert.equal(N.compare(n('3'), n('4'), 'angka').headline, 'Naik sekitar 33,33%');
  assert.equal(N.compare(n('5'), n('5'), 'angka').headline, 'Tidak berubah');
  assert.equal(N.compare(n('1000000'), n('1000001'), 'angka').headline, 'Naik kurang dari 0,01%');
  assert.equal(N.compare(n('0,1'), n('0,3'), 'angka').headline, 'Naik 200%');
  assert.equal(N.compare(n('-50'), n('50'), 'rupiah').percent, null);
  assert.equal(N.compare(n('5'), n('4,5'), 'persen').headline, 'Turun 0,5 poin persen');
  const missing = N.buildChart({ ...sampleAngka(), period: ' ', source: '' });
  assert.equal(missing.chart, null);
  assert.ok(missing.errors.period && missing.errors.source);
});

test('animasi: fungsi waktu, angka tidak pernah antara, bingkai akhir persis dan muat', () => {
  const long = { ...sampleAngka(), unit: 'rupiah', beforeValue: '999.999.999.999.999', afterValue: '1.234.567.890,123456', title: 'Judul yang sangat panjang sekali untuk menguji pembungkusan baris di bingkai', source: 'S'.repeat(120) };
  for (const data of [sampleAngka(), long, { ...sampleAngka(), beforeValue: '-40', afterValue: '10' }]) {
    const { chart } = N.buildChart(data);
    const allowed = chart.bars.flatMap((b) => [b.text, b.short]).filter(Boolean);
    for (const frame of Object.keys(N.SIZES)) {
      const [W, H] = N.SIZES[frame];
      for (const t of [0, 2, 4.5, 7, 9, 12, 15]) {
        const { g, calls } = fakeCanvas();
        N.drawFrame(g, chart, t, W, H);
        const texts = calls.text.map((c) => c.text);
        for (const c of calls.text) assert.ok(c.x >= 0 && c.x + c.width <= W + 0.5 && c.y >= 0 && c.y + c.size <= H + 0.5, `${frame} ${t}: ${c.text}`);
        const again = fakeCanvas();
        N.drawFrame(again.g, chart, t, W, H);
        assert.deepEqual(again.calls, calls);
        if (data !== long) for (const x of texts.filter((s) => /^-?\d[\d.,]* /.test(s))) assert.ok(allowed.includes(x), x);
        if (t === 15) {
          const joined = texts.join('');
          for (const want of [chart.bars[0].text, chart.bars[1].text, chart.period, chart.source]) assert.ok(joined.replace(/\s/g, '').includes(want.replace(/\s/g, '')), `${frame}: ${want}`);
        }
      }
    }
  }
  assert.deepEqual(N.timeline(0), { grow: [0, 0], value: [false, false], change: 0 });
  assert.deepEqual(N.timeline(15), { grow: [1, 1], value: [true, true], change: 1 });
});

test('WebM: durasi disisipkan ke Info, bentuk asing dibiarkan', () => {
  const el = (id, body) => [...id, 0x80 | body.length, ...body];
  const info = el([0x15, 0x49, 0xa9, 0x66], el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]));
  const file = new Uint8Array([...el([0x1a, 0x45, 0xdf, 0xa3], []), 0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...info, 0x1f, 0x43, 0xb6, 0x75, 0xff, 1, 2, 3]);
  const out = fixWebmDuration(file, 20000);
  const at = out.findIndex((v, i) => v === 0x44 && out[i + 1] === 0x89);
  assert.ok(at > 0);
  assert.equal(new DataView(out.buffer, at + 3, 8).getFloat64(0), 20000);
  assert.deepEqual([...out.slice(-8)], [0x1f, 0x43, 0xb6, 0x75, 0xff, 1, 2, 3]);
  assert.equal(new DataView(fixWebmDuration(out, 5000).buffer).byteLength, out.length);
  const junk = new Uint8Array([1, 2, 3, 4]);
  assert.equal(fixWebmDuration(junk, 1), junk);
});

test('CRC32 sesuai nilai baku', () => assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926));

// MP4 terfragmen minimal: trek suara (skala 1000) dan trek gambar (skala 3000).
function fragmented(videoSamples, audioSamples) {
  const u32 = (...n) => n.flatMap((v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
  const text = (s) => [...s].map((c) => c.charCodeAt(0));
  const box = (type, ...body) => { const b = body.flat(); return [...u32(b.length + 8), ...text(type), ...b]; };
  const trak = (id, scale, kind) => box('trak', box('tkhd', u32(0, 0, 0, id)), box('mdia', box('mdhd', u32(0, 0, 0, scale)), box('hdlr', u32(0, 0), text(kind))));
  const traf = (id, base, durations) => box('traf', box('tfhd', u32(0, id)), box('tfdt', u32(0x01000000, 0, base)), box('trun', u32(0x100, durations.length, ...durations)));
  const half = videoSamples.length / 2;
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  return new Uint8Array([
    ...box('moov', trak(1, 1000, 'soun'), trak(2, 3000, 'vide')),
    ...box('moof', traf(1, 0, audioSamples), traf(2, 0, videoSamples.slice(0, half))),
    ...box('moof', traf(2, sum(videoSamples.slice(0, half)), videoSamples.slice(half))),
  ]);
}

test('MP4: trek gambar yang lebih pendek dari rencana digeser supaya sinkron', () => {
  const short = fragmented(Array(4).fill(750), [1300]);
  const before = short.length;
  assert.ok(Math.abs(alignTracks(short, 1.3).gap - 0.3) < 1e-9);
  assert.equal(short.length, before);
  assert.deepEqual(short, fragmented([1650, 750, 750, 750], [1300]));
  assert.equal(alignTracks(short, 1.3).gap, 0);
  assert.equal(alignTracks(fragmented(Array(4).fill(750), [1000]), 1).gap, 0);
  assert.equal(alignTracks(fragmented(Array(4).fill(750), [1000]), 9).gap, 0);
  assert.equal(alignTracks(new Uint8Array([0, 0, 0, 9, 1, 2]), 1), null);
});

test('rekaman yang membeku dikenali dari berkasnya', () => {
  // jeda 2,3 detik di tengah, seperti yang pernah terjadi pada perekam
  const frozen = alignTracks(fragmented([100, 100, 6900, 100], [2400]), 2.4);
  assert.ok(Math.abs(frozen.longest - 2.3) < 1e-9);
  assert.ok(P.framesStalled(frozen.longest, frozen.missing));
  const fine = alignTracks(fragmented(Array(4).fill(100), [400]), 0.38);
  assert.ok(!P.framesStalled(fine.longest, fine.missing));
  assert.ok(P.framesStalled(0.03, 0.8));

  const el = (id, body) => [...id, 0x80 | body.length, ...body];
  const block = (track, ms) => el([0xa3], [0x80 | track, ms >> 8, ms & 255, 0]);
  const file = new Uint8Array([
    ...el([0x1a, 0x45, 0xdf, 0xa3], []), 0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
    ...el([0x16, 0x54, 0xae, 0x6b], [...el([0xae], [...el([0xd7], [1]), ...el([0x83], [2])]), ...el([0xae], [...el([0xd7], [2]), ...el([0x83], [1])])]),
    0x1f, 0x43, 0xb6, 0x75, 0xff, ...el([0xe7], [0]), ...block(2, 0), ...block(1, 5), ...block(2, 33), ...block(2, 900),
    0x1f, 0x43, 0xb6, 0x75, 0xff, ...el([0xe7], [0x03, 0xe8]), ...block(2, 0),
  ]);
  assert.deepEqual(videoTimes(file), [0, 0.033, 0.9, 1]);
  assert.ok(Math.abs(P.longestGap(videoTimes(file)) - 0.867) < 1e-9);
});

test('grafik: batang tetap terbaca di semua bingkai', () => {
  const { chart } = N.buildChart(sampleAngka());
  for (const [frame, [W, H]] of Object.entries(N.SIZES)) {
    const { g, calls } = fakeCanvas();
    N.drawFrame(g, chart, 15, W, H);
    const bars = calls.rect.filter((r) => r.w > W * 0.3 && r.w < W * 0.6);
    assert.equal(bars.length, 2, frame);
    assert.ok(bars[1].h >= H * 0.2, `${frame}: ${bars[1].h}`);
    assert.ok(Math.abs(bars[0].h / bars[1].h - 0.8) < 1e-9, frame);
  }
});
