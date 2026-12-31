import { createReadStream } from 'node:fs';
import { downloadLocalVideo, extractDownloadedAudio, validSource } from './local-downloader.js';
import { buildInfo } from './build-info.js';
import { installStatusReport } from './media-diagnostics.js';

export const TIKTOK_FORMAT = 'Format: .tiktok <URL publik TikTok> (alias dari .tt, tanpa login). Contoh: .tiktok https://vt.tiktok.com/ZSGbJ5Gtg/ atau .tiktok https://www.tiktok.com/@pengguna/video/1234567890';
const MAX_AUDIO_MB = 300;

let videoDownloader = downloadLocalVideo;
let audioFromVideoPath = extractDownloadedAudio;
let statusReporter = installStatusReport;

/** Injeksi tes: pengganti jalur unduh/ekstrak/status. Mengembalikan fungsi restore. */
export function setMediaCommandDepsForTest(overrides = {}) {
  const previous = { videoDownloader, audioFromVideoPath, statusReporter };
  videoDownloader = overrides.videoDownloader || downloadLocalVideo;
  audioFromVideoPath = overrides.audioFromVideoPath || extractDownloadedAudio;
  statusReporter = overrides.statusReporter || installStatusReport;
  return () => { videoDownloader = previous.videoDownloader; audioFromVideoPath = previous.audioFromVideoPath; statusReporter = previous.statusReporter; };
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
