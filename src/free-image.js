const MAX_BYTES=80*1024*1024,BASE='https://aihorde.net/api/v2';
const MODEL_PRIORITY=['Photon','Ghibli Diffusion','Project Unreal Engine 5','Comic-Diffusion','Dreamshaper','AlbedoBase XL (SDXL)','AlbedoBase XL 3.1','stable_diffusion'];
const MODEL_FALLBACK=MODEL_PRIORITY.slice(0,5);
let modelCache={expires:0,models:[]};
export async function chooseHordeModels({fetcher=globalThis.fetch,now=Date.now()}={}){
 if(fetcher===globalThis.fetch&&modelCache.expires>now&&modelCache.models.length)return modelCache.models;
 try{
  const response=await fetcher(`${BASE}/status/models?type=image`,{signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw new Error(`AI Horde model status HTTP ${response.status}`);
  const rows=await response.json();if(!Array.isArray(rows))throw new Error('AI Horde model status invalid.');
  const priority=new Map(MODEL_PRIORITY.map((name,index)=>[name,index]));
  const active=rows.filter(row=>row?.type==='image'&&Number(row?.count)>0&&priority.has(String(row.name||'')));
  const candidates=active.filter(row=>!Number.isFinite(Number(row.eta))||Number(row.eta)<=300);
  candidates.sort((a,b)=>{const etaA=Number.isFinite(Number(a.eta))?Number(a.eta):Number.MAX_SAFE_INTEGER,etaB=Number.isFinite(Number(b.eta))?Number(b.eta):Number.MAX_SAFE_INTEGER;return etaA-etaB||priority.get(String(a.name))-priority.get(String(b.name));});
  const models=candidates.slice(0,3).map(row=>String(row.name));
  if(!models.length){if(active.length)throw new Error('AI Horde image queue exceeds five minutes.');throw new Error('AI Horde currently has no active image workers.');}
  if(fetcher===globalThis.fetch)modelCache={expires:now+60_000,models};
  return models;
 }catch(error){
  if(String(error?.message||'').includes('no active image workers'))throw new Error('AI Horde saat ini tidak memiliki worker gambar gratis yang aktif.');
  if(String(error?.message||'').includes('queue exceeds five minutes'))throw new Error('Antrian AI Horde lebih dari 5 menit; memakai fallback ilustrasi lokal agar video tidak tertahan.');
  // Status endpoint can be temporarily unavailable. Request known higher-quality models,
  // rather than the legacy stable_diffusion model which often has zero workers.
  return [...MODEL_FALLBACK];
 }
}
export async function generateHordeImage(prompt,{fetcher=globalThis.fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms)),maxWaitMs=300000,width=512,height=768,seed}={}){
 const text=String(prompt||'').trim();if(!Number.isInteger(width)||!Number.isInteger(height)||width<256||height<256||width>1024||height>1024||width%64||height%64)throw new Error('Dimensi gambar AI harus kelipatan 64 antara 256 dan 1024.');if(!text)throw new Error('Prompt gambar wajib diisi.');if(text.length>1000)throw new Error('Prompt gambar maksimal 1.000 karakter.');
 const headers={'content-type':'application/json','apikey':'0000000000','client-agent':'AriaWhatsAppBot:1.0.0:contact=github.com/NOVABOTV1F/whatsapp-bot-aria'};
 const models=await chooseHordeModels({fetcher});const params={sampler_name:'k_euler',steps:12,width,height,n:1};if(Number.isInteger(seed)&&seed>=0)params.seed=String(seed);
 const res=await fetcher(`${BASE}/generate/async`,{method:'POST',headers,body:JSON.stringify({prompt:text,params,nsfw:false,models,r2:false}),signal:AbortSignal.timeout(30000)});if(!res.ok){const failure=await res.json().catch(()=>({}));const code=String(failure?.rc||'');if(code==='KudosUpfront'){const amount=String(failure?.message||'').match(/requires\s+([\d.]+)\s+kudos/i)?.[1];throw new Error(`AI Horde meminta ${amount?`${amount} `:''}kudos untuk request gratis ini; memakai fallback ilustrasi lokal.`);}if(res.status===403)throw new Error('AI Horde menolak akses (HTTP 403), bukan masalah HTTPS.');if(res.status===429)throw new Error('AI Horde membatasi request sementara (HTTP 429).');throw new Error(`AI Horde HTTP ${res.status}.`);}const job=await res.json(),id=job?.id;if(!id)throw new Error('AI Horde tidak memberi ID tugas.');const end=Date.now()+maxWaitMs;let wait=Math.max(1000,Number(job?.wait_time||1)*1000);
 while(Date.now()<end){await sleep(Math.min(wait,10000));const s=await fetcher(`${BASE}/generate/check/${encodeURIComponent(id)}`,{headers,signal:AbortSignal.timeout(20000)});if(!s.ok)throw new Error(`Status gambar HTTP ${s.status}`);const state=await s.json();if(state?.faulted)throw new Error('AI Horde tidak menemukan pekerja pada model yang aktif; coba lagi nanti.');if(state?.done){const r=await fetcher(`${BASE}/generate/status/${encodeURIComponent(id)}`,{headers,signal:AbortSignal.timeout(30000)});if(!r.ok)throw new Error(`Hasil gambar HTTP ${r.status}`);const data=await r.json(),url=data?.generations?.[0]?.img;if(!url)throw new Error('AI Horde tidak mengembalikan gambar.');let parsed;try{parsed=new URL(url)}catch{throw new Error('URL hasil gambar tidak valid.')}if(parsed.protocol!=='https:')throw new Error('URL hasil gambar harus HTTPS.');const img=await fetcher(parsed,{signal:AbortSignal.timeout(45000)});if(!img.ok)throw new Error(`Unduh gambar HTTP ${img.status}`);const mime=(img.headers.get('content-type')||'').split(';')[0].toLowerCase(),buf=Buffer.from(await img.arrayBuffer());if(!['image/png','image/jpeg','image/webp'].includes(mime)||!buf.length||buf.length>MAX_BYTES)throw new Error('Format atau ukuran gambar tidak didukung.');return{buffer:buf,mime,model:data?.generations?.[0]?.model||null};}wait=Math.max(1000,Number(state?.wait_time||3)*1000);}
 throw new Error('Antrian AI Horde belum selesai dalam 5 menit; coba lagi nanti.');
}
