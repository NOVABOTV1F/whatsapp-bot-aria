import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const binDir = path.join(root, 'vendor', 'bin');
const exeName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
const target = path.join(binDir, exeName);
const timeout = 60_000;
const force = process.argv.includes('--force');

function inPath(name) {
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  return dirs.map(dir => path.join(dir, name)).find(candidate => {
    try { const stat = fsSync.statSync(candidate); return stat.isFile() && (process.platform === 'win32' || (stat.mode & 0o111) !== 0); }
    catch { return false; }
  });
}
function assetName() {
  if (process.platform === 'win32') return process.arch === 'arm64' ? 'yt-dlp_arm64.exe' : process.arch === 'x64' ? 'yt-dlp.exe' : null;
  if (process.platform === 'darwin') return 'yt-dlp_macos';
  if (process.platform !== 'linux') return null;
  // Termux uses Android's bionic libc. Do not install a glibc/musl Linux standalone binary there.
  if (process.env.PREFIX?.includes('com.termux') || process.env.TERMUX_VERSION) return null;
  if (process.arch === 'x64') return process.report?.getReport?.().header?.glibcVersionRuntime ? 'yt-dlp_linux' : 'yt-dlp_musllinux';
  if (process.arch === 'arm64') return process.report?.getReport?.().header?.glibcVersionRuntime ? 'yt-dlp_linux_aarch64' : 'yt-dlp_musllinux_aarch64';
  return null;
}
async function get(url, limitBytes = 100 * 1024 * 1024) {
  const response = await fetch(url, { headers: { 'user-agent': 'whatsapp-bot-aria dependency installer' }, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
  if (!response.ok) throw new Error(`HTTP ${response.status} saat mengunduh dependensi yt-dlp.`);
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > limitBytes) throw new Error('Ukuran binary yt-dlp melewati batas installer.');
  const data = Buffer.from(await response.arrayBuffer());
  if (!data.length || data.length > limitBytes) throw new Error('Unduhan yt-dlp kosong atau terlalu besar.');
  return data;
}
function installedVersion() {
  try {
    const check = spawnSync(target, ['--version'], { encoding: 'utf8', timeout: 10_000, windowsHide: true });
    return check.status === 0 ? String(check.stdout || '').trim() : '';
  } catch { return ''; }
}
async function install() {
  if (process.env.YT_DLP_PATH) {
    try { await fs.access(process.env.YT_DLP_PATH, fs.constants.X_OK); console.log('yt-dlp: memakai YT_DLP_PATH yang sudah disetel.'); return; }
    catch { console.warn('yt-dlp: YT_DLP_PATH disetel tetapi binary belum ditemukan; akan coba binary bawaan.'); }
  }
  const asset = assetName();
  if (!asset) {
    const system = inPath(exeName) || (process.platform === 'win32' ? inPath('yt-dlp') : null);
    if (system) { console.log(`yt-dlp: memakai binary sistem ${system} (platform tidak mendukung pemasangan otomatis).`); return; }
    console.warn('yt-dlp: pemasangan otomatis tidak didukung pada platform ini; pasang yt-dlp sistem lalu set YT_DLP_PATH bila perlu.');
    return;
  }
  let release;
  try { release = await get('https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest', 2 * 1024 * 1024).then(data => JSON.parse(data.toString('utf8'))); }
  catch (error) {
    if (installedVersion()) { console.warn(`yt-dlp: rilis terbaru tak dapat dicek; binary terpasang dipertahankan (${String(error?.message || 'jaringan').slice(0, 120)}).`); return; }
    throw error;
  }
  const latest = String(release.tag_name || '').replace(/^v/, '');
  const current = installedVersion();
  if (!force && current && current === latest) { console.log(`yt-dlp: versi terbaru sudah siap (${current}).`); return; }
  const matched = release.assets?.find(item => item.name === asset);
  const checksums = release.assets?.find(item => item.name === 'SHA2-256SUMS');
  if (!matched?.browser_download_url || !checksums?.browser_download_url) throw new Error(`Release yt-dlp ${release.tag_name || 'terbaru'} tidak menyediakan ${asset} atau SHA2-256SUMS.`);
  const [binary, sumFile] = await Promise.all([get(matched.browser_download_url), get(checksums.browser_download_url, 1024 * 1024)]);
  const checksumLine = sumFile.toString('utf8').split(/\r?\n/).find(line => line.trim().endsWith(`  ${asset}`) || line.trim().endsWith(` *${asset}`));
  const expected = checksumLine?.trim().split(/\s+/)[0]?.toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expected || '') || createHash('sha256').update(binary).digest('hex') !== expected) throw new Error('Checksum resmi binary yt-dlp tidak cocok; file dibuang.');
  await fs.mkdir(binDir, { recursive: true, mode: 0o700 });
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(temp, binary, { mode: 0o700, flag: 'wx' });
    await fs.chmod(temp, 0o700);
    await fs.rename(temp, target);
  } catch (error) { await fs.rm(temp, { force: true }).catch(() => {}); throw error; }
  console.log(`yt-dlp: ${release.tag_name} dipasang dan checksum SHA-256 terverifikasi.`);
}

install().catch(error => {
  // Media downloads remain disabled until an operator installs a valid binary; never fail normal bot install.
  console.warn(`yt-dlp: pemasangan otomatis gagal (${String(error?.message || 'error').slice(0, 180)}). .play/.tt belum bisa dipakai sampai yt-dlp tersedia.`);
  process.exitCode = 0;
});
