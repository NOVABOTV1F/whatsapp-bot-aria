import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInfo, describeBuild, shortSha } from './build-info.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = { owner: 'NOVABOTV1F', repo: 'whatsapp-bot-aria' };
export const DEFAULT_BRANCH = 'aria-feature-continuation';
export const MEDIA_COMMANDS = ['.play', '.tt/.tiktok', '.lirik', '.ig', '.fb', '.gtmp3', '.ytmch', '.ytscan/.ytmusicsearch/.ytmsearch', '.ttsearch/.ttsch', '.brat', '.bratpjg', '.hd', '.hdv', '.sa', '.tad', '.sticker'];

function bundledBinary(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  return path.join(repoRoot, 'vendor', 'bin', exe);
}

function defaultRun(binary, args) {
  try {
    const result = spawnSync(binary, args, { encoding: 'utf8', timeout: 6000, windowsHide: true });
    if (result.error || result.status !== 0) return '';
    return String(result.stdout || result.stderr || '').trim().split(/\r?\n/)[0].slice(0, 60);
  } catch { return ''; }
}

let hooks = { run: defaultRun, fetchImpl: (...args) => globalThis.fetch(...args), statfsSync: fs.statfsSync };
/** Hook tes: pengganti eksekusi binary, fetch GitHub, dan pembacaan disk. Mengembalikan fungsi restore. */
export function setSelfCheckHooksForTest(overrides = {}) {
  const previous = { ...hooks };
  hooks = { ...hooks, ...overrides };
  return () => { hooks = previous; };
}

function probe(candidates, run) {
  for (const [binary, args] of candidates) {
    if (!binary) continue;
    const version = run(binary, args);
    if (version) {
      const label = String(binary).startsWith('/') ? (path.relative(repoRoot, binary) || binary) : binary;
      return { ok: true, binary: label, version };
    }
  }
  return { ok: false, binary: '', version: '' };
}

/** Cek binary media + ruang disk tanpa membuka jaringan. */
export function mediaToolStatus({ run = hooks.run, env = process.env, statfsSync = hooks.statfsSync, dataDir = path.join(repoRoot, 'data') } = {}) {
  const ytCandidates = [[env.YT_DLP_PATH || bundledBinary('yt-dlp'), ['--version']], ['yt-dlp', ['--version']]];
  const ffmpegCandidates = [[env.FFMPEG_PATH || 'ffmpeg', ['-version']], ['/usr/bin/ffmpeg', ['-version']]];
  const ffprobeCandidates = [[env.FFPROBE_PATH || 'ffprobe', ['-version']], ['/usr/bin/ffprobe', ['-version']]];
  let diskFreeMB = null;
  try {
    const info = typeof statfsSync === 'function' ? statfsSync(dataDir) : null;
    if (info && Number.isFinite(Number(info.bsize)) && Number.isFinite(Number(info.bavail))) diskFreeMB = Math.max(0, Math.round(Number(info.bavail) * Number(info.bsize) / 1e6));
  } catch { /* folder data belum ada */ }
  return { ytDlp: probe(ytCandidates, run), ffmpeg: probe(ffmpegCandidates, run), ffprobe: probe(ffprobeCandidates, run), diskFreeMB };
}

async function githubJson(url, { fetchImpl = hooks.fetchImpl, timeoutMs = 8000 } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('fetch tidak tersedia di runtime ini');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'aria-whatsapp-bot-selfcheck' }, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally { clearTimeout(timer); }
}

export async function fetchRemoteTip({ branch = DEFAULT_BRANCH, ...options } = {}) {
  const data = await githubJson(`https://api.github.com/repos/${REPO.owner}/${REPO.repo}/commits/${encodeURIComponent(branch)}`, options);
  const sha = String(data?.sha || '').toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('respons GitHub tidak memuat SHA');
  return { sha, branch, message: String(data?.commit?.message || '').split(/\r?\n/)[0].slice(0, 90) };
}

/** Selisih commit build yang jalan vs branch GitHub; null kalau tidak bisa dipastikan. */
export async function fetchSyncGap({ localSha, remoteSha, ...options } = {}) {
  if (!/^[0-9a-f]{6,40}$/.test(String(localSha || ''))) return null;
  try {
    const data = await githubJson(`https://api.github.com/repos/${REPO.owner}/${REPO.repo}/compare/${String(localSha).trim()}...${String(remoteSha).trim()}`, options);
    if (!data || !Array.isArray(data.commits)) return null;
    return { aheadBy: Number(data.ahead_by || 0), behindBy: Number(data.behind_by || 0), status: String(data.status || '') };
  } catch { return null; }
}

export function syncVerdict({ localSha, remoteSha, gap } = {}) {
  const local = shortSha(localSha), remote = shortSha(remoteSha);
  if (!remote) return 'GitHub tidak terjangkau, jadi status sinkronisasi belum bisa dipastikan';
  if (!local) return `tip GitHub ${remote} (build lokal tidak terbaca; bandingkan manual dengan git rev-parse HEAD)`;
  if (local === remote) return `tip GitHub ${remote} → build yang jalan sudah terbaru`;
  if (gap && gap.behindBy > 0) return `tip GitHub ${remote} → server ${gap.behindBy} commit di belakang (git pull + npm install + restart)`;
  if (gap && gap.aheadBy > 0) return `tip GitHub ${remote} → build lokal ${local} punya ${gap.aheadBy} commit yang belum ada di GitHub`;
  if (gap?.status) return `tip GitHub ${remote} → build lokal ${local} status ${gap.status}`;
  return `tip GitHub ${remote} ≠ build lokal ${local} (selisih detail tidak dapat diperiksa) → aman: git pull --ff-only lalu restart`;
}

function toolLine(label, tool, fix) {
  return tool?.ok ? `${label}: ${tool.version} (${tool.binary})` : `${label}: TIDAK DITEMUKAN → ${fix}`;
}

/** Satu blok ringkasan untuk perintah .versi. Tidak pernah menampilkan nilai env rahasia. */
export function describeInstallStatus({ build = buildInfo(), tools, remote, gap, startedLabel = '' } = {}) {
  const lines = [describeBuild(build)];
  lines.push(`Branch acuan: ${remote?.branch || DEFAULT_BRANCH} → ${syncVerdict({ localSha: build?.sha, remoteSha: remote?.sha, gap })}`);
  lines.push(toolLine('yt-dlp', tools?.ytDlp, 'jalankan npm install di folder bot (postinstall memasang yt-dlp resmi + cek SHA-256), atau pasang yt-dlp sistem lalu set YT_DLP_PATH'));
  lines.push(toolLine('FFmpeg', tools?.ffmpeg, 'sudo apt-get install -y ffmpeg'));
  lines.push(toolLine('FFprobe', tools?.ffprobe, 'sudo apt-get install -y ffmpeg'));
  lines.push(`Disk bebas: ${tools?.diskFreeMB == null ? 'tidak terbaca' : `${tools.diskFreeMB} MB`} · RAM bebas: ${Math.round(os.freemem() / 1024 / 1024)} MB · Node ${process.version}`);
  lines.push(`Perintah media aktif di build ini: ${MEDIA_COMMANDS.join(' ')}`);
  if (startedLabel) lines.push(`Proses ini aktif sejak: ${startedLabel}`);
  lines.push('Bila bot membalas "Dalam pengembangan" untuk perintah di atas, server masih menjalankan kode lama: bandingkan Build di atas dengan SHA branch di GitHub, lalu git pull --ff-only + npm install + restart.');
  return lines.join('\n');
}

/** Laporan siap kirim ke chat; gagal cek remote tetap diberi pesan jujur. */
export async function installStatusReport({ build = buildInfo(), ...options } = {}) {
  const tools = mediaToolStatus(options);
  let remote = null, gap = null;
  try { remote = await fetchRemoteTip(options); gap = await fetchSyncGap({ localSha: build?.sha, remoteSha: remote.sha, ...options }); } catch { remote = null; }
  return describeInstallStatus({ build, tools, remote, gap, ...options });
}
