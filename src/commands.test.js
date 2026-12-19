import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCommand, registeredCommands } from './commands.js';
import { handleMessages } from './handlers.js';
import { setMenuAssetDirectoryForTest } from './menu.js';
import { setStoryVideoBuilderForTest } from './commands.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
function mockSock(){const sent=[];return{sent,sendMessage:async(j,c)=>{sent.push([j,c]);return{key:{id:'mock'}};},groupMetadata:async()=>({participants:[{id:'owner@s.whatsapp.net',admin:'admin'},{id:'bot@s.whatsapp.net',admin:'admin'}]})};}
test('all advertised commands resolve to handlers',()=>{const expected=['ping','about','botinfo','botsettings','ai','gpt','deepseek','flash','glm','math','suit','wordle','groupid','open','close','groupinfo','linkgc','tebakkata','asahotak','caklontong','siapakahaku','tebakibukota','tebakbendera','susunkata','tebakbom','nyerah','tictactoe','ulartangga','mp3','buatkan','buatvideo','txt2vid','search','ytscan','artikan','translate','kamus','infocuaca'];for(const name of expected)assert.ok(resolveCommand(name),`${name} handler missing`);assert.ok(registeredCommands.length>=expected.length);});
test('commands accept dot and exclamation prefixes',async()=>{for(const p of ['.','!']){const sock=mockSock();await handleMessages(sock,[{key:{remoteJid:'user@s.whatsapp.net'},message:{conversation:`${p}ping`}}]);assert.match(sock.sent[0][1].text,/Aria aktif/);}});
test('dispatches catalog commands',async()=>{const sock=mockSock();await handleMessages(sock,[{key:{remoteJid:'user@s.whatsapp.net'},message:{conversation:'.ping'}}]);assert.equal(sock.sent.length,1);assert.match(sock.sent[0][1].text,/Aria aktif/);});
test('menu sends fallback image and ordered sticker list without buttons',async()=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'aria-menu-test-')),restore=setMenuAssetDirectoryForTest(dir),old=globalThis.fetch,sock=mockSock();globalThis.fetch=async()=>new Response('offline',{status:503});try{await handleMessages(sock,[{key:{remoteJid:'user@s.whatsapp.net'},message:{conversation:'.menu'}}]);const caption=sock.sent.find(x=>x[1].image)?.[1].caption||'';assert.match(caption,/STICKER & AI/);assert.ok(caption.indexOf('.sa')<caption.indexOf('.play'));assert.match(caption,/<\.ai gpt>/);assert.equal(sock.sent.length,1);assert.ok(!('buttons'in sock.sent[0][1]));}finally{globalThis.fetch=old;await fs.rm(dir,{recursive:true,force:true});restore();}});

test('WhatsApp story video command is registered and gives direct usage',async()=>{const sock=mockSock();await handleMessages(sock,[{key:{remoteJid:'video-user@s.whatsapp.net'},message:{conversation:'.buatkan'}}]);assert.match(sock.sent[0][1].text,/Format: \.buatkan/);assert.ok(resolveCommand('buatvideo'));});

test('buatvideo generates and sends an MP4 through the WhatsApp socket',async()=>{const sock=mockSock(),restore=setStoryVideoBuilderForTest(async(topic,{onProgress})=>{assert.equal(topic,'kisah petualangan di laut');await onProgress('Render lokal dimulai.');return{buffer:Buffer.from('fake-mp4'),title:'Petualangan Laut',duration:120,hasVoice:true,hasMusic:true};});try{await handleMessages(sock,[{key:{remoteJid:'video-integration@s.whatsapp.net'},message:{conversation:'.buatvideo kisah petualangan di laut'}}]);assert.ok(sock.sent.some(([,content])=>content.video?.toString()==='fake-mp4'));const video=sock.sent.find(([,content])=>content.video)?.[1];assert.match(video.caption,/Petualangan Laut/);assert.match(video.caption,/Narasi, musik latar/);}finally{restore();}});
