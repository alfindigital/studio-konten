# Studio Konten

Empat alat offline untuk penjual, pembuat iklan, warung makan, dan guru yang membuat video pendek dan unggahan produk. Jalan di browser, tanpa akun, tanpa tanda air, tanpa AI, dan tidak ada berkas yang diunggah.

**Coba langsung:** https://studio-konten.pages.dev

[Geser waktu takarir](https://studio-konten.pages.dev/#/takarir/geser) · [Shift subtitles in English](https://studio-konten.pages.dev/#/takarir/shift)

Teks muncul 1,5 detik setelah suara? Buka **Cek Takarir** lalu pilih **Geser waktu**.
Pilih **Lebih awal** dan isi **1,5** detik. Contoh pertama berpindah dari detik 3 ke 1,5 dan tetap tampil 2,5 detik.
Periksa pratinjau, lalu unduh salinan dalam format asal. Kalau ada waktu yang melewati detik nol, kurangi pergeseran.

## Yang bisa dilakukan

- **Cek Takarir:** muat atau tempel SRT/VTT, tonton bersama videonya, lalu lihat cue yang tumpang tindih, terbalik, tidak urut, kosong, lebih dari dua baris, kepanjangan, terlalu cepat dibaca, atau memuat istilah yang salah tulis. Tiap perbaikan ditampilkan sebelum dan sesudah, dan bisa dibatalkan.
- **Banding Pembuka:** sampai tiga klip pembuka dan satu klip isi jadi versi A, B, C. Atur titik potong dan bingkai (9:16, 1:1, 4:5, 16:9), putar, catat kapan produk, harga, dan ajakan dipahami tanpa suara, lalu ekspor videonya.
- **Foto Katalog:** sampai 10 foto dipotong dan diterangkan sekaligus, dengan pengaturan per foto, lalu diunduh satu-satu atau sebagai ZIP. Data EXIF dan lokasi tidak ikut ke hasil.
- **Angka Bergerak:** dua angka jadi animasi perbandingan 15 detik, dengan periode dan sumber yang selalu tampil. Bisa diekspor sebagai video atau PNG.

Tiap alat punya "Coba contoh" berisi data karangan yang terpisah dari pekerjaanmu.

## Cara hitung dan aturan yang dipakai

- Takarir yang tidak kamu ubah ditulis ulang dengan teks dan waktu aslinya. Blok yang tidak terbaca tidak dibuang, dan ikut diekspor apa adanya.
- Perbaikan otomatis hanya ditawarkan kalau tidak memunculkan masalah baru. Selebihnya diminta diedit manual.
- Batas 42 karakter per baris dan 17 karakter per detik adalah titik awal yang umum, bukan standar. Keduanya bisa diubah.
- Angka ditulis cara Indonesia: titik untuk ribuan, koma untuk desimal. Perubahan dihitung dari angka persis. Awal nol atau minus tidak diberi persentase. Selisih persen disebut "poin persen".
- Isi tiap versi video berasal dari rentang sumber yang sama, tetapi direkam ulang. Bukan salinan yang identik bit per bit.

## Privasi

- Mode Geser waktu bekerja di memori tab. Perubahan tidak masuk cadangan. Unduh salinan sebelum keluar dari mode ini.
- Alat lain menyimpan teks dan pengaturan di `localStorage` browser perangkatmu. Video, foto, dan audio tidak disimpan.
- Tidak ada server, akun, iklan, pelacak, huruf dari luar, atau musik bawaan. Aplikasi hanya memuat berkasnya sendiri.
- Menu Data menyediakan cadangan dan pemulihan JSON. Data tidak dienkripsi.

## Batasan yang perlu kamu tahu

- **Ekspor video berjalan secara waktu nyata.** Video 20 detik butuh 20 detik, dan tab harus tetap terlihat. Kalau tab disembunyikan atau gambar tersendat, ekspor dihentikan.
- **Format video tergantung browser.** MP4 kalau browser menyanggupi, selain itu WebM. Aplikasi memberi tahu sebelum dan sesudah ekspor. Belum tentu semua aplikasi sosmed menerima WebM.
- **Gambar pertama video MP4 bisa tertahan sebentar** (biasanya sekitar seperempat detik) karena encoder baru menyala. Suaranya utuh dan sinkron.
- **Ekspor bisa ditolak.** Kalau berkas jadinya ternyata membeku, aplikasi tidak menyimpannya dan meminta kamu mencoba lagi.
- **Mutu rekaman mengikuti perangkat.** Di perangkat lemah gambar bisa patah-patah walau ekspor lolos. Tonton hasilnya sebelum diunggah.
- **Tidak ada** transkripsi otomatis, takarir yang ditempel ke video, hapus latar, musik, toko templat, akun, atau unggah langsung.
- **HEIC** tidak bisa dibaca kebanyakan browser. Ubah dulu ke JPEG.
- Teks takarir dibaca sebagai UTF-8. Berkas lama yang bukan UTF-8 dibaca sebagai Windows-1252 dan aplikasi memberi tahu. Penyandian lain bisa salah baca.
- Ekspor takarir selalu UTF-8. Pengaturan posisi VTT, catatan, dan gaya tidak ikut ke SRT.
- Geser waktu mengubah semua waktu dengan selisih yang sama. Jika selisih membesar sepanjang video, koreksi bagian yang berbeda secara terpisah.
- Aplikasi tidak tahu versi pembuka mana yang lebih laku, dan tidak memeriksa kebenaran angka yang kamu ketik.
- Video, foto, dan catatan contoh hilang saat halaman dimuat ulang.
- Diuji di browser berbasis Chromium di komputer. Safari, Firefox, dan HP asli belum diuji.

## Jalankan di komputer sendiri

Butuh Node.js 22 atau lebih baru. Satu tes memakai Python untuk memeriksa ZIP. Aplikasinya (`js/`) tanpa dependensi. Halamannya dirakit dengan Astro jadi HTML biasa di `dist/`.

```
git clone https://github.com/alfindigital/studio-konten.git
cd studio-konten
npm ci
npm start        # rakit, lalu buka http://localhost:8080
npm run build    # rakit ke dist/ dan periksa hasilnya
npm test         # rakit, lalu semua tes
```

Service worker hanya aktif lewat `http://localhost` atau HTTPS.

Logika ada di `js/takarir.js`, `js/pembuka.js`, `js/katalog.js`, `js/angka.js`, `js/zip.js`, `js/webm.js`, `js/mp4.js`, `js/backup.js`, `js/store.js`; antarmuka di `js/app.js`, `js/engine.js`, `js/ui.js`, dan `js/view-*.js`.

## Mengubah isi

- Judul, penjelasan, dan tanya jawab halaman depan serta panduan ada di `src/data/halaman.mjs`. Angka contohnya dihitung `js/` saat dirakit.
- Teks pembuka aplikasi ada di `js/beranda.js`, dipakai aplikasi dan halaman HTML sekaligus.
- Kalau berkas aplikasi atau daftar halaman berubah, naikkan `VERSI` di `sw.js`.
- `tools/check-dist.mjs` menggagalkan `npm run build` kalau ada tautan putus, halaman tanpa isi, atau daftar offline yang basi.
- Yang dipasang ke Cloudflare Pages adalah `dist/`, bukan folder utama.

## Lisensi

MIT. Lihat berkas `LICENSE`. Semua contoh di aplikasi karangan.
