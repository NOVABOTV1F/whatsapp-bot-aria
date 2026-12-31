import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { downloadLocalVideo, downloadLocalMp3, ffmpegAvailable, resetFfmpegProbeForTest, VIDEO_FORMAT_ATTEMPTS, VIDEO_FORMAT_ATTEMPTS_NO_FFMPEG } from './local-downloader.js';

const FORMAT_STDERR = 'ERROR: [youtube] nt3V8855u4I: Requested format is not available. Use --list-formats for a list of available formats\nTraceback (most recent call last):\n  File "/root/.npm/_npm/9/node_modules/yt-dlp/yt-dlp/__main__.py", line 24, in <module>\n    import yt_dlp\n';
const downloads = path.resolve('data/downloads'), diagnostics = path.resolve('data/diagnostics');

/** Stub yt-dlp/FFmpeg agar selector bisa diuji tanpa jaringan dan tanpa dependensi versi sistem. */
async function makeTools(dir, { onVideo, probe = 'video,vp9\naudio,opus' }) {
  const yt = path.join(dir, 'yt-dlp'), marker = path.join(dir, 'attempts.jsonl'), ffmpeg = path.join(dir, 'ffmpeg'), ffprobe = path.join(dir, 'ffprobe'), conv = path.join(dir, 'ffmpeg-calls.jsonl');
  await fs.writeFile(yt, `#!/usr/bin/env node\nconst fs=require('fs');const args=process.argv.slice(2);fs.appendFileSync(${JSON.stringify(marker)},JSON.stringify(args)+'\\n');\nif(args.includes('--list-formats')){console.log('[info] Available formats for nt3V8855u4I:\\n18 mp4 480x360 avc1.4D.00 + mp4a.40.5');process.exit(0);}\n${onVideo}\n`, { mode: 0o700 });
  await fs.writeFile(ffmpeg, `#!/usr/bin/env node\nconst fs=require('fs');const args=process.argv.slice(2);if(args.includes('-version')){console.log('ffmpeg version fake');process.exit(0);}fs.appendFileSync(${JSON.stringify(conv)},JSON.stringify(args)+'\\n');fs.writeFileSync(args[args.length-1],'normalized mp4');\n`, { mode: 0o700 });
  await fs.writeFile(ffprobe, `#!/usr/bin/env node\nconst args=process.argv;if(args.includes('-version')){console.log('ffprobe version fake');process.exit(0);}console.log(${JSON.stringify(probe)});\n`, { mode: 0o700 });
  return { yt, marker, ffmpeg, ffprobe, conv };
}
async function useTools(tools, old) {
  process.env.YT_DLP_PATH = tools.yt; process.env.FFMPEG_PATH = tools.ffmpeg; process.env.FFPROBE_PATH = tools.ffprobe;
  resetFfmpegProbeForTest();
  return async () => {
    for (const [key, value] of Object.entries(old)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    resetFfmpegProbeForTest();
    await fs.rm(tools.marker, { force: true }).catch(() => {});
    await fs.rm(diagnostics, { recursive: true, force: true }); await fs.rm(downloads, { recursive: true, force: true });
  };
}
const attemptsOf = async file => (await fs.readFile(file, 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));

test('format ketat ditolak yt-dlp: fallback ke selector longgar tetap menghasilkan MP4', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aria-format-ladder-'));
  const tools = await makeTools(dir, { onVideo: `if(args.includes('--merge-output-format')){console.error(${JSON.stringify(FORMAT_STDERR)});process.exit(1);}\nconst out=args[args.indexOf('-o')+1];fs.writeFileSync(out.replace('%(id)s.%(ext)s'),'test.mp4'.split('').join(''),'');fs.writeFileSync(require('path').join(require('path').dirname(out),'test.mp4'),'fallback mp4');fs.writeFileSync(require('path').join(require('path').dirname(out),'test.info.json'),JSON.stringify({title:'Fallback'}));` });
  const restore = await useTools(tools, { YT_DLP_PATH: process.env.YT_DLP_PATH, FFMPEG_PATH: process.env.FFMPEG_PATH, FFPROBE_PATH: process.env.FFPROBE_PATH });
  try {
    assert.equal(ffmpegAvailable(), true, 'stub FFmpeg harus terdeteksi');
    const result = await downloadLocalVideo('https://www.youtube.com/watch?v=nt3V8855u4I');
    try {
      assert.equal(result.mime, 'video/mp4'); assert.equal(result.title, 'Fallback');
      assert.equal(await fs.readFile(result.path, 'utf8'), 'fallback mp4');
      const runs = (await attemptsOf(tools.marker)).filter(args => !args.includes('--list-formats'));
      assert.ok(runs.length >= 3, `harus mencoba beberapa mata rantai, tercatat ${runs.length}`);
      assert.ok(runs.slice(0, 2).every(args => args.includes('--merge-output-format')), '2 mata rantai pertama menjaga MP4');
      const last = runs[runs.length - 1];
      assert.ok(!last.includes('--merge-output-format'), 'selector longgar tidak memaksa container MP4');
      assert.ok(last[last.indexOf('-f') + 1].includes('bv*+ba/b'), 'selector longgar menerima container apa pun');
      const logs = (await fs.readdir(diagnostics).catch(() => [])).filter(entry => entry.includes('nt3V8855u4I'));
      assert.equal(logs.length, 1, 'diagnostik --list-formats disimpan ke data/diagnostics');
      const log = await fs.readFile(path.join(diagnostics, logs[0]), 'utf8');
      assert.match(log, /Available formats/);
      assert.ok(!/Traceback|__main__\.py|node_modules/.test(log), 'jejak Python tidak masuk log diagnostik');
    } finally { await result.cleanup(); }
  } finally { await restore(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('semua fallback format gagal: pesan user Indonesia, tanpa traceback dan tanpa path server', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aria-format-exhaust-'));
  const tools = await makeTools(dir, { onVideo: `console.error(${JSON.stringify(FORMAT_STDERR)});process.exit(1);` });
  const restore = await useTools(tools, { YT_DLP_PATH: process.env.YT_DLP_PATH, FFMPEG_PATH: process.env.FFMPEG_PATH, FFPROBE_PATH: process.env.FFPROBE_PATH });
  try {
    const error = await downloadLocalVideo('https://www.youtube.com/watch?v=nt3V8855u4I').then(() => null, caught => caught);
    assert.ok(error instanceof Error, 'harus menolak');
    assert.match(error.message, /tidak tersedia untuk diunduh tanpa login/);
    assert.ok(!/Traceback|__main__\.py|node_modules|Requested format is not available/i.test(error.message), `pesan tidak boleh mentah: ${error.message}`);
    assert.ok(!/\/root\/|\/usr\/|C:\\\\/.test(error.message), `path server tidak boleh tampil: ${error.message}`);
    const runs = await attemptsOf(tools.marker);
    assert.equal(runs.filter(args => !args.includes('--list-formats')).length, VIDEO_FORMAT_ATTEMPTS.length, 'seluruh mata rantai dicoba');
  } finally { await restore(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('video non-MP4 dinormalisasi ke MP4 oleh FFmpeg sebelum dikirim', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aria-remux-'));
  const tools = await makeTools(dir, { probe: 'video,vp9\naudio,opus', onVideo: `if(args.includes('--merge-output-format')){console.error('ERROR: [youtube] abc: Requested format is not available');process.exit(1);}\nconst dir=require('path').dirname(args[args.indexOf('-o')+1]);fs.writeFileSync(require('path').join(dir,'test.webm'),'webm bytes');` });
  const restore = await useTools(tools, { YT_DLP_PATH: process.env.YT_DLP_PATH, FFMPEG_PATH: process.env.FFMPEG_PATH, FFPROBE_PATH: process.env.FFPROBE_PATH });
  try {
    const result = await downloadLocalVideo('https://youtu.be/abcdefghijk');
    try {
      assert.equal(result.mime, 'video/mp4'); assert.equal(path.extname(result.path), '.mp4');
      assert.equal(await fs.readFile(result.path, 'utf8'), 'normalized mp4');
      const calls = await attemptsOf(tools.conv);
      assert.ok(calls.some(args => args.includes('libx264')), 'VP9 ditranskode, bukan disalin mentah');
    } finally { await result.cleanup(); }
  } finally { await restore(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('H.264/AAC dalam container lain cukup diremux tanpa transkode ulang', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aria-copy-'));
  const tools = await makeTools(dir, { probe: 'video,h264\naudio,aac', onVideo: `if(args.includes('--merge-output-format')){console.error('ERROR: [youtube] abc: Requested format is not available');process.exit(1);}\nconst dir=require('path').dirname(args[args.indexOf('-o')+1]);fs.writeFileSync(require('path').join(dir,'test.mkv'),'mkv bytes');` });
  const restore = await useTools(tools, { YT_DLP_PATH: process.env.YT_DLP_PATH, FFMPEG_PATH: process.env.FFMPEG_PATH, FFPROBE_PATH: process.env.FFPROBE_PATH });
  try {
    const result = await downloadLocalVideo('https://youtu.be/abcdefghijk');
    try {
      const calls = await attemptsOf(tools.conv);
      assert.ok(calls.some(args => args.includes('-c') && args[args.indexOf('-c') + 1] === 'copy'), 'salin stream tanpa encode ulang');
      assert.ok(!calls.some(args => args.includes('libx264')));
    } finally { await result.cleanup(); }
  } finally { await restore(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('tanpa FFmpeg hanya format MP4 progresif yang dicoba dan hasilnya tetap MP4-spesifik', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aria-noffmpeg-'));
  const tools = await makeTools(dir, { onVideo: `process.exit(0);` });
  const restore = await useTools(tools, { YT_DLP_PATH: process.env.YT_DLP_PATH, FFMPEG_PATH: process.env.FFMPEG_PATH, FFPROBE_PATH: process.env.FFPROBE_PATH });
  process.env.FFMPEG_PATH = path.join(dir, 'ffmpeg-missing'); process.env.FFPROBE_PATH = path.join(dir, 'ffprobe-missing'); resetFfmpegProbeForTest();
  try {
    assert.equal(ffmpegAvailable(), false, 'tanpa FFmpeg rantai video harus lebih ketat');
    await assert.rejects(() => downloadLocalVideo('https://youtu.be/abcdefghijk'), /tidak menghasilkan MP4/);
    const runs = (await attemptsOf(tools.marker)).filter(args => !args.includes('--list-formats'));
    assert.equal(runs.length, VIDEO_FORMAT_ATTEMPTS_NO_FFMPEG.length, 'rantai tanpa FFmpeg lebih pendek dan tidak butuh merge');
    assert.ok(runs.every(args => args[args.indexOf('-f') + 1].includes('b[ext=mp4')), 'semua selector membatasi ke MP4');
    assert.ok(runs.every(args => !args.includes('--merge-output-format')), 'tanpa FFmpeg tidak ada permintaan merge');
  } finally { await restore(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('jalur audio memakai rantai format yang sama seperti video (satu sumber, tanpa selector ganda)', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aria-audio-ladder-'));
  const tools = await makeTools(dir, { onVideo: `const dir=require('path').dirname(args[args.indexOf('-o')+1]);fs.writeFileSync(require('path').join(dir,'test.mp3'),'mp3 bytes');` });
  const restore = await useTools(tools, { YT_DLP_PATH: process.env.YT_DLP_PATH, FFMPEG_PATH: process.env.FFMPEG_PATH, FFPROBE_PATH: process.env.FFPROBE_PATH });
  try {
    const result = await downloadLocalMp3('https://youtu.be/abcdefghijk');
    try {
      assert.equal(result.mime, 'audio/mpeg'); assert.equal(result.buffer.toString(), 'mp3 bytes');
      const runs = await attemptsOf(tools.marker);
      assert.equal(runs.length, 1, 'mata rantai audio pertama sudah cocok');
      assert.ok(runs[0].includes('-x') && runs[0].includes('--audio-format'), 'MP3 diminta lewat post-processing FFmpeg');
      assert.ok(runs[0][runs[0].indexOf('-f') + 1].includes('ba[ext=m4a]'), 'audio preferring m4a avoids video-only picks');
    } finally { await result.cleanup(); }
  } finally { await restore(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('situs tanpa format apa pun berhenti di mata rantai pertama dengan pesan yang benar', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aria-no-formats-'));
  const tools = await makeTools(dir, { onVideo: `console.error('ERROR: [youtube] abc: No video formats found!; please report this issue on https://github.com/yt-dlp/yt-dlp/issues');process.exit(1);` });
  const restore = await useTools(tools, { YT_DLP_PATH: process.env.YT_DLP_PATH, FFMPEG_PATH: process.env.FFMPEG_PATH, FFPROBE_PATH: process.env.FFPROBE_PATH });
  try {
    const error = await downloadLocalVideo('https://youtu.be/abcdefghijk').then(() => null, caught => caught);
    assert.match(error.message, /Situs tidak menyediakan format yang bisa diunduh/);
    assert.ok(!/github\.com|Traceback/.test(error.message), `URL/jejak tidak boleh masuk chat: ${error.message}`);
    const runs = await attemptsOf(tools.marker);
    assert.equal(runs.length, 1, 'tidak ada 4x percobaan sia-sia saat situs tidak memberi format');
    assert.ok(!(await fs.readdir(diagnostics).catch(() => [])).some(entry => entry.includes('abcdefghijk')), 'tidak ada diagnostik untuk kasus tanpa format');
  } finally { await restore(); await fs.rm(dir, { recursive: true, force: true }); }
});
