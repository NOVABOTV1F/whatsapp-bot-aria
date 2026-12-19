# Aria WhatsApp Bot

Bot WhatsApp Node.js 22+ dan Baileys, prefix `.` / `!`. `.menuall` hanya menampilkan command yang terdaftar sungguhan; bot tidak lagi mengiklankan katalog 200+ fitur yang tidak ada. Tes lokal menguji kode, bukan koneksi WhatsApp atau layanan API live.

## Instalasi dan update

- Siapkan Node.js 22+, FFmpeg + ffprobe, CA certificates (`ca-certificates`), dan Git.
- Jalankan `npm install`, lalu `npm run check`. `postinstall` memasang atau memperbarui `yt-dlp` resmi setelah checksum SHA-256 diverifikasi pada Linux/macOS/Windows yang didukung. Atur `YT_DLP_PATH` hanya bila memakai binary sistem/lokasi khusus.
- Di Termux: `bash scripts/install-termux-media.sh` memasang Python, FFmpeg, CA certificates dan `yt-dlp[default]`. Skrip tersebut tidak menyentuh `.env` atau data sesi.
- Untuk memperbarui yt-dlp manual: `npm run update:ytdlp`.
- Salin `.env.example` menjadi `.env` sekali saja, isi key secara privat, lalu `chmod 600 .env`. Jangan commit, kirim, atau tempel isi `.env` ke chat.

## Command media

### `.play` dan `.tt`

Menerima URL publik YouTube/TikTok, mengirim video beserta audio dari file yang sama, lalu mencoba mengirim track audionya terpisah. Downloader memakai yt-dlp, Node.js runtime + `yt-dlp-ejs`, FFmpeg dan batas 80 MB. Video privat, login/umur/region-gated, TikTok 403/429, IP dibatasi sumber, dan TLS server yang rusak tetap dapat gagal. Pesan error menyebut tindakan yang bisa dicoba. Bot tidak memakai cookie/sesi akun dan tidak menonaktifkan verifikasi TLS.

### `.gtmp3`

Balas audio/video, gunakan `.gtmp3 <URL lagu>` atau `.gtmp3 <judul> - <artis>`. Hasil video 16:9 memakai enam artwork bunga makro (cosmos, tulip, mawar, sunflower, lotus, jasmine) yang berganti silang, bergerak/pulse mengikuti amplitudo musik, memiliki refleksi, judul/artis, progress musik dan watermark `by ARIA`.

Lirik katalog LRCLIB hanya dipakai bila judul dan artis cocok persis. Jika tidak ada, bot meminta transkripsi speech-to-text dengan timestamp dari key DKEY atau OpenRouter; baris memakai timestamp segmen yang disediakan model dan perlu pengecekan ejaan, terutama lagu berbahasa daerah. Model default OpenRouter `openai/whisper-large-v3`, DKEY `whisper-1`. Bila provider tidak mengembalikan timestamp/lirik, bot tidak mengarangnya dan video tetap berisi animasi musik tanpa lirik palsu.

### `.buatvideo` / `.buatkan`

Dengan `OPENROUTER_API_KEY`, `.buatvideo <ide>` memakai OpenRouter Video Generation, model default `google/veo-3.1-lite`, 10 klip vertikal 9:16 720p × 8 detik dengan karakter/aksi 3D, subtitle, dan crossfade. Hasil akhir sekitar 76 detik. DKEY dipakai untuk naskah bila tersedia; key OpenRouter diperlukan untuk klip video AI. Karena tiap render memakai API berbayar, native video hanya dijalankan dari chat pribadi owner; permintaan dari chat lain memakai fallback tanpa menagih job video.

**Biaya:** pembuatan video ini berbayar. Dengan default di atas, 10 × 8 detik tanpa audio menggunakan tarif rute model yang saat ini tertera sekitar **US$2.40 per video**. Tarif dapat berubah dan model pilihan lain bisa lebih mahal. Cek [harga/model video OpenRouter](https://openrouter.ai/api/v1/videos/models) sebelum mengirim command. `STORY_VIDEO_NATIVE_VIDEO=false` mematikan backend video berbayar. `STORY_VIDEO_VIDEO_MODEL`, `STORY_VIDEO_VIDEO_CLIPS` (6–10), dan `STORY_VIDEO_CLIP_SECONDS` (4/6/8) dapat dikonfigurasi privat.

Jika video AI ditolak atau gagal, bot beralih ke renderer lokal dengan ilustrasi 3D prosedural dan gerak kamera/transisi supaya tetap menghasilkan MP4; fallback itu bukan generative video dan tidak setara gerak karakter pada model video. Narasi memakai espeak bila tersedia; musik latar opsional melalui `STORY_VIDEO_MUSIC` (path lokal).

Model, key, saldo, wilayah/provider yang didukung, dan CA server memengaruhi hasil. Tes otomatis tidak membuktikan provider akan menerima job live.

## Fitur lain dan keamanan

- Nomor owner di kode ditetapkan mutlak `6285194654911`; `.env` tidak dapat menggantinya.
- `.menu` mencoba foto anime baru otomatis dan memakai aset lokal hanya bila penyedia foto gagal. `.menuall` menampilkan command aktif saja.
- `.hd` / `.hdv` mengubah ukuran atau encode ulang secara lokal, bukan AI super-resolution.
- Command grup memerlukan hak admin sesuai konteks; warning moderasi bukan jaminan penghapusan pesan.
- `.env`, OTP email, kredensial, autentikasi Baileys, dan file sesi tidak disertakan di repo.

## Verifikasi

`npm run check` menjalankan pemeriksaan sintaks dan tes otomatis. Tes integrasi downloader/API memakai mock; uji live WhatsApp, OpenRouter video generation, DKEY, unduhan YouTube/TikTok, saldo, dan izin grup hanya dapat dilakukan dari server dan akun yang benar. Deploy/restart dilakukan oleh operator setelah meninjau commit; perubahan kode saja tidak memperbarui proses bot yang sedang berjalan.
