import sharp from 'sharp';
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


function youtubeShortUrl(row) {
  const id=String(row?.id||'');
  if(/^[A-Za-z0-9_-]{6,20}$/.test(id))return `https://youtu.be/${id}`;
  try{const url=new URL(String(row?.url||''));const videoId=url.searchParams.get('v')||(url.hostname==='youtu.be'?url.pathname.slice(1):'');if(/^[A-Za-z0-9_-]{6,20}$/.test(videoId||''))return `https://youtu.be/${videoId}`;}catch{}
  return String(row?.url||'').slice(0,80);
}

export async function sendYouTubeBatch(sock,jid,rows,{quoted,fetcher=globalThis.fetch}={}){
  const list=Array.isArray(rows)?rows.slice(0,20):[];
  if(!list.length){await sock.sendMessage(jid,{text:'Tidak ada hasil yang cocok.'},quoted?{quoted}:undefined);return 0;}
  const thumbs=new Array(list.length).fill(null);let cursor=0;
  const worker=async()=>{while(true){const index=cursor++;if(index>=list.length)return;thumbs[index]=await thumbnailBuffer(list[index]?.thumbnail,fetcher);}};
  await Promise.all(Array.from({length:Math.min(4,list.length)},()=>worker()));
  const cols=4,cellW=240,cellH=135,rowsN=Math.ceil(list.length/cols),tiles=[];
  for(let i=0;i<list.length;i++){
    let base;
    if(thumbs[i]){try{base=await sharp(thumbs[i]).rotate().resize(cellW,cellH,{fit:'cover'}).jpeg({quality:76}).toBuffer();}catch{base=null;}}
    if(!base)base=await sharp({create:{width:cellW,height:cellH,channels:3,background:'#202941'}}).jpeg({quality:70}).toBuffer();
    const badge=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="58" height="34"><rect x="2" y="2" width="54" height="30" rx="8" fill="#07111f" fill-opacity=".88"/><text x="29" y="24" text-anchor="middle" font-family="sans-serif" font-size="18" font-weight="700" fill="white">${i+1}</text></svg>`);
    const tile=await sharp(base).composite([{input:badge,left:7,top:94}]).jpeg({quality:80}).toBuffer();
    tiles.push({input:tile,left:(i%cols)*cellW,top:Math.floor(i/cols)*cellH});
  }
  const collage=await sharp({create:{width:cols*cellW,height:rowsN*cellH,channels:3,background:'#111827'}}).composite(tiles).jpeg({quality:82}).toBuffer();
  const lines=list.map((row,i)=>{const title=String(row?.title||'Tanpa judul').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,18);return `${String(i+1).padStart(2,'0')}. ${title||'Tanpa judul'} ${youtubeShortUrl(row)}`;});
  const caption=`YouTube • ${list.length} hasil (thumbnail + tautan, dikirim sekaligus)\n${lines.join('\n')}`.slice(0,1000);
  await sock.sendMessage(jid,{image:collage,caption},quoted?{quoted}:undefined);
  return list.length;
}
