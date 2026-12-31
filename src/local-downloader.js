import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const MAX_MEDIA_BYTES = 300_000_000;
const PROCESS_TIMEOUT_MS = 15 * 60 * 1000;
const FORMAT_DIAGNOSTIC_BYTES = 64_000;
const FORMAT_DIAGNOSTIC_KEEP = 20;
const root = path.resolve('data/downloads');
const diagnosticsRoot = path.resolve('data/diagnostics');
const bundledYtDlp = fileURLToPath(new URL('../vendor/bin/yt-dlp', import.meta.url));
const hostRoots = [
  'youtube.com', 'youtu.be', 'tiktok.com', 'instagram.com', 'instagr.am',
  'facebook.com', 'fb.watch', 'x.com', 'twitter.com', 'reddit.com', 'redd.it',
  'vimeo.com', 'soundcloud.com', 'dailymotion.com', 'twitch.tv', 'streamable.com',
  'pinterest.com',
];
function matchesRoot(host, root) { return host === root || host.endsWith(`.${root}`); }
function matchesPlatform(host, platform) {
  if (!platform || platform === 'play') return true;
  const roots = platform === 'tt' ? ['tiktok.com'] : platform === 'ig' ? ['instagram.com', 'instagr.am'] : platform === 'fb' ? ['facebook.com', 'fb.watch'] : [];
  return roots.some(root => matchesRoot(host, root));
}
export function validSource(raw, platform) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw new Error('Kirim URL HTTPS publik dari YouTube, TikTok, Instagram, Facebook, X, Reddit, Vimeo, SoundCloud, Dailymotion, Twitch, Streamable, atau Pinterest.'); }
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (u.protocol !== 'https:' || u.username || u.password || !host) throw new Error('Hanya URL HTTPS publik tanpa kredensial yang bisa diunduh.');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')) throw new Error('Alamat IP/lokal tidak dapat dipakai sebagai sumber media.');
  if (!hostRoots.some(root => matchesRoot(host, root))) throw new Error('Situs ini belum masuk daftar sumber aman yt-dlp. Gunakan URL publik dari situs media yang didukung.');
  if (!matchesPlatform(host, platform)) {
    const label = platform === 'tt' ? 'TikTok' : platform === 'ig' ? 'Instagram' : platform === 'fb' ? 'Facebook' : 'situs yang sesuai';
    throw new Error(`Perintah ini menerima tautan ${label}. Untuk sumber lain gunakan .play <URL>.`);
  }
  return u.href;
}
async function ytDlpBinary() {
  if (process.env.YT_DLP_PATH) return process.env.YT_DLP_PATH;
  try { await fs.access(bundledYtDlp, fs.constants.X_OK); return bundledYtDlp; }
  catch { return process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'; }
}
function runExecFile(file, args, options) {
  return new Promise((resolve, reject) => execFile(file, args, options, (error, stdout, stderr) => {
    if (error) { error.stderr = stderr || error.stderr; reject(error); }
    else resolve({ stdout, stderr });
  }));
}
const CERTIFICATE_ERROR = /CERTIFICATE_VERIFY_FAILED|certificate verify failed|unable to get local issuer certificate|self.signed certificate in certificate chain/i;
async function runYtDlp(file, args, options) {
  try { return await runExecFile(file, args, options); }
  catch (systemCaError) {
    const compatIndex = args.findIndex((arg, index) => arg === '--compat-options' && String(args[index + 1] || '').split(',').includes('no-certifi'));
    if (compatIndex < 0 || !CERTIFICATE_ERROR.test(String(systemCaError.stderr || '') || String(systemCaError.message || '').replace(/^Command failed:[^\r\n]*\r?\n?/, ''))) throw systemCaError;
    const retryArgs = args.filter((_, index) => index !== compatIndex && index !== compatIndex + 1);
    // Retry with yt-dlp's bundled certifi roots. TLS verification stays enabled; do not
    // carry a broken custom CA override into this independent trust-store attempt.
    const retryEnv = { ...process.env };
    for (const key of ['SSL_CERT_FILE', 'REQUESTS_CA_BUNDLE', 'CURL_CA_BUNDLE']) delete retryEnv[key];
    try {
      const result = await runExecFile(file, retryArgs, { ...options, env: retryEnv });
      console.warn('yt-dlp: CA sistem gagal; unduhan berhasil setelah retry dengan certifi bawaan (TLS tetap diverifikasi).');
      return result;
    } catch (certifiError) {
      certifiError.stderr = `${String(systemCaError.stderr || systemCaError.message || '')}\n[retry certifi, verifikasi TLS aktif]\n${String(certifiError.stderr || certifiError.message || '')}`;
      throw certifiError;
    }
  }
}
function ensureInside(dir, file) {
  const resolved = path.resolve(file);
  if (!resolved.startsWith(`${path.resolve(dir)}${path.sep}`)) throw new Error('Lokasi hasil unduhan tidak valid.');
  return resolved;
}
function ffmpegBinary() { return process.env.FFMPEG_PATH || 'ffmpeg'; }
function ffprobeBinary() { return process.env.FFPROBE_PATH || 'ffprobe'; }
// Kapabilitas FFmpeg diperiksa sekali per path supaya rasio dan teks lirik tidak dianggap bisa digabung
// padahal server tidak punya FFmpeg; hasil percobaan format bergantung pada ini.
let ffmpegProbe = { key: null, ok: null };
export function ffmpegAvailable() {
  const key = ffmpegBinary();
  if (ffmpegProbe.key === key && ffmpegProbe.ok !== null) return ffmpegProbe.ok;
  let ok = false;
  try { const result = spawnSync(key, ['-hide_banner', '-version'], { timeout: 8000, windowsHide: true }); ok = !result.error && result.status === 0; } catch { ok = false; }
  ffmpegProbe = { key, ok };
  return ok;
}
export function resetFfmpegProbeForTest() { ffmpegProbe = { key: null, ok: null }; }
function cleanMetadata(value, maxLength = 180) {
  const text = String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
  return text || undefined;
}
function normalizeMetadata(info, file) {
  const music = info.music_info || info.music || info.sound || {};
  const track = cleanMetadata(music.title || music.name || info.track || info.song || info.music_title);
  const artist = cleanMetadata(music.authorName || music.artist || music.author || info.artist || info.performer);
  return {
    title: track || cleanMetadata(info.title) || path.basename(file, path.extname(file)),
    artist,
    track,
    creator: cleanMetadata(info.uploader || info.creator || info.channel),
    album: cleanMetadata(music.album || info.album),
  };
}
const FORMAT_ERROR = /Requested format is not available|does not match any available format|No formats? (?:are )?available|Requested Formats?.*not (?:be )?found/i;
// Tanpa satu pun format dari situs, mengulang selector tidak ada gunanya: penyebabnya pembatasan
// login/wilayah atau video dihapus, bukan pilihan format kita.
const NO_MEDIA_FORMATS = /No video formats found|No formats found|Requested format.*no formats/i;
const NO_MEDIA_FORMATS_MESSAGE = 'Situs tidak menyediakan format yang bisa diunduh untuk tautan ini (biasanya dibatasi login, wilayah, atau sudah dihapus). Bot tidak memakai cookie akun, jadi coba tautan publik lain.';
const FORMAT_UNAVAILABLE_MESSAGE = 'Format video/audio ini tidak tersedia untuk diunduh tanpa login (sudah dicoba beberapa alternatif format). Coba tautan publik lain, atau kirim kualitas/MP4 yang berbeda.';
const INTERNAL_NOISE = /^(The above exception|During handling of the above exception|\[PYI-|\d+\s+import\b)/i;
/** Baris jejak Python/node internals tidak boleh sampai ke chat maupun log diagnostik. */
function isNoiseLine(line) {
  return /^\s*Traceback \(most recent call last\):/i.test(line)
    || /^\s+File\s+["']/i.test(line)
    || /^\s+(raise|except|Traceback)/i.test(line)
    || /node_modules|site-packages|__main__|yt_dlp[./]|\.py\b|line \d+ in /i.test(line)
    || INTERNAL_NOISE.test(line.trim())
    || /^\s*[\^~]+\s*$/.test(line);
}
function maskUrls(text) { return String(text).replace(/https?:\/\/\S+/g, '[URL]'); }
/**
 * Ringkasan untuk pesan chat: yt-dlp menulis inti masalah pada baris "ERROR:".
 * Kalau tidak ada, ambil baris yang bukan internals python, lalu buang path dan URL.
 */
function sanitizeDetail(detail) {
  const lines = String(detail || '').split(/\r?\n/).map(line => line.trim()).filter(line => line && !isNoiseLine(line));
  const errors = lines.filter(line => /^ERROR:/i.test(line));
  const kept = errors.length ? errors : lines.filter(line => !/exception|Failed to execute|request error|module ?not ?found/i.test(line));
  return (kept.length ? kept : lines.slice(-1))
    .join(' ')
    .replace(/(?:~|\/)[^\s]*[\/\\][^\s]*/g, '[path]')
    .replace(/https?:\/\/\S+/g, '[URL]')
    .replace(/\s+/g, ' ').trim().slice(0, 180);
}
function errorDetail(error) {
  const stderr = String(error?.stderr || '');
  if (stderr.trim()) return stderr;
  return String(error?.message || '').replace(/^Command failed:[^\r\n]*\r?\n?/, '');
}
function translateError(error) {
  if (error.code === 'ENOENT') return new Error('yt-dlp atau FFmpeg belum tersedia. Jalankan npm install (yt-dlp resmi dipasang/verifikasi otomatis); di Termux jalankan scripts/install-termux-media.sh.');
  const detail = errorDetail(error);
  if (FORMAT_ERROR.test(detail)) return new Error(FORMAT_UNAVAILABLE_MESSAGE);
  if (/HTTP Error 403|Forbidden|HTTP Error 429/i.test(detail)) return new Error('Situs sumber menolak unduhan (HTTP 403/429), atau mewajibkan login. Hanya media publik yang bisa diakses tanpa cookie.');
  if (/ffmpeg.*not found|ffmpeg.*not installed|ffmpeg is not installed/i.test(detail)) return new Error('FFmpeg belum tersedia. Pasang FFmpeg di server atau set FFMPEG_PATH.');
  if (/Sign in to confirm|login required|age.restricted|members.only|private video/i.test(detail)) return new Error('Konten ini privat, meminta login, atau dibatasi usia/wilayah. Bot hanya mengambil media publik tanpa cookie akun.');
  if (CERTIFICATE_ERROR.test(detail)) return new Error('HTTPS gagal diverifikasi oleh CA sistem dan certifi bawaan. Perbarui ca-certificates di server (Debian/Ubuntu: apt-get update && apt-get install --reinstall -y ca-certificates && update-ca-certificates; Alpine: apk add --no-cache ca-certificates && update-ca-certificates).');
  if (/maximum file size|file is larger than|max-filesize|filesize.*exceed/i.test(detail)) return new Error('Media melebihi batas 300 MB.');
  const safe = sanitizeDetail(detail);
  return new Error(`Unduhan yt-dlp gagal${safe ? `: ${safe}` : ''}. Detail lengkap ada di log server, bukan di chat.`);
}
function isFormatFailure(error) { return FORMAT_ERROR.test(errorDetail(error)); }
function sourceSlug(source) {
  try {
    const url = new URL(source);
    return (String(url.pathname + url.search).match(/[A-Za-z0-9]{6,}/g) || ['unknown']).pop().slice(0, 24);
  } catch { return 'unknown'; }
}
/** Simpan tabel format ke log lokal (gitignored), bukan ke chat. URL di dalam log disamarkan. */
async function saveFormatDiagnostics(file, source, attempted) {
  let listing = '';
  try {
    const result = await runExecFile(file, ['--list-formats', '--no-warnings', '--no-playlist', '--simulate', source], { timeout: 120_000, maxBuffer: 1024 * 1024, windowsHide: true });
    listing = String(result.stdout || result.stderr || '');
  } catch (probeError) { listing = String(probeError?.stdout || probeError?.stderr || probeError?.message || ''); }
  try {
    await fs.mkdir(diagnosticsRoot, { recursive: true, mode: 0o700 });
    const name = `formats-${new Date().toISOString().replace(/[:.]/g, '-')}-${sourceSlug(source)}.log`;
    const body = [`waktu: ${new Date().toISOString()}`, `sumber: ${String(source).replace(/https?:\/\/([^/]+).*/i, '$1')}`, `selector gagal: ${attempted.join('\n  - ')}`, '', '=== yt-dlp --list-formats ==='].join('\n');
    const table = String(listing).split(/\r?\n/).filter(line => line.trim() && !isNoiseLine(line)).map(maskUrls).join('\n');
    await fs.writeFile(path.join(diagnosticsRoot, name), `${body}\n${table}`.slice(0, FORMAT_DIAGNOSTIC_BYTES) || 'Tidak ada keluaran dari --list-formats.', { mode: 0o600 });
    const names = (await fs.readdir(diagnosticsRoot)).filter(entry => entry.startsWith('formats-')).sort();
    for (const stale of names.slice(0, Math.max(0, names.length - FORMAT_DIAGNOSTIC_KEEP))) await fs.rm(path.join(diagnosticsRoot, stale), { force: true }).catch(() => {});
    console.warn(`diagnostik format yt-dlp disimpan ke data/diagnostics/${name} (tidak dikirim ke chat)`);
  } catch (writeError) { console.warn('diagnostik format gagal disimpan:', sanitizeDetail(writeError?.message || '')); }
}
/**
 * Rantai format dicoba berurutan, tiap mata rantai lebih longgar. Satu string format dengan "/"
 * saja tidak cukup: yt-dlp menyebut "Requested format is not available" kalau tidak ada alternatif
 * yang cocok, dan `--merge-output-format mp4` ikut menyaring container sehingga video WebM/Opus
 * ditolak padahal tersedia. Container MP4 ditegakkan sendiri lewat FFmpeg setelah unduhan.
 */
// Rantai video: H.264/AAC sampai 1080p (paling aman untuk WhatsApp), MP4 apa pun, lalu container
// bebas yang kita normalisasi sendiri, terakhir format ringan (kadang hanya kualitas rendah yang bebas DRM).
export const VIDEO_FORMAT_ATTEMPTS = [
  { id: 'mp4-avc1080', format: 'bv*[ext=mp4][vcodec^=avc1][height<=1080]+ba[ext=m4a]/b[ext=mp4][vcodec^=avc1][height<=1080]/b[ext=mp4][vcodec^=avc1]/b[ext=mp4]', merge: 'mp4', remux: false },
  { id: 'mp4-any', format: 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]', merge: 'mp4', remux: false },
  { id: 'any-container', format: 'bv*+ba/b', merge: '', remux: true },
  { id: 'low-quality', format: 'bv*[height<=480]+ba/b[height<=480]/b', merge: '', remux: true },
];
export const VIDEO_FORMAT_ATTEMPTS_NO_FFMPEG = [
  { id: 'mp4-avc', format: 'b[ext=mp4][vcodec^=avc1][acodec^=mp4a]/b[ext=mp4][vcodec^=avc1]/b[ext=mp4]', merge: '', remux: false },
  { id: 'mp4-any', format: 'b[ext=mp4][vcodec!=none][acodec!=none]', merge: '', remux: false },
];
export const AUDIO_FORMAT_ATTEMPTS = [
  { id: 'mp3-m4a', format: 'ba[ext=m4a]/ba[ext=mp3]/ba/b', convert: true },
  { id: 'mp3-any', format: 'ba*/b', convert: true },
];
export const AUDIO_FORMAT_ATTEMPTS_NO_FFMPEG = [
  { id: 'audio-native', format: 'ba[ext=m4a]/ba[ext=mp3]/ba[ext=opus]/ba[ext=webm]/ba', convert: false },
];
const MP4_CONTAINERS = new Set(['.mp4']);
const MP3_CONTAINER = new Set(['.mp3']);
const VIDEO_CONTAINERS = new Set(['.mp4', '.m4v', '.mov', '.mkv', '.webm', '.flv']);
const AUDIO_CONTAINERS = new Set(['.mp3', '.m4a', '.aac', '.opus', '.ogg', '.weba', '.webm', '.flac']);
const AUDIO_MIME = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.opus': 'audio/ogg', '.ogg': 'audio/ogg', '.weba': 'audio/webm', '.webm': 'audio/webm', '.flac': 'audio/flac' };
/** Ekstensi yang diterima per mata rantai: yang sudah terjamin MP4/MP3 hanya menerima satu container. */
function expectedExtensions(audio, attempt) {
  if (audio) return attempt.convert ? MP3_CONTAINER : AUDIO_CONTAINERS;
  return attempt.remux ? VIDEO_CONTAINERS : MP4_CONTAINERS;
}
async function findOutput(dir, allowed) {
  const names = await fs.readdir(dir).catch(() => []);
  let best = null;
  for (const name of names) {
    if (name.endsWith('.info.json') || !allowed.has(path.extname(name).toLowerCase())) continue;
    try {
      const stat = await fs.stat(ensureInside(dir, path.join(dir, name)));
      if (stat.isFile() && stat.size > 0 && (!best || stat.size > best.size)) best = { file: path.join(dir, name), size: stat.size };
    } catch { /* berkas parsial dari percobaan sebelumnya diabaikan */ }
  }
  return best;
}
async function streamCodecs(file) {
  try {
    const { stdout } = await runExecFile(ffprobeBinary(), ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name', '-of', 'csv=p=0', file], { timeout: 20_000, maxBuffer: 256 * 1024, windowsHide: true });
    const rows = String(stdout || '').trim().split(/\r?\n/).map(line => line.split(',').map(value => value.trim().toLowerCase()));
    return { video: rows.find(row => row[0] === 'video')?.[1] || '', audio: rows.find(row => row[0] === 'audio')?.[1] || '' };
  } catch { return null; }
}
/** Ubah container non-MP4 jadi MP4 (salin stream kalau H.264/AAC, kalau tidak transkode) agar WhatsApp mau memutar. */
async function ensureMp4(file, dir) {
  if (MP4_CONTAINERS.has(path.extname(file).toLowerCase())) return file;
  if (!ffmpegAvailable()) throw new Error(`Video terunduh sebagai ${path.extname(file).slice(1)} tetapi FFmpeg belum tersedia untuk mengubahnya ke MP4. Pasang FFmpeg atau set FFMPEG_PATH.`);
  const out = path.join(dir, `aria-${randomUUID()}.mp4`);
  const codecs = await streamCodecs(file);
  const copySafe = Boolean(codecs) && /^(h264|hevc)$/.test(codecs.video) && (!codecs.audio || /^(aac|mp3)$/.test(codecs.audio));
  const encode = copySafe ? ['-c', 'copy'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '128k'];
  try {
    await runExecFile(ffmpegBinary(), ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-map', '0:v:0', '-map', '0:a:0?', ...encode, '-movflags', '+faststart', out], { timeout: PROCESS_TIMEOUT_MS, maxBuffer: 1024 * 1024, windowsHide: true });
    const stat = await fs.stat(out);
    if (!stat.isFile() || stat.size <= 0) throw new Error('Konversi MP4 menghasilkan berkas kosong.');
    if (stat.size > MAX_MEDIA_BYTES) throw new Error('Media melebihi batas 300 MB.');
    await fs.rm(file, { force: true }).catch(() => {});
    return out;
  } catch (error) {
    await fs.rm(out, { force: true }).catch(() => {});
    if (/batas 300 MB|berkas kosong/.test(String(error?.message || ''))) throw error;
    throw new Error('FFmpeg gagal mengubah video menjadi MP4. Periksa versi FFmpeg dengan .versi, atau kirim tautan lain.');
  }
}
async function download(rawUrl, audio, platform) {
  const source = validSource(rawUrl, platform);
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const dir = path.join(root, `yt-${randomUUID()}`);
  const withFfmpeg = ffmpegAvailable();
  const attempts = audio
    ? (withFfmpeg ? AUDIO_FORMAT_ATTEMPTS : AUDIO_FORMAT_ATTEMPTS_NO_FFMPEG)
    : (withFfmpeg ? VIDEO_FORMAT_ATTEMPTS : VIDEO_FORMAT_ATTEMPTS_NO_FFMPEG);
  const baseArgs = [
    '--no-playlist', '--no-warnings', '--no-progress', '--no-part', '--no-overwrites',
    '--max-filesize', String(MAX_MEDIA_BYTES), '--socket-timeout', '30', '--retries', '2',
    '--extractor-retries', '2', '--fragment-retries', '2', '--write-info-json',
    // Preserve HTTPS certificate verification while using the host OS CA store.
    '--compat-options', 'no-certifi',
    '--js-runtimes', 'node', '--remote-components', 'ejs:npm',
  ];
  if (process.env.FFMPEG_PATH) baseArgs.push('--ffmpeg-location', process.env.FFMPEG_PATH);
  const attempted = [];
  let lastRunError = null, formatFailures = 0, missingOutput = null, delivered = null, diagnosticsSaved = false;
  try {
    await fs.mkdir(dir, { mode: 0o700 });
    for (const attempt of attempts) {
      // Bersihkan direktori tiap mata rantai: parsial dari percobaan gagal tidak boleh dianggap hasil.
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      await fs.mkdir(dir, { mode: 0o700 });
      const template = path.join(dir, '%(id)s.%(ext)s');
      const args = [...baseArgs, '-o', template, '-f', attempt.format];
      if (audio) { args.push('-x'); if (attempt.convert) args.push('--audio-format', 'mp3', '--audio-quality', '128K'); }
      else if (attempt.merge) args.push('--merge-output-format', attempt.merge);
      args.push(source);
      attempted.push(`${attempt.id}:${attempt.format}`);
      const binary = await ytDlpBinary();
      try {
        await runYtDlp(binary, args, { timeout: PROCESS_TIMEOUT_MS, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
      } catch (error) {
        lastRunError = error;
        if (NO_MEDIA_FORMATS.test(errorDetail(error))) throw new Error(NO_MEDIA_FORMATS_MESSAGE);
        if (isFormatFailure(error)) { formatFailures += 1; if (!diagnosticsSaved) { diagnosticsSaved = true; await saveFormatDiagnostics(binary, source, attempted); } continue; }
        // Jejak asli hanya ke log server (PM2/journal); pesan chat sudah disanitasi oleh translateError.
        console.error('yt-dlp gagal:', maskUrls(String(errorDetail(error) || '')).split(/\r?\n/).filter(Boolean).slice(-4).join(' | ').slice(0, 600));
        throw translateError(error);
      }
      const output = await findOutput(dir, expectedExtensions(audio, attempt));
      if (!output) { missingOutput = audio ? 'MP3' : 'MP4'; continue; }
      if (output.size > MAX_MEDIA_BYTES) throw new Error('Media melebihi batas 300 MB.');
      let file = ensureInside(dir, output.file);
      if (!audio && attempt.remux) file = await ensureMp4(file, dir);
      const stat = await fs.stat(file);
      if (!stat.isFile() || stat.size <= 0) throw new Error('Hasil unduhan kosong atau tidak valid.');
      if (stat.size > MAX_MEDIA_BYTES) throw new Error('Media melebihi batas 300 MB.');
      let info = {};
      try {
        const names = await fs.readdir(dir);
        const infoName = names.find(name => name.endsWith('.info.json'));
        if (infoName) info = JSON.parse(await fs.readFile(ensureInside(dir, path.join(dir, infoName)), 'utf8'));
      } catch { /* metadata is optional; the source may still provide a downloadable file */ }
      const extension = path.extname(file).toLowerCase();
      const mime = audio ? (AUDIO_MIME[extension] || 'audio/mpeg') : 'video/mp4';
      const result = { path: file, size: stat.size, mime, ...normalizeMetadata(info, file) };
      if (audio) result.buffer = await fs.readFile(file);
      result.cleanup = () => fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      delivered = result;
      return result;
    }
    if (formatFailures === attempts.length) throw new Error(FORMAT_UNAVAILABLE_MESSAGE);
    if (missingOutput) throw new Error(`yt-dlp tidak menghasilkan ${missingOutput}. Periksa URL dan FFmpeg di server (coba .versi untuk cek keduanya).`);
    throw translateError(lastRunError || new Error('yt-dlp keluar tanpa menghasilkan file'));
  } finally {
    // Folder hasil hanya dibersihkan bila tidak ada berkas yang diserahkan ke pemanggil.
    if (!delivered) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
export const downloadLocalVideo = (url, platform) => download(url, false, platform);
export const downloadLocalMp3 = (url, platform) => download(url, true, platform);
export async function extractDownloadedAudio(videoPath) {
  const input = path.resolve(String(videoPath || ''));
  const dir = path.dirname(input);
  const out = path.join(dir, `aria-audio-${randomUUID()}.mp3`);
  try {
    await runExecFile(ffmpegBinary(), ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-map', '0:a:0', '-vn', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', out], { timeout: PROCESS_TIMEOUT_MS, maxBuffer: 1024 * 1024, windowsHide: true });
    const stat = await fs.stat(out);
    if (!stat.isFile() || stat.size <= 0) throw new Error('Video tidak memiliki audio yang dapat diambil.');
    if (stat.size > MAX_MEDIA_BYTES) throw new Error('Audio hasil ekstrak melebihi batas 300 MB.');
    return { path: out, size: stat.size, mime: 'audio/mpeg' };
  } catch (error) {
    await fs.rm(out, { force: true }).catch(() => {});
    throw translateError(error);
  }
}
export const MAX_MEDIA_BYTES_FOR_TEST = MAX_MEDIA_BYTES;
