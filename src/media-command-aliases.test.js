import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { handleMessages } from './handlers.js';
import { resolveCommand } from './commands.js';
import { setMediaCommandDepsForTest } from './media-commands.js';
import { setSelfCheckHooksForTest } from './media-diagnostics.js';

const sockFor = sent => ({ sendMessage: async (...args) => {
  for (const value of Object.values(args[1] || {})) {
    if (value && typeof value === 'object' && value.stream && typeof value.stream.once === 'function') {
      const chunks = [];
      for await (const chunk of value.stream) chunks.push(chunk);
      value.bytes = Buffer.concat(chunks);
    }
  }
  sent.push(args);
  return { key: { id: String(sent.length) } };
} });
const send = text => [{ key: { remoteJid: 'u@s.whatsapp.net' }, message: { conversation: text } }];
const textsOf = sent => sent.map(([, content]) => String(content?.text || content?.video?.caption || content?.document?.caption || '')).join('\n');

test('.tiktok terdaftar sebagai handler aktif (bukan "Dalam pengembangan")', () => {
  for (const name of ['tiktok', 'versi', 'build', 'cekmedia', 'cekinstalasi']) assert.equal(typeof resolveCommand(name), 'function', `${name} harus terdaftar`);
});

test('.tiktok mengirim MP4 lalu MP3 dari jalur yt-dlp dengan platform tt', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aria-tt-'));
  const videoFile = path.join(dir, 'clip.mp4');
  fs.writeFileSync(videoFile, 'clip-bytes');
  const audioFile = path.join(dir, 'clip.mp3');
  fs.writeFileSync(audioFile, 'mp3-bytes');
  const calls = [], sent = [];
  const restoreDeps = setMediaCommandDepsForTest({
    videoDownloader: async (url, platform) => { calls.push({ url, platform }); return { path: videoFile, size: 10, mime: 'video/mp4', title: 'Klip Uji', artist: 'Pencipta', cleanup: async () => {} }; },
    audioFromVideoPath: async file => { assert.equal(file, videoFile); return { path: audioFile, size: 9, mime: 'audio/mpeg' }; },
  });
  try {
    await handleMessages(sockFor(sent), send('.tiktok https://vt.tiktok.com/ZSGbJ5Gtg/'));
    assert.deepEqual(calls, [{ url: 'https://vt.tiktok.com/ZSGbJ5Gtg/', platform: 'tt' }], 'alias harus memakai platform tt agar pembatasan domain TikTok berlaku');
    const video = sent.find(([, content]) => content.video);
    const audio = sent.find(([, content]) => content.document);
    assert.ok(video, 'video harus dikirim sebagai media, bukan teks');
    assert.equal(video[1].mimetype, 'video/mp4');
    assert.match(video[1].caption, /Klip Uji · Pencipta/);
    assert.equal(video[1].video.bytes.toString(), 'clip-bytes', 'aliran video dibaca dari berkas hasil yt-dlp');
    assert.ok(audio, 'MP3 dikirim menyusul sebagai dokumen');
    assert.equal(audio[1].mimetype, 'audio/mpeg');
    assert.match(audio[1].fileName, /^Klip Uji\.mp3$/);
    assert.equal(audio[1].document.bytes.toString(), 'mp3-bytes');
    assert.doesNotMatch(textsOf(sent), /Dalam pengembangan|belum didukung/);
  } finally { restoreDeps(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('.tiktok tanpa URL membalas format dan tidak memanggil downloader', async () => {
  const sent = [];
  let called = 0;
  const restore = setMediaCommandDepsForTest({ videoDownloader: async () => { called++; return { path: '' }; } });
  try {
    await handleMessages(sockFor(sent), send('.tiktok'));
    assert.equal(called, 0);
    assert.match(sent[0][1].text, /Format: \.tiktok <URL publik TikTok>/);
    assert.ok(!sent[0][1].text.includes('Dalam pengembangan'));
  } finally { restore(); }
});

test('.tiktok menolak URL non-TikTok dan kegagalan unduh tanpa mengarang media', async () => {
  for (const [command, expected] of [
    ['.tiktok https://www.youtube.com/watch?v=abcdefghijk', /menerima tautan TikTok/],
    ['.tiktok https://vt.tiktok.com/ZSGbJ5Gtg/', /yt-dlp tidak menghasilkan MP4/],
  ]) {
    const sent = [];
    const restore = setMediaCommandDepsForTest({ videoDownloader: async () => { throw new Error('yt-dlp tidak menghasilkan MP4. Periksa URL dan FFmpeg di server.'); } });
    try {
      await handleMessages(sockFor(sent), send(command));
      assert.equal(sent.length, 1, command);
      assert.ok(!sent[0][1].video && !sent[0][1].audio && !sent[0][1].document, `${command} tidak boleh mengirim media bila unduhan gagal`);
      assert.match(sent[0][1].text, /Unduhan TikTok gagal/, command);
      assert.match(sent[0][1].text, expected, command);
      assert.match(sent[0][1].text, /\.versi/, command);
    } finally { restore(); }
  }
});

test('MP4 tetap terkirim walau MP3 gagal, dengan pesan yang jelas', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aria-tt2-'));
  const videoFile = path.join(dir, 'clip.mp4');
  fs.writeFileSync(videoFile, 'clip-bytes');
  const sent = [];
  const restore = setMediaCommandDepsForTest({
    videoDownloader: async () => ({ path: videoFile, size: 10, mime: 'video/mp4', title: 'Klip', cleanup: async () => {} }),
    audioFromVideoPath: async () => { throw new Error('Video tidak memiliki audio yang dapat diambil.'); },
  });
  try {
    await handleMessages(sockFor(sent), send('.tiktok https://www.tiktok.com/@user/video/1234567890'));
    assert.ok(sent.some(([, content]) => content.video), 'video tetap dikirim');
    assert.match(textsOf(sent), /MP4 sudah terkirim, tetapi MP3 gagal: Video tidak memiliki audio/);
  } finally { restore(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('.versi menjawab dengan build, status yt-dlp/FFmpeg, dan daftar perintah media', async () => {
  const sent = [];
  const restoreStatus = setSelfCheckHooksForTest({ run: binary => (binary === 'ffmpeg' || binary === 'ffprobe' ? 'version 7.1' : ''), statfsSync: () => ({ bsize: 4096, bavail: 400000 }), fetchImpl: async () => new Response('offline', { status: 503 }) });
  try {
    await handleMessages(sockFor(sent), send('.versi'));
    assert.equal(sent.length, 1);
    const text = sent[0][1].text;
    assert.match(text, /Status instalasi Aria/);
    assert.match(text, /Build: /);
    assert.match(text, /Branch acuan: aria-feature-continuation/);
    assert.match(text, /yt-dlp: /);
    assert.match(text, /Perintah media aktif di build ini: \.play/);
    assert.match(text, /GitHub tidak terjangkau|tip GitHub/);
    assert.ok(!/[A-Za-z0-9_-]{32,}/.test(text.replace(/[0-9a-f]{40}/g, '')), 'tidak ada rahasia yang ikut terkirim');
  } finally { restoreStatus(); }
});
