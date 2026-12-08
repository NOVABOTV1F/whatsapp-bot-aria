# WhatsApp Bot Aria

Node.js 22+ + Baileys, pairing code saja. Repo tetap private; pemilik akan mengubah visibility nanti. Daftar command tidak menyatakan semua integrasi luar sudah selesai.

## Instalasi
1. `git clone https://github.com/NOVABOTV1F/whatsapp-bot-aria.git && cd whatsapp-bot-aria`
2. `cp .env.example .env`; isi `OWNER_NUMBER` (digit dan kode negara) dan key DKEY resmi secara privat bila digunakan. Jangan commit `.env` atau `data/auth/`.
3. `npm install && npm run check && npm start`.
4. Masukkan nomor WhatsApp dengan kode negara; masukkan pairing code yang keluar di terminal pada WhatsApp → Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon.

## Perintah owner
`.menu_owner`/`.menuowner` menampilkan menu untuk nomor yang cocok dengan `OWNER_NUMBER`. Pengaturan rahasia dilakukan di `.env`; aksi destruktif belum diaktifkan.

## Media langsung
Ketik `.link` untuk memilih Foto, Video, MP3/Audio atau File, lalu kirim direct URL HTTPS dalam lima menit; atau pakai `.link foto <URL>` langsung. Default hanya host `raw.githubusercontent.com`; tambah domain terpercaya dengan `LINK_ALLOWED_HOSTS=raw.githubusercontent.com,cdn.example.net` di `.env`. Server menolak HTTP, URL di luar allowlist, alamat IP privat, redirect, halaman/login dan tipe tak didukung. Maksimum 25 MB; video MP4 saja. Berkas dihapus setelah pengiriman. Bukan universal downloader YouTube/Instagram/TikTok. Unduh/kirim hanya media yang haknya kamu miliki/izin. `.play`/`.paly` bukan streaming pemutar judul lagu; untuk mengirim audio gunakan `.link mp3 <URL>`.

## Audio menu
Upload sound sendiri ke GitHub. Klik Raw dan isi `MENU_AUDIO_URL` dalam `.env` dengan URL seperti `https://raw.githubusercontent.com/USER/REPO/BRANCH/path/sound.mp3`. Link harus dapat diakses server tanpa login. Audio terkirim sebagai pesan terpisah; WhatsApp tidak auto-play.

## DKEY
`https://dkey.my.id/v1/chat/completions`. Isi `DKEY_API_KEY` hanya dengan key DKEY milikmu di `.env`. Model terkonfigurasi `dkey/gpt-6-luna`, `dkey/deepseek-v4.1-flash`, `dkey/claude-haiku-5-5`; pastikan ketiganya aktif pada katalog akun. Jangan taruh secret di chat atau GitHub.

## Batas & keamanan
Sebagian game/utilitas/info grup dan alur media di atas memiliki handler, tetapi banyak command dari daftar asal masih placeholder. Periksa hasil `npm run check`; ini belum menguji pairing WhatsApp, koneksi DKEY atau perilaku grup produksi. Baileys tidak resmi; ikuti aturan WhatsApp.