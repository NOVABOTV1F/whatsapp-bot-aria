# Aria WhatsApp Bot

Bot WhatsApp Node.js 22+ dan Baileys, prefix `.` / `!`, serta `/` untuk command yang dikenal (teks biasa yang diawali `/` diabaikan). `.menuall` hanya menampilkan command yang terdaftar sungguhan; bot tidak lagi mengiklankan katalog 200+ fitur yang tidak ada. Tes lokal menguji kode, bukan koneksi WhatsApp atau layanan API live.

## Instalasi dan update

- Siapkan Node.js 22+, FFmpeg + ffprobe, CA certificates (`ca-certificates`), dan Git.
- Jalankan `npm install`, lalu `npm run check`. `postinstall` memasang atau memperbarui `yt-dlp` resmi setelah checksum SHA-256 diverifikasi pada Linux/macOS/Windows yang didukung. Atur `YT_DLP_PATH` hanya bila memakai binary sistem/lokasi khusus.
- Di Termux: `bash scripts/install-termux-media.sh` memasang Python, FFmpeg, CA certificates dan `yt-dlp[default]`. Skrip tersebut tidak menyentuh `.env` atau data sesi.
- Untuk memperbarui yt-dlp manual: `npm run update:ytdlp`.
- Salin `.env.example` menjadi `.env` sekali saja, isi key secara privat, lalu `chmod 600 .env`. Jangan commit, kirim, atau tempel isi `.env` ke chat.

## Command media

### `.play`, `.tt`, `.tiktok`, `.ig`, dan `.fb`

`.tiktok <URL>` adalah perintah baru yang setara `.tt`: URL dikirim ke yt-dlp dengan pemeriksaan platform TikTok, MP4 dikirim lebih dulu, lalu MP3 hasil ekstrak FFmpeg menyusul sebagai dokumen. Tanpa URL atau dengan tautan bukan TikTok, bot membalas format/penyebab gagal, bukan "Dalam pengembangan". Handler `.play`, `.tt`, `.ig`, `.fb` tetap di jalur lama dan tidak berubah.

Kirim URL publik: `.play <URL>` menerima situs media umum yang didukung yt-dlp; `.tt <URL TikTok>`, `.ig <URL Instagram>`, atau `.fb <URL Facebook>` memeriksa platform yang sesuai. Video diunduh bersama audionya, lalu bot mengekstrak MP3 dari file yang sama. Setiap file hasil dibatasi 300 MB. Bot mencoba mengirim video sebagai pesan video yang bisa diputar langsung di chat. Jika WhatsApp menolak video di atas 64 MB, bot mengirimkannya sebagai dokumen MP4 sebagai fallback agar unduhan tidak hilang. MP3 di atas 16 MB dikirim sebagai dokumen. Lirik bertimestamp dilampirkan sebagai `.lrc` jika LRCLIB menemukan kecocokan judul/artist; kalau tidak, bot menyebutkannya dan tidak mengarang lirik. Semua jalur gratis, tanpa panggilan transkripsi berbayar default.

Downloader memakai yt-dlp terbaru, FFmpeg dan Node.js runtime untuk extractor yang membutuhkannya. `npm ci` memasang paket Node.js dan binary yt-dlp, tetapi tidak memasang paket sistem seperti FFmpeg atau suara `espeak-ng`. Periksa binary dengan `npm run check:media`, uji sintesis suara sungguhan dengan `npm run diagnose:tts`, dan uji TLS sungguhan ke YouTube, TikTok, Instagram, Facebook, serta AI Horde dengan `npm run diagnose:media`; status HTTP 403 tetap berarti TLS tersambung tetapi situs menolak akses. Perintah `npm start` menjalankan Node dengan `--use-system-ca` (sertifikat HTTPS sistem tetap diverifikasi). Hanya URL HTTPS publik dari host yang diizinkan. Konten privat/login/umur/region-gated dan pembatasan 403/429 platform tetap tidak bisa dijamin tanpa sesi akun; bot tidak memakai cookie atau login pribadi. Jika AI Horde menolak gambar karena batas kerja/kudos atau antriannya lebih dari 5 menit, video tetap dilanjutkan dengan ilustrasi 3D lokal kecuali pemilik secara eksplisit menyetel `STORY_VIDEO_ALLOW_LOCAL_ART_FALLBACK=false`. Bot tidak memakai cookie/sesi akun dan tidak menonaktifkan verifikasi TLS. yt-dlp mencoba CA sistem (`--compat-options no-certifi`) dahulu; hanya bila validasi sertifikat gagal, bot mencoba ulang dengan certifi bawaan yt-dlp. Kedua jalur tetap memverifikasi TLS dan tidak menggunakan `--no-check-certificates`. Jika kedua trust store gagal, admin perlu memasang ulang `ca-certificates` (Debian/Ubuntu: `apt-get update && apt-get install --reinstall -y ca-certificates && update-ca-certificates`; Alpine: `apk add --no-cache ca-certificates && update-ca-certificates`). Gunakan media yang memang berhak kamu unduh.

Pemilihan format yt-dlp berjalan berjenjang supaya tidak lagi berhenti pada "Requested format is not available": mata rantai pertama minta MP4 H.264 sampai 1080p (kodek paling aman untuk WhatsApp), lalu MP4 apa pun, lalu `bv*+ba/b` tanpa memaksa container, lalu format ringan ≤480p. `--merge-output-format mp4` hanya dipakai selama container yang terpilih memang MP4; bila yt-dlp hanya punya WebM/MKV, berkas diunduh apa adanya lalu dinormalisasi ke MP4 oleh FFmpeg (salin stream untuk H.264/AAC, transkode `libx264`+AAC untuk VP9/Opus). Tanpa FFmpeg, hanya format progresif MP4 yang dicoba agar hasilnya tetap bisa dikirim. Kalau satu selector ditolak, bot mencoba ulang dengan selector longgar, menyimpan tabel `--list-formats` ke `data/diagnostics/` (maks. 20 berkas, tidak dikirim ke chat), dan menulis jejak lengkap ke log server; pesan di chat tetap bahasa Indonesia tanpa traceback Python atau path server. Bila seluruh mata rantai ditolak, balasannya: format tidak tersedia tanpa login — coba tautan publik lain.

### `.lirik`

`.lirik <URL publik>` mengambil audio (MP3) lewat jalur format yang sama seperti `.play`/`.tt`, membaca tag judul/artis dengan FFprobe, lalu mencari lirik bertimestamp di LRCLIB dan mengirimnya sebagai berkas `.lrc`. `.lirik Judul Lagu - Nama Artis` mencari tanpa mengunduh apa pun. Lirik yang tidak ada di katalog dilaporkan apa adanya; bot tidak mengarang baris maupun timestamp, dan transkripsi AI berbayar tetap nonaktif secara default.

### `.gtmp3`

Balas/kirim audio atau video dengan `.gtmp3 Judul Lagu - Nama Artis`, atau jalankan `.gtmp3 ytmch Judul Lagu - Nama Artis` untuk mencari hasil teratas YouTube Music dan mengambil audionya otomatis. Bisa juga gunakan `.gtmp3 <URL publik dari situs media yang didukung>` bila metadata platform mencantumkan nama trek. Satu bunga cosmos yang sama tampil sepanjang video; gerak/pulse mengikuti audio. Warna bunga berubah satu kali per permintaan, bukan berganti spesies/warna-warni di tengah video. Judul dan artis diambil otomatis dari tag audio atau metadata musik platform; watermark `by ARIA` ada di sisi kanan. Jika judul tidak bisa dikenali, balas audio dengan `.gtmp3 Judul Lagu - Nama Artis`. Bot hanya mengirim video setelah menemukan lirik sinkron; ia menolak hasil kosong/tanpa lirik, bukan mengarangnya. Pengenalan lagu otomatis dari audio mentah memerlukan layanan fingerprinting musik. Opsional: AudD dapat diaktifkan dengan `GTMP3_MUSIC_RECOGNITION=paid` + `AUDD_API_TOKEN`; jangan aktifkan kecuali siap memakai kuota/biayanya. Mode default tidak memanggil layanan itu. Tanpa AudD dan metadata lagu, masukkan judul/artis secara manual; transkripsi DKEY/OpenRouter juga harus diaktifkan terpisah.

Lirik dicari lebih dulu dari LRCLIB dengan kecocokan judul/artist. Transkripsi timestamp lewat API DKEY/OpenRouter **mati secara default** supaya tidak ada biaya tersembunyi. Jika memang ingin mengaktifkan dan siap menanggung tarif provider, set `GTMP3_TRANSCRIBE_PAID=true`. Timestamp/ejaan model perlu dicek, terutama lagu berbahasa daerah; jika tidak ada hasil, video tetap dibuat tanpa lirik palsu.

### `.buatvideo` / `.buatkan`

Default adalah mode hemat/gratis: naskah memakai model OpenRouter `:free`; ilustrasi dicari dari worker AI Horde aktif dengan biaya/antrian rendah, lalu disusun dengan gerak kamera dan transisi; jika AI Horde menolak atau antreannya panjang, video memakai ilustrasi 3D lokal agar tetap terkirim. Audio narasi bahasa Indonesia mencoba Microsoft Edge TTS, lalu Google Translate TTS gratis sebagai fallback, kemudian `espeak-ng` lokal; jika semuanya gagal, bot **menolak mengirim video senyap**. Fallback Google mengirim teks narasi ke layanan Google tanpa API key. Fallback ilustrasi 3D lokal aktif secara default untuk mencegah video gagal total; pemilik bisa menonaktifkannya hanya dengan `STORY_VIDEO_ALLOW_LOCAL_ART_FALLBACK=false`. Ini tetap bukan video AI native, gerak tokoh di dalam ilustrasi terbatas.

Tidak ada cara jujur menjamin layanan internet gratis “tanpa limit dan tanpa error”. Model gratis, TikTok/YouTube, server/FFmpeg, kuota WhatsApp dan ukuran file tetap bisa membatasi. Bot kini memberi fallback/pesan jelas, bukan menjanjikan semua input pasti sukses. DKEY/OpenAI-style paid story model tidak digunakan kecuali `STORY_VIDEO_AI_PROVIDER=dkey`.

Jika ingin animasi AI video penuh dan siap menanggung biayanya, owner dapat mengatur `STORY_VIDEO_NATIVE_VIDEO=paid` dan `OPENROUTER_API_KEY` di `.env`; ini hanya berjalan dari chat pribadi owner. Default `STORY_VIDEO_NATIVE_VIDEO=free` tidak mengirim job video berbayar. Tarif berubah mengikuti model dan provider, cek harga langsung sebelum opt-in.

## Fitur lain dan keamanan

- `.sticker`: balas/kirim foto atau video hingga 25 MB; foto jadi stiker statis dan video jadi stiker animasi (maks. 30 detik). `.brat <teks>` tetap untuk stiker teks.
- `.otp_gmail` adalah alias nyaman untuk OTP owner, kini bisa tanpa mengetik alamat email; bot hanya mengirim OTP ke `OWNER_EMAIL` dan tetap membatasi perintah ini ke nomor owner di chat pribadi. Balas kode dengan `.code:<kode>` atau `.code <kode>`. `GMAIL_USER` harus akun Gmail pengirim dan `GMAIL_APP_PASSWORD` hanya disimpan privat di server.
- `npm run clean:media` hanya menampilkan dry-run file sementara lama di `data/downloads` dan `data/media`; jalankan `npm run clean:media -- --apply` untuk menghapus file yang berumur minimal 1 jam. Ini tidak menyentuh `.env`, `data/auth`, `node_modules`, menu tersimpan, atau file video cerita.

- Nomor owner di kode ditetapkan mutlak `6285194654911`; `.env` tidak dapat menggantinya.
- `.menu` mencoba foto anime baru otomatis dan memakai aset lokal hanya bila penyedia foto gagal. `.menuall` menampilkan command aktif saja.
- `.hd` / `.hdv` mengubah ukuran atau encode ulang secara lokal, bukan AI super-resolution.
- Command grup memerlukan hak admin sesuai konteks; warning moderasi bukan jaminan penghapusan pesan.
- `.env`, OTP email, kredensial, autentikasi Baileys, dan file sesi tidak disertakan di repo.

## Kalau perintah membalas "Dalam pengembangan"

String itu tidak ada di branch ini, dan perintah media di atas punya handler nyata. Jadi balasan "Dalam pengembangan" berarti proses yang berjalan bukan kode branch ini (folder lama, PM2 app lama, atau bot lain). Periksa dari chat: kirim `.versi` (alias `.build`, `.cekmedia`, `.cekinstalasi`) untuk melihat SHA build yang jalan, branch acuan dan selisih commit terhadap GitHub, versi yt-dlp/FFmpeg/FFprobe, ruang disk, serta daftar perintah media aktif. Setelah `git pull`, kalau `Build:` belum sama dengan `git rev-parse HEAD`, proses yang jalan bukan folder ini. Detail per perintah ada di [`docs/STATUS-FITUR.md`](docs/STATUS-FITUR.md).

## Update aman di panel Debian 12

```bash
cd ~/whatsapp-bot-aria
git status --short              # harus kosong; kalau tidak, simpan/stash dulu perubahanmu
git pull --ff-only
git rev-parse HEAD              # samakan dengan SHA hasil push
npm install                     # postinstall memasang/memperbarui yt-dlp + cek SHA-256
npm run check                   # tes, tanpa koneksi WhatsApp
npm run check:media             # pastikan yt-dlp/FFmpeg/FFprobe ada
pm2 restart aria --update-env   # atau: systemctl restart aria
git rev-parse HEAD              # bandingkan dengan baris "Build:" hasil .versi di chat
```

Jangan menghapus `.env`, jangan menghapus `data/auth` (sesi WhatsApp), dan jangan menjalankan `git reset --hard` atau `git clean -fd`. Kalau proses belum tertaut dan sesi hilang, ambil ulang pairing code: `PAIRING_NUMBER=62xxxxxxxx node src/index.js`.

## Verifikasi

`npm run check` menjalankan pemeriksaan sintaks dan tes otomatis. Tes integrasi downloader/API memakai mock; uji live WhatsApp, OpenRouter video generation, DKEY, unduhan YouTube/TikTok, saldo, dan izin grup hanya dapat dilakukan dari server dan akun yang benar. Deploy/restart dilakukan oleh operator setelah meninjau commit; perubahan kode saja tidak memperbarui proses bot yang sedang berjalan.
