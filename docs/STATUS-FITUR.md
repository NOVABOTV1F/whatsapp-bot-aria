# Status fitur per perintah (branch `aria-feature-continuation`)

Legenda:
- **teruji** — handler ada di kode dan ada tes otomatis yang menjalankannya lewat `npm run check`.
- **terpasang, belum diuji live** — alurnya nyata (bukan placeholder), tetapi hasil akhir bergantung layanan eksternal (YouTube, TikTok, Instagram, AI Horde) sehingga belum dibuktikan dari server kamu.
- **tidak tersedia** — tidak ada handler; bot menjawab jujur bahwa perintah belum didukung.

Bot di branch ini **tidak pernah** menulis "Dalam pengembangan". Kalau balasan itu muncul di grup, proses yang berjalan bukan kode branch ini (folder/PM2 app lama atau bot lain). Cara cek dari chat: kirim `.versi`.

## Download dan media

| Perintah | Status | Catatan |
| --- | --- | --- |
| `.play <URL>` | teruji (stub + yt-dlp 2026.12.12/FFmpeg lokal) / belum diuji live di servermu | selector format berjenjang, maks 300 MB; hasil non-MP4 dinormalisasi ke MP4 oleh FFmpeg; video >64 MB yang ditolak WhatsApp dikirim sebagai dokumen MP4; MP3 dan `.lrc` menyusul |
| `.tt <URL TikTok>` | teruji (alur) / belum diuji live | jalur lama, validasi domain TikTok |
| `.tiktok <URL TikTok>` | teruji (stub, handler baru) | tambahan branch ini: MP4 lalu MP3 sebagai dokumen, kegagalan dilaporkan per langkah; tanpa lirik dan tanpa caption panjang |
| `.ig <URL Instagram>` | teruji (alur) / belum diuji live | konten login/age-gated tetap bisa ditolak platform; bot tidak memakai cookie |
| `.fb <URL Facebook>` | teruji (alur) / belum diuji live | sama seperti `.ig` |
| `.lirik <URL>` / `.lirik Judul - Artis` | teruji (stub) / belum diuji live (LRCLIB) | tambahan branch ini: memakai jalur format `.play` untuk URL, mengirim berkas `.lrc`; tanpa hasil = dikatakan tanpa hasil, lirik tidak dikarang |
| `.gtmp3 <URL/judul/balas audio>` | terpasang, belum diuji live | butuh lirik sinkron (LRCLIB); tanpa lirik, bot menolak membuat video, tidak mengarang |
| `.ytmch <judul>` | terpasang, belum diuji live | cari audio teratas YouTube lalu lanjut ke alur `.gtmp3` |
| `.ytscan` / `.ytmusicsearch` / `.ytmsearch` | teruji (alur) | alias pencarian YouTube; `.ytmusic` dan `.ytm` tidak ada |
| `.ttsearch` / `.ttsch` | terpasang, belum diuji live | `.tiktoksearch` tidak ada, gunakan dua alias ini |
| `.hd` (balas foto) | terpasang, belum diuji live | upscale Sharp + upaya Real-ESRGAN publik, fallback hasil Sharp |
| `.hdv` (balas video) | terpasang, belum diuji live | FFmpeg scale + unsharp, tanpa AI berbayar |
| `.sa` (balas video) | terpasang, belum diuji live | stiker suara + audio PTT, 1-30 detik, maks 25 MB |
| `.tad` (balas audio/video) | terpasang, belum diuji live | mengirim audionya saja |
| `.brat <teks>` / `.bratpjg <teks>` | teruji (render) | stiker PNG / video pendek gaya Brat |
| `.sticker` (balas foto/video) | terpasang, belum diuji live | WebP, video jadi stiker animasi |
| `.mp3 <URL>` | tidak tersedia | masih placeholder lama dan sengaja tidak dibuka di dispatcher; pakai `.play <URL>` (MP4 + MP3 otomatis) |

## Info dan diagnostik

| Perintah | Status | Isi |
| --- | --- | --- |
| `.versi` (`.build`, `.cekmedia`, `.cekinstalasi`) | teruji | SHA build yang jalan, branch acuan + selisih commit vs GitHub, versi yt-dlp/FFmpeg/FFprobe, disk & RAM bebas, daftar perintah media aktif, lama proses. Tidak menampilkan nilai env/rahasia |
| `.menu` / `.menuall` | teruji | menu kategori, hanya perintah yang benar-benar terdaftar |
| `.ping` | teruji | Node, uptime, RAM bebas |
| `.owner` | teruji | panel owner (DKEY ter-mask), hanya owner + OTP di chat pribadi |
| `.help` | teruji | ringkasan penggunaan |

## Bila `.play` membalas "Requested format is not available"

- Penyebab: yt-dlp menyebut error ini kalau selector tidak cocok dengan satu pun format yang tersisa setelah format DRM/tanpa audio dibuang (lihat `yt_dlp/YoutubeDL.py`, pesan "Requested format is not available. Use --list-formats"). Selector lama `bv*+ba/b` + `--merge-output-format mp4` tidak punya jalan lain, jadi unduhan mati.
- Yang dilakukan sekarang: empat selector dicoba berurutan (MP4 H.264 ≤1080p → MP4 apa pun → `bv*+ba/b` bebas container → ≤480p untuk kasus format tinggi dibatasi/DRM), hasil non-MP4 dinormalisasi FFmpeg ke MP4, dan tabel format disimpan ke `data/diagnostics/formats-*.log` (maks. 20 berkas, tidak pernah dikirim ke chat).
- Chat hanya menerima ringkasan berbahasa Indonesia; jejak Python/path server masuk log PM2/journal.
- Kalau muncul "Situs tidak menyediakan format yang bisa diunduh": tautan itu memang tidak memberi format anonim (DRM, dibatasi wilayah, atau sudah dihapus). Dari IP datacenter, YouTube juga bisa menjawab "Sign in to confirm you're not a bot"; ini bukan bug kode dan bot tidak memakai cookie.
- Cara memastikan: `ls -l data/diagnostics` lalu baca berkas terbaru, bandingkan dengan `.versi`.

## Bila masih muncul "Dalam pengembangan" setelah update

1. Kirim `.versi`. Baris `Build:` harus sama dengan `git rev-parse HEAD` di server.
2. Bila beda: proses aktif bukan folder ini. Cek `pm2 list`, `pm2 describe <nama> | grep -E "script|cwd"`, atau `systemctl status <nama>`.
3. `yt-dlp: TIDAK DITEMUKAN` → jalankan `npm install` di folder bot (postinstall memasang yt-dlp + verifikasi SHA-256), atau set `YT_DLP_PATH`.
4. `FFmpeg: TIDAK DITEMUKAN` → `sudo apt-get install -y ffmpeg`.
5. `Branch acuan: ... → server N commit di belakang` → `git pull --ff-only`, `npm install`, restart.
6. Galat `Video not playable` biasanya batas ukuran/codec WhatsApp; bot sudah mengirim fallback dokumen untuk >64 MB.

## Yang masih bergantung pada akun dan platform

- Konten privat, age/region-gated, atau pembatasan 403/429 tidak bisa dipastikan lolos tanpa sesi akun; bot tidak memakai cookie/login.
- Instagram dan Facebook sering menolak unduhan anonim; jawaban galat menyebutkan penyebab aslinya.
- Lirik hanya dari LRCLIB (gratis). Transkripsi AI berbayar tetap nonaktif kecuali disetel eksplisit.
- Ketersediaan hasil `.ttsearch`/`.ytmusicsearch` bergantung sumber publik saat itu; bot tidak mengarang hasil.
