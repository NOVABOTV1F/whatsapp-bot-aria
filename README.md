# Aria WhatsApp Bot

Bot WhatsApp berbasis Node.js 22+, Baileys, dan ES modules. Prefix `.`, `!`. Perintah yang ditampilkan `.menuall` berasal dari handler yang terdaftar, bukan daftar 200+ placeholder. Tes otomatis menguji kode lokal; itu tidak membuktikan WhatsApp, server, atau API publik sedang bisa diakses.

## Instalasi server

1. Pasang Node.js 22+, FFmpeg **beserta ffprobe**, sertifikat TLS sistem (`ca-certificates`), dan Git. Node.js 22 juga dipakai yt-dlp untuk tantangan JavaScript YouTube.
2. Jalankan `npm install`. Skrip `postinstall` mengambil binary yt-dlp terbaru yang cocok dengan sistem dari rilis resmi GitHub dan memeriksa SHA-256 sebelum memasang ke `vendor/bin/`. Bila unduhan otomatis tidak tersedia, instal yt-dlp di server atau set `YT_DLP_PATH` secara privat.
3. Jalankan `npm run check`. Salin `.env.example` ke `.env`, isi hanya kunci yang benar-benar digunakan, lindungi dengan `chmod 600 .env`, lalu jalankan bot lewat proses/panel yang sudah dipakai. Jangan kirim `.env`, API key, app password, atau `data/auth` ke chat/repo. Aria tidak mengubah atau me-restart proses server.
4. Fitur pemrosesan video/audio membutuhkan `ffmpeg` dan `ffprobe`. Jika tidak ada di `PATH`, atur `FFMPEG_PATH` dan `FFPROBE_PATH` di konfigurasi privat server.

### Android/Termux

Skrip rilis Linux biasa tidak cocok dengan Android/bionic. Jalankan `bash scripts/install-termux-media.sh` untuk memasang Python, FFmpeg, dan yt-dlp melalui Termux. Lalu cek `command -v yt-dlp`, `ffmpeg -version`, `ffprobe -version`.

## Unduhan `.play` dan `.tt`

`.play <URL YouTube>` dan `.tt <URL TikTok>` menerima tautan HTTPS publik YouTube/TikTok. Bot mengunduh satu video sampai 80 MB, mengirim MP4 beserta audio MP3 dari sumber yang sama, lalu mengirim `.lrc` hanya bila katalog lirik menemukan kecocokan bertimestamp. yt-dlp memakai retry, FFmpeg, dukungan runtime JavaScript Node + `yt-dlp-ejs` untuk ekstraksi YouTube modern, dan tidak memakai cookie/sesi pribadi. `.play`/`.tt` bukan pencarian kata kunci; pakai `.ytmsearch`/`.ttsch` untuk mencari tautan terlebih dahulu.

Tidak ada pengunduh anonim yang dapat menjamin setiap URL selalu tersedia. Video privat, login/umur/region-gated, URL tidak valid, HTTP 403/429 TikTok, sertifikat TLS server yang bermasalah, atau perubahan platform tetap dapat membuat unduhan gagal. Bot menampilkan sebab yang lebih spesifik dan tidak mematikan verifikasi TLS atau meminta cookie akun. Kalau `yt-dlp` tak ada, `npm install` memasangnya otomatis pada Linux glibc/musl x64/arm64, macOS, dan Windows x64/arm64; platform lain perlu instalasi sistem.

## Musik video `.gtmp3`

Balas audio/video dengan `.gtmp3`, gunakan `.gtmp3 <URL YouTube/TikTok>`, atau `.gtmp3 <judul> - <artis>`. Hasil berupa video 16:9 dengan spesies bunga yang berganti dan bergerak/pulse terhadap amplitudo musik, judul/artis, dan watermark `by ARIA`. LRCLIB dipakai hanya saat judul/artis cocok. Bila tersedia `DKEY_API_KEY` atau `OPENROUTER_API_KEY`, bot dapat mencoba transkripsi bertimestamp; hasil transkripsi diberi label supaya ejaannya diperiksa. Kalau sumber lirik atau API transkripsi tidak tersedia, video musik tetap dapat dibuat tanpa lirik, tidak membuat lirik palsu. Input 80 MB, durasi dibatasi oleh proses renderer.

## Video cerita `.buatkan` / `.buatvideo`

Kedua perintah membuat video vertikal 6 adegan. Naskah dicoba melalui DKEY, lalu OpenRouter sesuai konfigurasi/model yang diizinkan; jika keduanya gagal, cerita lokal yang relevan dipakai. Ilustrasi dicoba melalui AI Horde, dengan fallback renderer kartun 3D lokal agar file tetap terbuat. Ini bukan text-to-video generatif penuh: hasil fallback berupa scene kartun prosedural dengan gerak kamera dan subtitle. FFmpeg wajib. API, jaringan, memori dan waktu render server dapat memengaruhi hasil serta durasi.

## Menu dan daftar fitur

`.menu` mencoba gambar anime otomatis; SVG lokal hanya dipakai bila layanan gambar gagal. Menu juga menampilkan daftar kategori interaktif dan fallback teks. `.menuall` menampilkan perintah terdaftar yang benar-benar ditangani bot; beberapa fitur memerlukan API key atau hak admin WhatsApp. Kunci AI/transkripsi perlu diisi hanya jika fitur terkait dipakai. Tak ada janji bahwa setiap situs/API publik selalu online.

## Owner dan keamanan

Nomor owner yang diotorisasi: `6285194654911`. Verifikasi OTP email membutuhkan `GMAIL_USER`, `GMAIL_APP_PASSWORD` (Google App Password), `OWNER_EMAIL` dan SMTP yang valid; password hanya pada `.env` privat. Jangan bagikan token, log sensitif, sesi WhatsApp, atau file auth. Aksi admin grup juga membutuhkan bot dan pengirim berstatus admin.

## Pemeriksaan

`npm run check` menjalankan pemeriksaan sintaks dan tes otomatis lokal. Tes downloader memakai binary tiruan agar tidak mengunduh dari YouTube/TikTok; tes video menghasilkan MP4 dari input fixture. Tes itu tidak membuktikan live download, akun/API, server `.env`, atau pengiriman WhatsApp. Verifikasi live harus dijalankan di host bot dengan URL publik dan hanya setelah pemilik menyetujui perubahan/restart.
