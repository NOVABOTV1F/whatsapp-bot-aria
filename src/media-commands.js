import { createReadStream } from 'node:fs';
import { downloadLocalVideo, downloadLocalMp3, extractDownloadedAudio, validSource } from './local-downloader.js';
import { buildInfo } from './build-info.js';
import { installStatusReport } from './media-diagnostics.js';
import { findSyncedLyrics } from './media-lyrics.js';
import { probeAudioMetadata } from './music-video.js';

export const TIKTOK_FORMAT = 'Format: .tiktok <URL publik TikTok> (alias dari .tt, tanpa login). Contoh: .tiktok https://vt.tiktok.com/ZSGbJ5Gtg/ atau .tiktok https://www.tiktok.com/@pengguna/video/1234567890';
export const LIRIK_FORMAT = 'Format: .lirik <URL publik YouTube/TikTok> atau .lirik Judul Lagu - Nama Artis. Contoh: .lirik https://www.youtube.com/watch?v=abcdefghijk';
const MAX_AUDIO_MB = 300;

let videoDownloader = downloadLocalVideo;
let audioDownloader = downloadLocalMp3;
let audioFromVideoPath = extractDownloadedAudio;
let statusReporter = installStatusReport;
let lyricsFinder = findSyncedLyrics;

/** Injeksi tes: pengganti jalur unduh/ekstrak/status. Mengembalikan fungsi restore. */
export function setMediaCommandDepsForTest(overrides = {}) {
  const previous = { videoDownloader, audioDownloader, audioFromVideoPath, statusReporter, lyricsFinder };
  videoDownloader = overrides.videoDownloader || downloadLocalVideo;
  audioDownloader = overrides.audioDownloader || downloadLocalMp3;
  audioFromVideoPath = overrides.audioFromVideoPath || extractDownloadedAudio;
  statusReporter = overrides.statusReporter || installStatusReport;
  lyricsFinder = overrides.lyricsFinder || findSyncedLyrics;
  return () => { videoDownloader = previous.videoDownloader; audioDownloader = previous.audioDownloader; audioFromVideoPath = previous.audioFromVideoPath; statusReporter = previous.statusReporter; lyricsFinder = previous.lyricsFinder; };
}

function safeFileName(value, fallback) {
  return String(value || '').replace(/[\\/:*?"<>|\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || fallback;
}

function countLrcLines(lyrics) {
  return String(lyrics || '').split('\n').filter(line => /\[\d\d:\d\d\.\d\d\]/.test(line)).length;
}

function sourceOf(arg) {
  const raw = String(arg || '').trim();
  if (!raw) return '';
  if (/^\/?(watch\?v=|shorts\/|live\/)/i.test(raw)) return `https://www.youtube.com/${raw.replace(/^\/?/, '')}`;
  return raw.match(/https:\/\/\S+/i)?.[0]?.replace(/[),.;]+$/, '') || '';
}

function readStream(file) { return { stream: createReadStream(file) }; }

/**
 * Unduh TikTok alias dari .tt: MP4 dikirim lebih dulu, MP3 menyusul.
 * Kegagalan dilaporkan per langkah sesuai penyebab aslinya (yt-dlp, FFmpeg, ukuran file, atau kiriman WhatsApp).
 * Tidak pernah mengirim video contoh.
 */
export async function tiktokCommand(arg = '', ctx = {}) {
  const { jid, sock, msg } = ctx;
  const source = sourceOf(arg);
  if (!source) return `${TIKTOK_FORMAT}\nURL hanya dipakai untuk diunduh, tidak dikirim sebagai teks balasan.`;
  let video = null;
  try {
    validSource(source, 'tt');
    video = await videoDownloader(source, 'tt');
    const file = video?.path || '';
    if (!file) throw new Error('Sumber tidak mengembalikan berkas video.');
    const sizeMB = Number(video.size || 0) / 1024 / 1024;
    if (sizeMB > MAX_AUDIO_MB) throw new Error(`Video ${sizeMB.toFixed(0)} MB melebihi batas ${MAX_AUDIO_MB} MB.`);
    const title = String(video.title || video.track || 'Video TikTok').slice(0, 120);
    const byline = video.artist || video.channel ? ` · ${String(video.artist || video.channel).slice(0, 80)}` : '';
    await sock.sendMessage(jid, { video: readStream(file), mimetype: video.mime || 'video/mp4', caption: `🎬 ${title}${byline}\nAlias .tt · sumber yt-dlp + FFmpeg, tanpa akun.\nBila MP3 menyusul di pesan berikutnya, artinya ekstrak audio selesai.` }, { quoted: msg });
    try {
      const audio = await audioFromVideoPath(file);
      const audioFile = audio?.path || '';
      if (!audioFile) throw new Error('FFmpeg tidak mengembalikan berkas audio.');
      await sock.sendMessage(jid, { document: readStream(audioFile), mimetype: 'audio/mpeg', fileName: `${String(title).replace(/[\\/:*?"<>|\r\n]/g, ' ').trim().slice(0, 80) || 'tiktok'}.mp3`, caption: '🎵 MP3 hasil ekstrak dari video yang sama (FFmpeg, 128 kbps).' }, { quoted: msg });
    } catch (audioError) {
      await sock.sendMessage(jid, { text: `⚠️ MP4 sudah terkirim, tetapi MP3 gagal: ${String(audioError?.message || 'FFmpeg gagal mengekstrak audio').slice(0, 160)}` }, { quoted: msg });
    }
    return { __ariaAlreadySent: true };
  } catch (error) {
    return `Unduhan TikTok gagal: ${String(error?.message || 'kesalahan tidak diketahui').slice(0, 220)}\nCek yt-dlp/FFmpeg dengan .versi.`;
  } finally {
    await video?.cleanup?.().catch?.(() => {});
  }
}

/** Laporan build + perkakas media + selisih commit branch (untuk .versi, .build, .cekmedia, .cekinstalasi). */
export async function versionCommand(arg = '', ctx = {}) {
  const build = buildInfo();
  const startedAt = new Date(Date.now() - Math.round(process.uptime() * 1000)).toLocaleString('id-ID', { timeZone: process.env.TZ || 'Asia/Jakarta' });
  const report = await statusReporter({ build, startedLabel: startedAt });
  return `🧾 Status instalasi Aria\n${report}\nUptime proses: ${Math.floor(process.uptime())} detik.`;
}

/**
 * .lirik: lirik sinkron (bertimestamp) dari LRCLIB.
 * Dengan URL, audio diambil lewat jalur format yang sama seperti .play/.tt lalu metadata FFmpeg dipakai
 * untuk pencarian; tanpa URL, argumen diperlakukan sebagai "Judul - Artis". Lirik tidak pernah dikarang.
 */
export async function lyricsCommand(arg = '', ctx = {}) {
  const { jid, sock, msg } = ctx;
  const input = String(arg || '').trim();
  if (!input) return `${LIRIK_FORMAT}\nBot hanya mencari lirik sinkron yang benar-benar ada (LRCLIB) dan tidak mengarang isi lirik.`;
  let download = null;
  try {
    const source = sourceOf(input);
    let title = '', artist = '';
    if (source) {
      download = await audioDownloader(validSource(source));
      const tags = probeAudioMetadata(download.buffer || Buffer.alloc(0));
      title = download.track || download.title || tags.title || '';
      artist = download.artist || tags.artist || '';
    } else {
      const parts = input.split(/\s+[\u2014\u2013-]\s+/);
      title = parts[0].trim();
      artist = parts.slice(1).join(' - ').trim();
    }
    if (!title) throw new Error('Judul tidak terbaca. Kirim `.lirik Judul Lagu - Nama Artis` atau `.lirik <URL publik>`.');
    const lyrics = await lyricsFinder({ title, track: title, artist });
    if (!lyrics?.lyrics) {
      return `🎼 Lirik sinkron tidak ditemukan di katalog gratis untuk "${title}${artist ? ` — ${artist}` : ''}". Bot tidak mengarang lirik atau timestamp.\nCoba tulis judul + artis lengkap: .lirik ${title}${artist ? ` - ${artist}` : ' - Nama Artis'} (tanpa kata "video", "lyrics", "official").`;
    }
    const lines = countLrcLines(lyrics.lyrics);
    await sock.sendMessage(jid, { document: Buffer.from(lyrics.lyrics), mimetype: 'text/plain', fileName: `${safeFileName(lyrics.title || title, 'Lirik')}.lrc`, caption: `🎼 ${lyrics.title}${lyrics.artist ? ` — ${lyrics.artist}` : ''}\n${lines} baris ber-timestamp (LRCLIB).` }, { quoted: msg });
    return { __ariaAlreadySent: true };
  } catch (error) {
    const message = String(error?.message || 'kesalahan tidak diketahui').slice(0, 220);
    if (/Traceback|node_modules|__main__/.test(message)) return 'Pencarian lirik gagal karena masalah teknis di server. Detail ada di log server; kirim ulang atau cek .versi.';
    return `Lirik gagal diambil: ${message}`;
  } finally {
    await download?.cleanup?.().catch?.(() => {});
  }
}
