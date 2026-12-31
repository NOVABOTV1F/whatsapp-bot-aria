import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMessages, setMediaDownloadersForTest, setMediaAudioExtractorForTest } from './handlers.js';
import { setSelfCheckHooksForTest } from './media-diagnostics.js';

const sockFor = sent => ({ sendMessage: async (...args) => { sent.push(args); return { key: { id: String(sent.length) } }; } });
const emptyFetch = async () => new Response('[]', { status: 200 });

test('.tiktok adalah alias .tt dan dikirim ke downloader dengan platform TikTok', async () => {
  const sent = [], platforms = [], oldFetch = globalThis.fetch;
  globalThis.fetch = emptyFetch;
  const resetAudio = setMediaAudioExtractorForTest(async () => Buffer.from('audio-bytes'));
  setMediaDownloadersForTest({ video: async (url, platform) => { platforms.push(platform); assert.match(url, /vt\.tiktok\.com/); return { buffer: Buffer.from('clip'), size: 4, mime: 'video/mp4', title: 'Klip Uji' }; } });
  try {
    await handleMessages(sockFor(sent), [{ key: { remoteJid: 'u@s.whatsapp.net' }, message: { conversation: '.tiktok https://vt.tiktok.com/ZSGbJ5Gtg/' } }]);
    assert.deepEqual(platforms, ['tt'], 'alias harus memakai platform tt agar validasi domain TikTok berlaku');
    assert.ok(sent.some(([, content]) => content.video?.toString?.() === 'clip'), 'video tetap dikirim untuk alias .tiktok');
    assert.ok(sent.some(([, content]) => content.audio), 'audio terpisah tetap diusahakan');
  } finally { setMediaDownloadersForTest(); resetAudio(); globalThis.fetch = oldFetch; }
});

test('.play dan .tt memakai platform aslinya, bukan alias', async () => {
  const sent = [], platforms = [], oldFetch = globalThis.fetch;
  globalThis.fetch = emptyFetch;
  const resetAudio = setMediaAudioExtractorForTest(async () => Buffer.from('audio-bytes'));
  setMediaDownloadersForTest({ video: async (url, platform) => { platforms.push(platform); return { buffer: Buffer.from('clip'), size: 4, mime: 'video/mp4', title: 'Klip' }; } });
  try {
    await handleMessages(sockFor(sent), [
      { key: { remoteJid: 'u@s.whatsapp.net' }, message: { conversation: '.play https://youtu.be/abcdefghijk' } },
      { key: { remoteJid: 'u@s.whatsapp.net' }, message: { conversation: '.tt https://www.tiktok.com/@user/video/1' } },
    ]);
    assert.deepEqual(platforms, ['play', 'tt']);
  } finally { setMediaDownloadersForTest(); resetAudio(); globalThis.fetch = oldFetch; }
});

test('perintah media tanpa URL meminta format dan tidak memanggil downloader', async () => {
  const sent = [];
  let called = 0;
  setMediaDownloadersForTest({ video: async () => { called++; return { buffer: Buffer.from('x') }; } });
  try {
    for (const command of ['.play', '.tiktok', '.tt', '.ig', '.fb']) {
      sent.length = 0;
      await handleMessages(sockFor(sent), [{ key: { remoteJid: 'u@s.whatsapp.net' }, message: { conversation: command } }]);
      assert.equal(sent.length, 1, command);
      assert.match(sent[0][1].text, new RegExp(`Format: \\${command} <URL publik HTTPS>`), command);
      assert.doesNotMatch(sent[0][1].text, /Dalam pengembangan/, command);
    }
    assert.equal(called, 0);
  } finally { setMediaDownloadersForTest(); }
});

test('.versi melaporkan build, alat media, dan daftar perintah yang aktif', async () => {
  const sent = [];
  const restore = setSelfCheckHooksForTest({ run: binary => (binary === 'ffmpeg' || binary === 'ffprobe' ? 'version 7.1' : ''), statfsSync: () => ({ bsize: 4096, bavail: 400000 }), fetchImpl: async () => new Response('offline', { status: 503 }) });
  try {
    for (const command of ['.versi', '.cekmedia', '.cekinstalasi']) {
      sent.length = 0;
      await handleMessages(sockFor(sent), [{ key: { remoteJid: 'u@s.whatsapp.net' }, message: { conversation: command } }]);
      const text = sent[0][1].text;
      assert.match(text, /^Build: /, command);
      assert.match(text, /Branch acuan: aria-feature-continuation/, command);
      assert.match(text, /yt-dlp: TIDAK DITEMUKAN/, command);
      assert.match(text, /FFmpeg: version 7\.1/, command);
      assert.match(text, /Perintah media aktif di build ini: \.play/, command);
      assert.match(text, /GitHub tidak terjangkau/, command);
      assert.match(text, /Proses ini aktif sejak: /, command);
      assert.ok(!/[A-Za-z0-9_-]{32,}/.test(text.replace(/[0-9a-f]{40}/g, '')), 'tidak ada rahasia yang ikut terkirim');
    }
  } finally { restore(); }
});
