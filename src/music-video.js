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
function flowerSvg(flower,index,time,pulse,opacity){
  const count=flower.petals,rot=Math.sin(time*.75+index)*4.3,scale=1+Math.sin(time*2.15+index*.8)*.025+clamp(pulse,0,1)*.065;
  const id=`flower${index}`;const petalPath=index%3===1?'M0 -24 C-20 -58 -55 -105 -32 -144 C-16 -168 16 -168 32 -144 C55 -105 20 -58 0 -24Z':index%3===2?'M0 -24 C-35 -49 -51 -110 -28 -145 C-8 -174 27 -150 29 -122 C48 -103 30 -60 0 -24Z':'M0 -25 C-19 -52 -47 -107 -27 -146 C-12 -175 12 -175 27 -146 C47 -107 19 -52 0 -25Z';
  let petals='';for(let i=0;i<count;i++){const a=i*360/count;petals+=`<path d="${petalPath}" transform="rotate(${a})" fill="url(#petal${id})" stroke="${flower.b}" stroke-opacity=".46" stroke-width="2"/>`;}
  let inner='';for(let i=0;i<Math.max(5,Math.round(count*.4));i++){const a=i*360/Math.max(5,Math.round(count*.4));inner+=`<ellipse cx="0" cy="-57" rx="19" ry="61" transform="rotate(${a})" fill="url(#inner${id})" opacity=".9"/>`;}
  const dots=Array.from({length:14},(_,i)=>{const a=i*2.399, r=7+(i%6)*2.5;return`<circle cx="${(Math.cos(a)*r).toFixed(1)}" cy="${(Math.sin(a)*r).toFixed(1)}" r="${i%4===0?2:1.3}" fill="${i%2?flower.b:'#63321d'}" opacity=".75"/>`;}).join('');
  return`<g opacity="${opacity.toFixed(3)}"><defs><radialGradient id="halo${id}"><stop stop-color="${flower.b}" stop-opacity=".29"/><stop offset="1" stop-color="${flower.a}" stop-opacity="0"/></radialGradient><linearGradient id="petal${id}" x1="0" y1="-160" x2="20" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="${flower.b}"/><stop offset=".42" stop-color="${flower.a}"/><stop offset="1" stop-color="${flower.c}"/></linearGradient><linearGradient id="inner${id}" x1="0" y1="-118" x2="0" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="${flower.b}"/><stop offset="1" stop-color="${flower.a}"/></linearGradient></defs><ellipse cx="300" cy="290" rx="175" ry="185" fill="url(#halo${id})" opacity=".8"/><path d="M296 298 C300 356 284 414 298 526" fill="none" stroke="#4eae6b" stroke-width="14" stroke-linecap="round"/><path d="M292 399 C249 355 194 365 185 390 C218 415 261 423 292 399Z" fill="#54c17d"/><path d="M293 452 C336 407 389 417 399 443 C368 469 325 477 293 452Z" fill="#70d38a"/><path d="M292 399 Q235 383 197 389 M293 452 Q350 431 385 442" fill="none" stroke="#a3efa0" stroke-opacity=".6" stroke-width="3"/><g transform="translate(296 282) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(3)})">${petals}<g transform="scale(.69)">${inner}</g><circle r="38" fill="url(#center)" stroke="${flower.b}" stroke-width="3"/>${dots}</g></g>`;
}
function makeFrameSvg({time,duration,title,artist,lyrics,envelope}){
  const sceneLength=8,scene=Math.floor(time/sceneLength),local=time%sceneLength,now=FLOWERS[scene%FLOWERS.length],old=FLOWERS[(scene-1+FLOWERS.length)%FLOWERS.length];
  const transition=scene===0?1:clamp(local/.85,0,1),pulse=envelope||0;
  const oldFlower=scene===0?'':flowerSvg(old,scene-1,time,pulse,1-transition);
  const currentFlower=flowerSvg(now,scene,time,pulse,transition);
  const lyric=lyricAt(lyrics,time),active=wrap(lyric.current,20,3),before=wrap(lyric.previous,24,2),next=wrap(lyric.next,24,2);
  const activeText=active.length?active.map((line,i)=>`<text x="789" y="${300+(i-active.length/2+.5)*48}" text-anchor="middle" class="active">${esc(line)}</text>`).join(''):`<text x="789" y="300" text-anchor="middle" class="missing">${lyrics.length?'♪':'Lirik sinkron tidak ditemukan'}</text>`;
  const prevText=before.map((line,i)=>`<text x="789" y="${206+i*26}" text-anchor="middle" class="dim">${esc(line)}</text>`).join('');
  const nextText=next.map((line,i)=>`<text x="789" y="${397+i*25}" text-anchor="middle" class="dim next">${esc(line)}</text>`).join('');
  const prog=(Math.max(0,Math.min(1,lyric.progress))*360).toFixed(1),titleText=cleanText(title,40)||'Musikmu',artistText=cleanText(artist,80)||'ARIA MUSIC';
  const particles=Array.from({length:12},(_,i)=>{const x=35+((i*97+time*17)%(W-70)),y=30+((i*53+time*(9+i%5))%(H-60)),r=1+(i%3);return`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${i%2?'#ffe1a3':'#f6b7e0'}" opacity="${(.24+.35*Math.sin(time*1.5+i)).toFixed(2)}"/>`;}).join('');
  return`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="bg" x2="1" y2=".8"><stop stop-color="#080c19"/><stop offset=".49" stop-color="#27150f"/><stop offset="1" stop-color="#100d20"/></linearGradient><radialGradient id="warm"><stop stop-color="#ff8d32" stop-opacity=".47"/><stop offset=".55" stop-color="#d84343" stop-opacity=".18"/><stop offset="1" stop-color="#11101d" stop-opacity="0"/></radialGradient><radialGradient id="center"><stop stop-color="#ffd36c"/><stop offset="1" stop-color="#a64219"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#bg)"/><ellipse cx="288" cy="282" rx="300" ry="280" fill="url(#warm)"/><path d="M530 52v472" stroke="#f7ca91" stroke-opacity=".17"/><text x="596" y="75" class="brand">ARIA • MUSIC STORY</text><text x="596" y="126" class="title">${esc(titleText)}</text><text x="596" y="160" class="artist">${esc(artistText)}</text>${oldFlower}${currentFlower}${particles}<text x="789" y="486" text-anchor="middle" class="hint">${lyrics.length?'LIRIK • TERSINKRON DENGAN MUSIK':'BUNGA • BERGERAK MENGIKUTI MUSIK'}</text><rect x="609" y="512" width="360" height="5" rx="2.5" fill="#fff" opacity=".18"/><rect x="609" y="512" width="${prog}" height="5" rx="2.5" fill="#ffbd75"/><g font-family="DejaVu Sans,Arial,sans-serif">${prevText}${activeText}${nextText}</g><text x="789" y="552" text-anchor="middle" class="footer">${esc(now.name)} · ${(scene+1).toString().padStart(2,'0')}</text><style>.brand{font-family:DejaVu Sans,Arial,sans-serif;font-size:15px;letter-spacing:5px;fill:#f8c988;opacity:.9}.title{font-family:DejaVu Sans,Arial,sans-serif;font-size:30px;font-weight:700;fill:#fff}.artist{font-family:DejaVu Sans,Arial,sans-serif;font-size:17px;fill:#d5b5a1}.active{font-family:DejaVu Sans,Arial,sans-serif;font-size:32px;font-weight:700;fill:#fff;paint-order:stroke;stroke:#26130f;stroke-width:2px}.dim{font-family:DejaVu Sans,Arial,sans-serif;font-size:18px;fill:#f3d8c5;opacity:.4}.next{opacity:.5}.missing{font-family:DejaVu Sans,Arial,sans-serif;font-size:21px;fill:#f3d8c5;opacity:.78}.hint{font-family:DejaVu Sans,Arial,sans-serif;font-size:12px;letter-spacing:2px;fill:#e6c8af;opacity:.7}.footer{font-family:DejaVu Sans,Arial,sans-serif;font-size:13px;letter-spacing:3px;fill:#f5c4a0;opacity:.72}</style></svg>`;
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
    (async()=>{if(writing)return;writing=true;try{for(let i=0;i<frames&&!settled;i++){const time=i/FPS,index=Math.min(envelope.length-1,Math.floor(time*10)),pulse=index>=0?envelope[index]||0:0;const svg=makeFrameSvg({time,duration,title,artist,lyrics,envelope:pulse});const jpg=await sharp(Buffer.from(svg)).jpeg({quality:84}).toBuffer();await writeChunk(child.stdin,jpg);if(i>0&&i%progressEvery===0)await onProgress(`Animasi bunga dan lirik ${Math.round(i/frames*100)}% selesai.`);}if(!settled)child.stdin.end();}catch(error){if(!settled){child.kill('SIGTERM');finish(reject,error);}}})();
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
