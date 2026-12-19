const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const SAFE_HOST = host => host === 'i.ytimg.com' || host.endsWith('.tiktokcdn.com');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function thumbnailBuffer(url, fetcher) {
  let parsed;
  try { parsed = new URL(String(url || '')); } catch { return null; }
  if (parsed.protocol !== 'https:' || !SAFE_HOST(parsed.hostname.toLowerCase())) return null;
  let response;
  try { response = await fetcher(parsed.href, { signal: AbortSignal.timeout(10000), redirect: 'error' }); }
  catch { return null; }
  if (!response.ok || !/^image\/(?:jpeg|png|webp)$/i.test(response.headers.get('content-type') || '')) return null;
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_IMAGE_BYTES) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks = []; let bytes = 0;
  try {
    while (true) { const { done, value } = await reader.read(); if (done) break; bytes += value.length; if (bytes > MAX_IMAGE_BYTES) { await reader.cancel(); return null; } chunks.push(Buffer.from(value)); }
  } catch { return null; }
  return bytes > 0 ? Buffer.concat(chunks, bytes) : null;
}

export async function sendSearchResults(sock, jid, rows, { quoted, fetcher = globalThis.fetch, delayMs = 250, source = 'Hasil pencarian' } = {}) {
  if (!Array.isArray(rows) || !rows.length) {
    await sock.sendMessage(jid, { text: 'Tidak ada hasil yang cocok.' }, quoted ? { quoted } : undefined);
    return 0;
  }
  let sent = 0;
  for (const [index, row] of rows.slice(0, 20).entries()) {
    const title = String(row?.title || 'Tanpa judul').replace(/[\u0000-\u001f]/g, ' ').slice(0, 240);
    const channel = String(row?.channel || row?.artist || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 100);
    const url = String(row?.url || (row?.id ? `https://www.youtube.com/watch?v=${encodeURIComponent(row.id)}` : '')).slice(0, 500);
    const caption = `${source} ${index + 1}/${rows.length}\n${title}${channel ? `\n${channel}` : ''}${url ? `\n${url}` : ''}`.slice(0, 1000);
    const image = await thumbnailBuffer(row?.thumbnail, fetcher);
    if (image) await sock.sendMessage(jid, { image, caption }, quoted ? { quoted } : undefined);
    else await sock.sendMessage(jid, { text: caption }, quoted ? { quoted } : undefined);
    sent++;
    if (delayMs > 0 && index < rows.length - 1) await sleep(delayMs);
  }
  return sent;
}
