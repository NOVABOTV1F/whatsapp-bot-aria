import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { implementedUserCommands } from './commands.js';
const prefix=process.env.BOT_PREFIX||'.';
const animeApi='https://nekos.best/api/v2/waifu';
const animeAgent='AriaWhatsAppBot (https://github.com/NOVABOTV1F/whatsapp-bot-aria)';
const maxMediaBytes=80*1024*1024;
const localAnimeImage=path.resolve('assets/anime-menu.svg');
async function fallbackAnimeImage(){return sharp(await fs.readFile(localAnimeImage)).png().toBuffer();}
async function freshAnimeImage(){const r=await fetch(animeApi,{headers:{'user-agent':animeAgent},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(`Anime API HTTP ${r.status}`);const data=await r.json(),url=data?.results?.[0]?.url;if(!url)throw Error('Anime API tidak mengembalikan gambar.');const imageUrl=new URL(url);if(imageUrl.protocol!=='https:')throw Error('URL gambar tidak aman.');const media=await fetch(imageUrl,{headers:{'user-agent':animeAgent,'accept':'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'},signal:AbortSignal.timeout(20000)});if(!media.ok)throw Error(`Gambar anime HTTP ${media.status}`);const type=(media.headers.get('content-type')||'').split(';')[0].toLowerCase(),len=Number(media.headers.get('content-length')||0);if(len>maxMediaBytes)throw Error('Gambar anime lebih dari 80 MB.');const bytes=Buffer.from(await media.arrayBuffer());if(!['image/png','image/jpeg','image/webp'].includes(type)||!bytes.length||bytes.length>maxMediaBytes)throw Error('Format gambar anime tidak didukung atau melewati 80 MB.');return{buffer:bytes,url};}
const defaultMenuAssetsDir=path.resolve('data/menu-assets');let menuAssetsDir=defaultMenuAssetsDir;
const menuAssetPaths={video:path.join(menuAssetsDir,'menu-video.mp4'),audio:path.join(menuAssetsDir,'menu-audio.bin')};
export function setMenuAssetDirectoryForTest(dir){const previous=menuAssetsDir;menuAssetsDir=dir?path.resolve(dir):defaultMenuAssetsDir;menuAssetPaths.video=path.join(menuAssetsDir,'menu-video.mp4');menuAssetPaths.audio=path.join(menuAssetsDir,'menu-audio.bin');return()=>{menuAssetsDir=previous;menuAssetPaths.video=path.join(menuAssetsDir,'menu-video.mp4');menuAssetPaths.audio=path.join(menuAssetsDir,'menu-audio.bin');};}
export async function clearMenuMedia(){await fs.rm(menuAssetsDir,{recursive:true,force:true});}
export async function saveMenuMedia(kind,buffer,mime){if(!['audio','video'].includes(kind))throw new Error('Tipe media menu tidak dikenal.');const data=Buffer.from(buffer||[]),limit=kind==='video'?80*1024*1024:20*1024*1024;if(!data.length||data.length>limit)throw new Error(`Media kosong atau melewati batas ${Math.round(limit/1024/1024)} MB.`);const type=String(mime||'').split(';')[0].toLowerCase();if(kind==='video'&&!['video/mp4','video/quicktime','video/webm'].includes(type))throw new Error('Kirim video MP4, MOV, atau WEBM.');if(kind==='audio'&&!['audio/mpeg','audio/mp4','audio/aac','audio/wav','audio/ogg','audio/opus'].includes(type))throw new Error('Kirim audio MP3, M4A, AAC, WAV, OGG, atau OPUS.');await fs.mkdir(menuAssetsDir,{recursive:true,mode:0o700});const target=menuAssetPaths[kind],temp=`${target}.${process.pid}.${Date.now()}.tmp`;try{await fs.writeFile(temp,data,{flag:'wx',mode:0o600});await fs.rename(temp,target);await fs.writeFile(`${target}.json`,JSON.stringify({mime:type}),{mode:0o600});}catch(e){await fs.rm(temp,{force:true}).catch(()=>{});throw new Error('Gagal menyimpan media menu pada disk server.');}return{bytes:data.length,mime:type};}
export async function menuMediaStatus(){const result=[];for(const kind of ['video','audio']){try{const s=await fs.stat(menuAssetPaths[kind]);const meta=JSON.parse(await fs.readFile(`${menuAssetPaths[kind]}.json`,'utf8'));result.push({kind,bytes:s.size,mime:meta.mime});}catch{}}return result;}
export async function sendMenuMedia(sock,jid){try{const status=(await menuMediaStatus()).find(x=>x.kind==='video');if(status){const data=await fs.readFile(menuAssetPaths.video);await sock.sendMessage(jid,{video:data,mimetype:status.mime,caption:'Video menu Aria'});}}catch(e){console.warn('menu video send failed',e?.message);}}
export async function sendMenu(sock,jid,sender='teman'){const who=typeof sender==='string'?sender:(typeof sender?.pushName==='string'?sender.pushName:'teman');const caption=`╭─〔 ✦ ARIA BOT ✦ 〕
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
<.play> <URL YouTube> · <.tt> <URL TikTok> · <.gtmp3> <balas audio/video; bunga bergerak + lirik>
<.ytscan> <kata> · <.ytmsearch> <kata> · <.ttsearch> / <.ttsch> <kata>
<.ytmch> <kata> (gabung 1 pesan) · <.search> <kata>
<.hd> (balas foto) · <.hdv> (balas video)

*UTILITY*
<.uuid> · <.reverse> <teks> · <.base64> encode/decode

*LAINNYA*
<.genefoto> <prompt> · <.artikan> <teks>
<.kamus> <kata> · <.infocuaca> <kota>`;let image;try{image=(await freshAnimeImage()).buffer;}catch(e){console.warn('fresh anime image unavailable; using bundled illustration',e?.message);image=await fallbackAnimeImage();}await sock.sendMessage(jid,{image,caption});await sendMenuMedia(sock,jid);}
export async function sendAllMenu(sock,jid){const categories={"AI":['ai','ask','gpt','deepseek','flash','glm','buatkan','buatvideo'],"UTILITY":['calc','math','uuid','reverse','base64','currency','timezone','password','shortlink','translate','artikan','kamus','infocuaca','search','ytscan','ytmsearch','ttsearch','ttsch','github','npm','wiki'],"FUN":['jokes','quote','pantun','truth','dare','riddle','dadu','koin','suit','wordle','wouldyourrather','truthordare','reaction'],"GROUP & GAME":['groupid','groupinfo','open','close','linkgc','tebakkata','asahotak','caklontong','siapakahaku','tebakibukota','tebakbendera','susunkata','tebakbom','nyerah','tictactoe','ulartangga'],"MEDIA":['play','tt','gtmp3','ytmsearch','ytscan','ttsearch','ttsch','sa','tad','brat','bratpjg','hd','hdv','genefoto','mp3']};const available=new Set(implementedUserCommands);const sections=Object.entries(categories).map(([title,names])=>`*${title}*\n${names.filter(n=>available.has(n)).map(n=>`${prefix}${n}`).join(' · ')}`).join('\n\n');await sock.sendMessage(jid,{text:`📋 COMMAND AKTIF ARIA\n${sections}`});}
