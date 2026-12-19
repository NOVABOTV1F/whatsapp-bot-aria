import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import sharp from 'sharp';

const MAX_INPUT = 80 * 1024 * 1024;
const MAX_OUTPUT = 45 * 1024 * 1024;
const MAX_SECONDS = 180;
const esc = value => String(value || '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' }[c]));

function run(file, args, timeout = 480000) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => { child.kill('SIGTERM'); }, timeout);
    child.stderr.on('data', chunk => { if (stderr.length < 12000) stderr += chunk.toString(); });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else { const detail = stderr.trim().slice(-700); reject(new Error(detail || (code === null ? `Pemrosesan media dihentikan (${signal || 'sinyal sistem'}). Kurangi durasi atau ukuran file.` : `FFmpeg berhenti dengan kode ${code} tanpa rincian. Coba audio lebih kecil/pendek; cek ruang disk dan memori server.`))); }
    });
  });
}

function inspect(file) {
  const result = spawnSync(process.env.FFPROBE_PATH || 'ffprobe', ['-v','error','-show_entries','format=duration','-show_entries','stream=codec_type','-of','json',file], { encoding:'utf8', timeout:15000, maxBuffer:1024*1024 });
  if (result.error) throw new Error(result.error.code === 'ENOENT' ? 'ffprobe tidak tersedia di server.' : 'Audio tidak bisa diperiksa.');
  if (result.status !== 0) throw new Error('File audio tidak valid atau formatnya tidak didukung.');
  const data = JSON.parse(result.stdout || '{}');
  const duration = Number(data.format?.duration);
  if (!data.streams?.some(stream => stream.codec_type === 'audio') || !Number.isFinite(duration) || duration <= 0) throw new Error('Audio tidak ditemukan di file.');
  if (duration > MAX_SECONDS) throw new Error(`Durasi musik maksimal ${MAX_SECONDS} detik agar video bisa diproses dengan aman.`);
  return duration;
}

function backgroundSvg(title, artist) {
  const t = esc(String(title || 'Musikmu').slice(0, 52));
  const a = esc(String(artist || 'ARIA MUSIC VISUALIZER').slice(0, 48));
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="576" height="1024" viewBox="0 0 576 1024"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#080b20"/><stop offset=".48" stop-color="#162247"/><stop offset="1" stop-color="#311d50"/></linearGradient><radialGradient id="glow"><stop stop-color="#b446ff" stop-opacity=".55"/><stop offset="1" stop-color="#2d164e" stop-opacity="0"/></radialGradient></defs><rect width="576" height="1024" fill="url(#g)"/><circle cx="282" cy="480" r="330" fill="url(#glow)"/><circle cx="72" cy="165" r="2" fill="#a5efff"/><circle cx="470" cy="228" r="3" fill="#f7b3ff"/><circle cx="97" cy="765" r="2" fill="#f7b3ff"/><circle cx="511" cy="825" r="2" fill="#a5efff"/><path d="M60 310h456M60 716h456" stroke="#a7c5ff" stroke-opacity=".15"/><text x="288" y="190" text-anchor="middle" fill="#9deaff" font-family="sans-serif" font-size="20" letter-spacing="7">ARIA • MUSIC VIDEO</text><text x="288" y="270" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="30" font-weight="700">${t}</text><text x="288" y="311" text-anchor="middle" fill="#d1c9f4" font-family="sans-serif" font-size="17">${a}</text><text x="288" y="790" text-anchor="middle" fill="#e4ddff" font-family="sans-serif" font-size="15" letter-spacing="3">VISUALIZER • SYNCED TO YOUR MUSIC</text><text x="288" y="840" text-anchor="middle" fill="#8da3d4" font-family="sans-serif" font-size="13">Audio asli dipertahankan di video</text></svg>`);
}

export async function createMusicAnimation(audioBuffer, { title = 'Musikmu', artist = '', tempRoot = os.tmpdir() } = {}) {
  const input = Buffer.from(audioBuffer || []);
  if (!input.length || input.length > MAX_INPUT) throw new Error('Kirim file audio maksimal 80 MB.');
  const dir = await fs.mkdtemp(path.join(tempRoot, 'aria-gtmp3-'));
  try {
    const source = path.join(dir, 'source.audio'), background = path.join(dir, 'background.png'), output = path.join(dir, 'music.mp4');
    await fs.writeFile(source, input, { mode: 0o600 });
    const audioDuration = inspect(source);
    await sharp(backgroundSvg(title, artist)).png().toFile(background);
    await run(process.env.FFMPEG_PATH || 'ffmpeg', [
      '-hide_banner','-loglevel','error','-y','-loop','1','-framerate','24','-i',background,'-i',source,
      '-filter_complex','[1:a]showspectrum=s=384x240:mode=combined:slide=scroll:color=rainbow:scale=log:fscale=log:fps=15,format=rgba[spec];[0:v][spec]overlay=(W-w)/2:390,format=yuv420p[v]',
      '-map','[v]','-map','1:a:0','-shortest','-r','15','-c:v','libx264','-preset','ultrafast','-crf','27','-threads','2','-c:a','aac','-b:a','128k','-movflags','+faststart','-t',audioDuration.toFixed(3),output
    ], 240000);
    const stat = await fs.stat(output);
    if (!stat.size || stat.size > MAX_OUTPUT) throw new Error('Video hasil melebihi batas WhatsApp 45 MB. Coba kirim lagu yang lebih pendek.');
    return { buffer: await fs.readFile(output), title: String(title || 'Musikmu').slice(0, 80), duration: inspect(output), mime: 'video/mp4' };
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('FFmpeg/ffprobe tidak tersedia di server.');
    if (/No such filter|showspectrum/i.test(String(error.message))) throw new Error('FFmpeg server belum mendukung filter visual musik (showspectrum).');
    throw error;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
