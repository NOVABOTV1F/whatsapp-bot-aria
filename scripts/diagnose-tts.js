import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

let passed = false;
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aria-tts-check-'));
try {
  try {
    const { EdgeTTS } = await import('node-edge-tts');
    const output = path.join(dir, 'edge.mp3');
    const tts = new EdgeTTS({ voice: String(process.env.STORY_VIDEO_TTS_VOICE || 'id-ID-GadisNeural').trim(), lang: 'id-ID', outputFormat: 'audio-24khz-96kbitrate-mono-mp3', timeout: 20000 });
    await tts.ttsPromise('Tes suara bahasa Indonesia.', output);
    const stat = await fs.stat(output);
    if (stat.size > 1000) { console.log('PASS Edge TTS: suara bahasa Indonesia berhasil dibuat.'); passed = true; }
    else throw new Error('hasil audio kosong');
  } catch (error) { console.log(`FAIL Edge TTS: ${String(error?.message || 'layanan tidak menjawab').replace(/[\r\n]+/g, ' ').slice(0, 180)}`); }
  if (!passed) {
    try {
      const url = new URL('https://translate.google.com/translate_tts');
      for (const [key, value] of Object.entries({ ie: 'UTF-8', q: 'Tes suara bahasa Indonesia.', tl: 'id', client: 'tw-ob', ttsspeed: '1' })) url.searchParams.set(key, value);
      const response = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0', accept: 'audio/mpeg' }, signal: AbortSignal.timeout(15000) });
      const audio = Buffer.from(await response.arrayBuffer());
      if (response.ok && String(response.headers.get('content-type') || '').toLowerCase().includes('audio/') && audio.length > 512) { console.log('PASS Google TTS: suara bahasa Indonesia cadangan tersambung.'); passed = true; }
      else console.log(`FAIL Google TTS: HTTP ${response.status} atau respons bukan audio.`);
    } catch (error) { console.log(`FAIL Google TTS: ${String(error?.message || 'layanan tidak menjawab').replace(/[\r\n]+/g, ' ').slice(0, 180)}`); }
  }
  if (!passed) {
    for (const binary of ['espeak-ng', 'espeak']) {
      try { const { spawnSync } = await import('node:child_process'); const result = spawnSync(binary, ['--version'], { encoding: 'utf8', timeout: 3000 }); if (!result.error && result.status === 0) { console.log(`PASS TTS lokal: ${binary} tersedia.`); passed = true; break; } } catch {}
    }
  }
  if (!passed) { console.error('NEEDS CONFIGURATION: server tidak dapat mencapai TTS online dan tidak memiliki espeak-ng/espeak. Perbaiki akses HTTPS atau pasang espeak-ng di image/container.'); process.exitCode = 1; }
} finally { await fs.rm(dir, { recursive: true, force: true }).catch(() => {}); }
