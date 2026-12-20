import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundled = path.join(root, 'vendor', 'bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
function run(binary, args = ['--version']) {
  const result = spawnSync(binary, args, { encoding: 'utf8', timeout: 5000, windowsHide: true });
  if (result.error || result.status !== 0) return null;
  return String(result.stdout || result.stderr || '').trim().split(/\r?\n/)[0];
}
function check(label, candidates, required) {
  for (const [binary, args] of candidates) {
    const version = run(binary, args);
    if (version) { console.log(`OK  ${label}: ${binary} (${version})`); return true; }
  }
  console.log(`${required ? 'MISSING' : 'OPTIONAL'} ${label}: tidak ditemukan`);
  return false;
}
let failed = false;
failed ||= !check('yt-dlp', [[process.env.YT_DLP_PATH || bundled], ['yt-dlp']], true);
failed ||= !check('FFmpeg', [[process.env.FFMPEG_PATH || 'ffmpeg', ['-version']]], true);
failed ||= !check('FFprobe', [[process.env.FFPROBE_PATH || 'ffprobe', ['-version']]], true);
let hasTts = false;
try { await import('node-edge-tts'); console.log('OK  TTS online: node-edge-tts terpasang (voice Indonesia tanpa API key).'); hasTts = true; } catch {}
if (!hasTts) hasTts = check('TTS lokal (narasi cerita)', [['espeak-ng'], ['espeak']], false);
if (!hasTts) { console.log('MISSING TTS: video cerita tidak akan dikirim tanpa suara. Pasang node-edge-tts lewat npm ci atau espeak-ng.'); failed = true; }
const caPaths = [process.env.SSL_CERT_FILE, process.env.CURL_CA_BUNDLE, process.env.REQUESTS_CA_BUNDLE, '/etc/ssl/certs/ca-certificates.crt', '/etc/pki/tls/certs/ca-bundle.crt'].filter(Boolean);
const ca = caPaths.find(p => { try { return fs.statSync(p).isFile() && fs.accessSync(p, fs.constants.R_OK) === undefined; } catch { return false; } });
if (ca) console.log(`OK  CA certificate bundle: ${ca}`);
else { console.log('MISSING CA certificate bundle: pasang ca-certificates agar HTTPS tetap diverifikasi.'); failed = true; }
if (failed) {
  console.log('Debian/Ubuntu (butuh root, jika memilih TTS lokal): apt-get update && apt-get install -y ca-certificates ffmpeg espeak-ng');
  console.log('npm ci memasang dependensi Node.js dan yt-dlp, bukan paket sistem.');
  process.exitCode = 1;
}
