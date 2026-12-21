// ZIP tanpa kompresi (foto sudah terkompresi), nama UTF-8, CRC32 benar. Tanpa dependensi.

const TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function makeZip(files, now = new Date()) {
  const encoder = new TextEncoder();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const central = [];
  let offset = 0;
  const record = (length, fields) => {
    const out = new Uint8Array(length);
    const view = new DataView(out.buffer);
    for (const [at, size, value] of fields) view[size === 4 ? 'setUint32' : 'setUint16'](at, value, true);
    return out;
  };
  for (const { name, data } of files) {
    const bytes = encoder.encode(name);
    const crc = crc32(data);
    // bit 11: nama berkas UTF-8
    const shared = [[0, 2, 20], [2, 2, 0x0800], [4, 2, 0], [6, 2, time], [8, 2, date], [10, 4, crc], [14, 4, data.length], [18, 4, data.length], [22, 2, bytes.length]];
    const local = record(30, [[0, 4, 0x04034b50], ...shared.map(([a, s, v]) => [a + 4, s, v])]);
    const entry = record(46, [[0, 4, 0x02014b50], [4, 2, 20], ...shared.map(([a, s, v]) => [a + 6, s, v]), [42, 4, offset]]);
    parts.push(local, bytes, data);
    central.push(entry, bytes);
    offset += 30 + bytes.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = record(22, [[0, 4, 0x06054b50], [8, 2, files.length], [10, 2, files.length], [12, 4, size], [16, 4, offset]]);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}
