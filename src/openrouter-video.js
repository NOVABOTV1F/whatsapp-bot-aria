const ALLOWED_ORIGINS = new Set(['https://openrouter.ai', 'https://eu.openrouter.ai', 'https://us.openrouter.ai']);
const MAX_CLIP_BYTES = 35 * 1024 * 1024;
let testHooks = {};

export function setOpenRouterVideoTestHooks(hooks = {}) {
  const previous = testHooks;
  testHooks = { ...hooks };
  return () => { testHooks = previous; };
}

function configuredOrigin() {
  const origin = String(process.env.OPENROUTER_API_ORIGIN || 'https://openrouter.ai').replace(/\/$/, '');
  if (!ALLOWED_ORIGINS.has(origin)) throw new Error('OPENROUTER_API_ORIGIN harus openrouter.ai, eu.openrouter.ai, atau us.openrouter.ai.');
  return origin;
}
function safeApiUrl(raw, origin) {
  let url;
  try { url = new URL(String(raw || '')); } catch { throw new Error('OpenRouter mengembalikan URL job video yang tidak valid.'); }
  if (url.origin !== origin || !url.pathname.startsWith('/api/v1/videos/')) throw new Error('URL job video OpenRouter tidak cocok dengan host resmi yang dikonfigurasi.');
  return url.href;
}
function apiError(data, fallback) {
  const text = String(data?.error?.message || data?.message || data?.error || fallback || 'permintaan ditolak')
    .replace(/Bearer\s+\S+/gi, '[token]').replace(/https?:\/\/\S+/g, '[URL]').replace(/[\r\n\t]+/g, ' ').trim();
  return text.slice(0, 220) || fallback;
}
async function readLimited(response, maxBytes) {
  const length = Number(response.headers.get('content-length') || 0);
  if (length > maxBytes) throw new Error(`Klip AI melewati batas ${Math.floor(maxBytes / 1024 / 1024)} MB.`);
  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > maxBytes) throw new Error('Klip video kosong atau terlalu besar.');
    return buffer;
  }
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new Error(`Klip AI melewati batas ${Math.floor(maxBytes / 1024 / 1024)} MB.`); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock?.(); }
  if (!size) throw new Error('Klip video kosong.');
  return Buffer.concat(chunks, size);
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Submit, poll, and download a generated MP4 using OpenRouter's async video API. */
export async function generateOpenRouterClip({ prompt, model = process.env.STORY_VIDEO_VIDEO_MODEL || 'google/veo-3.1-lite', duration = 8, resolution = '720p', aspectRatio = '9:16', maxWaitMs = 420000, onStatus = async () => {} } = {}) {
  if (testHooks.generate) return testHooks.generate({ prompt, model, duration, resolution, aspectRatio, maxWaitMs, onStatus });
  const key = String(process.env.OPENROUTER_API_KEY || '').trim();
  if (!key) throw new Error('Isi OPENROUTER_API_KEY di .env privat untuk membuat animasi video 3D AI.');
  if (!prompt || String(prompt).trim().length < 20) throw new Error('Prompt animasi video terlalu pendek.');
  if (![4, 6, 8].includes(Number(duration))) throw new Error('Durasi satu klip harus 4, 6, atau 8 detik.');
  const origin = configuredOrigin(), headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const submit = await fetch(`${origin}/api/v1/videos`, {
    method: 'POST', headers, redirect: 'manual',
    body: JSON.stringify({ model, prompt: String(prompt).slice(0, 4000), duration: Number(duration), resolution, aspect_ratio: aspectRatio, generate_audio: false }),
    signal: AbortSignal.timeout(45000),
  });
  if (submit.status !== 202 && !submit.ok) {
    const body = await submit.json().catch(() => ({}));
    throw new Error(`OpenRouter menolak pembuatan video (HTTP ${submit.status}): ${apiError(body, 'cek saldo, model video, dan parameter 9:16/720p')}`);
  }
  const job = await submit.json().catch(() => null);
  const jobId = String(job?.id || '');
  const pollUrl = safeApiUrl(job?.polling_url, origin);
  if (!/^[\w.-]{3,120}$/.test(jobId)) throw new Error('OpenRouter belum mengembalikan ID job video yang valid.');
  const deadline = Date.now() + maxWaitMs;
  let status = String(job?.status || 'pending'), latest = job;
  await onStatus({ jobId, status, progress: Number(job?.progress) || 0 });
  while (!['completed', 'failed', 'cancelled', 'expired'].includes(status)) {
    if (Date.now() >= deadline) throw new Error('OpenRouter masih memproses video setelah batas waktu 7 menit. Coba lagi nanti.');
    await sleep(15000);
    const response = await fetch(pollUrl, { headers: { Authorization: `Bearer ${key}` }, redirect: 'manual', signal: AbortSignal.timeout(45000) });
    if (response.status === 429) {
      const wait = Math.min(30000, Math.max(15000, Number(response.headers.get('retry-after') || 0) * 1000));
      await sleep(wait);
      continue;
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(`Gagal memeriksa job video OpenRouter (HTTP ${response.status}): ${apiError(body, 'coba lagi nanti')}`);
    }
    latest = await response.json().catch(() => null);
    status = String(latest?.status || '');
    if (!['pending', 'in_progress', 'completed', 'failed', 'cancelled', 'expired'].includes(status)) throw new Error('Status job video OpenRouter tidak dikenali.');
    await onStatus({ jobId, status, progress: Number(latest?.progress) || 0, detail: String(latest?.status_detail || '') });
    if (status === 'failed' || status === 'cancelled' || status === 'expired') throw new Error(`Pembuatan video OpenRouter ${status}: ${apiError(latest, 'model menolak job')}`);
  }
  const contentUrl = safeApiUrl(latest?.unsigned_urls?.[0], origin);
  if (!new URL(contentUrl).pathname.endsWith(`/videos/${jobId}/content`)) throw new Error('Link unduhan video tidak cocok dengan ID job.');
  const download = await fetch(contentUrl, { headers: { Authorization: `Bearer ${key}` }, redirect: 'manual', signal: AbortSignal.timeout(90000) });
  if (!download.ok) {
    const body = await download.json().catch(() => ({}));
    throw new Error(`Unduhan klip video gagal (HTTP ${download.status}): ${apiError(body, 'coba lagi nanti')}`);
  }
  const mime = String(download.headers.get('content-type') || '').toLowerCase();
  if (mime && !mime.includes('video/mp4') && !mime.includes('application/octet-stream')) throw new Error('OpenRouter tidak mengembalikan MP4 untuk klip video.');
  const buffer = await readLimited(download, MAX_CLIP_BYTES);
  if (buffer.length < 1024 || buffer.subarray(4, 8).toString() !== 'ftyp') throw new Error('File dari OpenRouter bukan MP4 yang valid.');
  return { buffer, model: String(latest?.model || model), usage: latest?.usage || null, jobId };
}
