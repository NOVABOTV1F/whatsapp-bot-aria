import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { implementedUserCommands } from './commands.js';
const prefix=process.env.BOT_PREFIX||'.';
const animeApi='https://nekos.best/api/v2/waifu';
const animeAgent='AriaWhatsAppBot (https://github.com/NOVABOTV1F/whatsapp-bot-aria)';
const maxMediaBytes=80*1024*1024;
const localAnimeImage=fileURLToPath(new URL('../assets/anime-menu.svg',import.meta.url));
async function fallbackAnimeImage(){return sharp(await fs.readFile(localAnimeImage)).png().toBuffer();}
async function freshAnimeImage(){const r=await fetch(animeApi,{headers:{'user-agent':animeAgent},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(`Anime API HTTP ${r.status}`);const data=await r.json(),url=data?.results?.[0]?.url;if(!url)throw Error('Anime API tidak mengembalikan gambar.');const imageUrl=new URL(url);if(imageUrl.protocol!=='https:')throw Error('URL gambar tidak aman.');const media=await fetch(imageUrl,{headers:{'user-agent':animeAgent,'accept':'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'},signal:AbortSignal.timeout(20000)});if(!media.ok)throw Error(`Gambar anime HTTP ${media.status}`);const type=(media.headers.get('content-type')||'').split(';')[0].toLowerCase(),len=Number(media.headers.get('content-length')||0);if(len>maxMediaBytes)throw Error('Gambar anime lebih dari 80 MB.');const bytes=Buffer.from(await media.arrayBuffer());if(!['image/png','image/jpeg','image/webp'].includes(type)||!bytes.length||bytes.length>maxMediaBytes)throw Error('Format gambar anime tidak didukung atau melewati 80 MB.');return{buffer:bytes,url};}
const defaultMenuAssetsDir=fileURLToPath(new URL('../data/menu-assets',import.meta.url));let menuAssetsDir=defaultMenuAssetsDir;
const menuAssetPaths={video:path.join(menuAssetsDir,'menu-video.mp4'),audio:path.join(menuAssetsDir,'menu-audio.bin')};
export function setMenuAssetDirectoryForTest(dir){const previous=menuAssetsDir;menuAssetsDir=dir?path.resolve(dir):defaultMenuAssetsDir;menuAssetPaths.video=path.join(menuAssetsDir,'menu-video.mp4');menuAssetPaths.audio=path.join(menuAssetsDir,'menu-audio.bin');return()=>{menuAssetsDir=previous;menuAssetPaths.video=path.join(menuAssetsDir,'menu-video.mp4');menuAssetPaths.audio=path.join(menuAssetsDir,'menu-audio.bin');};}
export async function clearMenuMedia(){await fs.rm(menuAssetsDir,{recursive:true,force:true});}
export async function saveMenuMedia(kind,buffer,mime){if(!['audio','video'].includes(kind))throw new Error('Tipe media menu tidak dikenal.');const data=Buffer.from(buffer||[]),limit=kind==='video'?80*1024*1024:20*1024*1024;if(!data.length||data.length>limit)throw new Error(`Media kosong atau melewati batas ${Math.round(limit/1024/1024)} MB.`);const type=String(mime||'').split(';')[0].toLowerCase();if(kind==='video'&&!['video/mp4','video/quicktime','video/webm'].includes(type))throw new Error('Kirim video MP4, MOV, atau WEBM.');if(kind==='audio'&&!['audio/mpeg','audio/mp4','audio/aac','audio/wav','audio/ogg','audio/opus'].includes(type))throw new Error('Kirim audio MP3, M4A, AAC, WAV, OGG, atau OPUS.');await fs.mkdir(menuAssetsDir,{recursive:true,mode:0o700});const target=menuAssetPaths[kind],temp=`${target}.${process.pid}.${Date.now()}.tmp`;try{await fs.writeFile(temp,data,{flag:'wx',mode:0o600});await fs.rename(temp,target);await fs.writeFile(`${target}.json`,JSON.stringify({mime:type}),{mode:0o600});}catch(e){await fs.rm(temp,{force:true}).catch(()=>{});throw new Error('Gagal menyimpan media menu pada disk server.');}return{bytes:data.length,mime:type};}
export async function menuMediaStatus(){const result=[];for(const kind of ['video','audio']){try{const s=await fs.stat(menuAssetPaths[kind]);const meta=JSON.parse(await fs.readFile(`${menuAssetPaths[kind]}.json`,'utf8'));result.push({kind,bytes:s.size,mime:meta.mime});}catch{}}return result;}
export async function sendMenuMedia(sock,jid){try{const status=(await menuMediaStatus()).find(x=>x.kind==='video');if(status){const data=await fs.readFile(menuAssetPaths.video);await sock.sendMessage(jid,{video:data,mimetype:status.mime,caption:'Video menu Aria'});}}catch(e){console.warn('menu video send failed',e?.message);}}
const directImplementedCommands=new Set(['play','tt','ig','fb','gtmp3','ytmch','ytmsearch','ytscan','ttsearch','ttsch','google','sa','sticker','tad','brat','bratpjg','hd','hdv','genefoto','ai','artikan','kamus','nolink','nohina','menu','menuall','ping']);
const activeUserCommands=new Set([...implementedUserCommands,...directImplementedCommands]);
const menuGroupDefinitions=[
  {id:'sticker-ai',title:'STICKER & AI',names:['sa','sticker','tad','brat','bratpjg','ai','ask','gpt','deepseek','flash','glm','buatkan','buatvideo','txt2vid']},
  {id:'media-search',title:'MEDIA & PENCARIAN',names:['play','tt','ig','fb','gtmp3','ytmch','ytmsearch','ytscan','ttsearch','ttsch','search','google','genefoto','hd','hdv']},
  {id:'utility-language',title:'UTILITY & BAHASA',names:['calc','math','uuid','reverse','base64','jsonformat','textstat','timestamp','currency','timezone','password','shortlink','translate','artikan','kamus','infocuaca','github','npm','wiki']},
  {id:'fun-game',title:'HIBURAN & GAME',names:['jokes','quote','pantun','truth','dare','riddle','dadu','koin','suit','wordle','wouldyourrather','truthordare','reaction','tebakkata','asahotak','caklontong','siapakahaku','tebakibukota','tebakbendera','susunkata','tebakbom','nyerah','tictactoe','ulartangga']},
  {id:'group',title:'GRUP & MODERASI',names:['groupid','groupinfo','open','close','linkgc','nolink','nohina']},
  {id:'general',title:'INFO BOT',names:['menu','menuall','help','about','botinfo','botsettings','ping']},
];
function getActiveMenuGroups(){
  const seen=new Set();
  const groups=menuGroupDefinitions.map(group=>({...group,names:group.names.filter(name=>activeUserCommands.has(name)&&!seen.has(name)&&seen.add(name))})).filter(group=>group.names.length);
  const remaining=[...activeUserCommands].filter(name=>name!=='owner'&&!seen.has(name)).sort((a,b)=>a.localeCompare(b));
  if(remaining.length)groups.push({id:'other',title:'FITUR LAIN',names:remaining});
  return groups;
}
function menuRows(){return getActiveMenuGroups().map(group=>({title:group.title,rowId:`aria:category:${group.id}`,description:`${group.names.length} perintah aktif`}));}
function listMessage(){return{list:{body:'Pilih kategori untuk melihat command yang tersedia:',footer:'ARIA BOT · daftar yang benar-benar terpasang',title:'Menu kategori Aria',buttonText:'Pilih kategori',sections:[{title:'Kategori',rows:menuRows()}]}};}
function textMenu(){return getActiveMenuGroups().map(group=>`*${group.title}*\n${group.names.map(name=>`<${prefix}${name}>`).join(' · ')}`).join('\n\n');}
export async function sendMenuCategory(sock,jid,id){const group=getActiveMenuGroups().find(item=>item.id===String(id||'').toLowerCase());if(!group){await sock.sendMessage(jid,{text:'Kategori tidak dikenali. Ketik .menu untuk membuka pilihan atau .menuall untuk daftar teks.'});return;}await sock.sendMessage(jid,{text:`📋 *${group.title}*\n${group.names.map(name=>`<${prefix}${name}>`).join(' · ')}`});}
export async function sendMenu(sock,jid,sender='teman'){
  const who=typeof sender==='string'?sender:(typeof sender?.pushName==='string'?sender.pushName:'teman');
  const caption=`╭─〔 ✦ ARIA BOT ✦ 〕
👑 *WELCOME*
✦ ${process.env.BOT_NAME||'ARIA WHATSAPP ASSISTANT'}

📡 *STATUS:* 🟢 ONLINE
⏱ *RUNTIME:* ${Math.floor(process.uptime()/60)} menit
⚡ *PREFIX:* . atau !
👋 Halo ${who}!
╰─ ✦ POWERED BY ARIA ✦

*STICKER & AI*
<.sa> — video 1–30 detik, maks. 25 MB
<.tad> — balas video/audio, kirim audio saja
<.brat> <teks> · <.bratpjg> kata1|kata2
<.ai gpt> — pilih model GPT
<.ai> <pertanyaan> — tanya AI
<.buatkan> <ide cerita> — video cerita AI ±2 menit

*MEDIA & PENCARIAN*
<.play> <URL YouTube> · <.tt> <URL TikTok> · <.gtmp3> <balas audio/video, URL, atau ytmch judul lagu; bunga bergerak + lirik>
<.ytscan> <kata> · <.ytmsearch> <kata> · <.ttsearch> / <.ttsch> <kata>
<.ytmch> <kata> (gabung 1 pesan) · <.search> <kata>
<.hd> (balas foto) · <.hdv> (balas video)

*UTILITY*
<.uuid> · <.reverse> <teks> · <.base64> encode/decode

LAINNYA: ketuk *Pilih kategori* untuk membuka command yang benar-benar tersedia. Ketik .menuall untuk daftar teks.`;
  try{let image;try{image=(await freshAnimeImage()).buffer;}catch(e){console.warn('fresh anime image unavailable; using bundled illustration',e?.message);image=await fallbackAnimeImage();}await sock.sendMessage(jid,{image,caption});}
  catch(e){console.warn('menu image send failed; sending text fallback',e?.message);await sock.sendMessage(jid,{text:`${caption}\n\n(Gambar menu tidak bisa dikirim pada perangkat ini.)`});}
  try{await sock.sendMessage(jid,listMessage());}
  catch(e){console.warn('interactive menu send failed; sending text list',e?.message);await sock.sendMessage(jid,{text:`📋 *MENU ARIA*\n${textMenu()}`});}
  await sendMenuMedia(sock,jid);
}
export async function sendAllMenu(sock,jid){
  const groups=getActiveMenuGroups(),names=[...new Set(groups.flatMap(group=>group.names))];
  const sections=groups.map(group=>`*${group.title}*\n${group.names.map(name=>`<${prefix}${name}>`).join(' · ')}`).join('\n\n');
  await sock.sendMessage(jid,{text:`📋 COMMAND AKTIF ARIA (${names.length})\nDaftar ini hanya command yang implementasinya tersedia di kode saat ini. Nama lain di katalog besar belum dianggap sebagai fitur aktif.\n\n${sections}`});
}
