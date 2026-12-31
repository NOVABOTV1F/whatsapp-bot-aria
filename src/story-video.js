import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import sharp from 'sharp';
import { generateHordeImage } from './free-image.js';
import { generateOpenRouterClip } from './openrouter-video.js';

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
  if(clean.some(s=>s.caption.length<3||s.narration.split(/\s+/).filter(Boolean).length<8||!s.visual))throw new Error('Beberapa adegan AI belum lengkap.');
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

async function requestDkey(messages){
  if(testHooks.requestDkey)return testHooks.requestDkey({messages});
  const key=String(process.env.DKEY_API_KEY||'').trim();if(!key)throw new Error('DKEY_API_KEY belum diisi.');
  const rawBase=String(process.env.DKEY_BASE_URL||'https://dkey.my.id/v1').replace(/\/+$/,'');
  const model=String(process.env.STORY_VIDEO_DKEY_MODEL||process.env.AI_MODEL_GPT||process.env.AI_MODEL_DEEPSEEK||'dkey/deepseek-v4.1-flash').trim();
  const response=await fetch(`${rawBase}/chat/completions`,{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({model,messages,temperature:0.55,max_tokens:5200}),signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw new Error(`DKEY HTTP ${response.status}.`);
  const data=await response.json().catch(()=>null),choice=data?.choices?.[0]||{},content=choice.message?.content;
  if(typeof content!=='string'||!content.trim())throw new Error('DKEY belum mengembalikan naskah cerita.');
  return{content,finish:String(choice.finish_reason||'stop'),model:String(data?.model||model)};
}
async function requestStory(messages){
  if(testHooks.request){const models=await freeModels();return requestJson(models,messages);}
  const hasDkey=Boolean(String(process.env.DKEY_API_KEY||'').trim()),hasOpenRouter=Boolean(String(process.env.OPENROUTER_API_KEY||'').trim()),paidProvider=String(process.env.STORY_VIDEO_AI_PROVIDER||'free').trim().toLowerCase();
  if(paidProvider==='dkey'&&hasDkey){try{return await requestDkey(messages);}catch(error){if(!hasOpenRouter)throw error;}}
  if(hasOpenRouter){const models=await freeModels();return requestJson(models,messages);}
  if(paidProvider==='dkey'&&hasDkey)return requestDkey(messages);
  throw new Error('Isi DKEY_API_KEY atau OPENROUTER_API_KEY privat di .env server untuk membuat naskah AI.');
}

function storyPrompt(topic){return `Tulis naskah video cerita berbahasa Indonesia untuk topik: ${JSON.stringify(topic)}. Buat tepat 6 adegan untuk video vertikal animasi sekitar 2 menit, dengan gaya film kartun 3D yang ekspresif, karakter konsisten, pencahayaan sinematik, dan gerak kamera yang halus. Setiap adegan berisi caption pendek (maks. 7 kata), narration seperti dialog/narasi subtitle 16-22 kata, visual berupa aksi yang jelas dan berbeda (bukan pose yang sama), ekspresi/gestur tokoh, latar dan pencahayaan, maks. 35 kata, serta motion cue kamera/tokoh maks. 12 kata. Tetapkan rupa, usia dewasa bila manusia, pakaian dan ciri setiap tokoh di characterGuide, lalu pertahankan semuanya konsisten. Alur lengkap pembuka-konflik-puncak-penutup; isi narration harus cocok dengan adegan dan layak ditampilkan sebagai subtitle. JSON saja: {"title":"...","characterGuide":"...","scenes":[{"caption":"...","narration":"...","visual":"...","motion":"..."}]}. Jangan keluarkan markdown/keterangan.`;}
const SYSTEM='Kamu penulis cerita berbahasa Indonesia. Ikuti skema JSON dengan tepat. Isi cerita aman untuk semua umur, tidak memuat instruksi tindakan berbahaya.';

async function generateStory(topic,chatId=''){
  const prompt=storyPrompt(topic),hash=createHash('sha256').update(String(chatId)+'\0'+SYSTEM+'\0'+prompt).digest('hex'),dataRoot=testHooks.dataDir||ROOT;
  await fs.mkdir(dataRoot,{recursive:true,mode:0o700});await fs.chmod(dataRoot,0o700).catch(()=>{});
  const resumePath=path.join(dataRoot,`resume-${hash}.json`);let saved={};try{saved=JSON.parse(await fs.readFile(resumePath,'utf8'));}catch{}
  let partial=saved.hash===hash?String(saved.partial||''):'';
  for(let part=0;part<4;part++){
    const userPrompt=partial?`PERMINTAAN ASLI:\n${prompt}\n\nLanjutkan tepat setelah karakter terakhir output JSON yang belum lengkap ini. Jangan mengulang atau mengubah bagian sebelumnya. Akhiri JSON valid.\n\nOUTPUT SEBELUMNYA:\n${partial.slice(-24000)}\n\nLanjutkan sekarang.`:prompt;
    const result=await requestStory([{role:'system',content:SYSTEM},{role:'user',content:userPrompt}]);partial+=result.content;
    try{const story=parseStoryDocument(partial);await fs.rm(resumePath,{force:true});return story;}catch(e){
      await writePrivate(resumePath,JSON.stringify({hash,partial:partial.slice(-30000),updatedAt:new Date().toISOString()}));
      if(part===3)throw new Error('Naskah belum selesai setelah beberapa sambungan. Ulangi perintah yang sama untuk melanjutkan.');
      if(result.finish!=='length'&&partial.length>28000)throw new Error('Naskah AI terlalu panjang untuk dilanjutkan dengan aman.');
    }
  }
  throw new Error('Naskah cerita belum selesai.');
}

function createOverlaySvg(story,scene,index,total){
  const titleLines=wrap(story.title,32,2).map((line,i)=>`<text x="288" y="${70+i*28}" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="21" font-weight="800" stroke="#07111f" stroke-width="5" paint-order="stroke">${xml(line)}</text>`).join('');
  const caption=wrap(scene.caption,32,1).map(line=>`<text x="288" y="818" text-anchor="middle" fill="#ffd980" font-family="sans-serif" font-size="19" font-weight="800" stroke="#07111f" stroke-width="4" paint-order="stroke">${xml(line)}</text>`).join('');
  const subtitles=wrap(scene.narration,31,4).map((line,i)=>`<text x="288" y="${862+i*27}" text-anchor="middle" fill="#fffaf5" font-family="sans-serif" font-size="17" font-weight="700" stroke="#07111f" stroke-width="4" paint-order="stroke">${xml(line)}</text>`).join('');
  const progress=Array.from({length:total},(_,i)=>`<rect x="34" y="132" width="${508/total-5}" height="4" rx="2" fill="${i<=index?'#fff2cf':'#ffffff'}" opacity="${i<=index?'.96':'.42'}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="576" height="1024" viewBox="0 0 576 1024"><defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#050914" stop-opacity=".6"/><stop offset=".18" stop-color="#050914" stop-opacity="0"/><stop offset=".58" stop-color="#050914" stop-opacity="0"/><stop offset="1" stop-color="#050914" stop-opacity=".94"/></linearGradient></defs><rect width="576" height="1024" fill="url(#shade)"/><rect x="20" y="25" width="536" height="98" rx="24" fill="#07111f" opacity=".4" stroke="#fff" stroke-opacity=".16"/>${titleLines}${progress}<rect x="22" y="782" width="532" height="218" rx="24" fill="#07111f" opacity=".68" stroke="#ffffff" stroke-opacity=".14"/>${caption}${subtitles}<text x="288" y="985" text-anchor="middle" fill="#f6dfb0" font-family="sans-serif" font-size="14" font-weight="700" letter-spacing="2">ADEGAN ${String(index+1).padStart(2,'0')}  /  ${String(total).padStart(2,'0')} • ARIA</text></svg>`;
}

function imagePrompt(story,scene,index){
  const anchor=safeString(story.characterGuide,300)||'Gunakan tokoh utama yang sama persis di seluruh adegan.';
  const style=safeString(process.env.STORY_VIDEO_ART_STYLE||'polished Indonesian stylized 3D animated short-film keyframe, rounded expressive characters with dimensional shading, cinematic depth of field, rich warm colors, detailed familiar setting, consistent cast, professional family-friendly CGI cartoon',260);
  return `${style}. Portrait 2:3 artwork centered for cropping to a 9:16 animated short. Scene ${index+1} of the same story titled “${safeString(story.title,80)}”. Keep recurring characters visually identical: ${anchor}. Scene action and environment: ${safeString(scene.visual,230)}. Show a different action pose, readable emotion and hand gesture, with detailed foreground/midground/background and warm cinematic light. Camera/action cue: ${safeString(scene.motion||'gentle camera push and character gesture',70)}. Keep main characters within the center 75% for vertical crop. One clean comic animation keyframe, no text, no letters, no watermark, no collage, no extra limbs.`.slice(0,1000);
}
function local3dSceneSvg(index){
  const palettes=[['#15294d','#ef9c5a','#3b8f79'],['#373060','#f1b364','#2f8ca0'],['#193954','#f47e64','#659857'],['#472750','#e7a66d','#298b84'],['#173f46','#f3c66e','#667bc0'],['#25385b','#f08c75','#6b9a5d']];
  const [sky,sun,ground]=palettes[index%palettes.length],phase=index%6,move=phase%3;
  const heroX=phase%2?222:212,heroY=650,compX=phase%2?408:410;
  const heroArm=move===0?'M-54 50 Q-105 15 -93 -54':move===1?'M-54 50 Q-104 78 -82 118':'M-54 50 Q-99 -18 -78 -82';
  const companionArm=move===1?'M48 50 Q101 2 87 -58':'M48 50 Q104 82 78 120';
  const prop=phase===0?'<g><circle cx="306" cy="402" r="52" fill="#ffdc87" opacity=".14"/><circle cx="306" cy="402" r="24" fill="#fff0ad"/><circle cx="306" cy="402" r="12" fill="#fff"/><path d="M306 360v-18M306 462v-18M264 402h-18M366 402h-18" stroke="#ffe9a8" stroke-width="5" stroke-linecap="round"/></g>':phase===1?'<g><path d="M290 455h92l-12 86h-68Z" fill="#b87c4f" stroke="#f2ca90" stroke-width="6"/><path d="M302 470h68M310 492h53" stroke="#6e4233" stroke-width="8" stroke-linecap="round"/></g>':phase===2?'<g><path d="M293 484q20-80 47 0M327 484q24-82 49 0" fill="none" stroke="#f6dfaa" stroke-width="9"/><circle cx="310" cy="468" r="13" fill="#ffcb67"/><circle cx="360" cy="464" r="13" fill="#ffcb67"/></g>':phase===3?'<g><path d="M280 487l34-45 28 42 31-31 31 47" fill="none" stroke="#ffe4a5" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="307" cy="435" r="10" fill="#ffca66"/></g>':phase===4?'<g><path d="M292 484q0-48 42-43 40 4 38 44" fill="#d5a476"/><circle cx="330" cy="450" r="25" fill="#fff0c5"/><circle cx="323" cy="448" r="3" fill="#23334a"/><circle cx="337" cy="448" r="3" fill="#23334a"/></g>':'<g><path d="M280 475q30-54 60 0t60 0" fill="none" stroke="#f7e2bd" stroke-width="10"/><path d="M298 485q30 25 60 0" fill="none" stroke="#f8d57d" stroke-width="6"/></g>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="576" height="1024" viewBox="0 0 576 1024"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".62" stop-color="${sun}" stop-opacity=".78"/><stop offset="1" stop-color="${ground}"/></linearGradient><radialGradient id="sunGlow"><stop stop-color="#ffe8ac" stop-opacity=".9"/><stop offset="1" stop-color="${sun}" stop-opacity="0"/></radialGradient><linearGradient id="skin" x1="0" x2="1" y2="1"><stop stop-color="#ffdfba"/><stop offset=".55" stop-color="#e9a77f"/><stop offset="1" stop-color="#a96153"/></linearGradient><linearGradient id="coat" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffda78"/><stop offset=".52" stop-color="#d88335"/><stop offset="1" stop-color="#7c3d38"/></linearGradient><linearGradient id="coat2" x1="0" x2="1" y2="1"><stop stop-color="#83ead0"/><stop offset=".55" stop-color="#268f86"/><stop offset="1" stop-color="#17556d"/></linearGradient><linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${ground}"/><stop offset="1" stop-color="#111927"/></linearGradient><filter id="shadow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="12"/></filter><filter id="glow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="22"/></filter></defs><rect width="576" height="1024" fill="url(#sky)"/><circle cx="452" cy="180" r="150" fill="url(#sunGlow)"/><circle cx="452" cy="180" r="64" fill="#ffe4a1" opacity=".84"/><path d="M0 540Q105 410 210 540t210-18q82-84 156 15v230H0Z" fill="#172b40" opacity=".5"/><path d="M0 620q96-70 190 0t190 0q102-65 196 0v404H0Z" fill="url(#floor)"/><path d="M0 699h576M0 795h576M0 902h576M100 620L15 1024M250 620l-40 404M410 620l70 404" stroke="#d4d9d8" stroke-opacity=".11" stroke-width="3"/><g opacity=".34"><path d="M34 250h106v250H34zM43 264h88v96H43zM51 381h28v65H51zM97 381h28v65H97z" fill="#101a2b" stroke="#f5d7a9" stroke-width="5"/><path d="M36 252l51-56 54 56" fill="#d08463" stroke="#f1c18d" stroke-width="6"/><path d="M463 305h80v225h-80zM471 318h64v94h-64z" fill="#10243b" stroke="#f6d49e" stroke-width="5"/></g><g opacity=".85">${prop}</g><ellipse cx="306" cy="870" rx="212" ry="42" fill="#08111f" opacity=".55" filter="url(#shadow)"/><g transform="translate(${heroX} ${heroY})"><ellipse cx="0" cy="216" rx="80" ry="17" fill="#0d1724" opacity=".5"/><path d="M-43 115l-29 122q-3 14 13 17h28l29-115 31 115h32q16-5 11-20L42 115Z" fill="#1b2b45" stroke="#e3bd89" stroke-opacity=".45" stroke-width="5"/><path d="M-57 237q25-15 52 4l-6 18h-59q-10-13 13-22ZM41 239q24-12 46 5l10 14H37Z" fill="#ecedea" stroke="#7186a0" stroke-width="4"/><path d="M-56 30q-11 23-13 112 62 40 138 0Q56 61 44 30 9 6-20 10Z" fill="url(#coat)" stroke="#f5cf90" stroke-width="6"/><path d="M-17 29l18 58 21-60" fill="#f7f0df"/><path d="${heroArm}" fill="none" stroke="url(#coat)" stroke-width="23" stroke-linecap="round"/><circle cx="-93" cy="-54" r="13" fill="url(#skin)"/><path d="M-37 16q-36-27-28-72 2-61 58-70 64-5 77 52 11 52-17 88L29 27Z" fill="#121b2d" stroke="#44506c" stroke-width="6"/><ellipse cx="0" cy="-57" rx="48" ry="56" fill="url(#skin)" stroke="#f2c7a1" stroke-width="4"/><path d="M-49-68q1-61 52-63 52 4 51 58-37-21-61-25-16 21-42 30Z" fill="#191b2b"/><path d="M-29-49q12-10 24 0M8-49q12-10 24 0" stroke="#533c42" stroke-width="5" stroke-linecap="round"/><ellipse cx="-16" cy="-38" rx="4" ry="6" fill="#142439"/><ellipse cx="18" cy="-38" rx="4" ry="6" fill="#142439"/><path d="M-11-17q12 12 24 0" fill="none" stroke="#8c3f49" stroke-width="4" stroke-linecap="round"/><path d="M-53-74q4-41 45-56" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="7" stroke-linecap="round"/></g><g transform="translate(${compX} ${heroY+40}) scale(.78)"><ellipse cx="0" cy="216" rx="78" ry="16" fill="#0d1724" opacity=".5"/><path d="M-40 112l-29 123q-3 14 14 17h27l29-112 29 112h33q16-6 10-20L42 112Z" fill="#202e4a" stroke="#b8e4d6" stroke-opacity=".36" stroke-width="5"/><path d="M-54 235q24-13 48 5l-5 15h-57q-9-12 14-20ZM40 237q24-12 46 6l8 13H36Z" fill="#eef0e8" stroke="#738b9a" stroke-width="4"/><path d="M-56 27q-11 29-11 117 62 34 135 0Q57 62 43 27 7 7-20 10Z" fill="url(#coat2)" stroke="#b8e8d7" stroke-width="6"/><path d="${companionArm}" fill="none" stroke="url(#coat2)" stroke-width="22" stroke-linecap="round"/><circle cx="87" cy="-58" r="12" fill="url(#skin)"/><path d="M-38 17q-35-30-28-75 3-61 57-68 58-5 73 51 10 51-14 87L26 27Z" fill="#171b2c" stroke="#4b536b" stroke-width="6"/><ellipse cx="0" cy="-57" rx="47" ry="55" fill="url(#skin)" stroke="#f2c7a1" stroke-width="4"/><path d="M-48-69q1-58 51-61 48 5 49 57-35-20-59-24-16 19-41 28Z" fill="#171827"/><path d="M-28-48q10-8 21 0M9-48q10-8 21 0" stroke="#533c42" stroke-width="5" stroke-linecap="round"/><ellipse cx="-16" cy="-38" rx="4" ry="6" fill="#142439"/><ellipse cx="17" cy="-38" rx="4" ry="6" fill="#142439"/><path d="M-11-17q12 10 24 0" fill="none" stroke="#8c3f49" stroke-width="4" stroke-linecap="round"/><path d="M-48-73q4-41 42-55" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="7" stroke-linecap="round"/></g><rect width="576" height="1024" fill="url(#sunGlow)" opacity=".13"/></svg>`;
}
async function renderLocal3dArt(story,scene,index,target){
  const svg=local3dSceneSvg(index);
  await sharp(Buffer.from(svg)).png({compressionLevel:8}).toFile(target);
}
function localArtFallbackAllowed(){return !['false','0','no','off'].includes(String(process.env.STORY_VIDEO_ALLOW_LOCAL_ART_FALLBACK||'true').trim().toLowerCase());}
async function generateSceneArt(story,dir,onProgress=async()=>{}){
  const images=new Array(story.scenes.length);let cursor=0,completed=0,localFallbackCount=0,localOnly=false,providerFailure='',failureProgressSent=false;
  const worker=async()=>{while(true){const index=cursor++;if(index>=story.scenes.length)return;const prompt=imagePrompt(story,story.scenes[index],index),target=path.join(dir,`art-${String(index).padStart(2,'0')}.png`);let result;
    if(index===0)await onProgress(`Menyiapkan ${story.scenes.length} adegan kartun 3D dan animasi kamera.`);
    if(localOnly){localFallbackCount++;await renderLocal3dArt(story,story.scenes[index],index,target);images[index]=target;completed++;if(completed===2||completed===story.scenes.length)await onProgress(`Adegan animasi ${completed}/${story.scenes.length} siap.`);continue;}
    try{result=testHooks.generateImage?await testHooks.generateImage(prompt,{index,scene:story.scenes[index]}):await generateHordeImage(prompt,{maxWaitMs:300000,width:512,height:768,seed:parseInt(createHash('sha256').update(`${story.title}\0${story.characterGuide}`).digest('hex').slice(0,8),16)});}
    catch(error){if(!localArtFallbackAllowed())throw new Error(`AI Horde gagal membuat adegan ${index+1}: ${safeString(error?.message||'layanan tidak tersedia',150)}. Set STORY_VIDEO_ALLOW_LOCAL_ART_FALLBACK=true untuk tetap mengirim video dengan ilustrasi lokal.`);localOnly=true;providerFailure=providerFailure||safeString(error?.message||'layanan tidak tersedia',150);localFallbackCount++;await renderLocal3dArt(story,story.scenes[index],index,target);if(!failureProgressSent){failureProgressSent=true;await onProgress(`AI Horde gagal (${providerFailure}); video tetap dilanjutkan dengan ilustrasi 3D lokal.`);}images[index]=target;completed++;if(completed===2||completed===story.scenes.length)await onProgress(`Adegan animasi ${completed}/${story.scenes.length} siap.`);continue;}
    if(!result?.buffer||!Buffer.isBuffer(result.buffer)){if(!localArtFallbackAllowed())throw new Error(`AI Horde tidak mengembalikan gambar valid untuk adegan ${index+1}; set STORY_VIDEO_ALLOW_LOCAL_ART_FALLBACK=true untuk ilustrasi lokal.`);localFallbackCount++;await renderLocal3dArt(story,story.scenes[index],index,target);images[index]=target;completed++;continue;}
    try{await sharp(result.buffer,{failOn:'error'}).rotate().resize(576,1024,{fit:'cover',position:'attention'}).png({compressionLevel:8}).toFile(target);}catch(error){if(!localArtFallbackAllowed())throw new Error(`Gambar AI adegan ${index+1} rusak/tidak didukung; set STORY_VIDEO_ALLOW_LOCAL_ART_FALLBACK=true untuk ilustrasi lokal.`);localFallbackCount++;await renderLocal3dArt(story,story.scenes[index],index,target);}
    images[index]=target;completed++;if(completed===2||completed===story.scenes.length)await onProgress(`Adegan animasi ${completed}/${story.scenes.length} siap.`);
  }};
  const settled=await Promise.allSettled(Array.from({length:Math.min(2,story.scenes.length)},()=>worker()));const failed=settled.find(x=>x.status==='rejected');if(failed)throw failed.reason;return{images,localFallbackCount};
}

async function composeSceneFrame(story,scene,index,total,artPath,output){
  const overlay=Buffer.from(createOverlaySvg(story,scene,index,total));await sharp(artPath).composite([{input:overlay}]).png({compressionLevel:8}).toFile(output);
}

function run(binary,args,timeout=120000,stage='video'){return new Promise((resolve,reject)=>{const child=spawn(binary,args,{stdio:['ignore','ignore','pipe']});let stderr='',settled=false;child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-3000);});const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);fn(value);};const timer=setTimeout(()=>{child.kill('SIGKILL');finish(reject,new Error(`Render ${stage} melewati batas waktu ${Math.round(timeout/1000)} detik.`));},timeout);child.once('error',()=>finish(reject,new Error(binary.includes('ffmpeg')?'FFmpeg tidak tersedia di server.':'Sintesis suara gagal.')));child.once('close',(code,signal)=>{if(code===0)return finish(resolve);const detail=safeString(stderr.replace(/(?:\/home\/[^\s]+|\/tmp\/[^\s]+)/g,'[file]'),240);const reason=detail?`: ${detail}`:` (kode ${code??signal??'tidak diketahui'})`;finish(reject,new Error(binary.includes('ffmpeg')?`FFmpeg gagal saat ${stage}${reason}`:`Suara narasi tidak tersedia${reason}`));});});}
function videoEncoderArgs(binary){const probe=spawnSync(binary,['-hide_banner','-encoders'],{encoding:'utf8',timeout:10000,maxBuffer:4*1024*1024,windowsHide:true});const encoders=`${probe.stdout||''}\n${probe.stderr||''}`;if(probe.status===0&&!/\blibx264\b/.test(encoders))return['-c:v','mpeg4','-q:v','4','-threads','2'];return['-c:v','libx264','-preset','veryfast','-crf','23','-threads','2'];}
function quoteConcat(file){return `'${file.replace(/'/g,"'\\''")}'`;}
export function splitTtsText(text,maxChars=180){const words=String(text||'').replace(/\s+/g,' ').trim().split(' ').filter(Boolean),chunks=[];let current='';for(const word of words){if(word.length>maxChars)return[];const next=current?`${current} ${word}`:word;if(next.length>maxChars&&current){chunks.push(current);current=word;}else current=next;}if(current)chunks.push(current);return chunks;}
async function synthesizeGoogleTts(narration,dir,filename){if(testHooks.googleTts)return testHooks.googleTts(narration,dir,filename);const chunks=splitTtsText(narration);if(!chunks.length||chunks.length>24)return null;const stem=filename.replace(/\.(wav|mp3)$/i,''),files=chunks.map((_,i)=>path.join(dir,`${stem}-google-${String(i).padStart(2,'0')}.mp3`)),list=path.join(dir,`${stem}-google-concat.txt`),output=path.join(dir,`${stem}-google.mp3`),fetchImpl=testHooks.googleFetch||fetch;try{for(let i=0;i<chunks.length;i++){const url=new URL('https://translate.google.com/translate_tts');url.searchParams.set('ie','UTF-8');url.searchParams.set('q',chunks[i]);url.searchParams.set('tl','id');url.searchParams.set('client','tw-ob');url.searchParams.set('ttsspeed','1');const response=await fetchImpl(url,{headers:{'user-agent':'Mozilla/5.0','accept':'audio/mpeg'},signal:AbortSignal.timeout(15000)});if(!response.ok||!String(response.headers.get('content-type')||'').toLowerCase().includes('audio/'))throw new Error(`Google TTS HTTP ${response.status}`);const audio=Buffer.from(await response.arrayBuffer());if(audio.length<512||audio.length>2*1024*1024)throw new Error('Google TTS audio length invalid.');await writePrivate(files[i],audio);}await writePrivate(list,files.map(file=>`file ${quoteConcat(file)}`).join('\n'));await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',list,'-c:a','libmp3lame','-b:a','96k',output],90000,'TTS fallback');const stat=await fs.stat(output);if(stat.size>1000)return output;throw new Error('Google TTS produced an empty MP3.');}catch{return null;}finally{for(const file of [...files,list])await fs.unlink(file).catch(()=>{});}}
async function synthesize(narration,dir,filename='narration'){
  if(testHooks.synthesize)return testHooks.synthesize(narration,dir,filename);
  const output=path.join(dir,`${filename.replace(/\.(wav|mp3)$/i,'')}.mp3`);
  if(!testHooks.skipEdgeTts){try{const {EdgeTTS}=await import('node-edge-tts');const tts=new EdgeTTS({voice:String(process.env.STORY_VIDEO_TTS_VOICE||'id-ID-GadisNeural').trim(),lang:'id-ID',outputFormat:'audio-24khz-96kbitrate-mono-mp3',timeout:45000});await tts.ttsPromise(narration,output);const stat=await fs.stat(output);if(stat.size>1000)return output;}catch{}await fs.rm(output,{force:true}).catch(()=>{});}
  const google=await synthesizeGoogleTts(narration,dir,filename);if(google)return google;
  for(const binary of ['espeak-ng','espeak']){if(spawnSync(binary,['--version'],{stdio:'ignore',timeout:3000}).error)continue;const local=path.join(dir,`${filename.replace(/\.(wav|mp3)$/i,'')}.wav`);try{await run(binary,['-v','id','-s','148','-w',local,narration],45000);const stat=await fs.stat(local);if(stat.size>44)return local;}catch{}await fs.rm(local,{force:true}).catch(()=>{});}return null;
}
const ttsHelp='Suara narasi Indonesia gagal dari Edge TTS, Google TTS cadangan, dan espeak lokal. Cek jaringan HTTPS/TTS atau pasang espeak-ng; video senyap tidak akan dikirim.';

export async function renderStoryVideo(story,{durationSeconds=VIDEO_SECONDS,allowVoice=true,onProgress=async()=>{}}={}){
  const duration=Number(durationSeconds);if(!Number.isFinite(duration)||duration<2||duration>180)throw new Error('Durasi video harus 2–180 detik.');
  await fs.mkdir(ROOT,{recursive:true,mode:0o700});await fs.chmod(ROOT,0o700).catch(()=>{});const dir=path.join(ROOT,randomUUID());await fs.mkdir(dir,{mode:0o700});const clips=[];
  try{
    const voice=allowVoice?await synthesize(story.scenes.map(s=>s.narration).join('. '),dir):null;if(allowVoice&&!voice)throw new Error(ttsHelp);
    const artResult=await generateSceneArt(story,dir,onProgress),art=artResult.images,transition=0.7,rawDuration=duration+transition*(story.scenes.length-1);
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
    const output=path.join(dir,'story.mp4');const musicPath=String(process.env.STORY_VIDEO_MUSIC||'').trim()?path.resolve(process.env.STORY_VIDEO_MUSIC.trim()):'';
    if(musicPath){let stat;try{stat=await fs.stat(musicPath);}catch{throw new Error('File musik STORY_VIDEO_MUSIC tidak ditemukan.');}if(!stat.isFile()||stat.size>40*1024*1024)throw new Error('File musik harus berupa file biasa dan maksimal 40 MB.');}
    if(voice&&musicPath)await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-i',silent,'-i',voice,'-stream_loop','-1','-i',musicPath,'-filter_complex','[1:a]volume=1.0[v];[2:a]volume=0.16[m];[v][m]amix=inputs=2:duration=longest:dropout_transition=2[a]','-map','0:v:0','-map','[a]','-c:v','copy','-t',String(duration),'-c:a','aac','-b:a','112k','-movflags','+faststart',output],90000);
    else if(voice)await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-i',silent,'-i',voice,'-map','0:v:0','-map','1:a:0','-c:v','copy','-af','apad','-t',String(duration),'-c:a','aac','-b:a','96k','-movflags','+faststart',output],90000);
    else if(musicPath)await run(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-i',silent,'-stream_loop','-1','-i',musicPath,'-map','0:v:0','-map','1:a:0','-c:v','copy','-t',String(duration),'-c:a','aac','-b:a','96k','-movflags','+faststart',output],90000);else await fs.rename(silent,output);
    const result=await fs.readFile(output);if(!result.length||result.length>MAX_VIDEO_BYTES)throw new Error('Video hasil melewati batas 40 MB; coba topik lebih singkat.');await onProgress('Animasi selesai, sedang mengirim MP4.');
    return{buffer:result,hasVoice:Boolean(voice),hasMusic:Boolean(musicPath),duration,title:story.title,illustration:artResult.localFallbackCount===art.length?'Ilustrasi 3D lokal (fallback AI Horde)':artResult.localFallbackCount?'AI Horde + fallback 3D lokal':'AI Horde',illustrationFallback:artResult.localFallbackCount,storyMode:story.source||'ai'};
  }finally{await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});}
}

function makeNativeVideoPlan(story, clipCount) {
  const count=Math.max(story.scenes.length,Math.min(10,Math.floor(Number(clipCount)||10)));
  const allocation=story.scenes.map(()=>1);
  for(let i=0;i<count-story.scenes.length;i++)allocation[i%allocation.length]++;
  const plan=[];
  for(let sceneIndex=0;sceneIndex<story.scenes.length;sceneIndex++)for(let shot=0;shot<allocation[sceneIndex];shot++)plan.push({sceneIndex,shot,shotsInScene:allocation[sceneIndex]});
  return plan;
}
function nativeVideoPrompt(story,scene,shot,shotsInScene,clipSeconds=8){
  const character=safeString(story.characterGuide,360)||'Pertahankan tokoh dan pakaian secara konsisten di seluruh klip.';
  const movement=shot===0?safeString(scene.motion||'kamera bergerak mendekat perlahan',100):'lanjutkan momen yang sama dari sudut kamera baru, aksi dan ekspresi berkembang alami';
  return `Buat klip video animasi vertikal 9:16 selama ${clipSeconds} detik. Gaya film kartun 3D CGI premium untuk keluarga, karakter bulat ekspresif dengan detail wajah, shading dimensional, pencahayaan sinematik, latar Indonesia yang kaya detail dan gerakan karakter sungguhan yang terlihat. Cerita “${safeString(story.title,90)}”. Desain karakter wajib konsisten: ${character}. Adegan: ${safeString(scene.visual,260)}. Gerakan tokoh dan kamera: ${movement}. ${shot>0?'Ini shot lanjutan adegan yang sama, jangan ubah pakaian atau wajah karakter.':'Buka dengan aksi yang langsung terbaca, bukan pose diam.'} Gerakan halus dan terus berlangsung sepanjang klip, ekspresi berubah, tangan dan tubuh bergerak natural, parallax latar, depth of field, satu adegan utuh tanpa cut mendadak. Jangan membuat teks, subtitle, logo, watermark, kolase, atau karakter tambahan.`.slice(0,1600);
}
async function renderNativeOpenRouterStory(story,{allowVoice=true,onProgress=async()=>{}}={}){
  const model=safeString(process.env.STORY_VIDEO_VIDEO_MODEL||'google/veo-3.1-lite',100),clipSeconds=Number(process.env.STORY_VIDEO_CLIP_SECONDS||8),plan=makeNativeVideoPlan(story,process.env.STORY_VIDEO_VIDEO_CLIPS||10);
  if(![4,6,8].includes(clipSeconds))throw new Error('STORY_VIDEO_CLIP_SECONDS hanya boleh 4, 6, atau 8.');
  const dir=path.join(ROOT,randomUUID());await fs.mkdir(dir,{recursive:true,mode:0o700});const rawPaths=new Array(plan.length),usage=new Array(plan.length),clips=[];let cursor=0,done=0;
  try{
    await fs.chmod(dir,0o700).catch(()=>{});const voicePaths=[];if(allowVoice){for(let i=0;i<story.scenes.length;i++){const voice=await synthesize(story.scenes[i].narration,dir,`voice-${i}`);if(!voice)throw new Error(ttsHelp);voicePaths.push({path:voice,sceneIndex:i});}}await onProgress(`OpenRouter menyiapkan ${plan.length} klip animasi 3D vertikal ${clipSeconds} detik; tiap klip dirender sungguhan, bukan slideshow.`);
    const worker=async()=>{while(true){const index=cursor++;if(index>=plan.length)return;const shot=plan[index],scene=story.scenes[shot.sceneIndex];await onProgress(`🎥 Render klip 3D ${index+1}/${plan.length}: ${safeString(scene.caption,50)}…`);
      const result=testHooks.generateVideoClip?await testHooks.generateVideoClip({prompt:nativeVideoPrompt(story,scene,shot.shot,shot.shotsInScene,clipSeconds),model,duration:clipSeconds,resolution:'720p',aspectRatio:'9:16',index,sceneIndex:shot.sceneIndex}):await generateOpenRouterClip({prompt:nativeVideoPrompt(story,scene,shot.shot,shot.shotsInScene,clipSeconds),model,duration:clipSeconds,resolution:'720p',aspectRatio:'9:16',maxWaitMs:420000});
      if(!Buffer.isBuffer(result?.buffer)||result.buffer.length<1024)throw new Error(`OpenRouter tidak menghasilkan MP4 untuk klip ${index+1}.`);const generatedPath=path.join(dir,`generated-${String(index).padStart(2,'0')}.mp4`);await fs.writeFile(generatedPath,result.buffer,{mode:0o600});rawPaths[index]=generatedPath;usage[index]=result.usage||null;done++;await onProgress(`✅ Klip animasi 3D ${done}/${plan.length} selesai.`);
    }};
    const settled=await Promise.allSettled(Array.from({length:Math.min(2,plan.length)},()=>worker()));const failed=settled.find(row=>row.status==='rejected');if(failed){const partialCost=usage.reduce((sum,row)=>sum+(Number(row?.cost)||0),0);throw new Error(`${safeString(failed.reason?.message||'klip gagal dibuat',180)}${partialCost?` Sebagian klip sudah diproses; biaya terlapor sementara US$${partialCost.toFixed(4)}.`:''}`);}
    const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg',encoder=videoEncoderArgs(ffmpeg);
    for(let i=0;i<plan.length;i++){
      const rawPath=rawPaths[i],overlayPath=path.join(dir,`overlay-${String(i).padStart(2,'0')}.png`),clipPath=path.join(dir,`clip-${String(i).padStart(2,'0')}.mp4`);
      await sharp(Buffer.from(createOverlaySvg(story,story.scenes[plan[i].sceneIndex],plan[i].sceneIndex,story.scenes.length))).png().toFile(overlayPath);
      const videoFilter='[0:v]scale=576:1024:force_original_aspect_ratio=increase,crop=576:1024,fps=24,setsar=1[base];[1:v]format=rgba[ov];[base][ov]overlay=0:0:shortest=1,format=yuv420p[vout]';
      await run(ffmpeg,['-hide_banner','-loglevel','error','-y','-i',rawPath,'-loop','1','-framerate','24','-i',overlayPath,'-filter_complex',videoFilter,'-map','[vout]','-an','-t',String(clipSeconds),...encoder,'-pix_fmt','yuv420p','-movflags','+faststart',clipPath],180000,`overlay klip 3D ${i+1}`);await fs.rm(rawPath,{force:true});await fs.rm(overlayPath,{force:true});
      clips.push({path:clipPath,seconds:clipSeconds,sceneIndex:plan[i].sceneIndex});
    }
    const transition=.45,silent=path.join(dir,'native-silent.mp4'),filters=[];let previous='[0:v]',elapsed=0;
    for(let i=1;i<clips.length;i++){elapsed+=clips[i-1].seconds;const label=`[native${i}]`,offset=(elapsed-transition*i).toFixed(3);filters.push(`${previous}[${i}:v]xfade=transition=fade:duration=${transition}:offset=${offset}${label}`);previous=label;}filters.push(`${previous}format=yuv420p[vout]`);
    await onProgress('🎞️ Menggabungkan klip 3D, subtitle, dan transisi sinematik…');
    await run(ffmpeg,['-hide_banner','-loglevel','error','-y',...clips.flatMap(clip=>['-i',clip.path]),'-filter_complex',filters.join(';'),'-map','[vout]','-an','-r','24',...encoder,'-pix_fmt','yuv420p','-movflags','+faststart',silent],240000,'transisi klip OpenRouter');
    const totalDuration=clipSeconds*clips.length-transition*(clips.length-1),output=path.join(dir,'story-native.mp4');
    const musicPath=String(process.env.STORY_VIDEO_MUSIC||'').trim()?path.resolve(process.env.STORY_VIDEO_MUSIC.trim()):'';
    if(musicPath){const stat=await fs.stat(musicPath);if(!stat.isFile()||stat.size>40*1024*1024)throw new Error('File musik STORY_VIDEO_MUSIC harus file biasa dan maksimal 40 MB.');}
    if(voicePaths.length||musicPath){const filter=[];let audioLabel='';
      if(voicePaths.length){const starts=new Map();let clipStart=0,lastScene=-1;for(let i=0;i<clips.length;i++){const item=clips[i];if(item.sceneIndex!==lastScene){starts.set(item.sceneIndex,Math.round(clipStart*1000));lastScene=item.sceneIndex;}clipStart+=item.seconds-(i<clips.length-1?transition:0);}const labels=[];for(let i=0;i<voicePaths.length;i++){const sourceIndex=i+1,label=`[voice${i}]`,delay=starts.get(voicePaths[i].sceneIndex)||0;filter.push(`[${sourceIndex}:a]adelay=${delay}|${delay},volume=1.0${label}`);labels.push(label);}filter.push(`${labels.join('')}amix=inputs=${labels.length}:duration=longest:normalize=0,volume=1[voice]`);audioLabel='[voice]';}
      if(musicPath){const musicIndex=voicePaths.length+1;filter.push(`[${musicIndex}:a]volume=0.16[music]`);if(audioLabel){filter.push(`${audioLabel}[music]amix=inputs=2:duration=longest:normalize=0[aout]`);audioLabel='[aout]';}else audioLabel='[music]';}
      const inputArgs=['-i',silent,...voicePaths.flatMap(v=>['-i',v.path]),...(musicPath?['-stream_loop','-1','-i',musicPath]:[])];
      await run(ffmpeg,['-hide_banner','-loglevel','error','-y',...inputArgs,'-filter_complex',filter.join(';'),'-map','0:v:0','-map',audioLabel,'-t',totalDuration.toFixed(3),'-c:v','copy','-c:a','aac','-b:a','112k','-movflags','+faststart',output],120000,'pencampuran suara video 3D');
    }else await fs.rename(silent,output);
    const buffer=await fs.readFile(output);if(!buffer.length||buffer.length>MAX_VIDEO_BYTES)throw new Error('Video AI melebihi batas 40 MB; kurangi STORY_VIDEO_VIDEO_CLIPS atau STORY_VIDEO_CLIP_SECONDS.');
    await onProgress('Animasi 3D selesai, menyiapkan MP4 untuk dikirim.');
    const videoCostUsd=usage.reduce((sum,row)=>sum+(Number(row?.cost)||0),0);return{buffer,hasVoice:voicePaths.length>0,hasMusic:Boolean(musicPath),duration:totalDuration,title:story.title,illustration:'OpenRouter native 3D video',illustrationFallback:0,storyMode:story.source||'ai',motionBackend:'OpenRouter Video Generation',videoModel:model,generatedClips:clips.length,videoCostUsd:videoCostUsd||null};
  }finally{await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});}
}

function localFallbackStory(topic){
  const subject=safeString(topic,110),lower=subject.toLowerCase(),words=subject.split(/\s+/).filter(Boolean),stop=new Set(['bajak','laut','perang','zombie','hantu','kisah','cerita','petualangan','tentang','dan','di','ke','si','sang','yang','lucu','seru','video','animasi']);
  const names=words.filter(word=>!stop.has(word.toLowerCase())&&/^[\p{L}][\p{L}'-]{1,20}$/u.test(word));
  const lead=names[0]||'Raka',partner=names[1]||'Mira';
  const characterGuide=`${lead}, tokoh utama dewasa berambut hitam ikal, memakai jaket kuning mustard dan celana biru tua. ${partner}, rekan dewasa berambut bob hitam, memakai hoodie hijau mint. Wajah, bentuk tubuh, rambut, dan pakaian mereka tetap konsisten di semua adegan.`;
  let beats;
  if(/bajak|kapal|laut|harta|peta/i.test(lower))beats=[
    ['Peta yang bercahaya',`Di dek kapal saat fajar, ${lead} dan ${partner} menemukan peta bercahaya. Simbolnya menunjuk pulau kecil, jadi mereka berlayar bersama.`,`Dua bajak laut muda di dek kapal kayu, membuka peta bercahaya dengan laut dan matahari terbit di belakang.`,`peta terbuka, layar kapal mengembang, kamera mendekat`],
    ['Arah menuju pulau',`Kapal melewati karang saat kompas berputar. ${partner} melihat tanda tersembunyi dan ${lead} segera mengubah arah kemudi.`,`Kapal melewati karang berwarna, ${partner} menunjuk kompas dan ${lead} memegang kemudi dengan wajah fokus.`,`kamera menyapu dek, kompas berputar`],
    ['Badai di tengah laut',`Badai mengguncang layar. ${lead} mengikat tali, sementara ${partner} menjaga peta tetap kering dan menenangkan kru sampai ombak reda.`,`Badai animasi aman tanpa bahaya, dua pelaut bekerja sama di geladak dengan kilat jauh dan ombak tinggi.`,`ombak naik, layar berkibar, kamera bergoyang ringan`],
    ['Teka-teki batu karang',`Di pulau berbatu, tiga patung menunjukkan arah berbeda. ${partner} menyadari bayangan matahari cocok dengan gambar pada peta.`,`Pulau tropis, patung batu besar dan bayangannya, ${lead} serta ${partner} membandingkan peta dengan arah matahari.`,`bayangan bergerak, mereka saling memberi isyarat`],
    ['Harta yang sebenarnya',`Di gua bercahaya, peti itu berisi benih dan alat berkebun, bukan emas. Mereka menemukan cara memulihkan pulau.`,`Gua kristal hangat, peti terbuka memancarkan cahaya, dua tokoh tersenyum melihat benih dan alat berkebun.`,`peti terbuka, cahaya memancar, kamera berputar pelan`],
    ['Pulang membawa harapan',`${lead} dan ${partner} menanam benih bersama warga. Kapal pulang saat senja, membawa persahabatan baru dan cerita petualangan.`,`Warga pulau menanam kebun bersama kedua pelaut, kapal berlayar di senja keemasan di kejauhan.`,`mereka melambaikan tangan, kamera menjauh`],
  ];else if(/zombie|mayat hidup|kiamat/i.test(lower))beats=[
    ['Lampu di kota sunyi',`${lead} dan ${partner} menemukan lampu darurat di kota sepi. Zombie terlihat jauh, jadi mereka mencari tempat aman dengan peta dan senter.`,`Dua penyintas dewasa bersenter di jalan kota senja, siluet zombie jauh di balik kabut, tanpa gore.`,`senter menyala, kamera mendekat perlahan`],
    ['Sinyal dari menara',`Radio menangkap pesan dari menara. ${partner} membaca peta, sementara ${lead} mengumpulkan baterai dan bekal untuk perjalanan.`,`Peta di meja pos aman, dua penyintas menyiapkan radio, baterai dan ransel di bawah lampu hangat.`,`radio berkedip, mereka bergerak bersiap`],
    ['Jalan memutar',`Kendaraan menutup jalan utama, sementara zombie bergerak jauh. Mereka memilih gang terang dan saling memberi kode agar tetap bersama.`,`Gang kota dengan kendaraan kosong dan kabut tipis, dua tokoh menyelinap dengan hati-hati, zombie hanya berupa siluet jauh.`,`kamera mengikuti dari samping, bayangan lewat`],
    ['Jembatan yang rusak',`Beberapa papan jembatan hilang. ${lead} menahan tali, ${partner} memasang pengganti, lalu mereka menyeberang bersama dengan hati-hati.`,`Jembatan kayu aman di atas parit, dua tokoh memperbaiki papan dengan tali dan lampu senter.`,`tali tertarik, papan terpasang, kamera menunduk`],
    ['Menyalakan menara',`Radio hampir kehabisan daya. ${partner} menyambungkan panel surya dan ${lead} mengirim sinyal; lampu kota menyala kembali.`,`Rooftop menara radio, panel surya berkilau, dua tokoh menyalakan pemancar sementara kota bercahaya.`,`lampu menara menyala, kamera naik`],
    ['Fajar yang baru',`Warga membalas sinyal dan membantu semua orang menuju perlindungan. Mereka menyambut pagi dengan harapan untuk membangun kembali kota.`,`Kelompok warga berkumpul di gerbang perlindungan saat matahari terbit, dua tokoh tersenyum dan saling tos.`,`fajar menyinari kota, kamera menjauh`],
  ];else beats=[
    ['Awal petualangan',`Saat menjelajahi ${subject}, ${lead} menemukan petunjuk bercahaya. ${partner} datang membantu, lalu mereka sepakat mengikuti tanda itu bersama-sama.`,`${lead} dan ${partner} menemukan petunjuk bercahaya di tempat yang menggambarkan ${subject}, suasana sinematik senja.`,`petunjuk bersinar, kamera mendekat`],
    ['Petunjuk tersembunyi',`Tanda itu membawa mereka ke tempat baru. ${partner} menemukan pola di dinding, lalu ${lead} mencocokkannya dengan peta perjalanan mereka.`,`Dua tokoh membaca pola bercahaya di dinding tempat petualangan ${subject}, ekspresi penasaran dan latar berlapis.`,`pola muncul, kamera menyapu dinding`],
    ['Tantangan datang',`Gerbang tertutup menghalangi jalan. Setelah beberapa percobaan, mereka sadar petunjuknya hanya terbaca saat keduanya menggabungkan ide.`,`Gerbang besar dengan simbol bercahaya, ${lead} dan ${partner} menyelesaikan teka-teki bersama.`,`simbol menyala, mereka menarik tuas`],
    ['Hampir menyerah',`Angin mengacak catatan dan cahaya meredup. ${lead} kebingungan, tetapi ${partner} mengingatkan semua tantangan yang sudah mereka lewati.`,`Catatan beterbangan, ${partner} menenangkan ${lead} di latar dramatis dengan pencahayaan lembut.`,`kertas berputar, kamera mendekat pada wajah`],
    ['Jawaban ditemukan',`Mereka menyusun kembali petunjuk dan menemukan jalan rahasia. Di sana tersimpan jawaban yang menjelaskan misteri ${subject}.`,`Pintu rahasia terbuka dan ruang bercahaya menampilkan jawaban petualangan ${subject}; kedua tokoh kagum.`,`pintu membuka, cahaya memancar`],
    ['Akhir yang membahagiakan',`${lead} dan ${partner} pulang membawa pelajaran. Mereka membagikan temuan kepada teman-teman dan merayakan keberhasilan bersama.`,`Kedua tokoh berkumpul bersama teman-teman dalam suasana hangat, merayakan akhir kisah ${subject}.`,`mereka tertawa, kamera menjauh`],
  ];
  const scenes=beats.map(([caption,narration,visual,motion])=>({caption,narration,visual,motion}));
  return{title:`${subject} — cerita animasi`,characterGuide,scenes,source:'local-template'};
}

export async function createStoryVideo(topic,{durationSeconds=VIDEO_SECONDS,allowVoice=true,allowNativeVideo=false,onProgress=async()=>{},chatId=''}={}){
  const clean=safeString(topic,MAX_TOPIC);if(clean.length<4)throw new Error('Tulis topik cerita minimal 4 karakter.');let story;
  try{story=await generateStory(clean,chatId);}catch(error){story=localFallbackStory(clean);await onProgress(`API naskah tidak tersedia (${safeString(error?.message||'gagal',100)}); cerita lokal disiapkan supaya video tetap jadi.`);}
  const configuredVideoKey=Boolean(String(process.env.OPENROUTER_API_KEY||'').trim()),nativeRequested=String(process.env.STORY_VIDEO_NATIVE_VIDEO||'').trim().toLowerCase()==='paid';
  const useNativeVideo=nativeRequested&&Boolean(testHooks.generateVideoClip||(allowNativeVideo&&configuredVideoKey&&durationSeconds===VIDEO_SECONDS&&!testHooks.request));
  if(useNativeVideo){
    try{const result=await renderNativeOpenRouterStory(story,{allowVoice,onProgress});result.storyMode=story.source||'ai';return result;}
    catch(error){await onProgress(`OpenRouter video AI belum berhasil (${safeString(error?.message||'gagal',130)}); beralih ke animasi 3D fallback lokal supaya file video tetap jadi.`);}
  }
  await onProgress('Naskah selesai, menyiapkan ilustrasi AI tiap adegan; mode fallback lokal menambahkan gerak kamera dan transisi.');const result=await renderStoryVideo(story,{durationSeconds,allowVoice,onProgress});result.storyMode=story.source||'ai';return result;
}
