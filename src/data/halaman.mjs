// Isi halaman depan dan panduan. Contohnya dihitung js/ saat build dari data "Coba contoh",
// jadi hasil di panduan tidak bisa berbeda dari hasil di aplikasi.
import * as T from '../../js/takarir.js';
import * as P from '../../js/pembuka.js';
import * as K from '../../js/katalog.js';
import * as G from '../../js/angka.js';
import { sampleTakarir, sampleClips, sampleAngka } from '../../js/sample.js';

export const NAMA = 'Studio Konten';
export const IKON_TEKS = 'Studio Konten';
export const SITUS = 'https://studio-konten.pages.dev';
export const WARNA = '#15171c';
export const TEMA = 'light dark';
export const KATEGORI = 'MultimediaApplication';

const takarir = sampleTakarir();
const doc = T.parseCaptions(takarir.text);
const setelan = { maxChars: takarir.maxChars, maxCps: takarir.maxCps, terms: takarir.terms };
const cue = T.cuesOf(doc);
const temuan = T.analyze(doc, setelan).map((f) => {
  const p = T.propose(doc, setelan, f);
  return [`Cue ${cue.findIndex((c) => c.uid === f.uid) + 1}`, `${T.KINDS[f.kind]}. ${f.message}`, p.ok ? p.label : 'Edit sendiri'];
});
const LIMIT = T.DEFAULT_LIMITS;

const rencana = (v) => P.versionPlan({ from: 0, to: sampleClips[v].duration }, { from: 0, to: sampleClips.isi.duration });
const potong = (r) => K.cropRect(4000, 3000, r);
const kecil = (r) => { const c = potong(r); return K.outputSize(c.width, c.height, 1080); };
const ukuran = (o) => `${o.width} x ${o.height}`;

const isiAngka = sampleAngka();
const grafik = G.buildChart(isiAngka).chart;
const ubah = (a, b, unit) => G.compare(G.parseNumber(a).value, G.parseNumber(b).value, unit);
const contohUbah = [['Rp 1.200.000', 'Rp 1.500.000', 'rupiah'], ['20%', '25%', 'persen'], ['0', '40', 'angka']]
  .map(([a, b, unit]) => { const u = ubah(a, b, unit); return [a, b, [u.headline, u.detail].filter(Boolean).join('. ').replace(/\.$/, '')]; });

export const BERANDA = {
  judul: 'Studio Konten: Cek Takarir, Pembuka Video, Foto Produk',
  deskripsi: 'Empat alat gratis untuk penjual dan pembuat konten: cek takarir SRT, bandingkan tiga pembuka video, rapikan foto produk, dan animasikan dua angka.',
  bagian: [
    {
      h2: 'Untuk siapa Studio Konten',
      p: [
        'Studio Konten dibuat untuk penjual online, pembuat iklan, warung makan, dan guru yang membuat video pendek atau unggahan produk.',
        'Semuanya diproses di perangkatmu, tanpa AI dan tanpa tanda air. Video dan foto tidak diunggah ke mana pun.',
      ],
    },
    {
      h2: 'Pilih alat menurut masalahmu',
      ul: [
        'Takarir terlalu cepat, bertabrakan, atau salah tulis: pakai Cek Takarir.',
        'Bingung memilih tiga detik pertama video: pakai Banding Pembuka.',
        'Foto produk beda ukuran dan gelap sebelah: pakai Foto Katalog.',
        'Mau menunjukkan perubahan sebelum dan sesudah: pakai Angka Bergerak.',
      ],
    },
    {
      h2: 'Batas yang perlu kamu tahu',
      ul: [
        'Ekspor video berjalan waktu nyata. Video 20 detik butuh 20 detik, dan tab harus tetap terlihat.',
        'Format videonya MP4 kalau browser sanggup, selain itu WebM.',
        'Tidak ada transkripsi otomatis, hapus latar, musik, atau unggah langsung ke sosmed.',
      ],
    },
  ],
  tanyaJawab: [
    ['Apakah berkasku diunggah?', 'Tidak. Video, foto, dan audio dibaca langsung dari perangkatmu dan tidak disimpan. Teks dan pengaturan disimpan di browser ini.'],
    ['Apakah gratis dan tanpa tanda air?', 'Ya. Tidak ada akun, iklan, atau tanda air di hasilnya.'],
    ['Bisa dipakai tanpa internet?', 'Bisa, sesudah halamannya pernah dibuka sekali dengan internet.'],
  ],
};

export const HALAMAN = [
  {
    jalur: '/cek-takarir-srt/',
    h1: 'Cara mengecek takarir SRT sebelum dipasang',
    tanya: 'Apakah takarirmu bertabrakan, kepanjangan, atau terlalu cepat dibaca?',
    judul: 'Cek Takarir SRT dan VTT Online | Studio Konten',
    deskripsi: 'Periksa subtitle SRT atau VTT: waktu tumpang tindih, baris kepanjangan, terlalu cepat dibaca, dan istilah salah tulis. Perbaikannya bisa dilihat dulu.',
    buka: ['Buka Cek Takarir', '#/takarir'],
    bagian: [
      {
        h2: 'Langkahnya',
        ol: [
          'Muat berkas SRT atau VTT, atau tempel isinya. Videonya boleh ikut dibuka.',
          'Isi daftar istilah yang sering salah tulis, misalnya nama produkmu.',
          'Tekan "Lihat perbaikan" di temuan yang punya tombol itu. Bandingkan sebelum dan sesudahnya, lalu terapkan. Sisanya kamu edit sendiri.',
          'Unduh hasilnya sebagai SRT atau VTT.',
        ],
      },
      {
        h2: 'Kalau semua teks terlambat muncul',
        p: [
          'Di Cek Takarir, pilih Geser waktu. Pilih berkas atau tempel teks SRT atau VTT. Untuk memakai teks yang sedang diperiksa, pilih Ambil dari Cek Takarir.',
          'Kalau suara terdengar 1,5 detik sebelum teks muncul, pilih Lebih awal dan isi 1,5 detik. Teks yang semula tampil dari detik 3 sampai 5,5 kini tampil dari detik 1,5 sampai 4.',
          'Bandingkan kedua waktu di pratinjau. Unduh salinan sebelum meninggalkan halaman. Semua takarir bergeser sama jauh dan durasinya tetap.',
        ],
      },
      {
        h2: 'Contoh temuan',
        p: ['Takarir contoh tentang keripik tempe ini karangan. Cue adalah satu potong teks yang tampil di layar.'],
        tabel: { nama: 'Temuan dari takarir contoh', kepala: ['Letak', 'Masalah', 'Perbaikan'], baris: temuan },
      },
      {
        h2: 'Batas panjang dan kecepatan',
        p: [`Batas awalnya ${LIMIT.maxChars} karakter per baris dan ${LIMIT.maxCps} karakter per detik. Angka ini titik awal yang umum, bukan standar wajib, dan bisa kamu ubah.`],
        rumus: 'Kecepatan baca = jumlah karakter dibagi lama tampil dalam detik',
      },
    ],
    tanyaJawab: [
      ['Apakah alat ini membuat takarir dari video?', 'Tidak. Alat ini memeriksa takarir yang sudah ada. Buat dulu berkasnya di aplikasi lain.'],
      ['Apakah takarirnya ditempel ke video?', 'Tidak. Hasilnya berkas SRT atau VTT. Pasang di aplikasi edit video atau saat mengunggah.'],
      ['Kenapa ada temuan yang harus diedit sendiri?', 'Karena sebagian masalah butuh keputusanmu. Teks yang terlalu cepat dibaca, misalnya, harus dipersingkat atau ditampilkan lebih lama. Perbaikan otomatis juga tidak ditawarkan kalau memunculkan masalah baru.'],
      ['Apa yang hilang kalau VTT diubah ke SRT?', 'Pengaturan posisi, catatan, dan gaya VTT tidak ikut. Aplikasi memberi tahu sebelum kamu mengunduh.'],
    ],
  },
  {
    jalur: '/banding-pembuka-video/',
    h1: 'Cara membandingkan tiga pembuka video',
    tanya: 'Pembuka mana yang paling cepat membuat produkmu dipahami?',
    judul: 'Bandingkan 3 Pembuka Video Iklan | Studio Konten',
    deskripsi: 'Gabungkan sampai tiga klip pembuka dengan satu klip isi jadi versi A, B, dan C. Tonton tanpa suara, catat, lalu ekspor. Tanpa akun, tanpa unggah.',
    buka: ['Buka Banding Pembuka', '#/pembuka'],
    bagian: [
      {
        h2: 'Langkahnya',
        ol: [
          'Pilih sampai tiga klip pembuka dan satu klip isi.',
          `Atur titik mulai dan selesai tiap klip, lalu pilih bingkai ${Object.keys(P.FRAMES).join(', ')}.`,
          'Putar tiap versi tanpa suara. Catat detik saat produk, harga, dan ajakannya kamu pahami.',
          'Ekspor versi yang mau kamu uji ke penonton.',
        ],
      },
      {
        h2: 'Contoh susunan',
        p: ['Klip contohnya digambar oleh aplikasi. Isinya sama di semua versi, jadi yang berbeda hanya pembukanya.'],
        tabel: {
          nama: 'Contoh susunan tiga versi', kepala: ['Versi', 'Pembuka', 'Panjang total'],
          baris: P.VERSIONS.map((v) => [v, `"${sampleClips[v].title}", ${P.formatSecs(sampleClips[v].duration)}`, P.formatSecs(P.planLength(rencana(v)))]),
        },
      },
      {
        h2: 'Kenapa ditonton tanpa suara',
        p: ['Cek ini menguji gambarnya saja. Kalau produk, harga, dan ajakan tetap terbaca tanpa suara, pesannya tidak bergantung pada audio.'],
      },
    ],
    tanyaJawab: [
      ['Apakah aplikasi memberi tahu versi mana yang paling laku?', 'Tidak. Catatan detiknya adalah penilaianmu sendiri. Untuk tahu yang laku, unggah versinya dan bandingkan hasilnya.'],
      ['Kenapa ekspornya lama?', 'Karena videonya direkam waktu nyata. Video 20 detik butuh 20 detik, dan tab harus tetap terlihat.'],
      ['Hasilnya MP4 atau WebM?', 'MP4 kalau browsermu sanggup, selain itu WebM. Aplikasi menyebutkan formatnya sebelum kamu mengekspor.'],
      ['Apakah gambarnya jadi gepeng kalau bingkainya diganti?', 'Tidak. Gambar ditampilkan utuh dengan bidang kosong, atau dipotong tepinya. Lebar dan tingginya selalu diubah dengan skala yang sama.'],
    ],
  },
  {
    jalur: '/foto-katalog-produk/',
    h1: 'Cara menyamakan foto katalog produk',
    tanya: 'Bagaimana supaya foto produk seragam tanpa diedit satu-satu?',
    judul: 'Potong Foto Produk Sekaligus, Hasil ZIP | Studio Konten',
    deskripsi: 'Potong dan terangkan sampai 10 foto produk sekaligus ke ukuran 1:1, 4:5, atau 3:4. Unduh sebagai ZIP, tanpa data lokasi dari foto asli.',
    buka: ['Buka Foto Katalog', '#/foto'],
    bagian: [
      {
        h2: 'Langkahnya',
        ol: [
          `Pilih sampai ${K.MAX_PHOTOS} foto.`,
          'Tentukan bentuk potongan dan cahaya untuk semua foto.',
          'Rapikan foto yang perlu perlakuan khusus, satu per satu.',
          'Jawab daftar cek sebelum ekspor, lalu unduh satuan atau ZIP.',
        ],
      },
      {
        h2: 'Contoh ukuran hasil',
        p: ['Misalnya foto aslinya 4000 x 3000 piksel dan sisi terpanjang dibatasi 1080 piksel:'],
        tabel: {
          nama: 'Ukuran hasil potongan', kepala: ['Bentuk', 'Bagian yang dipakai', 'Ukuran hasil'],
          baris: ['1:1', '4:5', '3:4', 'asli'].map((r) => [r === 'asli' ? 'Asli, tidak dipotong' : r, ukuran(potong(r)), ukuran(kecil(r))]),
        },
        akhir: [`Pilihan sisi terpanjangnya ${K.SIZES.join(', ')} piksel. Foto yang lebih kecil tidak diperbesar, karena hasilnya akan buram.`],
      },
      {
        h2: 'Cek ini sebelum mengunggah',
        ul: [
          'Ada pantulan lampu atau bayangan dirimu di kemasan?',
          'Latarnya membocorkan lokasi, misalnya papan alamat atau nomor rumah?',
          'Ada orang, KTP, nota, atau dokumen di latar?',
          'Warna dan porsinya masih sama dengan barang aslinya?',
        ],
      },
    ],
    tanyaJawab: [
      ['Apakah latar fotonya dihapus?', 'Tidak. Alat ini hanya memotong dan mengatur cahaya, tanpa AI.'],
      ['Apakah lokasi di foto ikut terbawa?', 'Tidak. Hasil ekspor tidak membawa data EXIF maupun lokasi GPS. Berkas aslimu tidak diubah.'],
      ['Kenapa foto HEIC dari iPhone gagal dibuka?', 'Kebanyakan browser tidak bisa membaca HEIC. Ubah dulu ke JPEG, atau atur kamera ke "Paling kompatibel".'],
      ['Apakah fotonya tersimpan?', 'Tidak. Foto hilang saat halaman ditutup. Yang diingat hanya pengaturannya.'],
    ],
  },
  {
    jalur: '/animasi-perbandingan-angka/',
    h1: 'Cara membuat animasi perbandingan dua angka',
    tanya: 'Bagaimana menunjukkan angka sebelum dan sesudah tanpa menyesatkan?',
    judul: 'Animasi Angka Sebelum dan Sesudah | Studio Konten',
    deskripsi: 'Ubah dua angka jadi animasi perbandingan 15 detik untuk konten. Periode dan sumber selalu tampil. Unduh sebagai video atau gambar PNG, gratis.',
    buka: ['Buka Angka Bergerak', '#/angka'],
    bagian: [
      {
        h2: 'Langkahnya',
        ol: [
          'Isi judul, dua angka, dan labelnya.',
          'Pilih satuannya: Rupiah, angka biasa, persen, atau kata sendiri.',
          'Tulis periode dan sumber datanya. Keduanya wajib diisi.',
          `Pilih bingkai ${Object.keys(G.SIZES).join(', ')}, putar, lalu unduh video atau PNG.`,
        ],
      },
      {
        h2: 'Contoh hasil',
        p: [
          `${grafik.title}: ${isiAngka.beforeLabel.toLowerCase()} ${grafik.bars[0].text}, ${isiAngka.afterLabel.toLowerCase()} ${grafik.bars[1].text}. Tulisan di animasinya "${grafik.change.headline}" dan "${grafik.change.detail}".`,
          'Angka ini karangan. Tombol "Coba contoh" di aplikasi memakai isian yang sama.',
        ],
      },
      {
        h2: 'Cara perubahannya dihitung',
        rumus: 'Perubahan dalam persen = selisih dibagi angka awal',
        tabel: { nama: 'Contoh perhitungan perubahan', kepala: ['Awal', 'Akhir', 'Tulisan yang tampil'], baris: contohUbah },
        akhir: ['Dua angka persen dibandingkan dengan poin persen. Kalau angka awalnya nol, persentase memang tidak bisa dihitung, jadi yang tampil hanya selisihnya.'],
      },
    ],
    tanyaJawab: [
      ['Kenapa sumber datanya wajib diisi?', 'Supaya penonton tahu angka itu dari mana. Periode dan sumber tampil selama animasi berjalan.'],
      ['Apakah aplikasi memeriksa kebenaran angkanya?', 'Tidak. Aplikasi hanya menghitung perubahan dari angka yang kamu ketik.'],
      ['Apakah videonya ada musiknya?', 'Tidak. Videonya senyap. Tambahkan suara di aplikasi edit atau saat mengunggah.'],
      ['Berapa lama ekspornya?', 'Sekitar 15 detik, karena direkam waktu nyata. PNG langsung jadi.'],
    ],
  },
];
