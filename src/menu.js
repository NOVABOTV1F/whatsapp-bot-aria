import fs from 'node:fs';
import path from 'node:path';
import { commandGroups } from './commands.js';

const prefix=process.env.BOT_PREFIX||'.';
const categoryRows=Object.keys(commandGroups).map(name=>({id:`cat:${name}`,title:name,description:`${commandGroups[name].length} perintah`}));
const modelRows=[
 {id:'ai:gpt',title:'GPT 6 Luna',description:'DKEY · .gpt'},
 {id:'ai:deepseek',title:'DeepSeek V4.1 Flash',description:'DKEY · .deepseek'},
 {id:'ai:claude',title:'Claude Haiku 5.5',description:'DKEY · .claude'},
];
export function categoryFromReply(message){
 const m=message?.message||{},r=m.listResponseMessage?.singleSelectReply?.selectedRowId,n=m.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
 if(r)return r;if(n){try{return JSON.parse(n).id}catch{}}
 const t=m.conversation||m.extendedTextMessage?.text||m.buttonsResponseMessage?.selectedButtonId||'';return t.match(/^(?:cat:)?([\\w-]+)$/i)?.[1];
}
export async function sendMenu(sock,jid,senderName='teman'){
 const imagePath=process.env.MENU_IMAGE||'assets/anime-menu.svg',imageUrl=process.env.MENU_IMAGE_URL,audioPath=process.env.MENU_AUDIO||'',audioUrl=process.env.MENU_AUDIO_URL;
 const exists=imagePath&&fs.existsSync(path.resolve(imagePath));
 if(exists||imageUrl)await sock.sendMessage(jid,{image:exists?fs.readFileSync(path.resolve(imagePath)):{url:imageUrl},caption:`Halo ${senderName}! Pilih kategori atau model AI dari menu di bawah.`});
 await sock.sendMessage(jid,{list:{title:'Menu bot',body:`Pilih kategori perintah atau model AI. Gunakan ${prefix}menu NAMA_KATEGORI bila menu list tidak tampil.`,footer:`${process.env.BOT_NAME||'AriaBot'} · ${prefix}menu`,buttonText:'Buka menu',sections:[{title:'Kategori',rows:categoryRows},{title:'Model AI',rows:modelRows}]}});
 if(audioUrl)await sock.sendMessage(jid,{audio:{url:audioUrl},mimetype:'audio/mpeg',ptt:false});
 else if(audioPath&&fs.existsSync(path.resolve(audioPath)))await sock.sendMessage(jid,{audio:fs.readFileSync(path.resolve(audioPath)),mimetype:'audio/mpeg',ptt:false});
}
export async function sendCategory(sock,jid,name){
 const k=Object.keys(commandGroups).find(x=>x.toLowerCase()===String(name||'').toLowerCase());if(!k)return sock.sendMessage(jid,{text:`Kategori tidak ditemukan. Ketik ${prefix}menu.`});
 for(let i=0;i<commandGroups[k].length;i+=25){const c=commandGroups[k].slice(i,i+25);await sock.sendMessage(jid,{text:`╭─〔 ${k} 〕\\n${c.map(x=>`│ ${prefix}${x}`).join('\\n')}\\n╰──────────\\nGunakan ${prefix}perintah untuk menjalankan.`});}
}
