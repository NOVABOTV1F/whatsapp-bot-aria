import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const MAX_MEDIA_BYTES = 300_000_000;
const PROCESS_TIMEOUT_MS = 15 * 60 * 1000;
const root = path.resolve('data/downloads');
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
    if (compatIndex < 0 || !CERTIFICATE_ERROR.test(String(systemCaError.stderr || systemCaError.message || ''))) throw systemCaError;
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
function translateError(error) {
  if (error.code === 'ENOENT') return new Error('yt-dlp atau FFmpeg belum tersedia. Jalankan npm install (yt-dlp resmi dipasang/verifikasi otomatis); di Termux jalankan scripts/install-termux-media.sh.');
  const detail = String(error.stderr || error.message || '');
  if (/HTTP Error 403|Forbidden|HTTP Error 429/i.test(detail)) return new Error('Situs sumber menolak unduhan (HTTP 403/429), atau mewajibkan login. Hanya media publik yang bisa diakses tanpa cookie.');
  if (/ffmpeg.*not found|ffmpeg.*not installed|ffmpeg is not installed/i.test(detail)) return new Error('FFmpeg belum tersedia. Pasang FFmpeg di server atau set FFMPEG_PATH.');
  if (/Sign in to confirm|login required|age.restricted|members.only|private video/i.test(detail)) return new Error('Konten ini privat, meminta login, atau dibatasi usia/wilayah. Bot hanya mengambil media publik tanpa cookie akun.');
  if (CERTIFICATE_ERROR.test(detail)) return new Error('HTTPS gagal diverifikasi oleh CA sistem dan certifi bawaan. Perbarui ca-certificates di server (Debian/Ubuntu: apt-get update && apt-get install --reinstall -y ca-certificates && update-ca-certificates; Alpine: apk add --no-cache ca-certificates && update-ca-certificates). Verifikasi TLS tetap aktif.');
  if (/maximum file size|file is larger than|max-filesize|filesize.*exceed/i.test(detail)) return new Error('Media melebihi batas 300 MB.');
  const safe = detail.replace(/https?:\/\/\S+/g, '[URL]').replace(/[\r\n\t]+/g, ' ').trim().slice(-220);
  return new Error(`Unduhan yt-dlp gagal${safe ? `: ${safe}` : ''}`);
}
async function download(rawUrl, audio, platform) {
  const source = validSource(rawUrl, platform);
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const dir = path.join(root, `yt-${randomUUID()}`);
  await fs.mkdir(dir, { mode: 0o700 });
  const template = path.join(dir, '%(id)s.%(ext)s');
  const args = [
    '--no-playlist', '--no-warnings', '--no-progress', '--no-part', '--no-overwrites',
    '--max-filesize', String(MAX_MEDIA_BYTES), '--socket-timeout', '30', '--retries', '2',
    '--extractor-retries', '2', '--fragment-retries', '2', '--write-info-json',
    // Preserve HTTPS certificate verification while using the host OS CA store.
    '--compat-options', 'no-certifi',
    '--js-runtimes', 'node', '--remote-components', 'ejs:npm', '-o', template,
  ];
  if (process.env.FFMPEG_PATH) args.push('--ffmpeg-location', process.env.FFMPEG_PATH);
  if (audio) args.push('-x', '--audio-format', 'mp3', '--audio-quality', '128K');
  else args.push('-f', 'bv*+ba/b', '--merge-output-format', 'mp4', '--recode-video', 'mp4');
  args.push(source);
  try {
    await runYtDlp(await ytDlpBinary(), args, { timeout: PROCESS_TIMEOUT_MS, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
    const names = await fs.readdir(dir);
    const allowed = audio ? new Set(['.mp3']) : new Set(['.mp4']);
    const fileName = names.find(name => allowed.has(path.extname(name).toLowerCase()) && !name.endsWith('.info.json'));
    if (!fileName) throw new Error(audio ? 'yt-dlp tidak menghasilkan MP3.' : 'yt-dlp tidak menghasilkan MP4. Periksa URL dan FFmpeg di server.');
    const file = ensureInside(dir, path.join(dir, fileName));
    const stat = await fs.stat(file);
    if (!stat.isFile() || stat.size <= 0) throw new Error('Hasil unduhan kosong atau tidak valid.');
    if (stat.size > MAX_MEDIA_BYTES) throw new Error('Media melebihi batas 300 MB.');
    let info = {};
    try {
      const infoName = names.find(name => name.endsWith('.info.json'));
      if (infoName) info = JSON.parse(await fs.readFile(ensureInside(dir, path.join(dir, infoName)), 'utf8'));
    } catch { /* metadata is optional; the source may still provide a downloadable file */ }
    const result = { path: file, size: stat.size, mime: audio ? 'audio/mpeg' : 'video/mp4', ...normalizeMetadata(info, file) };
    if (audio) result.buffer = await fs.readFile(file);
    result.cleanup = () => fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    return result;
  } catch (error) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    throw translateError(error);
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
