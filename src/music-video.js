import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import sharp from 'sharp';

const MAX_INPUT = 80 * 1024 * 1024;
const MAX_OUTPUT = 45 * 1024 * 1024;
const MAX_SECONDS = 180;
const FPS = 15;
const W = 1024;
const H = 576;
const esc = value => String(value || '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' }[c]));
const cleanText = (value, max=160) => String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g,' ').trim().slice(0,max);

export function parseSyncedLyrics(lrc, duration=Infinity) {
  const rows=[];
  for (const raw of String(lrc||'').split(/\r?\n/)) {
    const line=raw.replace(/<[^>]*>/g,'').trim();
    const tags=[...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if(!tags.length)continue;
    const text=cleanText(line.replace(/\[(?:\d{1,3}:\d{2}(?:[.:]\d{1,3})?|offset:-?\d+)\]/gi,''),120);
    if(!text)continue;
    for(const tag of tags){const fraction=tag[3]||'0';const seconds=Number(tag[1])*60+Number(tag[2])+Number(`0.${fraction}`);if(Number.isFinite(seconds)&&seconds>=0&&seconds<duration)rows.push({time:seconds,text});}
  }
  rows.sort((a,b)=>a.time-b.time);
  return rows.filter((row,index)=>index===0||row.time>rows[index-1].time+0.015).slice(0,800);
}

function ffmpegPath(){return process.env.FFMPEG_PATH||'ffmpeg';}
function ffprobePath(){return process.env.FFPROBE_PATH||'ffprobe';}
function encoderArgs(binary=ffmpegPath()){
  const probe=spawnSync(binary,['-hide_banner','-encoders'],{encoding:'utf8',timeout:10000,maxBuffer:4*1024*1024,windowsHide:true});
  const text=`${probe.stdout||''}\n${probe.stderr||''}`;
  return probe.status===0&&!/\blibx264\b/.test(text)?['-c:v','mpeg4','-q:v','4','-threads','2']:['-c:v','libx264','-preset','ultrafast','-crf','23','-threads','2'];
}
function probeFile(file){
  const result=spawnSync(ffprobePath(),['-v','error','-show_entries','format=duration:format_tags=title,artist,album,performer','-show_entries','stream=codec_type:stream_tags=title,artist,album,performer','-of','json',file],{encoding:'utf8',timeout:15000,maxBuffer:1024*1024,windowsHide:true});
  if(result.error)throw new Error(result.error.code==='ENOENT'?'ffprobe tidak tersedia di server.':'Audio tidak bisa diperiksa.');
  if(result.status!==0)throw new Error('File audio tidak valid atau formatnya tidak didukung.');
  const data=JSON.parse(result.stdout||'{}'),streams=data.streams||[],duration=Number(data.format?.duration);
  if(!streams.some(stream=>stream.codec_type==='audio')||!Number.isFinite(duration)||duration<=0)throw new Error('Audio tidak ditemukan di file.');
  if(duration>MAX_SECONDS)throw new Error(`Durasi musik maksimal ${MAX_SECONDS} detik agar video bisa diproses dengan aman.`);
  const tags={...(data.format?.tags||{}),...(streams.find(x=>x.codec_type==='audio')?.tags||{})};
  const get=key=>cleanText(Object.entries(tags).find(([k,v])=>k.toLowerCase()===key)?.[1]||'',100);
  return{duration,title:get('title'),artist:get('artist')||get('performer'),album:get('album')};
}

export function probeAudioMetadata(audioBuffer){
  const input=Buffer.from(audioBuffer||[]);if(!input.length)return{};
  const result=spawnSync(ffprobePath(),['-v','error','-show_entries','format_tags=title,artist,album,performer','-show_entries','stream=codec_type:stream_tags=title,artist,album,performer','-of','json','-i','pipe:0'],{input,encoding:'utf8',timeout:15000,maxBuffer:1024*1024,windowsHide:true});
  if(result.error||result.status!==0)return{};
  try{const data=JSON.parse(result.stdout||'{}'),tags={...(data.format?.tags||{}),...(data.streams?.find(x=>x.codec_type==='audio')?.tags||{})},get=key=>cleanText(Object.entries(tags).find(([k,v])=>k.toLowerCase()===key)?.[1]||'',100);return{title:get('title'),artist:get('artist')||get('performer'),album:get('album')};}catch{return{};}
}

const FLOWERS=[
  {name:'COSMOS',petals:10,a:'#ff6848',b:'#ffd76a',c:'#ffad58'},
  {name:'TULIP',petals:7,a:'#ff66a5',b:'#ffd36e',c:'#fa88a0'},
  {name:'ROSE',petals:13,a:'#f52f6e',b:'#ffad72',c:'#ed497f'},
  {name:'SUNFLOWER',petals:16,a:'#ffc330',b:'#fff18a',c:'#ff9d28'},
  {name:'LOTUS',petals:11,a:'#b88cff',b:'#fff1fb',c:'#74e0dc'},
  {name:'JASMINE',petals:9,a:'#fff9e9',b:'#bfe8df',c:'#f7d5ec'},
];
export function flowerVariantAt(time){const scene=Math.floor(Math.max(0,Number(time)||0)/8);return FLOWERS[scene%FLOWERS.length].name;}
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function lyricAt(lines,time){let lo=0,hi=lines.length;while(lo<hi){const mid=(lo+hi)>>1;if(lines[mid].time<=time)lo=mid+1;else hi=mid;}const index=lo-1;if(index<0)return{current:'',previous:'',progress:0,next:lines[0]?.text||''};const row=lines[index],next=lines[index+1],end=next?.time??row.time+4;return{current:row.text,previous:lines[index-1]?.text||'',progress:clamp((time-row.time)/Math.max(.5,end-row.time),0,1),next:next?.text||''};}
function wrap(text,max=22,limit=3){const words=String(text||'').split(/\s+/).filter(Boolean),lines=[];let line='';for(const word of words){const next=line?`${line} ${word}`:word;if(next.length>max&&line){lines.push(line);line=word;if(lines.length>=limit)break;}else line=next;}if(line&&lines.length<limit)lines.push(line);return lines;}
function makeFrameSvg({time,duration,title,artist,lyrics,envelope}){
  const sceneLength=8,scene=Math.floor(time/sceneLength),local=time%sceneLength,now=FLOWERS[scene%FLOWERS.length];
  const transition=scene===0?1:clamp(local/.9,0,1),pulse=envelope||0;
  const lyric=lyricAt(lyrics,time),active=wrap(lyric.current,22,2),before=wrap(lyric.previous,25,1),next=wrap(lyric.next,25,1);
  const activeText=active.length?active.map((line,i)=>`<text x="796" y="${296+(i-(active.length-1)/2)*47}" text-anchor="middle" class="active">${esc(line)}</text>`).join(''):`<text x="796" y="296" text-anchor="middle" class="missing">${lyrics.length?'♪':'Lirik tidak tersedia'}</text>`;
  const prevText=before.map(line=>`<text x="796" y="228" text-anchor="middle" class="dim">${esc(line)}</text>`).join('');
  const nextText=next.map(line=>`<text x="796" y="367" text-anchor="middle" class="dim next">${esc(line)}</text>`).join('');
  const prog=(clamp(Number(duration)>0?time/Number(duration):0,0,1)*370).toFixed(1),titleText=cleanText(title,40)||'Musikmu',artistText=cleanText(artist,80)||'ARTIS TIDAK DIKETAHUI';
  const particles=Array.from({length:34},(_,i)=>{const x=20+((i*67+time*(4+i%5))%(W-40)),y=16+((i*41+time*(2+i%6))%(H-32)),r=i%7===0?2.5:1+(i%2);return`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${i%2?'#ffd884':'#ff9b78'}" opacity="${(.14+.42*(.5+.5*Math.sin(time*1.7+i))).toFixed(2)}"/>`;}).join('');
  const watermark=`<text x="978" y="548" text-anchor="end" class="watermark">by ARIA</text>`;
  return`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2=".7"><stop stop-color="#050609"/><stop offset=".47" stop-color="#160809"/><stop offset="1" stop-color="#080811"/></linearGradient><radialGradient id="warm"><stop stop-color="${now.a}" stop-opacity="${(.34+.22*pulse).toFixed(2)}"/><stop offset=".52" stop-color="${now.c}" stop-opacity=".18"/><stop offset="1" stop-color="#11101d" stop-opacity="0"/></radialGradient><linearGradient id="rightShade" x1="0" x2="1"><stop stop-color="#090b13" stop-opacity="0"/><stop offset=".23" stop-color="#090b13" stop-opacity=".22"/><stop offset="1" stop-color="#090b13" stop-opacity=".72"/></linearGradient><linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#8e3321" stop-opacity=".5"/><stop offset=".22" stop-color="#291113" stop-opacity=".24"/><stop offset="1" stop-color="#08090e" stop-opacity="0"/></linearGradient><filter id="soft"><feGaussianBlur stdDeviation="22"/></filter></defs><rect width="${W}" height="${H}" fill="url(#bg)"/><ellipse cx="263" cy="269" rx="280" ry="256" fill="url(#warm)" filter="url(#soft)"/><rect x="503" width="521" height="${H}" fill="url(#rightShade)"/><path d="M0 474H535" stroke="#ffc68e" stroke-opacity=".18"/><rect x="0" y="474" width="540" height="102" fill="url(#floor)"/><path d="M263 342 C266 393 246 435 261 486" fill="none" stroke="#39754b" stroke-width="10" stroke-linecap="round" opacity=".88"/><path d="M260 408 C224 374 190 382 185 403 C210 422 239 427 260 408Z" fill="#3d9a58"/><path d="M260 448 C291 413 330 418 337 439 C315 462 285 466 260 448Z" fill="#4eaf65"/><path d="M258 409Q220 389 194 400M260 449Q298 430 324 439" fill="none" stroke="#a4e891" stroke-opacity=".52" stroke-width="3"/><circle cx="260" cy="475" r="215" fill="none" stroke="${now.b}" stroke-opacity=".08" stroke-width="1"/>${particles}<g font-family="DejaVu Sans,Arial,sans-serif"><text x="592" y="61" class="brand">ARIA • MUSIC VIDEO</text><text x="592" y="116" class="title">${esc(titleText)}</text><text x="592" y="151" class="artist">${esc(artistText)}</text><path d="M592 173h382" stroke="#ffd7aa" stroke-opacity=".2"/><text x="796" y="202" text-anchor="middle" class="lyricLead">${lyrics.length?'♪':'♫'}</text>${prevText}${activeText}${nextText}<rect x="611" y="416" width="370" height="4" rx="2" fill="#fff" opacity=".16"/><rect x="611" y="416" width="${prog}" height="4" rx="2" fill="${now.b}"/><text x="592" y="464" class="hint">${lyrics.length?'LIRIK TERSINKRON DENGAN MUSIK':'ANIMASI BUNGA MENGIKUTI MUSIK'}</text><text x="592" y="493" class="flowerName">${esc(now.name)} • ${(scene+1).toString().padStart(2,'0')}</text>${watermark}</g><style>.brand{font-size:13px;letter-spacing:5px;fill:#f1cfa9;opacity:.83}.title{font-size:31px;font-weight:700;fill:#fffaf4}.artist{font-size:16px;fill:#d3bcae;letter-spacing:.4px}.active{font-size:25px;font-weight:700;fill:#fffdf9;paint-order:stroke;stroke:#1c1010;stroke-width:2.3px}.dim{font-size:16px;fill:#f4d9c7;opacity:.48}.next{opacity:.42}.missing{font-size:19px;fill:#f4d9c7;opacity:.8}.lyricLead{font-size:20px;fill:${now.b};opacity:.85}.hint{font-size:10px;letter-spacing:2.3px;fill:#e1c5b0;opacity:.66}.flowerName{font-size:11px;letter-spacing:3px;fill:#f2c4a0;opacity:.72}.watermark{font-size:15px;font-weight:700;letter-spacing:1px;fill:#f8eadf;opacity:.72}</style></svg>`;
}

const flowerCache=new Map();
const flowerNames=['cosmos','tulip','rose','sunflower','lotus','jasmine'];
async function flowerLayer(index,time,pulse,opacity=1){
  const id=flowerNames[(index+flowerNames.length)%flowerNames.length],scene=Math.floor(time/8),scale=1+Math.sin(time*2.05+index*.8)*.025+clamp(pulse,0,1)*.075;
  const size=Math.round(442*scale),angle=Math.round(Math.sin(time*.68+index)*3.4+Math.sin(time*1.4)*.6);
  const key=`${id}:${size}:${angle}`;let promise=flowerCache.get(key);
  if(!promise){promise=(async()=>{const filename=new URL(`../assets/gtmp3-flowers/${id}.png`,import.meta.url);const source=await fs.readFile(filename);return sharp(source).resize(size,size,{fit:'contain'}).rotate(angle,{background:{r:0,g:0,b:0,alpha:0}}).png().toBuffer();})();flowerCache.set(key,promise);}
  const input=await promise;return{input,left:Math.round(262-size/2),top:Math.round(260-size/2+Math.sin(time*.9)*4),opacity:clamp(opacity,0,1),cacheKey:key};
}
async function flowerReflection(index,time,pulse){
  const layer=await flowerLayer(index,time,pulse),key=`reflection:${layer.cacheKey}:${layer.input.length}`;
  let promise=flowerCache.get(key);if(!promise){promise=(async()=>{const mask=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="420" height="92"><defs><linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop stop-color="white" stop-opacity=".65"/><stop offset=".5" stop-color="white" stop-opacity=".2"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient></defs><rect width="420" height="92" fill="url(#m)"/></svg>`);return sharp(layer.input).flip().resize(420,92,{fit:'fill'}).composite([{input:mask,blend:'dest-in'}]).png().toBuffer();})();flowerCache.set(key,promise);}
  return{input:await promise,left:52,top:469,opacity:.55};
}
function audioEnvelope(source,duration){
  try{const result=spawnSync(ffmpegPath(),['-hide_banner','-loglevel','error','-i',source,'-map','0:a:0','-ac','1','-ar','4000','-f','s16le','pipe:1'],{encoding:null,timeout:30000,maxBuffer:Math.ceil((duration+2)*8000),windowsHide:true});if(result.status!==0||!result.stdout?.length)return[];const pcm=result.stdout,windowSamples=400,envelope=[];for(let start=0;start+1<pcm.length;start+=windowSamples*2){let sum=0,count=0,end=Math.min(pcm.length,start+windowSamples*2);for(let i=start;i+1<end;i+=2){const x=pcm.readInt16LE(i)/32768;sum+=x*x;count++;}envelope.push(Math.sqrt(sum/Math.max(1,count)));}const peak=Math.max(.02,...envelope);return envelope.map((x,i)=>{const prev=envelope[Math.max(0,i-1)]||x,next=envelope[Math.min(envelope.length-1,i+1)]||x;return clamp(((prev+x+next)/3)/peak,0,1);});}catch{return[];}
}
function writeChunk(stream,buffer){return new Promise((resolve,reject)=>{if(stream.destroyed)return reject(new Error('FFmpeg menghentikan aliran frame.'));if(stream.write(buffer))return resolve();stream.once('drain',resolve);stream.once('error',reject);});}
async function encodeFrames({source,output,duration,title,artist,lyrics,envelope,onProgress=async()=>{}}){
  const binary=ffmpegPath(),frames=Math.ceil(duration*FPS),encoder=encoderArgs(binary),progressEvery=Math.max(FPS*15,Math.floor(frames/4));
  const args=['-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate',String(FPS),'-i','pipe:0','-i',source,'-map','0:v:0','-map','1:a:0','-shortest','-r',String(FPS),'-pix_fmt','yuv420p',...encoder,'-c:a','aac','-b:a','128k','-movflags','+faststart','-t',duration.toFixed(3),output];
  await new Promise((resolve,reject)=>{
    const child=spawn(binary,args,{stdio:['pipe','ignore','pipe'],windowsHide:true});let stderr='',settled=false,writing=false;
    const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);fn(value);};
    const timer=setTimeout(()=>{child.kill('SIGTERM');finish(reject,new Error('Render animasi musik melewati batas waktu 8 menit. Coba audio yang lebih pendek.'));},480000);
    child.stderr.on('data',chunk=>{if(stderr.length<6000)stderr+=chunk.toString();});
    child.once('error',error=>finish(reject,new Error(error.code==='ENOENT'?'FFmpeg tidak tersedia di server.':`FFmpeg tidak bisa dijalankan: ${error.message}`)));
    child.once('close',(code,signal)=>{if(code===0)finish(resolve);else finish(reject,new Error(stderr.trim().slice(-900)||`FFmpeg berhenti dengan kode ${code??signal??'tidak diketahui'}.`));});
    child.stdin.once('error',error=>{if(!settled)finish(reject,new Error(`Gagal mengirim frame ke FFmpeg: ${error.message}`));});
    (async()=>{if(writing)return;writing=true;try{for(let i=0;i<frames&&!settled;i++){const time=i/FPS,index=Math.min(envelope.length-1,Math.floor(time*10)),pulse=index>=0?envelope[index]||0:0;const svg=makeFrameSvg({time,duration,title,artist,lyrics,envelope:pulse}),scene=Math.floor(time/8),local=time%8,transition=scene===0?1:clamp(local/.9,0,1),composites=[];if(scene>0&&transition<1)composites.push(await flowerLayer(scene-1,time,pulse,1-transition));composites.push(await flowerLayer(scene,time,pulse,transition));if(transition>=1)composites.push(await flowerReflection(scene,time,pulse));const jpg=await sharp(Buffer.from(svg)).composite(composites).jpeg({quality:88,mozjpeg:true}).toBuffer();await writeChunk(child.stdin,jpg);if(i>0&&i%progressEvery===0)await onProgress(`Animasi bunga dan lirik ${Math.round(i/frames*100)}% selesai.`);}if(!settled)child.stdin.end();}catch(error){if(!settled){child.kill('SIGTERM');finish(reject,error);}}})();
  });
}

export async function createMusicAnimation(audioBuffer,{title='Musikmu',artist='',lyrics='',tempRoot=os.tmpdir(),onProgress=async()=>{}}={}){
  const input=Buffer.from(audioBuffer||[]);if(!input.length||input.length>MAX_INPUT)throw new Error('Kirim file audio maksimal 80 MB.');
  const dir=await fs.mkdtemp(path.join(tempRoot,'aria-gtmp3-'));
  try{
    const source=path.join(dir,'source.audio'),output=path.join(dir,'music.mp4');await fs.writeFile(source,input,{mode:0o600});
    const metadata=probeFile(source),requestedTitle=cleanText(title,80),finalTitle=requestedTitle&&requestedTitle!=='Musikmu'?requestedTitle:metadata.title||requestedTitle||'Musikmu',finalArtist=cleanText(artist,80)||metadata.artist||'';
    const synced=parseSyncedLyrics(lyrics,metadata.duration),envelope=audioEnvelope(source,metadata.duration);
    await encodeFrames({source,output,duration:metadata.duration,title:finalTitle,artist:finalArtist,lyrics:synced,envelope,onProgress});
    const stat=await fs.stat(output);if(!stat.size||stat.size>MAX_OUTPUT)throw new Error('Video hasil melebihi batas WhatsApp 45 MB. Coba kirim lagu yang lebih pendek.');
    return{buffer:await fs.readFile(output),title:finalTitle,artist:finalArtist,duration:metadata.duration,mime:'video/mp4',hasLyrics:synced.length>0,lyrics:synced.length?String(lyrics).trim():'',flowerAnimation:true,fps:FPS};
  }catch(error){if(error.code==='ENOENT')throw new Error('FFmpeg/ffprobe tidak tersedia di server.');if(/No such filter|showspectrum/i.test(String(error.message)))throw new Error('FFmpeg server belum mendukung pemrosesan video.');throw error;}
  finally{await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});}
}
