import { commandGroups,resolveCommand,registeredCommands } from './commands.js';
import { extractAIProvider,askAI,selectAIProvider,selectedAIProvider } from './ai.js';
import { categoryFromReply,sendCategory,sendMenu } from './menu.js';
import { searchWeb,youtubeSearch,youtubeMusicSearch } from './public-search.js';
import { translateText,dictionaryLookup,searchLyrics,metadataForUrl } from './public-search.js';
import { generateImage,downloadMedia,allowedMediaUrl } from './naze-api.js';
import { keySpec,maskKey,storePrivateKey,validatePrivateKey } from './private-keys.js';
const prefix=process.env.BOT_PREFIX||'.';
const isOwner=sender=>new Set((process.env.OWNER_NUMBER||'').split(',').map(x=>x.replace(/\D/g,'')).filter(Boolean)).has(sender);
const senderNumber=msg=>{const k=msg.key||{},ids=[k.participant,k.participantAlt,k.remoteJid,k.remoteJidAlt].filter(Boolean),id=ids.find(x=>x.endsWith('@s.whatsapp.net'))||ids[0]||'';return id.split('@')[0].split(':')[0].replace(/\D/g,'');};
async function ownerMenu(sock,jid,msg){
 const sender=senderNumber(msg);
 if(!isOwner(sender))return sock.sendMessage(jid,{text:'Akses owner ditolak. Isi OWNER_NUMBER di .env server dengan nomor WA owner (digit + kode negara), lalu restart bot.'},{quoted:msg});
 const status=`🛡️ PANEL OWNER MUTLAK\n\nAPI keys (.env privat):\n• NaZe: ${maskKey(process.env.NAZE_API_KEY)}\n• DKEY: ${maskKey(process.env.DKEY_API_KEY)}\n\nGanti key dengan pesan command pribadi (key tidak ditampilkan kembali):\n.newkey-naze <key baru>\n.newkey-dkey <key baru>\n\nKey ditulis hanya ke .env server dengan izin berkas privat. Jangan kirim key ke grup.`;
 return sock.sendMessage(jid,{text:status},{quoted:msg});
}
async function rotateOwnerKey(sock,jid,msg,provider,value){
 const sender=senderNumber(msg);
 if(String(jid).endsWith('@g.us')){await sock.sendMessage(jid,{text:'Ganti key hanya boleh lewat chat pribadi owner; key tidak diterima di grup.'});return;}
 await sock.sendMessage(jid,{delete:msg.key}).catch(()=>{});
 if(!isOwner(sender))return sock.sendMessage(jid,{text:'Akses owner ditolak.'},{quoted:msg});
 const spec=keySpec(provider);if(!spec)return;
 const raw=String(value||'').trim();const error=validatePrivateKey(provider,raw);
 if(error)return sock.sendMessage(jid,{text:`Key ${spec.label} tidak diubah: ${error} Format: .newkey-${provider} <key>. Kirim di chat pribadi owner saja.`});
 try{const result=await storePrivateKey(provider,raw);return sock.sendMessage(jid,{text:`✅ Key ${result.label} diganti dan disimpan hanya di .env server. Nilainya tidak akan ditampilkan. Perintah terkait dapat langsung memakai key baru; jika tidak, restart bot.`});}
 catch(e){console.error('private key update failed',spec.label,e?.message||'unknown');return sock.sendMessage(jid,{text:`Gagal menyimpan key ${spec.label} ke .env server. Key tidak diubah; periksa izin folder bot.`});}
}

const models={gpt:'GPT',deepseek:'DeepSeek',flash:'Flash',glm:'GLM'};
const aiRows=Object.entries(models).map(([id,title])=>({id:`ai:${id}`,title,description:`Select ${id} model`}));
const senderId=msg=>msg.key.participant||msg.key.remoteJid||'';
const moderation=new Map();
const recentMedia=new Map();
const aiWaiting=new Set();
async function menuOwner(sock,jid,msg){return ownerMenu(sock,jid,msg);}
function mediaNode(msg,kind){return Boolean(msg?.message?.[`${kind}Message`]);}
async function getMediaBuffer(){return null;}
export async function handleMessages(sock,messages){for(const msg of messages){if(!msg.message||msg.key.fromMe)continue;const jid=msg.key.remoteJid;if(!jid||jid==='status@broadcast')continue;const text=msg.message.conversation||msg.message.extendedTextMessage?.text||msg.message.imageMessage?.caption||msg.message.videoMessage?.caption||'',choice=categoryFromReply(msg);for(const kind of ['image','video']){if(mediaNode(msg,kind)){try{const data=await getMediaBuffer(msg,kind);if(data)recentMedia.set(`${jid}:${senderId(msg)}:${kind}`,{data,expires:Date.now()+300000});}catch{}}}if(choice){if(choice.startsWith('cat:'))await sendCategory(sock,jid,choice.slice(4));else if(choice.startsWith('ai:')){const p=choice.slice(3);if(models[p]&&selectAIProvider(jid,p)){aiWaiting.add(jid);await sock.sendMessage(jid,{text:`${models[p]} dipilih. Kirim pertanyaan berikutnya sebagai pesan biasa, atau ketik .ai <pertanyaan>.`},{quoted:msg});}}else if(Object.keys(commandGroups).some(c=>c.toLowerCase()===String(choice).toLowerCase()))await sendCategory(sock,jid,choice);continue;}if(jid.endsWith('@g.us')){const flags=moderation.get(jid)||{},participant=msg.key.participant||'',payload=msg.message||{};if(flags.nolink&&/(https?:\/\/|www\.)/i.test(text)){try{await sock.sendMessage(jid,{delete:msg.key});}catch{}await sock.sendMessage(jid,{text:'⚠️ Link dihapus (moderasi link aktif).'});continue;}if(flags.nohina&&/\b(gendut|jelek|pendek|hitam|cacat|bodoh|idiot|tolol|bully|bullying)\b/i.test(text)){await sock.sendMessage(jid,{text:`@${participant.split('@')[0]} tolong jangan menghina fisik atau merundung. Jaga grup tetap saling menghormati.`,mentions:[participant]});continue;}if(flags.nosa18&&payload.stickerMessage){await sock.sendMessage(jid,{text:'Sticker dipantau, tetapi deteksi konten dewasa tidak andal; bot tidak akan menghapus otomatis.'});}}if(!text.startsWith(prefix)){if(aiWaiting.has(jid)&&text.trim()){aiWaiting.delete(jid);await sock.sendMessage(jid,{text:'AI tidak tersedia saat ini.'},{quoted:msg});}continue;}const[raw='',...rest]=text.slice(prefix.length).trim().split(/\s+/),name=raw.toLowerCase(),arg=rest.join(' ');if(['nolink','nohina','nosa18+','noubhpgm'].includes(name)){if(!jid.endsWith('@g.us')){await sock.sendMessage(jid,{text:'Pengaturan ini hanya dapat dipakai di grup.'},{quoted:msg});continue;}try{const meta=await sock.groupMetadata(jid),sender=msg.key.participant||'',actor=meta.participants.find(x=>x.id===sender||x.id?.split(':')[0]===sender.split(':')[0]);if(!actor?.admin){await sock.sendMessage(jid,{text:'Hanya admin grup yang dapat mengubah moderasi.'},{quoted:msg});continue;}const flags=moderation.get(jid)||{};flags[name]=arg.toLowerCase()!=='off';moderation.set(jid,flags);await sock.sendMessage(jid,{text:`${name} ${flags[name]?'diaktifkan':'dimatikan'} untuk proses ini.`},{quoted:msg});}catch{await sock.sendMessage(jid,{text:'Tidak dapat memeriksa admin grup.'},{quoted:msg});}continue;}if(['o','aw','owner'].includes(name)){await ownerMenu(sock,jid,msg);continue;}if(name==='newkey-naze'||name==='newkey-dkey'){await rotateOwnerKey(sock,jid,msg,name==='newkey-naze'?'naze':'dkey',arg);continue;}if(name==='menu'){await sendMenu(sock,jid);continue;}if(name==='menuall'){await sock.sendMessage(jid,{text:'Kategori tersedia.'});continue;}if(name==='ping'){await sock.sendMessage(jid,{text:`ONLINE · Node ${process.versions.node}`});continue;}if(name==='search'){await searchWeb(arg);continue;}if(name==='ytscan'||name==='ytmusicsearch'){await youtubeSearch(arg);continue;}if(name==='genefoto'){await generateImage(arg);continue;}if(name==='tt'||name==='play'){await downloadMedia(arg);continue;}if(name==='artikan'){await translateText(arg);continue;}if(name==='kamus'){await dictionaryLookup(arg);continue;}await sock.sendMessage(jid,{text:await resolveCommand(name,arg)??`Command .${name} tidak diketahui.`},{quoted:msg});}}
