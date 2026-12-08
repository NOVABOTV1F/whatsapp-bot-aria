# WhatsApp Bot Aria

Bot Node.js 22+ berbasis Baileys. Login memakai **pairing code saja**, tidak memerlukan QR. Repository saat ini masih dalam pengembangan; daftar command tidak berarti semua fitur eksternal sudah tersedia.

## Setup
1. Clone repo privat (ubah ke public sendiri bila sudah siap), lalu `cd whatsapp-bot-aria`.
2. Jalankan `cp .env.example .env`; isi `OWNER_NUMBER` dan DKEY key resmi di `.env` server. Jangan commit `.env`, key atau `data/auth/`.
3. Jalankan `npm install`, `npm run check`, lalu `npm start`.
4. Masukkan nomor WhatsApp dengan kode negara ketika diminta; masukkan pairing code pada WhatsApp → Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon.

## Menu owner
Set `OWNER_NUMBER` ke nomor pemilik sebagai digit dengan kode negara (pisahkan koma bila ada beberapa nomor). `.menu_owner` / `.menuowner` hanya merespons nomor yang terdaftar. Aksi berisiko/destruktif dinonaktifkan secara default; operasi grup harus memverifikasi hak admin dan diuji dulu.

## Media dari tautan langsung
`.link foto https://...`, `.link video https://...`, `.link mp3 https://...`, atau `.link file https://...` menerima URL HTTPS langsung ke file publik dengan MIME didukung, bukan halaman web atau login; batas 25 MB, video hanya MP4. Ini bukan universal downloader YouTube/Instagram/TikTok. Hormati hak cipta, izin situs, privasi, dan syarat layanan. Berkas dihapus dari server setelah pengiriman. URL raw GitHub publik dapat digunakan; URL halaman file tidak bisa.

`.play` dan `.paly` tidak mencari atau memainkan lagu dari nama/judul; gunakan file audio yang boleh diunduh melalui `.link mp3`. Bot mengirimnya sebagai pesan media, tidak melakukan playback sinkron ke sesi WhatsApp.

## Sound menu milikmu
Isi `MENU_AUDIO_URL` dalam `.env` dengan Raw URL sound yang kamu unggah sendiri ke GitHub, misalnya `https://raw.githubusercontent.com/USER/REPO/BRANCH/path/sound.mp3`. URL harus bisa diakses server tanpa login. Sound dikirim sebagai pesan terpisah sesudah menu dan tidak auto-play.

## DKEY AI
API compatible OpenAI: `https://dkey.my.id/v1/chat/completions`. Isi `DKEY_API_KEY` dengan key resmi akunmu di `.env` server. Model yang pernah tampak pada screenshot: `dkey/gpt-6-luna`, `dkey/deepseek-v4.1-flash`, dan `dkey/claude-haiku-5-5` (pastikan Claude tersedia di katalog akun). Jangan menaruh token di chat, source code, atau GitHub; jangan menggunakan token pihak ketiga.

## Cakupan saat ini
Sebagian game/utilitas dasar dan beberapa info grup punya handler. Sembilan kategori dan nama command yang terlihat di cuplikan asal dipertahankan, tetapi banyak integrasi eksternal masih belum diimplementasikan. Tes sintaks/unit tidak membuktikan koneksi WhatsApp atau DKEY, dan bukan uji produksi grup. Baileys tidak resmi; patuhi aturan WhatsApp.