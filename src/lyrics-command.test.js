import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMessages, setMediaDownloadersForTest } from './handlers.js';
import { resolveCommand } from './commands.js';
import { setMediaCommandDepsForTest } from './media-commands.js';

const LRC = '[00:12.40]Lampu kota berkedip pelan\n[00:16.90]Aku menulis namamu di kaca';
const sockFor = sent => ({ sendMessage: async (...args) => { sent.push(args); return { key: { id: `sent-${sent.length}` } }; } });
const send = (sock, text) => handleMessages(sock, [{ key: { remoteJid: 'owner@s.whatsapp.net' }, message: { conversation: text } }]);
const textsOf = sent => sent.map(([, content]) => String(content?.text || content?.caption || content?.document?.caption || '')).join('\n');

test('.lirik terdaftar sebagai handler aktif (bukan stub)', () => {
  assert.equal(typeof resolveCommand('lirik'), 'function', 'lirik harus terdaftar');
});

test('.lirik <URL> memakai jalur unduh audio yang sama lalu mengirim berkas .lrc', async () => {
  const calls = []; let cleaned = 0;
  const restore = setMediaCommandDepsForTest({
    audioDownloader: async url => { calls.push(url); return { buffer: Buffer.from('audio'), mime: 'audio/mpeg', path: '/tmp/aria-none.mp3', title: 'Lampu Kota', track: 'Lampu Kota', artist: 'Seniman', cleanup: async () => { cleaned += 1; } }; },
    lyricsFinder: async metadata => { assert.equal(metadata.track, 'Lampu Kota'); return { lyrics: LRC, title: 'Lampu Kota', artist: 'Seniman' }; },
  });
  const sent = [];
  try {
    await send(sockFor(sent), '.lirik https://www.youtube.com/watch?v=0ZdfiGV0Y3k');
    assert.deepEqual(calls, ['https://www.youtube.com/watch?v=0ZdfiGV0Y3k'], 'URL disalurkan ke downloader MP3 yang sama seperti .gtmp3');
    const document = sent.find(([, content]) => content?.document)?.[1]?.document;
    assert.ok(document, 'lirik dikirim sebagai dokumen');
    assert.equal(Buffer.isBuffer(document) ? document.toString() : '', LRC);
    assert.match(sent.find(([, content]) => content?.document)?.[1]?.fileName || '', /\.lrc$/);
    assert.match(textsOf(sent), /2 baris ber-timestamp/);
    assert.equal(cleaned, 1, 'folder unduhan dibersihkan setelah .lirik');
  } finally { restore(); }
});

test('.lirik judul - artis mencari tanpa mengunduh media', async () => {
  const seen = [];
  const restore = setMediaCommandDepsForTest({
    audioDownloader: async () => { throw new Error('tidak boleh mengunduh'); },
    lyricsFinder: async metadata => { seen.push(metadata); return { lyrics: LRC, title: 'Lampu Kota', artist: 'Seniman' }; },
  });
  const sent = [];
  try {
    await send(sockFor(sent), '.lirik Lampu Kota - Seniman');
    assert.equal(seen.length, 1); assert.equal(seen[0].title, 'Lampu Kota'); assert.equal(seen[0].artist, 'Seniman');
    assert.match(textsOf(sent), /Lampu Kota/);
  } finally { restore(); }
});

test('.lirik tidak mengarang lirik saat katalog tidak punya hasil, dan meminta format saat argumen kosong', async () => {
  const restore = setMediaCommandDepsForTest({
    audioDownloader: async () => ({ buffer: Buffer.from('audio'), title: 'X', track: 'X', artist: '' }),
    lyricsFinder: async () => null,
  });
  const sent = [];
  try {
    await send(sockFor(sent), '.lirik https://youtu.be/abcdefghijk');
    assert.match(textsOf(sent), /tidak ditemukan di katalog gratis/);
    assert.ok(!/\[0\d:\d\d\.\d\d\]/.test(textsOf(sent)), 'tidak ada timestamp karangan');
    await send(sockFor([]), '.lirik');
  } finally { restore(); }
  const emptySent = [];
  const emptyRestore = setMediaCommandDepsForTest({ audioDownloader: async () => { throw new Error('tidak boleh'); }, lyricsFinder: async () => null });
  try {
    await send(sockFor(emptySent), '.lirik');
    assert.match(textsOf(emptySent), /Format: \.lirik/);
  } finally { emptyRestore(); }
});

test('.lirik merapikan kegagalan teknis: pesan Indonesia tanpa jejak Python atau path server', async () => {
  const restore = setMediaCommandDepsForTest({
    audioDownloader: async () => { throw new Error('Traceback (most recent call last):\n  File "/root/.npm/_npm/9/node_modules/yt-dlp/yt-dlp/__main__.py", line 24, in <module>\nERROR: [youtube] abc: Requested format is not available'); },
    lyricsFinder: async () => null,
  });
  const sent = [];
  try {
    await send(sockFor(sent), '.lirik https://youtu.be/abcdefghijk');
    const text = textsOf(sent);
    assert.match(text, /Pencarian lirik gagal|Lirik gagal diambil/);
    assert.ok(!/Traceback|__main__\.py|node_modules/.test(text), `jejak teknis tidak boleh tampil: ${text}`);
  } finally { restore(); }
});

test('.play, !play, dan /play memakai jalur format yang sama; / untuk kata lain tidak dibalas', async () => {
  const calls = [];
  setMediaDownloadersForTest({
    video: async (url, platform) => { calls.push({ url, platform }); return { buffer: Buffer.from('video'), mime: 'video/mp4', title: 'Lagu', path: '' }; },
    audio: async () => ({ buffer: Buffer.from('audio'), mime: 'audio/mpeg' }),
  });
  const sent = [];
  const sock = sockFor(sent);
  try {
    await send(sock, '.play https://youtu.be/abcdefghijk');
    await send(sock, '!play https://youtu.be/abcdefghijk');
    await send(sock, '/play https://youtu.be/abcdefghijk');
    assert.equal(calls.length, 3, 'ketiga prefix harus memanggil downloader yang sama');
    assert.deepEqual(calls, [{ url: 'https://youtu.be/abcdefghijk', platform: 'play' }, { url: 'https://youtu.be/abcdefghijk', platform: 'play' }, { url: 'https://youtu.be/abcdefghijk', platform: 'play' }]);
    calls.length = 0; sent.length = 0;
    await send(sock, '/bukan command Aria');
    assert.equal(calls.length, 0); assert.equal(sent.length, 0, 'teks biasa yang diawali "/" tidak dibalas sebagai command');
  } finally { setMediaDownloadersForTest(); }
});
