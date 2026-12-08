const timeout=12000;
export async function youtubeSearch(query,limit=15){
 const q=String(query||'').trim(); if(!q)throw new Error('Kata kunci kosong.');
 const url=`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
 const res=await fetch(url,{headers:{'user-agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36'},signal:AbortSignal.timeout(timeout)});
 if(!res.ok)throw new Error(`YouTube HTTP ${res.status}`);
 const html=await res.text(); const match=html.match(/var ytInitialData\s*=\s*(\{.*?\});<\/script>/s)||html.match(/ytInitialData\s*=\s*(\{.*?\});/s);
 if(!match)throw new Error('YouTube tidak memberikan data hasil yang dapat dibaca.');
 const data=JSON.parse(match[1]),rows=[];
 function walk(o){if(!o||typeof o!=='object'||rows.length>=limit)return;if(o.videoRenderer?.videoId){const v=o.videoRenderer;rows.push({id:v.videoId,title:(v.title?.runs||[]).map(x=>x.text).join(''),channel:(v.ownerText?.runs||v.shortBylineText?.runs||[]).map(x=>x.text).join('')});}for(const v of Object.values(o))if(Array.isArray(v))for(const x of v)walk(x);else if(v&&typeof v==='object')walk(v);}
 walk(data); return rows.filter(x=>x.id&&x.title);
}
export async function googleSearch(query,limit=8){
 const q=String(query||'').trim();if(!q)throw new Error('Kata kunci kosong.');
 const url=`https://www.google.com/search?q=${encodeURIComponent(q)}&num=${limit}`;
 const r=await fetch(url,{headers:{'user-agent':'Mozilla/5.0 (compatible; AriaBot/1.0)'},signal:AbortSignal.timeout(timeout)});if(!r.ok)throw new Error(`Google HTTP ${r.status}`);const html=await r.text();
 const links=[...html.matchAll(/<a href="\/url\?q=(https?:[^&"]+)[^>]*>.*?<h3[^>]*>(.*?)<\/h3>/gs)].map(m=>({url:decodeURIComponent(m[1]),title:m[2].replace(/<[^>]*>/g,'').replace(/&amp;/g,'&')})).filter(x=>!x.url.includes('google.com/search')).slice(0,limit);
 return links;
}
export async function musicSearch(query){const q=String(query||'').trim();if(!q)throw new Error('Kata kunci kosong.');const url=`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=5`;const r=await fetch(url,{signal:AbortSignal.timeout(timeout)});if(!r.ok)throw Error(`Apple Search HTTP ${r.status}`);const d=await r.json();return(d.results||[]).map(x=>({title:x.trackName,artist:x.artistName,previewUrl:x.previewUrl,album:x.collectionName})).filter(x=>x.title&&x.previewUrl);}
