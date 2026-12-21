// Isi contoh. Semuanya karangan, dibuat untuk aplikasi ini.
import { emptyTool } from './backup.js';

const SRT = `1
00:00:00,000 --> 00:00:04,000
Halo, ini keripik tempe <i>Bu Sari</i>.

2
00:00:03,000 --> 00:00:06,000
Pesannya lewat log in dulu di toko online kami.

3
00:00:06,500 --> 00:00:07,500
Satu bungkus isinya 200 gram, renyah, gurih, dan tidak berminyak sama sekali.

4
00:00:08,000 --> 00:00:11,000
Bisa bayar di tempat
atau transfer
sebelum dikirim.

5
00:00:12,000 --> 00:00:14,000
Cek tokoonline kami, lalu Login dan pesan.
`;

export const sampleTakarir = () => ({ ...emptyTool.takarir(), name: 'contoh-keripik.srt', text: SRT, terms: [{ right: 'login', wrong: 'log in, log-in' }] });

// Klip contoh digambar langsung oleh aplikasi, dengan satu nada per klip.
export const sampleClips = {
  A: { name: 'contoh-pembuka-A', title: 'Lapar sore?', sub: 'Pembuka A', duration: 5, tone: 330, color: '#8a3b12' },
  B: { name: 'contoh-pembuka-B', title: 'Rp 12.000 saja', sub: 'Pembuka B', duration: 5, tone: 440, color: '#155e63' },
  C: { name: 'contoh-pembuka-C', title: 'Dengar kriuknya', sub: 'Pembuka C', duration: 5, tone: 550, color: '#43307a' },
  isi: { name: 'contoh-isi', title: 'Keripik Tempe Bu Sari', sub: 'Isi: pesan lewat chat', duration: 15, tone: 220, color: '#1d2b3a' },
};

export const samplePhotos = [
  ['keripik-original', '#c98a2b', 'Original'],
  ['keripik-balado', '#b8432a', 'Balado'],
  ['keripik-daun-jeruk', '#6d8b32', 'Daun jeruk'],
];

export const sampleAngka = () => ({
  ...emptyTool.angka(), title: 'Pesanan keripik per minggu', beforeLabel: 'Sebelum paket hemat', beforeValue: '80',
  afterLabel: 'Sesudah paket hemat', afterValue: '100', unit: 'kata', word: 'bungkus', period: 'minggu ke-1 dan ke-5 (contoh)', source: 'contoh karangan, bukan data nyata',
});
