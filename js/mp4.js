// Perekam MP4 Chrome membuang gambar selama encoder video menyala (sekitar seperempat detik),
// lalu memajukan seluruh trek gambar ke detik nol. Akibatnya gambar mendahului suara.
// Akhir kedua trek sama, jadi yang hilang = panjang rencana dikurangi panjang trek gambar.
// Selisih itu dikembalikan ke sampel gambar pertama.
// Berkas diubah di tempat: ukurannya tetap.

const MAX_GAP = 1.5;
const MIN_GAP = 0.04;

function boxes(view, from, to) {
  const list = [];
  let at = from;
  while (at + 8 <= to) {
    let size = view.getUint32(at);
    let head = 8;
    if (size === 1) { size = Number(view.getBigUint64(at + 8)); head = 16; }
    if (size === 0) size = to - at;
    if (size < head || at + size > to) break;
    const type = String.fromCharCode(...[4, 5, 6, 7].map((i) => view.getUint8(at + i)));
    list.push({ type, data: at + head, end: at + size });
    at += size;
  }
  return list;
}

const child = (view, box, type) => box && boxes(view, box.data, box.end).find((b) => b.type === type);
const children = (view, box, type) => boxes(view, box.data, box.end).filter((b) => b.type === type);

// seconds: panjang video yang direncanakan.
// -> { gap: detik yang ditambahkan (0 kalau tidak diubah), missing: detik yang hilang dari trek gambar,
//      longest: jeda terpanjang antar gambar, dalam detik. null kalau berkas tidak dikenali. }
export function alignTracks(bytes, seconds) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const top = boxes(view, 0, bytes.length);
  const moov = top.find((b) => b.type === 'moov');
  if (!moov) return null;
  const tracks = new Map();
  for (const trak of children(view, moov, 'trak')) {
    const tkhd = child(view, trak, 'tkhd');
    const mdia = child(view, trak, 'mdia');
    const mdhd = child(view, mdia, 'mdhd');
    const hdlr = child(view, mdia, 'hdlr');
    if (!tkhd || !mdhd || !hdlr) return null;
    const id = view.getUint32(tkhd.data + (view.getUint8(tkhd.data) === 1 ? 20 : 12));
    const scale = view.getUint32(mdhd.data + (view.getUint8(mdhd.data) === 1 ? 20 : 12));
    const kind = String.fromCharCode(...[8, 9, 10, 11].map((i) => view.getUint8(hdlr.data + i)));
    tracks.set(id, { kind, scale, total: 0, longest: 0, fallback: 0, first: null, later: [] });
  }
  const mvex = child(view, moov, 'mvex');
  for (const trex of mvex ? children(view, mvex, 'trex') : []) {
    const t = tracks.get(view.getUint32(trex.data + 4));
    if (t) t.fallback = view.getUint32(trex.data + 12);
  }

  let fragment = 0;
  for (const moof of top.filter((b) => b.type === 'moof')) {
    for (const traf of children(view, moof, 'traf')) {
      const tfhd = child(view, traf, 'tfhd');
      const t = tfhd && tracks.get(view.getUint32(tfhd.data + 4));
      if (!t) continue;
      const flags = view.getUint32(tfhd.data) & 0xffffff;
      let at = tfhd.data + 8 + (flags & 0x1 ? 8 : 0) + (flags & 0x2 ? 4 : 0);
      const usual = flags & 0x8 ? view.getUint32(at) : t.fallback;
      const tfdt = child(view, traf, 'tfdt');
      if (tfdt && t.first && t.first.fragment !== fragment) t.later.push({ at: tfdt.data + 4, wide: view.getUint8(tfdt.data) === 1 });
      for (const trun of children(view, traf, 'trun')) {
        const f = view.getUint32(trun.data) & 0xffffff;
        const count = view.getUint32(trun.data + 4);
        at = trun.data + 8 + (f & 0x1 ? 4 : 0) + (f & 0x4 ? 4 : 0);
        const step = [0x100, 0x200, 0x400, 0x800].filter((bit) => f & bit).length * 4;
        for (let i = 0; i < count; i += 1, at += step) {
          const ticks = f & 0x100 ? view.getUint32(at) : usual;
          t.total += ticks;
          if (t.first) t.longest = Math.max(t.longest, ticks);
          if (!t.first) t.first = { fragment, at: f & 0x100 ? at : null };
        }
      }
    }
    fragment += 1;
  }

  const video = [...tracks.values()].find((t) => t.kind === 'vide');
  if (!video || !video.first || video.first.at === null) return null;
  const missing = seconds - video.total / video.scale;
  const found = { gap: 0, missing, longest: video.longest / video.scale };
  if (!(missing > MIN_GAP && missing < MAX_GAP)) return found;
  const gap = missing;
  const ticks = Math.round(gap * video.scale);
  view.setUint32(video.first.at, view.getUint32(video.first.at) + ticks);
  for (const { at, wide } of video.later) {
    if (wide) view.setBigUint64(at, view.getBigUint64(at) + BigInt(ticks));
    else view.setUint32(at, view.getUint32(at) + ticks);
  }
  return { ...found, gap };
}
