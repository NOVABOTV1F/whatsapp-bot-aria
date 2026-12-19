import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import sharp from 'sharp';

const API='https://openrouter.ai/api/v1';
const ROOT=path.resolve(process.env.STORY_VIDEO_DATA_DIR||'data/story-videos');
const VIDEO_SECONDS=120, MAX_VIDEO_BYTES=40*1024*1024, MAX_TOPIC=700;
const modelCache={until:0,models:[]};
let testHooks={};

export function setStoryVideoTestHooks(hooks={}){const previous=testHooks;testHooks={...hooks};return()=>{testHooks=previous;};}
export function isFreeStoryModel(model){return typeof model==='string'&&/^[\w.-]+\/[\w.-]+:free$/.test(model);}

function writePrivate(file,data){return fs.writeFile(file,data,{mode:0o600,flag:'w'});}
function safeString(value,max){return String(value||'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);}
function xml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));}
function wrap(text,maxChars=26,maxLines=3){const words=safeString(text,600).split(' '),lines=[];let line='';for(const word of words){if(!word)continue;const next=line?`${line} ${word}`:word;if(next.length>maxChars&&line){lines.push(line);line=word;}else line=next;if(lines.length>=maxLines)break;}if(line&&lines.length<maxLines)lines.push(line);return lines;}

export function parseStoryDocument(content){
  let raw=String(content||'').trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
  const start=raw.indexOf('{'),end=raw.lastIndexOf('}');
  if(start<0||end<=start)throw new Error('Cerita dari AI belum lengkap.');
  let story;try{story=JSON.parse(raw.slice(start,end+1));}catch{throw new Error('Format naskah AI belum lengkap.');}
  const title=safeString(story.title,90),scenes=Array.isArray(story.scenes)?story.scenes:[];
  if(!title||scenes.length<5||scenes.length>8)throw new Error('Naskah AI tidak memiliki jumlah adegan yang sesuai.');
  const clean=scenes.map((s,i)=>({
    caption:safeString(s?.caption,120),
    narration:safeString(s?.narration,850),
    visual:safeString(s?.visual,110)
  }));
  if(clean.some(s=>s.caption.length<3||s.narration.split(/\s+/).filter(Boolean).length<10||!s.visual))throw new Error('Beberapa adegan AI belum lengkap.');
  return{title,scenes:clean};
}

async function freeModels(){
  if(testHooks.models)return testHooks.models.filter(isFreeStoryModel).slice(0,8);
  if(modelCache.until>Date.now()&&modelCache.models.length)return modelCache.models;
  const key=String(process.env.OPENROUTER_API_KEY||'').trim();if(!key)throw new Error('Isi OPENROUTER_API_KEY di .env server untuk fitur video gratis.');
  const response=await fetch(`${API}/models`,{headers:{'Authorization':`Bearer ${key}`},signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error(`OpenRouter daftar model HTTP ${response.status}.`);
  const body=await response.json(),catalog=Array.isArray(body?.data)?body.data:[];
  const zero=v=>(typeof v==='number'&&v===0)||(typeof v==='string'&&/^0+(?:\.0+)?$/.test(v.trim()));
  const free=catalog.filter(item=>isFreeStoryModel(item?.id)&&zero(item?.pricing?.prompt)&&zero(item?.pricing?.completion)).map(item=>item.id);
  const configured=String(process.env.FREE_MODELS||'').split(',').map(x=>x.trim()).filter(Boolean);
  if(configured.some(x=>!isFreeStoryModel(x)))throw new Error('FREE_MODELS hanya boleh berisi ID model yang berakhiran :free.');
  const selected=configured.length?configured.filter(x=>free.includes(x)):free;
  const preferred=String(process.env.FREE_MODEL_PREFERRED||'').trim();
  if(preferred&&!isFreeStoryModel(preferred))throw new Error('FREE_MODEL_PREFERRED harus berisi ID model :free.');
  const models=[...new Set([...(preferred&&free.includes(preferred)?[preferred]:[]),...selected])].slice(0,8);
  if(!models.length)throw new Error('Belum ada model gratis aktif yang terverifikasi. Coba lagi nanti.');
  modelCache.models=models;modelCache.until=Date.now()+6*60*60*1000;return models;
}

async function requestJson(modelList,messages){
  if(testHooks.request)return testHooks.request({modelList,messages});
  const key=String(process.env.OPENROUTER_API_KEY||'').trim();
  const payload={model:modelList[0],messages,temperature:0.7,max_tokens:4200};
  if(modelList.length>1)payload.models=modelList.slice(1);
  let response;
  try{response=await fetch(`${API}/chat/completions`,{method:'POST',headers:{'Authorization':`Bearer ${key}`,'Content-Type':'application/json','HTTP-Referer':process.env.OPENROUTER_SITE_URL||'https://localhost','X-Title':'ARIA WhatsApp Story Video'},body:JSON.stringify(payload),signal:AbortSignal.timeout(150000)});}catch(e){throw new Error(e?.name==='TimeoutError'?'AI gratis timeout. Coba ulangi nanti.':'Jaringan OpenRouter tidak dapat dijangkau.');}
  if(!response.ok)throw new Error(response.status===429?'Kuota model gratis sedang habis; tunggu lalu coba lagi.':`OpenRouter HTTP ${response.status}.`);
  const data=await response.json().catch(()=>null),served=String(data?.model||''),text=data?.choices?.[0]?.message?.content,finish=String(data?.choices?.[0]?.finish_reason||'stop');
  if(!isFreeStoryModel(served))throw new Error('Model yang membalas tidak bisa diverifikasi gratis; hasil ditolak.');
  if(typeof text!=='string'||!text.trim())throw new Error('AI gratis belum mengembalikan naskah.');
  return{content:text,finish,model:served};
}

function storyPrompt(topic){return `Tulis naskah video cerita pendek berbahasa Indonesia untuk topik: ${JSON.stringify(topic)}. Hasilkan tepat 6 adegan untuk video vertikal 9:16 berdurasi sekitar 2 menit. Setiap adegan harus memiliki: caption singkat (maksimal 12 kata), narration (sekitar 35-45 kata, bahasa natural dan menyambung), visual (deskripsi ilustrasi sederhana, maksimal 15 kata). Buat alur lengkap dengan pembuka, konflik, puncak, dan penutup. Hanya keluarkan JSON valid tanpa markdown dengan bentuk {"title":"judul","scenes":[{"caption":"...","narration":"...","visual":"..."}]} . Jangan menambahkan keterangan di luar JSON.`;}
const SYSTEM='Kamu penulis cerita berbahasa Indonesia. Ikuti skema JSON dengan tepat. Isi cerita aman untuk semua umur, tidak memuat instruksi tindakan berbahaya.';

async function generateStory(topic,chatId=''){
  const models=await freeModels(),prompt=storyPrompt(topic),hash=createHash('sha256').update(String(chatId)+'\0'+SYSTEM+'\0'+prompt).digest('hex'),dataRoot=testHooks.dataDir||ROOT;
  await fs.mkdir(dataRoot,{recursive:true,mode:0o700});await fs.chmod(dataRoot,0o700).catch(()=>{});
  const resumePath=path.join(dataRoot,`resume-${hash}.json`);let saved={};try{saved=JSON.parse(await fs.readFile(resumePath,'utf8'));}catch{}
  let partial=saved.hash===hash?String(saved.partial||''):'';
  for(let part=0;part<4;part++){
    const userPrompt=partial?`PERMINTAAN ASLI:\n${prompt}\n\nLanjutkan tepat setelah karakter terakhir output JSON yang belum lengkap ini. Jangan mengulang atau mengubah bagian sebelumnya. Akhiri JSON valid.\n\nOUTPUT SEBELUMNYA:\n${partial.slice(-24000)}\n\nLanjutkan sekarang.`:prompt;
    const result=await requestJson(models,[{role:'system',content:SYSTEM},{role:'user',content:userPrompt}]);
    partial+=result.content;
    try{const story=parseStoryDocument(partial);await fs.rm(resumePath,{force:true});return story;}catch(e){
      await writePrivate(resumePath,JSON.stringify({hash,partial:partial.slice(-30000),updatedAt:new Date().toISOString()}));
      if(part===3)throw new Error('Naskah belum selesai setelah beberapa sambungan. Ulangi perintah yang sama untuk melanjutkan.');
      if(result.finish!=='length'&&partial.length>28000)throw new Error('Naskah AI terlalu panjang untuk dilanjutkan dengan aman.');
    }
  }
  throw new Error('Naskah cerita belum selesai.');
}

function createSceneSvg(story,scene,index,total){
  const palettes=[['#09203f','#537895','#f3c969'],['#1f1c2c','#928dab','#ffb86c'],['#0f2027','#2c5364','#91eae4'],['#42275a','#734b6d','#ffb199'],['#134e5e','#71b280','#fff1a8'],['#232526','#414345','#ffe259']];
  const [a,b,accent]=palettes[index%palettes.length],caption=wrap(scene.caption,24,3).map((line,i)=>`<tspan x="288" dy="${i?38:0}">${xml(line)}</tspan>`).join(''),visual=xml(scene.visual.slice(0,75)),title=xml(story.title.slice(0,70));
  const stars=Array.from({length:18},(_,i)=>{const x=(i*97+41)%540+18,y=(i*137+83)%570+20,r=(i%3)+1;return`<circle cx="${x}" cy="${y}" r="${r}" fill="#ffffff" opacity="${i%2?.28:.5}"/>`;}).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="576" height="1024" viewBox="0 0 576 1024"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="glow" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${accent}" stop-opacity=".52"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></linearGradient></defs><rect width="576" height="1024" fill="url(#bg)"/>${stars}<circle cx="432" cy="244" r="116" fill="url(#glow)"/><circle cx="432" cy="244" r="46" fill="${accent}" opacity=".9"/><path d="M0 620 Q130 510 270 640 T576 590 V1024 H0Z" fill="#071521" opacity=".48"/><path d="M0 732 Q170 610 320 735 T576 670 V1024 H0Z" fill="#050d16" opacity=".58"/><circle cx="288" cy="510" r="46" fill="${accent}" opacity=".92"/><path d="M203 700 Q215 575 288 564 Q361 575 373 700Z" fill="#102a43" stroke="${accent}" stroke-width="7" opacity=".94"/><path d="M235 670 Q190 735 181 812 M341 670 Q386 735 395 812" stroke="${accent}" stroke-width="18" stroke-linecap="round" opacity=".9"/><rect x="35" y="48" width="506" height="64" rx="30" fill="#000000" opacity=".22"/><text x="288" y="88" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="21" font-weight="700">${title}</text><text x="288" y="163" text-anchor="middle" fill="${accent}" font-family="sans-serif" font-size="18" font-weight="600">ADEGAN ${index+1} / ${total}</text><text x="288" y="815" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="30" font-weight="800" stroke="#10202f" stroke-width="2" paint-order="stroke">${caption}</text><rect x="42" y="908" width="492" height="67" rx="22" fill="#000000" opacity=".34"/><text x="288" y="948" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="17">${visual}</text></svg>`;
}

function run(binary,args,timeout=120000){return new Promise((resolve,reject)=>{const child=spawn(binary,args,{stdio:['ignore','ignore','pipe']});let stderr='';child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-3000);});const timer=setTimeout(()=>{child.kill('SIGKILL');reject(new Error('Render video timeout.'));},timeout);child.once('error',()=>{clearTimeout(timer);reject(new Error(binary.includes('ffmpeg')?'FFmpeg tidak tersedia di server.':'Sintesis suara gagal.'));});child.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(new Error(binary.includes('ffmpeg')?'FFmpeg gagal merender video.':'Suara narasi tidak tersedia.'));});});}
function quoteConcat(file){return `'${file.replace(/'/g,"'\\''")}'`;}
async function synthesize(narration,dir){
  const binaries=['espeak-ng','espeak'];
  for(const binary of binaries){if(spawnSync(binary,['--version'],{stdio:'ignore',timeout:3000}).error)continue;const output=path.join(dir,'narration.wav');try{await run(binary,['-v','id','-s','148','-w',output,narration],45000);const stat=await fs.stat(output);if(stat.size>44)return output;}catch{}await fs.rm(output,{force:true}).catch(()=>{});}
  return null;
}

export async function renderStoryVideo(story,{durationSeconds=VIDEO_SECONDS,allowVoice=true}={}){
  const duration=Number(durationSeconds);if(!Number.isFinite(duration)||duration<2||duration>180)throw new Error('Durasi video harus 2–180 detik.');
  await fs.mkdir(ROOT,{recursive:true,mode:0o700});await fs.chmod(ROOT,0o700).catch(()=>{});const dir=path.join(ROOT,randomUUID());await fs.mkdir(dir,{mode:0o700});const clips=[];let output;
  try{
    const weights=story.scenes.map(s=>Math.max(1,s.narration.split(/\s+/).length)),sum=weights.reduce((a,b)=>a+b,0);let assigned=0,cumulative=0;
    for(let i=0;i<story.scenes.length;i++){
      const scene=story.scenes[i],png=path.join(dir,`scene-${String(i).padStart(2,'0')}.png`),clip=path.join(dir,`clip-${String(i).padStart(2,'0')}.mp4`);
      await sharp(Buffer.from(createSceneSvg(story,scene,i,story.scenes.length))).png().toFile(png);
      cumulative+=weights[i];const target=i===story.scenes.length-1?duration:Math.round(duration*cumulative/sum),seconds=Math.max(1,target-assigned);assigned+=seconds;
      await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-loop','1','-framerate','12','-i',png,'-t',String(seconds),'-vf',"zoompan=z='min(zoom+0.0003,1.04)':d=1:s=576x1024:fps=12,format=yuv420p",'-r','12','-an','-c:v','libx264','-preset','ultrafast','-crf','32','-movflags','+faststart',clip],90000);
      clips.push(clip);
    }
    const concat=path.join(dir,'clips.txt');await writePrivate(concat,clips.map(f=>`file ${quoteConcat(f)}`).join('\n')+'\n');
    const silent=path.join(dir,'silent.mp4');await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',concat,'-c:v','copy','-an','-movflags','+faststart',silent],90000);
    const voice=allowVoice?await synthesize(story.scenes.map(s=>s.narration).join('. '),dir):null;output=path.join(dir,'story.mp4');
    const musicPath=String(process.env.STORY_VIDEO_MUSIC||'').trim()?path.resolve(process.env.STORY_VIDEO_MUSIC.trim()):'';
    if(musicPath){let stat;try{stat=await fs.stat(musicPath);}catch{throw new Error('File musik STORY_VIDEO_MUSIC tidak ditemukan.');}if(!stat.isFile()||stat.size>40*1024*1024)throw new Error('File musik harus berupa file biasa dan maksimal 40 MB.');}
    if(voice&&musicPath){await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-i',silent,'-i',voice,'-stream_loop','-1','-i',musicPath,'-filter_complex','[1:a]volume=1.0[v];[2:a]volume=0.16[m];[v][m]amix=inputs=2:duration=longest:dropout_transition=2[a]','-map','0:v:0','-map','[a]','-c:v','copy','-t',String(duration),'-c:a','aac','-b:a','112k','-movflags','+faststart',output],90000);}
    else if(voice){await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-i',silent,'-i',voice,'-map','0:v:0','-map','1:a:0','-c:v','copy','-af','apad','-t',String(duration),'-c:a','aac','-b:a','96k','-movflags','+faststart',output],90000);}
    else if(musicPath){await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-i',silent,'-stream_loop','-1','-i',musicPath,'-map','0:v:0','-map','1:a:0','-c:v','copy','-t',String(duration),'-c:a','aac','-b:a','96k','-movflags','+faststart',output],90000);}
    else await fs.rename(silent,output);
    const result=await fs.readFile(output);if(!result.length||result.length>MAX_VIDEO_BYTES)throw new Error('Video hasil melewati batas 40 MB; coba topik lebih singkat.');
    return{buffer:result,hasVoice:Boolean(voice),hasMusic:Boolean(musicPath),duration,title:story.title};
  }finally{await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});}
}

export async function createStoryVideo(topic,{durationSeconds=VIDEO_SECONDS,allowVoice=true,onProgress=async()=>{},chatId=''}={}){
  const clean=safeString(topic,MAX_TOPIC);if(clean.length<4)throw new Error('Tulis topik cerita minimal 4 karakter.');
  const story=await generateStory(clean,chatId);await onProgress('Naskah selesai, sedang merender video vertikal.');
  return renderStoryVideo(story,{durationSeconds,allowVoice});
}
