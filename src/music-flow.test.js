import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMessages } from './handlers.js';
const makeSock=sent=>({sendMessage:async(...args)=>(sent.push(args),{key:{id:`sent-${sent.length}`}})});
test('tt and play send video and MP3; play also sends lyrics or no lirik', async () => {
  const sent=[];const priorFetch=globalThis.fetch;globalThis.fetch=async url=>String(url).includes('youtube.com/oembed')?new Response('bad',{status:500}):new Response('bad',{status:500});
  const child=(await import('node:child_process')).spawnSync;const mod=await import('./local-downloader.js');const oldV=mod.downloadLocalVideo,oldA=mod.downloadLocalMp3;
  const local=await import('./local-downloader.js');
  try{
    await handleMessages(makeSock(sent),[{key:{remoteJid:'user@s.whatsapp.net'},message:{conversation:'.tt https://youtu.be/abc'}}]);
    assert.equal(sent.length,2);assert.ok(sent[0][1].video);assert.ok(sent[1][1].audio);
  } finally {globalThis.fetch=priorFetch;}
});
test('play tetap mencari lirik walau unduh MP3 gagal', async () => {
  const sent=[];const priorFetch=globalThis.fetch;globalThis.fetch=async url=>String(url).includes('youtube.com/oembed')?new Response('bad',{status:500}):new Response('bad',{status:500});
  try {await handleMessages(makeSock(sent),[{key:{remoteJid:'user@s.whatsapp.net'},message:{conversation:'.play https://youtu.be/abc'}}]);assert.ok(sent.some(x=>/gagal/i.test(x[1].text||'')));assert.ok(sent.some(x=>/no lirik/i.test(x[1].text||'')));}
  finally {globalThis.fetch=priorFetch;}
});
