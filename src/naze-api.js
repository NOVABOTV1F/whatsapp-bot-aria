import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const BASE = 'https://naze.dev/api/v1';
const MAX_BYTES = 25 * 1024 * 1024;
const TIMEOUT = 45000;

function privateIp(ip) {
  if (isIP(ip) === 4) {
    const a = ip.split('.').map(Number);
    return a[0] === 0 || a[0] === 10 || a[0] === 127 || a[0] >= 224 ||
      (a[0] === 169 && a[1] === 254) || (a[0] === 172 && a[1] >= 16 && a[1] <= 31) ||
      (a[0] === 192 && a[1] === 168) || (a[0] === 100 && a[1] >= 64 && a[1] <= 127);
  }
  if (isIP(ip) === 6) {
    const x = ip.toLowerCase();
    return x === '::' || x === '::1' || x.startsWith('fc') || x.startsWith('fd') ||
      x.startsWith('fe8') || x.startsWith('fe9') || x.startsWith('fea') || x.startsWith('feb') || x.startsWith('::ffff:');
  }
  return true;
}

export function nazeConfigured() { return Boolean(process.env.NAZE_API_KEY?.trim()); }
function headers(extra={}) {
  const key = process.env.NAZE_API_KEY?.trim();
  if (!key) throw new Error('Isi NAZE_API_KEY di .env server (jangan kirim key ke chat atau repository).');
  return { 'x-api-key': key, ...extra };
}
function apiUrl(path, params) {
  const u = new URL(`${BASE}/${path}`);
  for (const [k,v] of Object.entries(params)) u.searchParams.set(k, v);
  return u;
}
async function request(url, init={}) {
  try {
    const r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT) });
    if (!r.ok) {
      if (r.status === 401 || r.status === 403) throw new Error('API key NaZe tidak diterima/akses endpoint tidak diizinkan.');
      if (r.status === 429) throw new Error('Batas request NaZe tercapai; coba lagi nanti.');
      let detail=''; try { detail=(await r.text()).slice(0,300).replace(/[\r\n\t]+/g,' ').trim(); } catch {}
      const hint=r.status===400?'URL atau input ditolak oleh endpoint.':r.status>=500?'Server NaZe bermasalah; coba ulang nanti.':'';
      throw new Error(`Layanan NaZe merespons HTTP ${r.status}.${hint?` ${hint}`:''}${detail?` Detail: ${detail}`:''}`);
    }
    return r;
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new Error('Permintaan NaZe timeout.');
    if (e instanceof TypeError) throw new Error('Tidak dapat menghubungi layanan NaZe.');
    throw e;
  }
}
async function readLimited(response, max=MAX_BYTES) {
  const length = Number(response.headers.get('content-length') || 0);
  if (length > max) throw new Error('Hasil lebih besar dari batas 25 MB.');
  if (!response.body) throw new Error('Respons layanan kosong.');
  const chunks=[]; let total=0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > max) { await response.body.cancel().catch(()=>{}); throw new Error('Hasil lebih besar dari batas 25 MB.'); }
    chunks.push(chunk);
  }
  if (!total) throw new Error('Respons layanan kosong.');
  return Buffer.concat(chunks,total);
}
function findMediaUrl(value, kind, depth=0) {
  if (depth > 6 || value == null) return null;
  if (typeof value === 'string') {
    if (/^https:\/\//i.test(value) && /\.(mp4|m4v|webm|mp3|m4a|aac|wav|ogg|png|jpe?g|webp)(?:[?#]|$)/i.test(value)) return value;
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) { const u=findMediaUrl(item,kind,depth+1); if(u) return u; }
    return null;
  }
  if (typeof value !== 'object') return null;
  const preferred = kind === 'video' ? ['video','mp4','download','downloadurl','url','link','src'] :
    kind === 'audio' ? ['audio','mp3','download','downloadurl','url','link','src'] : ['image','imageurl','url','link','src'];
  for (const k of preferred) for (const [key,val] of Object.entries(value)) if (key.toLowerCase().includes(k)) { const u=findMediaUrl(val,kind,depth+1); if(u) return u; }
  for (const val of Object.values(value)) { const u=findMediaUrl(val,kind,depth+1); if(u) return u; }
  return null;
}
async function getPublicMedia(url, kind) {
  let parsed; try { parsed = new URL(url); } catch { throw new Error('API memberi tautan media yang tidak valid.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('API memberi tautan non-HTTPS yang ditolak.');
  let ips; try { ips = isIP(parsed.hostname) ? [{address:parsed.hostname}] : await lookup(parsed.hostname,{all:true}); } catch { throw new Error('Host hasil media tidak bisa diverifikasi.'); }
  if (!ips.length || ips.some(x=>privateIp(x.address))) throw new Error('Host hasil media diblokir demi keamanan server.');
  const r=await request(parsed,{headers:{'user-agent':'AriaBot/1.0'}});
  const mime=(r.headers.get('content-type')||'').split(';')[0].toLowerCase();
  const allowed=kind==='video'?['video/mp4','video/webm','video/quicktime']:kind==='audio'?['audio/mpeg','audio/mp4','audio/aac','audio/wav','audio/ogg']:['image/png','image/jpeg','image/webp'];
  if (!allowed.includes(mime)) throw new Error(`Format hasil tidak sesuai (${mime||'unknown'}); endpoint belum memberi file ${kind} yang bisa dikirim.`);
  return {buffer:await readLimited(r),mime};
}
async function callForMedia(route,params,kind,method='GET') {
  const url=apiUrl(route,params);
  const r=await request(url,{method,headers:headers(method==='POST'?{'content-type':'application/json'}:{})});
  const mime=(r.headers.get('content-type')||'').split(';')[0].toLowerCase();
  const allowed=kind==='video'?['video/mp4','video/webm','video/quicktime']:kind==='audio'?['audio/mpeg','audio/mp4','audio/aac','audio/wav','audio/ogg']:['image/png','image/jpeg','image/webp'];
  if (allowed.includes(mime)) return {buffer:await readLimited(r),mime};
  const bytes=await readLimited(r,2*1024*1024);
  let body; try { body=JSON.parse(bytes.toString('utf8')); } catch { throw new Error('Respons NaZe bukan file media atau JSON berisi tautan file yang dikenali.'); }
  const mediaUrl=findMediaUrl(body,kind);
  if (!mediaUrl) throw new Error('Respons NaZe tidak berisi URL file media yang dikenali; perlu cek schema API.');
  return getPublicMedia(mediaUrl,kind);
}

export async function generateImage(prompt) {
  const text=String(prompt||'').trim();
  if (!text) throw new Error('Format: .genefoto <deskripsi gambar>.');
  if (text.length>1000) throw new Error('Prompt gambar maksimal 1.000 karakter.');
  return callForMedia('ai/aiseek/image',{prompt:text},'image','POST');
}
export async function downloadNazeVideo(sourceUrl) {
  const url=validSource(sourceUrl);
  return callForMedia('download/9xbuddy',{url},'video','GET');
}
export async function downloadNazeMp3(sourceUrl) {
  const url=validSource(sourceUrl);
  const result=await callForMedia('download/y2meta/mp3',{url,quality:'128'},'audio','GET');
  if (result.mime==='audio/mpeg') return result;
  throw new Error(`Endpoint MP3 mengembalikan format ${result.mime||'tidak dikenali'}, bukan MP3.`);
}
export function validSource(raw) {
  let u; try { u=new URL(String(raw||'')); } catch { throw new Error('Berikan URL TikTok/YouTube/X yang valid.'); }
  if (u.protocol!=='https:' || u.username || u.password) throw new Error('Hanya URL HTTPS publik tanpa kredensial.');
  const host=u.hostname.toLowerCase();
  if (!/(^|\.)(youtube\.com|youtu\.be|m\.youtube\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com|twitter\.com|x\.com)$/i.test(host)) throw new Error('Host yang didukung: YouTube, TikTok, Twitter/X.');
  return u.href;
}
