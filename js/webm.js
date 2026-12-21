// Rekaman WebM dari MediaRecorder tidak mencatat durasi, sehingga sebagian pemutar
// tidak bisa menggeser waktunya. Di sini durasi disisipkan ke elemen Info.

const SEGMENT = 0x18538067;
const SEEKHEAD = 0x114d9b74;
const INFO = 0x1549a966;
const SCALE = 0x2ad7b1;
const DURATION = 0x4489;
const CLUSTER = 0x1f43b675;

function readElement(b, at) {
  const width = (first) => { let n = 1; while (n <= 8 && !(first & (0x100 >> n))) n += 1; return n; };
  const idLen = width(b[at]);
  if (idLen > 4) return null;
  let id = 0;
  for (let i = 0; i < idLen; i += 1) id = id * 256 + b[at + i];
  const sizeAt = at + idLen;
  const sizeLen = width(b[sizeAt]);
  if (sizeLen > 8) return null;
  let size = b[sizeAt] & (0xff >> sizeLen);
  let unknown = size === (0xff >> sizeLen);
  for (let i = 1; i < sizeLen; i += 1) { size = size * 256 + b[sizeAt + i]; if (b[sizeAt + i] !== 0xff) unknown = false; }
  const data = sizeAt + sizeLen;
  return { id, at, sizeAt, data, size: unknown ? null : size, end: unknown ? b.length : data + size };
}

function size8(n) {
  const out = new Uint8Array(8);
  out[0] = 1;
  for (let i = 7; i > 0; i -= 1) { out[i] = n % 256; n = Math.floor(n / 256); }
  return out;
}

function children(b, from, to) {
  const list = [];
  let at = from;
  while (at < to) {
    const el = readElement(b, at);
    if (!el || el.id === CLUSTER) break;
    list.push(el);
    at = el.end;
  }
  return list;
}

function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// Waktu (detik) tiap gambar video, untuk memeriksa apakah ada yang tersendat.
export function videoTimes(bytes) {
  // Segment, Tracks, TrackEntry, Cluster, BlockGroup: isinya ditelusuri
  const open = [SEGMENT, 0x1654ae6b, 0xae, CLUSTER, 0xa0];
  const uint = (el) => { let n = 0; for (let i = el.data; i < el.end; i += 1) n = n * 256 + bytes[i]; return n; };
  let scale = 1000000;
  let number = 0;
  let video = 1;
  let cluster = 0;
  const times = [];
  let at = 0;
  while (at + 2 < bytes.length) {
    const el = readElement(bytes, at);
    if (!el) break;
    if (open.includes(el.id)) { at = el.data; continue; }
    if (el.id === INFO) { at = el.data; continue; }
    if (el.id === SCALE) scale = uint(el);
    else if (el.id === 0xd7) number = uint(el);
    else if (el.id === 0x83 && uint(el) === 1) video = number;
    else if (el.id === 0xe7) cluster = uint(el);
    else if ((el.id === 0xa3 || el.id === 0xa1) && (bytes[el.data] & 0x7f) === video) {
      const relative = ((bytes[el.data + 1] << 24) >> 16) | bytes[el.data + 2];
      times.push(((cluster + relative) * scale) / 1e9);
    }
    at = el.end;
  }
  return times;
}

// -> Uint8Array baru, atau yang asli kalau bentuknya tidak dikenali.
export function fixWebmDuration(bytes, ms) {
  const head = readElement(bytes, 0);
  if (!head) return bytes;
  const segment = readElement(bytes, head.end);
  if (!segment || segment.id !== SEGMENT) return bytes;
  const inside = children(bytes, segment.data, segment.end);
  const info = inside.find((e) => e.id === INFO);
  if (!info || info.size === null || inside.some((e) => e.id === SEEKHEAD)) return bytes;
  const fields = children(bytes, info.data, info.end);
  const scaleEl = fields.find((e) => e.id === SCALE);
  let scale = 1000000;
  if (scaleEl) { scale = 0; for (let i = scaleEl.data; i < scaleEl.end; i += 1) scale = scale * 256 + bytes[i]; }
  const value = new Uint8Array(8);
  new DataView(value.buffer).setFloat64(0, (ms * 1000000) / scale);
  const duration = join([new Uint8Array([0x44, 0x89, 0x88]), value]);
  const body = join([...fields.filter((e) => e.id !== DURATION).map((e) => bytes.subarray(e.at, e.end)), duration]);
  const nextInfo = join([bytes.subarray(info.at, info.sizeAt), size8(body.length), body]);
  const segmentHead = segment.size === null
    ? bytes.subarray(segment.at, segment.data)
    : join([bytes.subarray(segment.at, segment.sizeAt), size8(segment.size + nextInfo.length - (info.end - info.at))]);
  return join([bytes.subarray(0, segment.at), segmentHead, bytes.subarray(segment.data, info.at), nextInfo, bytes.subarray(info.end)]);
}
