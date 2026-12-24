const timeout=12000;
export async function youtubeSearch(query,limit=15){
 const q=String(query||'').trim(); if(!q)throw new Error('Kata kunci kosong.');
 const bounded=Math.max(15,Math.min(20,Number(limit)||15));
 const url=`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
 const res=await fetch(url,{headers:{'user-agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36'},signal:AbortSignal.timeout(timeout)});
 if(!res.ok)throw new Error(`YouTube HTTP ${res.status}`);
 const html=await res.text(); const match=html.match(/var ytInitialData\s*=\s*(\{.*?\});<\/script>/s)||html.match(/ytInitialData\s*=\s*(\{.*?\});/s);
 if(!match)throw new Error('YouTube tidak memberikan data hasil yang dapat dibaca.');
 const data=JSON.parse(match[1]),rows=[];
 function walk(o){if(!o||typeof o!=='object'||rows.length>=bounded)return;if(o.videoRenderer?.videoId){const v=o.videoRenderer;rows.push({id:v.videoId,title:(v.title?.runs||[]).map(x=>x.text).join(''),channel:(v.ownerText?.runs||v.shortBylineText?.runs||[]).map(x=>x.text).join(''),thumbnail:v.thumbnail?.thumbnails?.at(-1)?.url||`https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,url:`https://www.youtube.com/watch?v=${v.videoId}`});}for(const v of Object.values(o))if(Array.isArray(v))for(const x of v)walk(x);else if(v&&typeof v==='object')walk(v);}
 walk(data); return rows.filter(x=>x.id&&x.title).slice(0,bounded);
}
export async function googleSearch(query,limit=8){
 const q=String(query||'').trim();if(!q)throw new Error('Kata kunci kosong.');
 const url=`https://www.google.com/search?q=${encodeURIComponent(q)}&num=${limit}`;
 const r=await fetch(url,{headers:{'user-agent':'Mozilla/5.0 (compatible; AriaBot/1.0)'},signal:AbortSignal.timeout(timeout)});if(!r.ok)throw new Error(`Google HTTP ${r.status}`);const html=await r.text();
 const links=[...html.matchAll(/<a href="\/url\?q=(https?:[^&"]+)[^>]*>.*?<h3[^>]*>(.*?)<\/h3>/gs)].map(m=>({url:decodeURIComponent(m[1]),title:m[2].replace(/<[^>]*>/g,'').replace(/&amp;/g,'&')})).filter(x=>!x.url.includes('google.com/search')).slice(0,limit);
 return links;
}
export async function musicSearch(query){const q=String(query||'').trim();if(!q)throw new Error('Kata kunci kosong.');const url=`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=5`;const r=await fetch(url,{signal:AbortSignal.timeout(timeout)});if(!r.ok)throw Error(`Apple Search HTTP ${r.status}`);const d=await r.json();return(d.results||[]).map(x=>({title:x.trackName,artist:x.artistName,previewUrl:x.previewUrl,album:x.collectionName})).filter(x=>x.title&&x.previewUrl);}

function readTiktokItems(value, rows, seen, limit) {
 if(!value||typeof value!=='object'||rows.length>=limit)return;
 if(Array.isArray(value)){for(const item of value)readTiktokItems(item,rows,seen,limit);return;}
 const item=value.itemStruct||value.aweme_info||value.awemeInfo||value;
 const id=String(item.aweme_id||item.awemeId||item.id||'');
 const video=item.video||item.videoInfo||{};
 const author=item.author||item.authorInfo||{};
 const desc=String(item.desc||item.description||item.title||'').trim();
 const imageObj=video.cover||video.originCover||video.dynamicCover||item.cover||{};
 const imageList=Array.isArray(imageObj.url_list)?imageObj.url_list:Array.isArray(imageObj.urlList)?imageObj.urlList:[];
 const thumbnail=String(imageList.at(-1)||imageObj.url||imageObj.uri||'');
 if(id&&desc&&!seen.has(id)){
  seen.add(id);
  rows.push({id,title:desc.slice(0,180),channel:author.nickname||author.unique_id||author.uniqueId||'',thumbnail:thumbnail.startsWith('//')?`https:${thumbnail}`:thumbnail,url:author.unique_id||author.uniqueId?`https://www.tiktok.com/@${author.unique_id||author.uniqueId}/video/${id}`:`https://www.tiktok.com/video/${id}`});
 }
 for(const [key,child] of Object.entries(value))if(key!=='itemStruct'&&key!=='aweme_info'&&child&&typeof child==='object')readTiktokItems(child,rows,seen,limit);
}
export function parseTikTokSearch(html,limit=20){
 const rows=[],seen=new Set(),source=String(html||'');
 const scripts=[...source.matchAll(/<script[^>]+id=["'](?:__UNIVERSAL_DATA_FOR_REHYDRATION__|SIGI_STATE)["'][^>]*>([\s\S]*?)<\/script>/gi)];
 for(const match of scripts){try{readTiktokItems(JSON.parse(match[1]),rows,seen,limit);}catch{}}
 if(!rows.length){for(const match of source.matchAll(/(?:__UNIVERSAL_DATA_FOR_REHYDRATION__|SIGI_STATE)\s*=\s*(\{[\s\S]*?\})\s*;?/g)){try{readTiktokItems(JSON.parse(match[1]),rows,seen,limit);}catch{}}}
 return rows.slice(0,Math.max(15,Math.min(20,Number(limit)||20)));
}
export async function tiktokSearch(query,limit=20){
 const q=String(query||'').trim();if(!q)throw new Error('Kata kunci kosong.');
 const bounded=Math.max(15,Math.min(20,Number(limit)||20));
 const url=`https://www.tiktok.com/search?q=${encodeURIComponent(q)}`;
 let primaryError='';
 try{
  const res=await fetch(url,{headers:{'user-agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36','accept-language':'id-ID,id;q=0.9,en;q=0.8'},signal:AbortSignal.timeout(timeout)});
  if(!res.ok)primaryError=res.status===403||res.status===429?'TikTok membatasi pencarian saat ini (403/429).':`TikTok HTTP ${res.status}`;
  else {const rows=parseTikTokSearch(await res.text(),bounded);if(rows.length)return rows.slice(0,bounded);primaryError='TikTok tidak memberikan hasil yang bisa dibaca.';}
 }catch(error){primaryError=String(error?.message||'TikTok tidak dapat dijangkau.');}
 // Public Google index fallback supplies real TikTok URLs, not invented results.
 try{
  const googleUrl=`https://www.google.com/search?q=${encodeURIComponent(`site:tiktok.com/@*/video ${q}`)}&num=30`;
  const fallback=await fetch(googleUrl,{headers:{'user-agent':'Mozilla/5.0 (compatible; AriaBot/1.0)','accept-language':'id-ID,id;q=0.9,en;q=0.8'},signal:AbortSignal.timeout(timeout)});
  if(fallback.ok){const html=await fallback.text(),found=[],seen=new Set();
   for(const match of html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>[\s\S]*?<\/a>/gi)){
    let href=match[1].replace(/&amp;/g,'&');try{if(href.startsWith('/url?'))href=new URL(href,'https://www.google.com').searchParams.get('q')||'';const u=new URL(href);if(!/(^|\.)tiktok\.com$/i.test(u.hostname)||!/^\/@[^/]+\/video\/\d+/.test(u.pathname)||seen.has(u.href))continue;seen.add(u.href);const title=match[2].replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();if(title)found.push({id:u.pathname.split('/').at(-1),title,channel:u.pathname.split('/')[1]?.slice(1)||'',url:u.href,thumbnail:''});}catch{}
    if(found.length>=bounded)break;
   }
   if(found.length)return found.slice(0,bounded);
  }
 }catch{}
 if(/403|429/.test(primaryError))throw new Error('TikTok dan indeks publik sama-sama membatasi pencarian saat ini (403/429). Coba lagi nanti.');
 throw new Error(`Pencarian TikTok gagal: ${primaryError||'tidak ada hasil publik yang dapat dibaca.'}`);
}
