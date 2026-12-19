import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import sharp from 'sharp';
import { generateHordeImage } from './free-image.js';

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
  const clean=scenes.map(s=>({caption:safeString(s?.caption,120),narration:safeString(s?.narration,850),visual:safeString(s?.visual,260),motion:safeString(s?.motion,100)}));
  const characterGuide=safeString(story.characterGuide,360);
  if(clean.some(s=>s.caption.length<3||s.narration.split(/\s+/).filter(Boolean).length<10||!s.visual))throw new Error('Beberapa adegan AI belum lengkap.');
  return{title,characterGuide,scenes:clean};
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
  const candidates=[...new Set((modelList||[]).filter(isFreeStoryModel))].slice(0,2);
  if(!candidates.length)throw new Error('Belum ada model gratis yang dapat digunakan.');
  let lastError='';
  const storyTool={type:'function',function:{name:'return_story',description:'Kembalikan naskah cerita lengkap sesuai skema JSON ARIA.',parameters:{type:'object',additionalProperties:false,properties:{title:{type:'string'},characterGuide:{type:'string'},scenes:{type:'array',minItems:5,maxItems:8,items:{type:'object',additionalProperties:false,properties:{caption:{type:'string'},narration:{type:'string'},visual:{type:'string'},motion:{type:'string'}},required:['caption','narration','visual','motion']}}},required:['title','characterGuide','scenes']}}};
  const call=async(payload)=>fetch(`${API}/chat/completions`,{method:'POST',headers:{'Authorization':`Bearer ${key}`,'Content-Type':'application/json','HTTP-Referer':process.env.OPENROUTER_SITE_URL||'https://localhost','X-Title':'ARIA WhatsApp Story Video'},body:JSON.stringify(payload),signal:AbortSignal.timeout(150000)});
  for(const [index,model] of candidates.entries()){
    const payload={model,messages,temperature:0.7,max_tokens:4200};
    let response;
    try{response=await call(payload);}catch(e){throw new Error(e?.name==='TimeoutError'?'AI gratis timeout. Coba ulangi nanti.':'Jaringan OpenRouter tidak dapat dijangkau.');}
    if(!response.ok){
      let errorBody=await response.json().catch(()=>null),raw=String(errorBody?.error?.message||errorBody?.message||'');
      if(response.status===400&&/tool.?call model.*requires.*non-empty.*tools|requires a non-empty ['\"]tools/i.test(raw)){
        try{response=await call({...payload,tools:[storyTool],tool_choice:{type:'function',function:{name:'return_story'}}});}catch(e){throw new Error(e?.name==='TimeoutError'?'AI gratis timeout saat memakai format naskah.':'Jaringan OpenRouter tidak dapat dijangkau.');}
        if(!response.ok){errorBody=await response.json().catch(()=>null);raw=String(errorBody?.error?.message||errorBody?.message||raw);}
        else errorBody=null;
      }
      if(!response.ok){
        const detail=safeString(raw,160).replace(/(?:sk-or-v1-|sk-)[A-Za-z0-9_-]{8,}/gi,'[redacted]').replace(/Bearer\s+\S+/gi,'Bearer [redacted]');
        lastError=response.status===429?'Kuota model gratis sedang habis; tunggu lalu coba lagi.':`OpenRouter HTTP ${response.status}${detail?`: ${detail}`:'.'}`;
        if(index<candidates.length-1&&[400,404,429,502,503].includes(response.status))continue;
        throw new Error(lastError);
      }
    }
    const data=await response.json().catch(()=>null),served=String(data?.model||''),choice=data?.choices?.[0]||{},message=choice.message||{},toolCall=Array.isArray(message.tool_calls)?message.tool_calls.find(x=>x?.function?.name==='return_story'):null;
    let text=message.content;
    if((typeof text!=='string'||!text.trim())&&toolCall?.function?.arguments)text=toolCall.function.arguments;
    const finish=String(choice.finish_reason||'stop');
    if(!isFreeStoryModel(served))throw new Error('Model yang membalas tidak bisa diverifikasi gratis; hasil ditolak.');
    if(typeof text!=='string'||!text.trim())throw new Error('AI gratis belum mengembalikan naskah.');
    return{content:text,finish,model:served};
  }
  throw new Error(lastError||'Model AI gratis tidak dapat digunakan.');
}

function storyPrompt(topic){return `Tulis naskah video cerita berbahasa Indonesia untuk topik: ${JSON.stringify(topic)}. Buat tepat 6 adegan untuk video vertikal animasi sekitar 2 menit, dengan gaya cerita komik pendek yang ekspresif seperti film animasi 2D. Setiap adegan berisi caption pendek (maks. 7 kata), narration seperti dialog/narasi subtitle 25-40 kata, visual berupa aksi yang jelas dan berbeda (bukan pose yang sama), ekspresi/gestur tokoh, latar dan pencahayaan, maks. 35 kata, serta motion cue kamera/tokoh maks. 12 kata. Tetapkan rupa, usia dewasa bila manusia, pakaian dan ciri setiap tokoh di characterGuide, lalu pertahankan semuanya konsisten. Alur lengkap pembuka-konflik-puncak-penutup; isi narration harus cocok dengan adegan dan layak ditampilkan sebagai subtitle. JSON saja: {"title":"...","characterGuide":"...","scenes":[{"caption":"...","narration":"...","visual":"...","motion":"..."}]}. Jangan keluarkan markdown/keterangan.`;}
const SYSTEM='Kamu penulis cerita berbahasa Indonesia. Ikuti skema JSON dengan tepat. Isi cerita aman untuk semua umur, tidak memuat instruksi tindakan berbahaya.';

async function generateStory(topic,chatId=''){
  const models=await freeModels(),prompt=storyPrompt(topic),hash=createHash('sha256').update(String(chatId)+'\0'+SYSTEM+'\0'+prompt).digest('hex'),dataRoot=testHooks.dataDir||ROOT;
  await fs.mkdir(dataRoot,{recursive:true,mode:0o700});await fs.chmod(dataRoot,0o700).catch(()=>{});
  const resumePath=path.join(dataRoot,`resume-${hash}.json`);let saved={};try{saved=JSON.parse(await fs.readFile(resumePath,'utf8'));}catch{}
  let partial=saved.hash===hash?String(saved.partial||''):'';
  for(let part=0;part<4;part++){
    const userPrompt=partial?`PERMINTAAN ASLI:\n${prompt}\n\nLanjutkan tepat setelah karakter terakhir output JSON yang belum lengkap ini. Jangan mengulang atau mengubah bagian sebelumnya. Akhiri JSON valid.\n\nOUTPUT SEBELUMNYA:\n${partial.slice(-24000)}\n\nLanjutkan sekarang.`:prompt;
    const result=await requestJson(models,[{role:'system',content:SYSTEM},{role:'user',content:userPrompt}]);partial+=result.content;
    try{const story=parseStoryDocument(partial);await fs.rm(resumePath,{force:true});return story;}catch(e){
      await writePrivate(resumePath,JSON.stringify({hash,partial:partial.slice(-30000),updatedAt:new Date().toISOString()}));
      if(part===3)throw new Error('Naskah belum selesai setelah beberapa sambungan. Ulangi perintah yang sama untuk melanjutkan.');
      if(result.finish!=='length'&&partial.length>28000)throw new Error('Naskah AI terlalu panjang untuk dilanjutkan dengan aman.');
    }
  }
  throw new Error('Naskah cerita belum selesai.');
}

function createOverlaySvg(story,scene,index,total){
  const title=xml(story.title.slice(0,62)),caption=wrap(scene.caption,34,1).map((line,i)=>`<tspan x="288" dy="${i?26:0}">${xml(line)}</tspan>`).join('');
  const subtitles=wrap(scene.narration,46,5).map((line,i)=>`<text x="288" y="${856+i*26}" text-anchor="middle" fill="#fffaf5" font-family="sans-serif" font-size="23" font-weight="700" stroke="#07111f" stroke-width="4" paint-order="stroke">${xml(line)}</text>`).join('');
  const progress=Array.from({length:total},(_,i)=>`<rect x="34" y="132" width="${508/total-5}" height="4" rx="2" fill="${i<=index?'#fff2cf':'#ffffff'}" opacity="${i<=index?'.96':'.42'}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="576" height="1024" viewBox="0 0 576 1024"><defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#050914" stop-opacity=".72"/><stop offset=".18" stop-color="#050914" stop-opacity="0"/><stop offset=".58" stop-color="#050914" stop-opacity="0"/><stop offset="1" stop-color="#050914" stop-opacity=".92"/></linearGradient></defs><rect width="576" height="1024" fill="url(#shade)"/><text x="288" y="86" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="23" font-weight="700" stroke="#07111f" stroke-width="4" paint-order="stroke">${title}</text>${progress}<rect x="26" y="778" width="524" height="220" rx="24" fill="#07111f" opacity=".47"/><text x="288" y="820" text-anchor="middle" fill="#ffd980" font-family="sans-serif" font-size="20" font-weight="800" stroke="#07111f" stroke-width="4" paint-order="stroke">${caption}</text>${subtitles}<text x="288" y="982" text-anchor="middle" fill="#f6dfb0" font-family="sans-serif" font-size="15" font-weight="600" letter-spacing="2">ADEGAN ${String(index+1).padStart(2,'0')}  /  ${String(total).padStart(2,'0')}</text></svg>`;
}
function imagePrompt(story,scene,index){
  const anchor=safeString(story.characterGuide,300)||'Gunakan tokoh utama yang sama persis di seluruh adegan.';
  const style=safeString(process.env.STORY_VIDEO_ART_STYLE||'polished Indonesian 2D webcomic animation keyframe, charming rounded characters, bold clean dark ink outlines, rich warm pastel colors, expressive faces and clear body language, detailed familiar setting, cinematic depth, consistent cast, professional short-form cartoon',260);
  return `${style}. Portrait 2:3 artwork centered for cropping to a 9:16 animated short. Scene ${index+1} of the same story titled “${safeString(story.title,80)}”. Keep recurring characters visually identical: ${anchor}. Scene action and environment: ${safeString(scene.visual,230)}. Show a different action pose, readable emotion and hand gesture, with detailed foreground/midground/background and warm cinematic light. Camera/action cue: ${safeString(scene.motion||'gentle camera push and character gesture',70)}. Keep main characters within the center 75% for vertical crop. One clean comic animation keyframe, no text, no letters, no watermark, no collage, no extra limbs.`.slice(0,1000);
}
async function generateSceneArt(story,dir,onProgress=async()=>{}){
  const images=new Array(story.scenes.length);let cursor=0,completed=0;
  const worker=async()=>{while(true){const index=cursor++;if(index>=story.scenes.length)return;const prompt=imagePrompt(story,story.scenes[index],index);let result;if(index===0)await onProgress(`Membuat ${story.scenes.length} ilustrasi animasi AI gratis.`);
    try{result=testHooks.generateImage?await testHooks.generateImage(prompt,{index,scene:story.scenes[index]}):await generateHordeImage(prompt,{maxWaitMs:180000,width:512,height:768});}
    catch(error){throw new Error(`Ilustrasi AI gratis untuk adegan ${index+1} gagal: ${String(error?.message||'coba lagi nanti').slice(0,140)}. Tidak dirender sebagai animasi sederhana.`);}
    if(!result?.buffer||!Buffer.isBuffer(result.buffer))throw new Error(`Ilustrasi AI adegan ${index+1} tidak valid.`);
    const target=path.join(dir,`art-${String(index).padStart(2,'0')}.png`);
    try{await sharp(result.buffer,{failOn:'error'}).rotate().resize(576,1024,{fit:'cover',position:'attention'}).png({compressionLevel:8}).toFile(target);}catch{throw new Error(`Gambar AI adegan ${index+1} tidak dapat diproses.`);}
    images[index]=target;completed++;if(completed===2||completed===story.scenes.length)await onProgress(`Ilustrasi animasi ${completed}/${story.scenes.length} selesai.`);
  }};
  const settled=await Promise.allSettled(Array.from({length:Math.min(2,story.scenes.length)},()=>worker()));const failed=settled.find(x=>x.status==='rejected');if(failed)throw failed.reason;return images;
}
async function composeSceneFrame(story,scene,index,total,artPath,output){
  const overlay=Buffer.from(createOverlaySvg(story,scene,index,total));await sharp(artPath).composite([{input:overlay}]).png({compressionLevel:8}).toFile(output);
}

function run(binary,args,timeout=120000,stage='video'){return new Promise((resolve,reject)=>{const child=spawn(binary,args,{stdio:['ignore','ignore','pipe']});let stderr='',settled=false;child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-3000);});const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);fn(value);};const timer=setTimeout(()=>{child.kill('SIGKILL');finish(reject,new Error(`Render ${stage} melewati batas waktu ${Math.round(timeout/1000)} detik.`));},timeout);child.once('error',()=>finish(reject,new Error(binary.includes('ffmpeg')?'FFmpeg tidak tersedia di server.':'Sintesis suara gagal.')));child.once('close',(code,signal)=>{if(code===0)return finish(resolve);const detail=safeString(stderr.replace(/(?:\/home\/[^\s]+|\/tmp\/[^\s]+)/g,'[file]'),240);const reason=detail?`: ${detail}`:` (kode ${code??signal??'tidak diketahui'})`;finish(reject,new Error(binary.includes('ffmpeg')?`FFmpeg gagal saat ${stage}${reason}`:`Suara narasi tidak tersedia${reason}`));});});}
function videoEncoderArgs(binary){const probe=spawnSync(binary,['-hide_banner','-encoders'],{encoding:'utf8',timeout:10000,maxBuffer:4*1024*1024,windowsHide:true});const encoders=`${probe.stdout||''}\n${probe.stderr||''}`;if(probe.status===0&&!/\blibx264\b/.test(encoders))return['-c:v','mpeg4','-q:v','4','-threads','2'];return['-c:v','libx264','-preset','veryfast','-crf','23','-threads','2'];}
function quoteConcat(file){return `'${file.replace(/'/g,"'\\''")}'`;}
async function synthesize(narration,dir){
  const binaries=['espeak-ng','espeak'];for(const binary of binaries){if(spawnSync(binary,['--version'],{stdio:'ignore',timeout:3000}).error)continue;const output=path.join(dir,'narration.wav');try{await run(binary,['-v','id','-s','148','-w',output,narration],45000);const stat=await fs.stat(output);if(stat.size>44)return output;}catch{}await fs.rm(output,{force:true}).catch(()=>{});}return null;
}

export async function renderStoryVideo(story,{durationSeconds=VIDEO_SECONDS,allowVoice=true,onProgress=async()=>{}}={}){
  const duration=Number(durationSeconds);if(!Number.isFinite(duration)||duration<2||duration>180)throw new Error('Durasi video harus 2–180 detik.');
  await fs.mkdir(ROOT,{recursive:true,mode:0o700});await fs.chmod(ROOT,0o700).catch(()=>{});const dir=path.join(ROOT,randomUUID());await fs.mkdir(dir,{mode:0o700});const clips=[];
  try{
    const art=await generateSceneArt(story,dir,onProgress),transition=0.7,rawDuration=duration+transition*(story.scenes.length-1);
    const weights=story.scenes.map(s=>Math.max(1,s.narration.split(/\s+/).length)),sum=weights.reduce((a,b)=>a+b,0);let assigned=0,cumulative=0;
    for(let i=0;i<story.scenes.length;i++){
      const scene=story.scenes[i],frame=path.join(dir,`scene-${String(i).padStart(2,'0')}.png`),clip=path.join(dir,`clip-${String(i).padStart(2,'0')}.mp4`);await composeSceneFrame(story,scene,i,story.scenes.length,art[i],frame);
      cumulative+=weights[i];const target=i===story.scenes.length-1?rawDuration:Math.round(rawDuration*cumulative/sum),seconds=Math.max(1,target-assigned);assigned+=seconds;const frames=seconds*24;
      const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg',encoder=videoEncoderArgs(ffmpeg),input=['-hide_banner','-loglevel','error','-y','-loop','1','-framerate','24','-i',frame,'-t',String(seconds)],encode=[...encoder,'-pix_fmt','yuv420p','-movflags','+faststart',clip];let firstError;
      try{await run(ffmpeg,[...input,'-vf',`zoompan=z='min(1+0.10*on/${frames},1.10)':x='iw/2-(iw/zoom/2)+sin(on/53)*8':y='ih/2-(ih/zoom/2)+cos(on/67)*11':d=1:s=576x1024:fps=24,format=yuv420p`,'-r','24','-an',...encode],120000,`adegan ${i+1}`);}catch(error){firstError=error;try{await fs.rm(clip,{force:true});await run(ffmpeg,[...input,'-vf',`zoompan=z='min(zoom+0.001,1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=576x1024:fps=24,format=yuv420p`,'-r','24','-an',...encode],120000,`gerak kamera adegan ${i+1}`);}catch{await fs.rm(clip,{force:true});try{await run(ffmpeg,[...input,'-vf','scale=576:1024:force_original_aspect_ratio=increase,crop=576:1024,format=yuv420p','-r','24','-an',...encode],120000,`pemulihan adegan ${i+1}`);}catch(secondError){throw new Error(`Adegan ${i+1} gagal dirender. Detail: ${String(secondError?.message||firstError?.message||'cek FFmpeg di panel').slice(0,280)}`);}}}clips.push({path:clip,seconds});
    }
    await onProgress('Gerak kamera dan transisi adegan sedang dirender.');const silent=path.join(dir,'silent.mp4'),filter=[];let previous='[0:v]',elapsed=0;
    for(let i=1;i<clips.length;i++){elapsed+=clips[i-1].seconds;const label=`[xf${i}]`,offset=(elapsed-transition*i).toFixed(3);filter.push(`${previous}[${i}:v]xfade=transition=fade:duration=${transition}:offset=${offset}${label}`);previous=label;}filter.push(`${previous}format=yuv420p[vout]`);
    const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg',encoder=videoEncoderArgs(ffmpeg),xfadeArgs=['-hide_banner','-loglevel','error','-y',...clips.flatMap(x=>['-i',x.path]),'-filter_complex',filter.join(';'),'-map','[vout]','-an','-r','24',...encoder,'-pix_fmt','yuv420p','-movflags','+faststart',silent];
    try{if(testHooks.forceXfadeFailure)throw new Error('Simulated xfade unavailable.');await run(ffmpeg,xfadeArgs,180000,'transisi antaradegan');}catch(xfadeError){await onProgress('FFmpeg membatasi crossfade; memakai transisi potong halus dengan gerak kamera tetap aktif.');const concat=path.join(dir,'clips.txt'),entries=clips.map(x=>`file '${x.path.replace(/'/g,"'\\''")}'`).join('\n')+'\n';await fs.writeFile(concat,entries,{mode:0o600});await fs.rm(silent,{force:true});try{await run(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',concat,'-t',String(duration),'-an','-c:v','copy','-movflags','+faststart',silent],180000,'penggabungan adegan kompatibel');}catch(concatError){throw new Error(`Transisi dan penggabungan video gagal. FFmpeg: ${String(concatError?.message||xfadeError?.message||'periksa versi FFmpeg').slice(0,300)}`);}}
    const voice=allowVoice?await synthesize(story.scenes.map(s=>s.narration).join('. '),dir):null,output=path.join(dir,'story.mp4');const musicPath=String(process.env.STORY_VIDEO_MUSIC||'').trim()?path.resolve(process.env.STORY_VIDEO_MUSIC.trim()):'';
    if(musicPath){let stat;try{stat=await fs.stat(musicPath);}catch{throw new Error('File musik STORY_VIDEO_MUSIC tidak ditemukan.');}if(!stat.isFile()||stat.size>40*1024*1024)throw new Error('File musik harus berupa file biasa dan maksimal 40 MB.');}
    if(voice&&musicPath)await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-i',silent,'-i',voice,'-stream_loop','-1','-i',musicPath,'-filter_complex','[1:a]volume=1.0[v];[2:a]volume=0.16[m];[v][m]amix=inputs=2:duration=longest:dropout_transition=2[a]','-map','0:v:0','-map','[a]','-c:v','copy','-t',String(duration),'-c:a','aac','-b:a','112k','-movflags','+faststart',output],90000);
    else if(voice)await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-i',silent,'-i',voice,'-map','0:v:0','-map','1:a:0','-c:v','copy','-af','apad','-t',String(duration),'-c:a','aac','-b:a','96k','-movflags','+faststart',output],90000);
    else if(musicPath)await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-i',silent,'-stream_loop','-1','-i',musicPath,'-map','0:v:0','-map','1:a:0','-c:v','copy','-t',String(duration),'-c:a','aac','-b:a','96k','-movflags','+faststart',output],90000);else await fs.rename(silent,output);
    const result=await fs.readFile(output);if(!result.length||result.length>MAX_VIDEO_BYTES)throw new Error('Video hasil melewati batas 40 MB; coba topik lebih singkat.');await onProgress('Animasi selesai, sedang mengirim MP4.');
    return{buffer:result,hasVoice:Boolean(voice),hasMusic:Boolean(musicPath),duration,title:story.title,illustration:'AI Horde free',storyMode:story.source||'ai'};
  }finally{await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});}
}
function localFallbackStory(topic){
  const subject=safeString(topic,110),title=`${subject} — cerita animasi`;
  const characterGuide='Raka, pemuda dewasa berambut hitam ikal, memakai jaket kuning mustard, celana biru tua dan sepatu putih. Mira, perempuan dewasa berambut bob hitam, memakai hoodie hijau mint dan rok magenta. Bentuk wajah, rambut dan pakaian harus tetap sama di semua adegan.';
  const scenes=[
    {caption:'Penemuan yang tak terduga',narration:`Saat mencari petunjuk tentang ${subject}, Raka menemukan benda kecil bercahaya di dekat jalan setapak. Mira datang membantu, dan mereka sadar cahaya itu berkedip mengikuti suara langkah mereka.`,visual:`Raka berjaket mustard mengangkat benda bercahaya, Mira ber-hoodie mint terkejut di jalan setapak senja.`,motion:'Raka berjongkok lalu mengangkat benda, kamera mendekat.'},
    {caption:'Petunjuk pertama',narration:'Mereka mengikuti kilau itu sampai ke sebuah rumah tua yang pintunya terbuka sedikit. Raka ingin masuk segera, tetapi Mira menunjuk jejak kaki kecil yang justru mengarah ke taman belakang.',visual:'Raka menunjuk pintu kayu, Mira memperlihatkan jejak kaki menuju taman, ekspresi penasaran.',motion:'Mira memberi isyarat, keduanya berlari kecil.'},
    {caption:'Teka-teki makin rumit',narration:'Di taman, mereka menemukan pita warna-warni tersangkut pada ranting. Raka menariknya perlahan dan sebuah lonceng berbunyi, membuat sekawanan burung beterbangan di atas kepala mereka.',visual:'Taman hangat dengan pita warna-warni, Raka menarik pita dan Mira tertawa saat burung terbang.',motion:'Pita tertarik, burung mengepak, kamera menengadah.'},
    {caption:'Mereka hampir menyerah',narration:'Tiba-tiba angin mengacak semua petunjuk dan lampu kecilnya meredup. Raka merasa usahanya sia-sia, namun Mira mengingatkan bahwa mereka sudah menemukan jalan karena saling memperhatikan.',visual:'Kertas petunjuk terbang, cahaya meredup, Raka tampak kecewa sementara Mira menenangkan.',motion:'Angin menerbangkan kertas, Mira menepuk bahu Raka.'},
    {caption:'Kerja sama menemukan jawabannya',narration:'Mereka menyusun kembali potongan pita dan mengikuti bunyi lonceng yang kini terdengar pelan. Raka melihat bayangan bergerak di balik bangku, sedangkan Mira mendekat dengan hati-hati sambil tersenyum.',visual:'Raka dan Mira bekerja sama di bawah pohon, melihat anak kucing kecil di balik bangku.',motion:'Mira berjongkok, Raka mengulurkan tangan.'},
    {caption:'Akhir yang menghangatkan',narration:'Ternyata cahaya itu milik kalung anak kucing yang tersesat. Mereka mengantarnya pulang dan pemiliknya berterima kasih. Raka dan Mira pulang sambil tertawa, membawa cerita baru dari petualangan sederhana.',visual:'Raka dan Mira mengembalikan kucing pada pemiliknya, suasana rumah hangat dan penuh senyum.',motion:'Kucing melompat, semua tertawa, kamera menjauh.'},
  ];
  return{title,characterGuide,scenes,source:'local-template'};
}
export async function createStoryVideo(topic,{durationSeconds=VIDEO_SECONDS,allowVoice=true,onProgress=async()=>{},chatId=''}={}){
  const clean=safeString(topic,MAX_TOPIC);if(clean.length<4)throw new Error('Tulis topik cerita minimal 4 karakter.');let story;
  try{story=await generateStory(clean,chatId);}catch(error){if(!/AI gratis belum mengembalikan naskah|Naskah belum selesai|Format naskah AI belum lengkap|Naskah AI belum lengkap/i.test(String(error?.message||'')))throw error;story=localFallbackStory(clean);await onProgress('AI gratis tidak mengirim naskah, jadi saya lanjutkan dengan cerita lokal, subtitle, dan ilustrasi AI supaya videonya tetap jadi.');}
  await onProgress('Naskah selesai, menyiapkan ilustrasi komik AI tiap adegan.');const result=await renderStoryVideo(story,{durationSeconds,allowVoice,onProgress});result.storyMode=story.source||'ai';return result;
}
