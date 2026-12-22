// Daftar modul yang dimuat js/app.js, supaya browser bisa mengambil semuanya sekaligus.
const berkas = import.meta.glob('../../js/*.js', { query: '?raw', import: 'default', eager: true });

export function modulAplikasi(nama = 'app.js', sudah = new Set()) {
  if (sudah.has(nama)) return [];
  sudah.add(nama);
  const isi = berkas[`../../js/${nama}`];
  return [`/js/${nama}`, ...[...isi.matchAll(/from '\.\/([\w-]+\.js)'/g)].flatMap((m) => modulAplikasi(m[1], sudah))];
}
