// Halaman Foto Katalog.
import { h, fill, button, hint, actions, pageHead, section, field, select, fileInput, toast, downloadBlob } from './ui.js';
import { store, commit, hooks } from './ctx.js';
import * as K from './katalog.js';
import { makeZip } from './zip.js';
import { samplePhotos } from './sample.js';
import { emptyTool } from './backup.js';

const TOOL = 'katalog';
// foto hanya hidup di memori, per mode
const sets = new Map();
const setFor = (mode) => {
  if (!sets.has(mode)) sets.set(mode, { photos: [], failed: [], next: 1 });
  return sets.get(mode);
};
export const forget = () => sets.clear();

const newCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

// Orientasi EXIF dipakai saat membaca. Menggambar ulang di canvas membuang EXIF dan lokasi.
const decode = (file) => createImageBitmap(file, { imageOrientation: 'from-image' });

function render(bitmap, photo, data, max, format = 'jpeg', width = bitmap.width, height = bitmap.height) {
  const crop = K.cropRect(width, height, data.ratio, photo.posX, photo.posY);
  const size = K.outputSize(crop.width, crop.height, max);
  const canvas = newCanvas(size.width, size.height);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  if (format !== 'png') { g.fillStyle = '#fff'; g.fillRect(0, 0, size.width, size.height); }
  g.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, size.width, size.height);
  return canvas;
}

function applyLight(canvas, adj) {
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const image = g.getImageData(0, 0, canvas.width, canvas.height);
  K.adjustPixels(image.data, adj);
  g.putImageData(image, 0, 0);
  return canvas;
}

const toBytes = (canvas, format) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b))) : reject(new Error('gagal'))), format === 'png' ? 'image/png' : 'image/jpeg', 0.9);
});

async function exportPhoto(photo, data) {
  const bitmap = await decode(photo.file);
  try {
    const canvas = applyLight(render(bitmap, photo, data, data.size, data.format), photo.own ? photo.adj : data.adj);
    const bytes = await toBytes(canvas, data.format);
    canvas.width = 0;
    return bytes;
  } finally {
    bitmap.close();
  }
}

async function addFiles(set, files) {
  set.failed = [];
  for (const file of files) {
    if (set.photos.length >= K.MAX_PHOTOS) { set.failed.push({ name: file.name, reason: `Sudah ${K.MAX_PHOTOS} foto. Yang ini tidak dimasukkan.` }); continue; }
    try {
      const bitmap = await decode(file);
      const size = K.outputSize(bitmap.width, bitmap.height, 900);
      const preview = newCanvas(size.width, size.height);
      preview.getContext('2d').drawImage(bitmap, 0, 0, size.width, size.height);
      const photo = { id: set.next, file, name: file.name, type: file.type, preview, width: bitmap.width, height: bitmap.height, posX: 50, posY: 50, own: false, adj: K.neutral() };
      bitmap.close();
      set.next += 1;
      set.photos.push(photo);
    } catch {
      set.failed.push({ name: file.name, reason: K.unreadableReason(file.name, file.type) });
    }
  }
}

async function sampleFiles() {
  return Promise.all(samplePhotos.map(([name, color, label]) => {
    const c = newCanvas(1200, 900);
    const g = c.getContext('2d');
    g.fillStyle = '#6b6258';
    g.fillRect(0, 0, 1200, 900);
    g.fillStyle = '#d9d2c3';
    g.beginPath(); g.ellipse(600, 500, 430, 300, 0, 0, 7); g.fill();
    g.fillStyle = color;
    for (let i = 0; i < 26; i += 1) {
      g.beginPath();
      g.ellipse(360 + (i * 137) % 480, 340 + (i * 89) % 300, 80, 46, i, 0, 7);
      g.fill();
    }
    g.fillStyle = '#211c17';
    g.font = '700 64px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(label, 600, 130);
    return new Promise((resolve) => c.toBlob((b) => resolve(new File([b], `${name}.png`, { type: 'image/png' })), 'image/png'));
  }));
}

export function view() {
  const data = store.data(TOOL);
  const mode = store.isSample(TOOL);
  const set = setFor(mode);
  const changed = () => commit(TOOL);
  const list = h('div', {});
  const failedBox = h('div', { role: 'status' });
  const exportStatus = h('p', { role: 'status' });
  let painters = [];
  let pending = 0;
  let busy = false;
  let gone = false;
  hooks.cleanup(() => { gone = true; cancelAnimationFrame(pending); });

  const repaint = () => {
    if (pending) return;
    pending = requestAnimationFrame(() => { pending = 0; for (const paint of painters) paint(); });
  };

  const slider = (adj, [key, label, lo, hi], who) => {
    const out = h('output', {}, String(adj[key]));
    const input = h('input', { type: 'range', min: lo, max: hi, step: 1, value: String(adj[key]), 'aria-label': `${label}${who}`, oninput: (e) => {
      adj[key] = Number(e.target.value);
      out.textContent = e.target.value;
      changed();
      repaint();
    } });
    return h('label', { class: 'slider' }, h('span', {}, label, ' ', out), input);
  };

  const suggest = (photos) => {
    const found = photos.map((p) => {
      const c = render(p.preview, p, data, 300);
      return K.autoLight(c.getContext('2d').getImageData(0, 0, c.width, c.height).data);
    });
    return Object.fromEntries(K.SLIDERS.map(([k]) => [k, Math.round(found.reduce((n, a) => n + a[k], 0) / found.length)]));
  };

  function photoCard(photo, index) {
    const before = h('canvas', { role: 'img', 'aria-label': `Sebelum: ${photo.name}` });
    const after = h('canvas', { role: 'img', 'aria-label': `Sesudah: ${photo.name}` });
    const thumb = h('canvas', { class: 'thumb', role: 'img', 'aria-label': `Tampilan kecil: ${photo.name}` });
    const own = h('div', {});
    painters.push(() => {
      const scale = photo.preview.width / photo.width;
      const base = render(photo.preview, photo, data, 420, 'jpeg', photo.width * scale, photo.height * scale);
      for (const c of [before, after]) { c.width = base.width; c.height = base.height; c.getContext('2d', { willReadFrequently: true }).drawImage(base, 0, 0); }
      applyLight(after, photo.own ? photo.adj : data.adj);
      const small = K.outputSize(after.width, after.height, 120);
      thumb.width = small.width;
      thumb.height = small.height;
      thumb.getContext('2d').drawImage(after, 0, 0, small.width, small.height);
    });
    const drawOwn = () => fill(own, photo.own ? [
      K.SLIDERS.map((s) => slider(photo.adj, s, ` foto ${index + 1}`)),
      actions(button('Atur cahaya otomatis foto ini', () => { photo.adj = suggest([photo]); drawOwn(); repaint(); }, 'btn--small')),
    ] : []);
    const position = (key, label) => h('label', { class: 'slider' }, h('span', {}, label),
      h('input', { type: 'range', min: 0, max: 100, value: String(photo[key]), 'aria-label': `${label}, foto ${index + 1}`, oninput: (e) => { photo[key] = Number(e.target.value); repaint(); } }));
    drawOwn();
    const crop = K.cropRect(photo.width, photo.height, data.ratio, 50, 50);
    return h('li', { class: 'photo' },
      h('h3', {}, `${index + 1}. ${photo.name}`),
      h('div', { class: 'compare' }, h('figure', {}, before, h('figcaption', {}, 'Sebelum')), h('figure', {}, after, h('figcaption', {}, 'Sesudah'))),
      h('div', { class: 'thumbrow' }, thumb, h('p', { class: 'hint' }, 'Kira-kira sekecil ini pembeli melihatnya di daftar.')),
      crop.width < photo.width ? position('posX', 'Geser potongan ke kiri atau kanan') : null,
      crop.height < photo.height ? position('posY', 'Geser potongan ke atas atau bawah') : null,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: photo.own, onchange: (e) => {
        photo.own = e.target.checked;
        if (photo.own) photo.adj = { ...data.adj };
        drawOwn();
        repaint();
      } }), 'Atur cahaya foto ini sendiri'),
      own,
      actions(button('Unduh foto ini', async () => {
        try {
          const bytes = await exportPhoto(photo, data);
          downloadBlob(K.outputName(photo.name, data.format, new Set()), new Blob([bytes], { type: `image/${data.format}` }));
        } catch {
          toast(`${photo.name}: ${K.unreadableReason(photo.name, photo.type)}`);
        }
      }, 'btn--small'), button('Keluarkan', () => { set.photos.splice(set.photos.indexOf(photo), 1); draw(); }, 'btn--small')));
  }

  function draw() {
    painters = [];
    fill(failedBox, set.failed.length ? h('div', { class: 'problems-box' }, h('strong', {}, `${set.failed.length} berkas tidak dimasukkan:`),
      h('ul', {}, set.failed.map((f) => h('li', {}, `${f.name}: ${f.reason}`)))) : null);
    fill(list, set.photos.length
      ? [h('p', {}, `${set.photos.length} foto siap.`), h('ul', { class: 'photos' }, set.photos.map(photoCard))]
      : h('div', { class: 'empty' }, h('p', {}, 'Belum ada foto. Pilih sampai 10 foto, atau coba contoh.')));
    fill(exportStatus);
    repaint();
  }

  const globalBox = h('div', {});
  const drawGlobal = () => fill(globalBox,
    K.SLIDERS.map((s) => slider(data.adj, s, ' semua foto')),
    actions(
      button('Atur cahaya otomatis', () => {
        if (!set.photos.length) return toast('Pilih foto dulu.');
        data.adj = suggest(set.photos);
        changed();
        drawGlobal();
        repaint();
        return toast('Penggeser diisi usulan. Ubah sesukamu.');
      }, 'btn--small'),
      button('Kembalikan ke nol', () => { data.adj = K.neutral(); changed(); drawGlobal(); repaint(); }, 'btn--small')));

  async function exportZip() {
    if (busy) return toast('Ekspor masih berjalan.');
    if (!set.photos.length) return toast('Pilih foto dulu.');
    busy = true;
    exportStatus.textContent = 'Memproses foto...';
    try {
      let n = 0;
      const { done, failed } = await K.exportAll(set.photos, data.format, async (photo) => {
        if (gone) throw new Error('pindah');
        n += 1;
        exportStatus.textContent = `Memproses foto ${n} dari ${set.photos.length}...`;
        return exportPhoto(photo, data);
      });
      if (gone) return null;
      if (!done.length) { exportStatus.textContent = 'Tidak ada foto yang berhasil diproses.'; return null; }
      downloadBlob('foto-katalog.zip', new Blob([makeZip(done)], { type: 'application/zip' }));
      const skipped = [...set.failed, ...failed];
      exportStatus.textContent = `${done.length} foto masuk foto-katalog.zip.${skipped.length ? ` Tidak ikut: ${skipped.map((f) => f.name).join(', ')}.` : ''}`;
    } catch {
      exportStatus.textContent = 'ZIP gagal dibuat. Coba ukuran yang lebih kecil.';
    } finally {
      busy = false;
    }
    return null;
  }

  drawGlobal();
  draw();

  return [
    pageHead('Foto Katalog', mode ? null : button('Coba contoh', async () => {
      sets.delete(true);
      await addFiles(setFor(true), await sampleFiles());
      store.startSample(TOOL, emptyTool.katalog());
      hooks.render();
    }, 'btn--small')),
    h('p', {}, 'Samakan potongan dan cahaya sampai 10 foto sekaligus. Diproses di perangkatmu, tanpa AI.'),
    h('p', { class: 'note' }, 'Foto tidak disimpan: hilang saat halaman ditutup atau dimuat ulang. Yang diingat hanya pengaturannya. Berkas asli tidak diubah.'),
    fileInput('Pilih foto', 'image/*,.heic,.heif', async (files) => { await addFiles(set, files); if (!gone) draw(); }, { multiple: true }),
    failedBox,
    section('Untuk semua foto',
      field('Bentuk potongan', select(data.ratio, [['1:1', 'Persegi 1:1'], ['4:5', 'Tegak 4:5'], ['3:4', 'Tegak 3:4'], ['asli', 'Asli, tidak dipotong']], (v) => { data.ratio = v; changed(); draw(); })),
      globalBox),
    section('Foto', list),
    section('Cek dulu sebelum ekspor',
      h('ul', { class: 'checklist' }, ['Ada pantulan lampu atau bayangan dirimu di kemasan?', 'Latarnya membocorkan lokasi, misalnya papan alamat atau nomor rumah?', 'Ada orang, KTP, nota, atau dokumen di latar?', 'Warna dan porsinya masih sama dengan barang aslinya?']
        .map((t) => h('li', {}, h('label', { class: 'check' }, h('input', { type: 'checkbox' }), t))))),
    section('Ekspor',
      h('div', { class: 'pair' },
        field('Format', select(data.format, [['jpeg', 'JPEG'], ['png', 'PNG']], (v) => { data.format = v; changed(); })),
        field('Sisi terpanjang maksimal', select(data.size, K.SIZES.map((s) => [s, `${s} piksel`]), (v) => { data.size = Number(v); changed(); }), 'Foto yang lebih kecil tidak diperbesar.')),
      actions(button('Unduh semua (ZIP)', exportZip, 'btn--primary btn--wide')),
      exportStatus,
      hint('Hasil ekspor tidak membawa data EXIF maupun lokasi GPS dari foto asli.')),
  ];
}
