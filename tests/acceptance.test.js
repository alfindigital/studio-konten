// Tujuh uji terima dari permintaan, ditulis apa adanya.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as T from '../js/takarir.js';
import { versionPlan, planLength, sourceAt, trimRange } from '../js/pembuka.js';
import { exportAll } from '../js/katalog.js';
import { parseNumber, compare, buildChart, emptyFields } from '../js/angka.js';
import { makeZip } from '../js/zip.js';
import { random } from './helpers.js';

test('1: cue 1 selesai di detik 4, cue 2 mulai di detik 3, tumpang tindih tepat 1 detik', () => {
  const doc = T.parseCaptions('1\n00:00:00,000 --> 00:00:04,000\nsatu\n\n2\n00:00:03,000 --> 00:00:06,000\ndua\n');
  const overlaps = T.analyze(doc).filter((f) => f.kind === 'tumpang');
  assert.equal(overlaps.length, 1);
  assert.equal(overlaps[0].amount, 1000);
  assert.match(overlaps[0].message, /Tumpang tindih 1 detik /);
});

test('2: tiga pembuka 5 detik plus isi 15 detik jadi tiga versi 20 detik yang sama sesudah detik 5', () => {
  const body = trimRange('2', '17', 30);
  const plans = [1, 2, 3].map(() => versionPlan(trimRange('', '', 5), body));
  for (const plan of plans) assert.equal(planLength(plan), 20);
  for (let ms = 5000; ms <= 20000; ms += 50) {
    const seen = plans.map((p) => sourceAt(p, ms / 1000));
    assert.equal(seen[0].role, 'isi');
    assert.deepEqual(seen[1], seen[0]);
    assert.deepEqual(seen[2], seen[0]);
    assert.ok(Math.abs(seen[0].time - (2 + ms / 1000 - 5)) < 1e-9);
  }
});

test('3: sepuluh foto dengan satu rusak: sembilan diekspor, yang rusak disebut, masukan tidak berubah', async () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ name: i === 4 ? 'rusak.jpg' : `foto-${i}.jpg`, type: 'image/jpeg', bytes: new Uint8Array(i === 4 ? [1, 2, 3] : [255, 216, 255, i]) }));
  const before = items.map((x) => [...x.bytes]);
  const { done, failed } = await exportAll(items, 'jpeg', async (item) => {
    if (item.bytes[0] !== 255) throw new Error('tidak bisa dibaca');
    return item.bytes.slice().reverse();
  });
  assert.equal(done.length, 9);
  assert.deepEqual(failed.map((f) => f.name), ['rusak.jpg']);
  assert.match(failed[0].reason, /rusak/);
  assert.deepEqual(items.map((x) => [...x.bytes]), before);
});

test('4: 80 ke 100 naik 25%, awal nol tanpa persentase, 4% ke 5% naik 1 poin persen', () => {
  const n = (s) => parseNumber(s).value;
  assert.equal(compare(n('80'), n('100'), 'angka').headline, 'Naik 25%');
  const zero = compare(n('0'), n('100'), 'rupiah');
  assert.equal(zero.percent, null);
  assert.equal(zero.headline, 'Naik Rp 100');
  assert.doesNotMatch(zero.headline, /%/);
  const points = compare(n('4%'), n('5%'), 'persen');
  assert.equal(points.headline, 'Naik 1 poin persen');
  assert.equal(points.percent, null);
  const chart = buildChart({ ...emptyFields(), title: 't', beforeValue: '4', afterValue: '5', unit: 'persen', period: 'p', source: 's' }).chart;
  assert.doesNotMatch(chart.change.headline + chart.change.detail, /%/);
});

const SRT = '\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Halo</i>  dunia  \r\n{\\an8}baris dua\r\n\r\n7\r\n00:00:03,5 --> 00:00:04,000 X1:10 X2:20\r\nTeks & "kutip"\r\n\r\nini blok rusak\r\nbaris rusak\r\n\r\n3\r\n00:00:05,000 --> 00:00:04,000\r\nterbalik\r\n';
const VTT = 'WEBVTT - judul\nKind: captions\nLanguage: id\n\nNOTE catatan\ndua baris\n\nSTYLE\n::cue { color: yellow }\n\npembuka\n00:01.000 --> 00:02.500 align:start position:10%\n<v Sari>Halo &amp; selamat datang\n\n01:00:03.000 --> 01:00:04.000\nsatu\n';

const facts = (doc) => T.cuesOf(doc).map((c) => [c.start, c.end, c.startRaw, c.endRaw, c.settings, c.lines]);

test('5: ekspor SRT dan VTT yang tidak diedit menjaga teks dan waktu', () => {
  for (const source of [SRT, VTT]) {
    const doc = T.parseCaptions(source);
    const out = T.serialize(doc);
    assert.equal(out, source);
    assert.deepEqual(facts(T.parseCaptions(out)), facts(doc));
  }
  // lintas format: teks dan nilai waktu tetap, blok rusak tidak hilang
  const doc = T.parseCaptions(SRT);
  const vtt = T.parseCaptions(T.serialize(doc, 'vtt'));
  assert.equal(vtt.format, 'vtt');
  const values = (d) => T.cuesOf(d).map((c) => [c.start, c.end, c.lines]);
  assert.deepEqual(values(vtt), values(doc));
  assert.ok(T.serialize(doc, 'vtt').includes('baris rusak'));
  assert.deepEqual(values(T.parseCaptions(T.serialize(T.parseCaptions(VTT), 'srt'))), values(T.parseCaptions(VTT)));
});

const TERMS = [{ right: 'login', wrong: 'log in, log-in' }, { right: 'toko online', wrong: 'tokoonline, toko-online' }];
const WORDS = ['halo', 'kami', 'log in', 'log-in', 'Login', 'tokoonline', 'toko online', 'keripik', 'gurih', 'sekali', 'pesan', 'sekarang', '<i>enak</i>', '<font color="red">merah</font>', 'a < b', 'superpanjangsekalisampaimelewatibatasbaris', '-', '&amp;', '{\\an8}', 'é', '🙂'];

function randomFile(rnd) {
  const format = rnd() < 0.3 ? 'vtt' : 'srt';
  const blocks = format === 'vtt' ? ['WEBVTT'] : [];
  let clock = 0;
  const count = rnd.int(1, 8);
  for (let i = 0; i < count; i += 1) {
    clock += rnd.int(-3000, 5000);
    clock = Math.max(0, clock);
    const end = Math.max(0, clock + rnd.pick([-1000, 0, 200, 800, 1500, 3000, 6000]));
    const lines = Array.from({ length: rnd.pick([0, 1, 1, 2, 2, 3, 4]) }, () => (rnd() < 0.08 ? '- ' : '') + Array.from({ length: rnd.int(1, 12) }, () => rnd.pick(WORDS)).join(' '));
    blocks.push([...(format === 'srt' ? [String(i + 1)] : []), `${T.formatStamp(clock, format)} --> ${T.formatStamp(end, format)}`, ...lines].join('\n'));
    if (rnd() < 0.05) blocks.push('blok rusak tanpa waktu');
  }
  return blocks.join('\n\n') + '\n';
}

const solid = (s) => s.replace(/\s/g, '');
const letters = (s) => s.toLowerCase().replace(/[\s-]/g, '');

test('6: pada banyak berkas acak, perbaikan otomatis tidak merusak apa pun', () => {
  const applied = {};
  for (let seed = 1; seed <= 400; seed += 1) {
    const rnd = random(seed);
    const settings = { maxChars: rnd.pick([20, 32, 42]), maxCps: rnd.pick([12, 17, 30]), terms: TERMS };
    let doc = T.parseCaptions(randomFile(rnd));
    let findings = T.analyze(doc, settings);
    const bad = T.badOf(doc).map((b) => b.raw);
    const tried = new Set();
    for (;;) {
      const finding = findings.find((f) => !tried.has(f.key));
      if (!finding) break;
      tried.add(finding.key);
      const p = T.propose(doc, settings, finding, findings);
      if (!p.ok) { assert.ok(p.reason, `seed ${seed}`); continue; }
      const where = `seed ${seed} ${finding.kind}`;
      applied[finding.kind] = (applied[finding.kind] || 0) + 1;
      const old = new Map(T.cuesOf(doc).map((c) => [c.uid, c]));
      const cues = T.cuesOf(p.doc);
      for (const cue of cues) {
        const was = old.get(cue.uid);
        if (was.end > was.start) assert.ok(cue.end > cue.start, where);
        else assert.ok(cue.end === was.end && cue.start === was.start, where);
        const [a, b] = [was.lines.join(''), cue.lines.join('')];
        if (finding.kind === 'istilah' && cue.uid === finding.uid) assert.equal(letters(b), letters(a), where);
        else assert.equal(solid(b), solid(a), where);
        old.delete(cue.uid);
      }
      for (const gone of old.values()) assert.equal(solid(gone.lines.join('')), '', where);
      assert.deepEqual(T.badOf(p.doc).map((b) => b.raw), bad, where);
      assert.ok(p.after.length <= findings.length, where);
      // hasil ekspornya tetap terbaca sama
      const again = T.parseCaptions(T.serialize(p.doc));
      assert.deepEqual(T.cuesOf(again).map((c) => [c.start, c.end, c.lines]), cues.map((c) => [c.start, c.end, c.lines]), where);
      doc = p.doc;
      findings = p.after;
      tried.delete(finding.key);
      if (findings.some((f) => f.key === finding.key)) tried.add(finding.key);
    }
    for (const kind of ['tumpang', 'urutan', 'kosong', 'baris', 'panjang', 'istilah']) {
      const start = T.parseCaptions(T.serialize(doc));
      assert.ok(T.analyze(T.fixAll(start, settings, kind).doc, settings).length <= T.analyze(start, settings).length, `seed ${seed} semua ${kind}`);
    }
  }
  // uji ini hanya berarti kalau tiap jenis perbaikan benar-benar terjadi
  for (const kind of ['tumpang', 'urutan', 'kosong', 'baris', 'panjang', 'istilah']) assert.ok(applied[kind] > 5, `${kind}: ${applied[kind]}`);
});

test('7: ZIP dibuka dan lolos pemeriksaan zipfile Python', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-zip-'));
  try {
    const file = join(dir, 'a.zip');
    const files = [{ name: 'keripik-katalog.jpg', data: new Uint8Array(70000).map((_, i) => i % 251) }, { name: 'café 🙂-katalog.png', data: new Uint8Array([1, 2, 3]) }, { name: 'kosong.jpg', data: new Uint8Array() }];
    writeFileSync(file, makeZip(files));
    const code = 'import sys,json,zipfile,zlib\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps([z.testzip(),[[i.filename,i.file_size,zlib.crc32(z.read(i))] for i in z.infolist()]]))';
    const [broken, listed] = JSON.parse(execFileSync('python', ['-I', '-X', 'utf8', '-c', code, file], { encoding: 'utf8' }));
    assert.equal(broken, null);
    assert.deepEqual(listed.map((x) => x.slice(0, 2)), files.map((f) => [f.name, f.data.length]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
