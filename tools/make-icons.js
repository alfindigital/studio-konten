// Membuat ikon PNG tanpa dependensi: papan klaket dengan garis miring kuning dan hitam.
// Jalankan: npm run icons
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
mkdirSync(outDir, { recursive: true });

const INK = [21, 23, 28];
const TAPE = [245, 196, 0];
const PAPER = [241, 239, 233];

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

function png(size) {
  const px = Buffer.alloc(size * size * 3);
  const set = (x, y, c) => { const i = (y * size + x) * 3; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let c = INK;
      if (u > 0.18 && u < 0.82) {
        if (v > 0.24 && v < 0.4) c = Math.floor((u + v * 0.6) * 9) % 2 ? INK : TAPE; // batang klaket
        else if (v >= 0.43 && v < 0.78) c = TAPE;
      }
      if (c === TAPE && v > 0.5 && v < 0.545 && u > 0.26 && u < 0.74) c = INK;
      if (c === TAPE && v > 0.62 && v < 0.665 && u > 0.26 && u < 0.6) c = INK;
      if (v > 0.405 && v < 0.428 && u > 0.18 && u < 0.82) c = PAPER;
      set(x, y, c);
    }
  }
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    px.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180], ['favicon-32.png', 32]]) {
  writeFileSync(join(outDir, name), png(size));
  console.log('tulis', name);
}
