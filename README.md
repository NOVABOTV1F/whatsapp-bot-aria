# Bot WhatsApp Aria

Bot Node.js 22+ dengan kategori menu interaktif, beberapa permainan lokal, dan chat AI DKEY. Koneksi WhatsApp hanya menggunakan **pairing code**, tidak menggunakan QR.

## Instalasi server
1. Pastikan tersedia Node.js 22+ dan npm.
2. Clone repo: `git clone https://github.com/NOVABOTV1F/whatsapp-bot-aria.git && cd whatsapp-bot-aria`.
3. Salin konfigurasi: `cp .env.example .env`.
4. Jika ingin AI, masukkan DKEY API key-mu secara privat di `.env` pada server. Jangan commit `.env` atau membagikan key.
5. Jalankan `npm install`, `npm run check`, lalu `npm start`.
6. Saat ditanya, masukkan nomor WhatsApp dengan kode negara dan digit saja (misalnya `62812...`). Terminal akan memberi pairing code 8 digit. Di WhatsApp buka **Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon** lalu masukkan kode. Proyek tidak menampilkan QR.
7. Sesi tersimpan di `data/auth/`; folder ini diabaikan Git. Jangan unggah atau bagikan. Setelah tertaut, jalankan `npm start` untuk reconnect.

## Sound GitHub milikmu pada `.menu`
Upload sendiri file sound ke GitHub. Buka berkas, tekan **Raw**, dan salin direct link format `https://raw.githubusercontent.com/USER/REPO/BRANCH/path/sound.mp3`. Isi variabel `MENU_AUDIO_URL` pada `.env` server dengan link itu. Jangan gunakan link halaman file GitHub; server harus dapat mengakses Raw URL tanpa login. Bot mengirim file audio terpisah sesudah daftar menu; penerima harus menekan play, karena WhatsApp tidak auto-play. Kalau menggunakan file lokal, set `MENU_AUDIO=assets/sound.mp3` dan kosongkan `MENU_AUDIO_URL`.

Menu menampilkan ilustrasi demo `assets/anime-menu.svg`. Ganti dengan gambar yang hak pakainya kamu miliki, atau konfigurasi `MENU_IMAGE_URL` dengan URL HTTPS langsung.

## Model AI DKEY
DKEY mendokumentasikan API kompatibel OpenAI di `https://dkey.my.id/v1`, endpoint `POST /chat/completions`: https://dkey.my.id/docs. Screenshot kamu memperlihatkan model `dkey/gpt-6-luna` dan `dkey/deepseek-v4.1-flash`; aktivitasnya juga menampilkan `dkey/claude-haiku-5-5`—pastikan nama Claude ini masih tersedia pada katalog akun DKEY. Sesuaikan `AI_MODEL_GPT`, `AI_MODEL_DEEPSEEK`, `AI_MODEL_CLAUDE` di `.env`. Buat key dari akun DKEY-mu sendiri, tidak disertakan dalam repo.

Gunakan `.gpt <pertanyaan>`, `.deepseek <pertanyaan>`, `.claude <pertanyaan>`. Pilih model AI default khusus chat dengan `.ai gpt`, `.ai deepseek`, atau `.ai claude`; selanjutnya `.ai <pertanyaan>`. `.settings` memberi ringkasan konfigurasi non-rahasia. Request sukses dapat menggunakan saldo token DKEY; cek saldo dan tarif di dashboard.

## Cakupan
Menu berisi 9 kategori dan 204 nama command yang tampak dalam contoh yang ditempel; sumbernya terpotong setelah GROUP_ADMIN. Sejumlah utility/game lokal serta command AI di atas diimplementasikan. Banyak nama command lain masih daftar menu, belum fitur penuh; integrasi layanan eksternal, pembayaran, downloader, admin grup, media atau database butuh kode/adapter serta API atau izin terkait. Baileys tidak resmi; uji kompatibilitas menu pada klien WhatsApp yang digunakan.

Rujukan: https://baileys.wiki/installation · https://baileys.wiki/authentication/pairing-code · https://baileys.wiki/messaging/interactive-messages