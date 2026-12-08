import { startQuiz, answerQuiz, giveUpQuiz, ticTacToe, bombGame, snakesLadders } from './local-games.js';
import { askAI } from './ai.js';
export const commandGroups={AI:['AI','AIChara','AIMemory','Claude','ComfyUI','DeepSeek','Gemini','GPT','Imagine','JobStatus','LLM','LLMStats','ResetAI','Txt2Vid','VideoHD'],ANIMANGA:['AniList','Anime','Samehadaku','Otakudesu','Kuronime','Animasu','Sokuja','Alqanime','Kuramanime','AnimeWallpaper','BunnyGirl','Character','Danbooru','Husbu','JadwalAnime','Kitsune','Maid','Manga','Komiku','Kiryuu','WestManga','BacaKomik','MyAnimeList','Neko','SauceNAO','Schoolgirl','Swimsuit','Waifu','WhatAnime','Zerochan'],AUDIOFX:['AudioEffect'],BOT:['AnswerCall','AutoRead','Bot','BotInfo','BotOfficial','BotSettings','ChannelPost','ClearChat','DeleteChat','GetPrivacySetting','GoStats','GroupMode','JadiBot','ListGroup','MsgStats','NSFW','OrderOTP','Pacing','RejectCall','ResetPassword','ScanBot','SelfMode','SetBotName','SetBotOwner','SetPP','SetPrivacy','Stats','StatusPost','StatusPostTag','TrackBot'],DOWNLOADER:['Bilibili','CapCut','Downloader','Facebook','GDrive','Gist','Gofile','Instagram','MediaFire','Minecraft','MP3','Pastebin','PinterestDownloader','PixelDrain','Pixiv','SoundCloud','Threads','TikTok','Douyin','Twitter','Xiaohongshu'],FUN:['Cek','Dadu','Debate','Fact','Koin','Meme','MostLikely','Reaction','Roast','Ship','Suit','TruthOrDare','WouldYouRather'],GAME:['AsahOtak','Badges','CakLontong','Catur','GameLimit','GameStats','GlobalLeaderboard','GroupAchievements','GroupCarry','GroupCompare','GroupContrib','GroupMVP','GroupStats','Leaderboard','Math','ProfileGame','Rival','RussianRoulette','SambungKata','SiapakahAku','SusunKata','TebakBendera','TebakBom','TebakGambar','TebakIbukota','TebakKata','TebakLirik','TicTacToe','UlarTangga','Wordle'],GENERAL:['About','Ask','Balance','BalanceHistory','BuyPrem','CancelPayment','CekBenefit','Daily','Donatur','Help','Join','Limit','Menu','NSFW','Owner','Ping','Premium','Redeem','SC','Top','TopUp'],GROUP_ADMIN:['Add','AdminOnly','Adzan','AntiBug','AntiCall','AntiHideTag','AntiSpam','AntiSW','AntiTagSW','AntiVO','Attendance','AutoRespon','CekBotAdmin','CekTanpaGrup','Close','Cmd','DebugPriority','Delete','Demote','Ephemeral','GroupID','GroupInfo','GroupKick','GroupPrefix','GroupSettings','GroupStatus','GStats','HideTag','Info','Jockey','JoinReq','LeaveGroup','Left','LinkGC','ListAktif','ListTimezone','NSFW','Open','PinMsg','Present','Promote','Revoke','ScheduleGroup','SetDesc']};
const math=s=>{const t=s.match(/\d+(?:\.\d+)?|[()+\-*/%]/g)||[];if(t.join('')!==s.replace(/\s/g,'')||t.length>100)throw Error();let p=0;const e=()=>{let v=m();while(t[p]==='+'||t[p]==='-'){const o=t[p++],r=m();v=o==='+'?v+r:v-r}return v},m=()=>{let v=f();while(['*','/','%'].includes(t[p])){const o=t[p++],r=f();if((o==='/'||o==='%')&&!r)throw Error();v=o==='*'?v*r:v/o===0?0:o==='/'?v/r:v%r}return v},f=()=>{if(t[p]==='-'){p++;return-f()}if(t[p]==='('){p++;const v=e();if(t[p++]!==')')throw Error();return v}const n=Number(t[p++]);if(!Number.isFinite(n))throw Error();return n};const v=e();if(p!==t.length||!Number.isFinite(v))throw Error();return v};
const rand=n=>Math.floor(Math.random()*n),choices=['Batu','Gunting','Kertas'];
const isGroup=jid=>String(jid||'').endsWith('@g.us');
async function groupToggle(open,{jid,sock,msg}){
 if(!isGroup(jid))return `Gunakan .${open?'open':'close'} di grup.`;
 const meta=await sock.groupMetadata(jid), sender=msg.key.participant||'';
 const norm=id=>String(id||'').split(':')[0];
 const me=meta.participants.find(x=>norm(x.id)===norm(sock.user?.id));
 const actor=meta.participants.find(x=>norm(x.id)===norm(sender));
 if(!me?.admin)return 'Bot harus menjadi admin grup.';
 if(!actor?.admin)return 'Hanya admin grup yang dapat mengubah pengaturan grup.';
 await sock.groupSettingUpdate(jid,open?'not_announcement':'announcement');
 return open?'🔓 Grup dibuka; semua anggota dapat mengirim pesan.':'🔒 Grup ditutup; hanya admin yang dapat mengirim pesan.';
}
const handlers={
 ping:async()=>`🟢 ONLINE\nRuntime: ${Math.floor(process.uptime()/3600)}j ${Math.floor(process.uptime()%3600/60)}m ${Math.floor(process.uptime()%60)}d\nNode: ${process.version}\nPlatform: ${process.platform}\nMemory: ${Math.round(process.memoryUsage().rss/1024/1024)} MB\nPrefix: ${process.env.BOT_PREFIX||'.'}`,
 about:async()=>'Bot WhatsApp komunitas. Fitur eksternal memerlukan koneksi layanan yang disebut di README.',
 help:async()=>'Ketik .menu. Cari web: .search <kata>; YouTube: .ytscan <kata>; translate: .artikan <teks>; kamus: .kamus <kata>.',
 owner:async()=>process.env.OWNER_NUMBER||'OWNER_NUMBER belum disetel.',
 botinfo:async()=>`${process.env.BOT_NAME||'AriaBot'} · Node ${process.version}`,
 botsettings:async()=>`Mode=${process.env.BOT_MODE||'public'}; prefix=${process.env.BOT_PREFIX||'.'}; AI=${process.env.DEFAULT_AI_PROVIDER||'deepseek'}`,
 ask:async a=>a?askAI(process.env.DEFAULT_AI_PROVIDER||'deepseek',a):'Format .ask <prompt>',
 gpt:async a=>askAI('gpt',a), deepseek:async a=>askAI('deepseek',a), flash:async a=>askAI('flash',a), glm:async a=>askAI('glm',a), ai:async a=>a?askAI(process.env.DEFAULT_AI_PROVIDER||'deepseek',a):'Pilih model via .ai gpt/deepseek/flash/glm lalu tanyakan dengan .ai <pertanyaan>.',
 cek:async a=>a||'Contoh: .cek teks',dadu:async()=>`🎲 ${1+rand(6)}`,koin:async()=>rand(2)?'🪙 Angka':'🪙 Gambar',
 math:async a=>{try{return `Hasil: ${math(a)}`}catch{return 'Ekspresi tidak valid.'}},
 suit:async a=>{const u=a.toLowerCase(),b=choices[rand(3)];if(!choices.some(x=>x.toLowerCase()===u))return '.suit batu/gunting/kertas';const n=(choices.indexOf(u[0].toUpperCase()+u.slice(1))-choices.indexOf(b)+3)%3;return `${u} vs ${b}: ${['seri','menang','kalah'][n]}`},
 wordle:async a=>{const w='KUNCI',g=a.trim().toUpperCase();if(!/^[A-Z]{5}$/.test(g))return '.wordle <5 huruf>';return [...g].map((c,i)=>c===w[i]?'🟩':w.includes(c)?'🟨':'⬛').join('')+(g===w?' Benar!':' Coba lagi.')},
 wouldyourrather:async()=>'Pilih: berbicara dengan hewan atau bisa semua alat musik?',truthordare:async()=>'Jujur: hal baru apa yang ingin kamu pelajari?',reaction:async()=>'🙂 👍 😂 🎉 ❤️',
 groupid:async(_,{jid})=>isGroup(jid)?jid:'Gunakan di grup.',
 open:async(_ctx,ctx)=>groupToggle(true,ctx),close:async(_ctx,ctx)=>groupToggle(false,ctx),
 groupinfo:async(_,{jid,sock})=>{if(!isGroup(jid))return 'Gunakan di grup.';const m=await sock.groupMetadata(jid);return `${m.subject}\nAnggota: ${m.participants.length}\nID: ${jid}`},
 linkgc:async(_,{jid,sock})=>{if(!isGroup(jid))return 'Gunakan di grup.';const m=await sock.groupMetadata(jid);const me=m.participants.find(x=>x.id===sock.user?.id||x.id?.split(':')[0]===sock.user?.id?.split(':')[0]);if(!me?.admin)return 'Bot harus admin untuk mengambil tautan grup.';return `Tautan undangan: https://chat.whatsapp.com/${await sock.groupInviteCode(jid)}`},
 groupmode:async()=>'Belum diatur; ubah BOT_MODE secara privat di .env.',
 tebakkata:async(a,{jid})=>a?answerQuiz('tebakkata',jid,a):startQuiz('tebakkata',jid),asahotak:async(a,{jid})=>a?answerQuiz('asahotak',jid,a):startQuiz('asahotak',jid),caklontong:async(a,{jid})=>a?answerQuiz('caklontong',jid,a):startQuiz('caklontong',jid),siapakahaku:async(a,{jid})=>a?answerQuiz('siapakahaku',jid,a):startQuiz('siapakahaku',jid),tebakibukota:async(a,{jid})=>a?answerQuiz('tebakibukota',jid,a):startQuiz('tebakibukota',jid),tebakbendera:async(a,{jid})=>a?answerQuiz('tebakbendera',jid,a):startQuiz('tebakbendera',jid),susunkata:async(a,{jid})=>a?answerQuiz('susunkata',jid,a):startQuiz('susunkata',jid),tebakbom:async(a,{jid})=>bombGame(jid,a),nyerah:async(_,{jid})=>giveUpQuiz(jid),tictactoe:async(a,{jid,msg})=>ticTacToe(jid,msg.key.participant||msg.key.remoteJid,a),ulartangga:async(_,{jid})=>snakesLadders(jid),
 mp3:async()=> 'Gunakan .mp3 <URL YouTube/TikTok/X>.',
 search:async a=>a?`Google Search: https://www.google.com/search?q=${encodeURIComponent(a)} (link pencarian; hasil langsung tidak diekstrak)`:'Format: .search <kata kunci>',
 ytscan:async a=>a?`Hasil pencarian YouTube (tautan pencarian): https://www.youtube.com/results?search_query=${encodeURIComponent(a)}\nEkstraksi 15 hasil belum dikonfigurasi.`:'Format: .ytscan <kata kunci>',
 artikan:async a=>a?`TRANSLATE:${a}`:'Format: .artikan <teks>',translate:async a=>a?`TRANSLATE:${a}`:'Format: .artikan <teks>',
 kamus:async a=>a?`📖 Dictionary lookup: https://www.google.com/search?q=${encodeURIComponent('define '+a)}`:'📖 Format: .kamus <kata>',
 infocuaca:async a=>a?`BMKG weather forecast: https://www.bmkg.go.id/cuaca/prakiraan-cuaca.bmkg?Kota=${encodeURIComponent(a)}`:'Format: .infocuaca <kota/negara>',
};
export function resolveCommand(name){return handlers[name.toLowerCase()]||null}
export const registeredCommands=Object.keys(handlers);
