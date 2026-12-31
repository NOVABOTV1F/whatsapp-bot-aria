import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MEDIA_COMMANDS,
  describeInstallStatus,
  fetchRemoteTip,
  fetchSyncGap,
  installStatusReport,
  mediaToolStatus,
  setSelfCheckHooksForTest,
  syncVerdict,
} from './media-diagnostics.js';

const LOCAL = '0123456789abcdef0123456789abcdef01234567';
const REMOTE = '9988776655443322110099887766554433221100';

test('mediaToolStatus melapor binary yang ada dan ruang disk tanpa membuka jaringan', () => {
  const run = binary => (binary === 'ffmpeg' ? 'ffmpeg version 7.1' : String(binary).endsWith('yt-dlp') ? '2026.12.12' : '');
  const status = mediaToolStatus({ run, statfsSync: () => ({ bsize: 4096, bavail: 256000 }), env: {} });
  assert.equal(status.ytDlp.ok, true);
  assert.equal(status.ytDlp.version, '2026.12.12');
  assert.equal(status.ffmpeg.version, 'ffmpeg version 7.1');
  assert.equal(status.ffprobe.ok, false);
  assert.equal(status.diskFreeMB, 1049);
});

test('mediaToolStatus tahan terhadap folder data yang belum ada', () => {
  const status = mediaToolStatus({ run: () => '', statfsSync: () => { throw new Error('ENOENT'); }, env: {} });
  assert.equal(status.ytDlp.ok, false);
  assert.equal(status.diskFreeMB, null);
});

test('ringkasan instalasi jujur soal yt-dlp hilang, build lama, dan daftar perintah media', () => {
  const text = describeInstallStatus({
    build: { sha: LOCAL, branch: 'aria-feature-continuation', source: 'git' },
    tools: { ytDlp: { ok: false }, ffmpeg: { ok: true, binary: 'ffmpeg', version: 'ffmpeg version 7.1' }, ffprobe: { ok: true, binary: 'ffprobe', version: 'ffprobe version 7.1' }, diskFreeMB: 1234 },
    remote: { sha: REMOTE, branch: 'aria-feature-continuation' },
    gap: { aheadBy: 0, behindBy: 3, status: 'behind' },
  });
  assert.match(text, /Build: 0123456 · branch aria-feature-continuation · sumber git/);
  assert.match(text, /server 3 commit di belakang/);
  assert.match(text, /yt-dlp: TIDAK DITEMUKAN → jalankan npm install/);
  assert.match(text, /FFmpeg: ffmpeg version 7\.1 \(ffmpeg\)/);
  assert.match(text, /Disk bebas: 1234 MB/);
  assert.match(text, /Dalam pengembangan/);
  for (const command of ['.play', '.tiktok', '.bratpjg', '.hdv', '.ytmusicsearch']) assert.ok(text.includes(command), `${command} harus terlihat di daftar`);
  assert.ok(!/token|api[_ ]?key/i.test(text), 'laporan tidak boleh menyebut rahasia');
});

test('syncVerdict menyebut GitHub tidak terjangkau dan build yang sudah terbaru', () => {
  assert.match(syncVerdict({ localSha: LOCAL, remoteSha: '' }), /GitHub tidak terjangkau/);
  assert.match(syncVerdict({ localSha: LOCAL, remoteSha: LOCAL }), /sudah terbaru/);
  assert.match(syncVerdict({ localSha: '', remoteSha: REMOTE }), /build lokal tidak terbaca/);
  assert.match(syncVerdict({ localSha: LOCAL, remoteSha: REMOTE }), /git pull --ff-only/);
});

test('fetchRemoteTip dan fetchSyncGap memakai API GitHub tanpa mengirim kredensial', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), headers: options?.headers });
    if (String(url).includes('/compare/')) return new Response(JSON.stringify({ commits: [{ sha: REMOTE }], ahead_by: 0, behind_by: 2, status: 'behind' }), { status: 200 });
    return new Response(JSON.stringify({ sha: REMOTE, commit: { message: 'Fix download handlers\nbody' } }), { status: 200 });
  };
  const remote = await fetchRemoteTip({ fetchImpl, branch: 'aria-feature-continuation' });
  assert.equal(remote.sha, REMOTE);
  assert.equal(remote.message, 'Fix download handlers');
  const gap = await fetchSyncGap({ localSha: LOCAL, remoteSha: REMOTE, fetchImpl });
  assert.deepEqual(gap, { aheadBy: 0, behindBy: 2, status: 'behind' });
  assert.ok(calls.every(call => !Object.keys(call.headers).some(key => /authorization/i.test(key))), 'cek publik tidak mengirim token');
  await assert.rejects(() => fetchRemoteTip({ fetchImpl: async () => new Response('nope', { status: 500 }) }), /HTTP 500/);
  assert.equal(await fetchSyncGap({ localSha: '', remoteSha: REMOTE, fetchImpl }), null);
});

test('installStatusReport tetap berisi pesan jujur saat GitHub tidak bisa dihubungi', async () => {
  const restore = setSelfCheckHooksForTest({ run: binary => (binary === 'ffmpeg' ? 'ffmpeg version 6.0' : ''), statfsSync: () => ({ bsize: 4096, bavail: 1000 }), fetchImpl: async () => new Response('rate limited', { status: 403 }) });
  try {
    const text = await installStatusReport({ build: { sha: LOCAL, branch: 'aria-feature-continuation', source: 'git' } });
    assert.match(text, /GitHub tidak terjangkau/);
    assert.match(text, /FFmpeg: ffmpeg version 6\.0/);
    assert.match(text, new RegExp(MEDIA_COMMANDS[0]));
  } finally { restore(); }
});
