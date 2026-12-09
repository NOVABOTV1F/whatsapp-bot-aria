import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMessages } from './handlers.js';

test('music search command returns 20 search result links', async () => {
  const oldFetch=globalThis.fetch; const sent=[];
  globalThis.fetch=async()=>new Response(`<script>var ytInitialData = ${JSON.stringify({items:Array.from({length:20},(_,i)=>({videoRenderer:{videoId:`id${i}`,title:{runs:[{text:`Track ${i}`}]},ownerText:{runs:[{text:`Channel ${i}`}]}}}))})};</script>`,{status:200});
  const sock={sendMessage:async(...args)=>{sent.push(args);return{key:{id:'x'}};}};
  try {await handleMessages(sock,[{key:{remoteJid:'user@s.whatsapp.net'},message:{conversation:'.ytmusicsearch song'}}]);assert.match(sent[0][1].text,/\(20\)/);assert.match(sent[0][1].text,/youtube\.com\/watch\?v=id19/);} finally {globalThis.fetch=oldFetch;}
});

test('tt sends video and MP3; play sends audio then lyrics or no lirik', async () => {
  const oldFetch=globalThis.fetch, oldKey=process.env.NAZE_API_KEY; process.env.NAZE_API_KEY='unit-test';
  const sent=[];
  globalThis.fetch=async(url)=>{
    const u=String(url);
    if(u.includes('/download/9xbuddy'))return new Response(new Uint8Array([1]),{status:200,headers:{'content-type':'video/mp4'}});
    if(u.includes('/download/y2meta/mp3'))return new Response(new Uint8Array([2]),{status:200,headers:{'content-type':'audio/mpeg'}});
    return new Response('',{status:404});
  };
  const sock={sendMessage:async(...args)=>{sent.push(args);return{key:{id:'x'}};}};
  try {
    await handleMessages(sock,[{key:{remoteJid:'user@s.whatsapp.net'},message:{conversation:'.tt https://youtu.be/abc'}}]);
    assert.equal(sent.length,2);assert.ok(sent[0][1].video);assert.ok(sent[1][1].audio);
    sent.length=0;
    await handleMessages(sock,[{key:{remoteJid:'user@s.whatsapp.net'},message:{conversation:'.play https://youtu.be/abc'}}]);
    assert.ok(sent[0][1].audio);assert.match(sent[1][1].text,/no lirik/);
  } finally {globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.NAZE_API_KEY;else process.env.NAZE_API_KEY=oldKey;}
});

test('play tetap mencari lirik walau unduh MP3 gagal', async () => {
  const oldFetch=globalThis.fetch, oldKey=process.env.NAZE_API_KEY; process.env.NAZE_API_KEY='unit-test';
  const sent=[];
  globalThis.fetch=async(url)=>{if(String(url).includes('/download/y2meta/mp3'))return new Response('upstream error',{status:502});return new Response('',{status:404});};
  const sock={sendMessage:async(...args)=>{sent.push(args);return{key:{id:'x'}};}};
  try {await handleMessages(sock,[{key:{remoteJid:'user@s.whatsapp.net'},message:{conversation:'.play https://youtu.be/abc'}}]);assert.match(sent[0][1].text,/HTTP 502/);assert.match(sent[1][1].text,/no lirik/);}
  finally {globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.NAZE_API_KEY;else process.env.NAZE_API_KEY=oldKey;}
});
