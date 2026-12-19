# Aria WhatsApp Bot

Node.js ES Modules bot using Baileys. Requires Node.js 22+ and FFmpeg for video-related functions. Prefixes are `.` and `!`.

## Setup on Ubuntu / Debian VPS

1. Install Node.js 22+, npm, FFmpeg, and git using your host's supported package source.
2. In the repository directory run `npm install` and `npm run check`.
3. Copy `.env.example` to `.env`; fill only the configuration needed on your server. Restrict file permissions (`chmod 600 .env`). Never paste `.env`, app passwords, API keys, or session files into chat or commit them.
4. Configure the WhatsApp pairing method privately on the host. Keep `data/auth` backed up and private.
5. Start with `npm start` only after `npm run check` passes. Use the hosting panel's controlled restart; do not run duplicate bot sessions.

## Video cerita langsung lewat WhatsApp

Gunakan `.buatkan <ide cerita>` atau `.buatvideo <ide cerita>` di chat bot. ARIA meminta naskah 6 adegan berbahasa Indonesia ke OpenRouter, lalu membuat ilustrasi animasi 2D unik untuk tiap adegan memakai AI Horde gratis (tanpa API key) dan menggabungkannya lewat FFmpeg menjadi MP4 vertikal sekitar 2 menit. Gaya komik kartun 2D, pose tiap adegan berubah, narasi tampil sebagai subtitle, gerak kamera Ken Burns 24 fps dan transisi crossfade. Jika model gratis tidak mengembalikan naskah, bot lanjut dengan cerita lokal agar render tetap berjalan, sambil tetap memakai ilustrasi AI. Renderer memilih encoder yang tersedia, mencoba ulang gerak kamera yang kompatibel bila filter FFmpeg terbatas, dan menggabungkan adegan secara aman jika crossfade tidak didukung; pesan kegagalan menampilkan detail FFmpeg yang sudah disanitasi. `.txt2vid` juga menjadi alias.

Untuk biaya aman, fitur ini memakai **hanya** model OpenRouter yang ID-nya berakhiran `:free` dan harga prompt/kompletion di katalog sama dengan nol. Tidak ada fallback ke model berbayar. Secret `OPENROUTER_API_KEY` harus diisi privat di server `.env`; token/key jangan pernah dikirim ke chat. Kuota model gratis dan ketersediaan jaringan tetap bisa membatasi pembuatan. Jika balasan naskah terpotong, potongan disimpan privat di `data/story-videos/` dan perintah yang sama dapat melanjutkan.

FFmpeg wajib. AI Horde gratis membuat 6 gambar adegan, paling banyak 2 permintaan bersamaan; ketersediaan pekerja/jaringan bisa membuatnya menunggu atau gagal. Jika ilustrasi gagal, bot menolak mengirim versi stick-figure sederhana. Gaya visual opsional dapat diatur lewat `STORY_VIDEO_ART_STYLE`. Jika `espeak-ng` atau `espeak` tersedia dengan suara Indonesia, hasil menyertakan narasi; jika tidak, caption tetap tampil tanpa narasi. Musik latar opsional melalui `STORY_VIDEO_MUSIC=/path/ke/musik.mp3`. Hasil adalah rangkaian ilustrasi AI 2D dengan gerak kamera dan transisi, bukan text-to-video penuh atau animasi 3D. Batas video 40 MB; satu render global pada satu waktu dan jeda 10 menit per chat setelah berhasil.

## Musik video, unduhan, dan pencarian

Balas audio/video dengan `.gtmp3`, gunakan `.gtmp3 <URL YouTube/TikTok>`, atau isi judul/artis dengan `.gtmp3 <judul> - <artis>`. Video dibuat landscape 16:9: bunga ilustrasi berganti, kelopak berdenyut mengikuti level musik, dan lirik bertimestamp dicari otomatis dari LRCLIB bila judul/artis cocok; audio asli tetap tertanam sinkron. Jika lirik tak ditemukan, video bunga tetap dibuat dan bot menjelaskannya, bukan mengarang lirik. Tanpa layanan video/AI berbayar. Batas input 80 MB dan 180 detik. Ini video musik bunga, terpisah dari animasi cerita `.buatvideo`.

`.play <URL YouTube>` dan `.tt <URL TikTok>` mengirim video dengan soundtrack tertanam **dan** file audio MP3 terpisah yang diekstrak dari video yang sama, supaya kedua file tetap sinkron tanpa menghilangkan audio terpisah. Lirik bertimestamp dikirim sebagai `.lrc` hanya jika cocok tersedia. `.ytscan <kata>` menargetkan 15 hasil; `.ytmsearch <kata>` menargetkan sampai 20. Keduanya menyertakan thumbnail dan tautan. `.ytmch <kata>` menggabungkan hasil pencarian, thumbnail, dan semua tautan ke dalam satu pesan WhatsApp. `.ttsearch <kata>` dan alias `.ttsch <kata>` menargetkan sampai 20 hasil TikTok dengan thumbnail/link; jumlah aktual bergantung pada hasil yang dibuka untuk umum. TikTok dapat menolak atau membatasi akses (HTTP 403/429), jadi bot tidak memakai cookie atau sesi akun untuk mengakalinya.

Pencarian mengirim setiap hasil sebagai pesan dengan thumbnail terpisah. Jika sumber tidak mengembalikan thumbnail publik, hasil tersebut dikirim sebagai teks dengan tautan.

## Gmail OTP OWNER

Privately set `GMAIL_USER=raran6610@gmail.com`, `GMAIL_APP_PASSWORD` (Google App Password; the owner creates this in Google Account after enabling 2-Step Verification), `OWNER_EMAIL`, `OWNER_NUMBER`, `OWNER_NAME=ARIA_OWNER`, `OTP_LENGTH=10`, `OTP_MAX_ATTEMPTS=2`, and `OTP_EXPIRY_MINUTES=5`. Keep the App Password only in server `.env`; never send it to WhatsApp or include it in logs/menu. In a private chat from the registered owner number, request `.otp_owner <OWNER_EMAIL>`, then enter `.code:<code>` received by email. OTP session expires after 10 minutes after successful verification. This workflow has automated tests with mocked SMTP; real Gmail SMTP still requires configuration and live verification.

## Scope and truthful status

`.menuall` is built from the command handler registry and lists available implemented commands only. The repository does not yet implement the full requested target of 60 user and 45 owner commands, and does not yet provide the requested allowlisted `.env` manager. Do not describe this branch as complete or production-ready for that target. Existing external services depend on provider/network availability. Unit tests do not prove WhatsApp/provider live connectivity.

Automated tests verify local behavior only, not live WhatsApp, OpenRouter, TikTok/YouTube search or downloader connectivity.
