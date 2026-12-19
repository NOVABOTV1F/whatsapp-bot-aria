import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMessages, setMediaDownloadersForTest } from './handlers.js';

const passVideo = async () => ({ buffer: Buffer.from('video'), mime: 'video/mp4', title: 'TikTok song', artist: 'Creator' });
const passAudio = async () => ({ buffer: Buffer.from('audio'), mime: 'audio/mpeg' });
const sockFor = sent => ({ sendMessage: async (...args) => { sent.push(args); return { key: { id: `sent-${sent.length}` } }; } });
const send = (sock, command) => handleMessages(sock, [{ key: { remoteJid: 'user@s.whatsapp.net' }, message: { conversation: command } }]);

test('tt sends one video file with its embedded audio and never starts a second MP3 download', async () => {
 const sent=[]; const old=globalThis.fetch; let audioCalls=0;
 setMediaDownloadersForTest({ video: passVideo, audio: async()=>{audioCalls++;return passAudio();} });
 globalThis.fetch=async url=>String(url).includes('tiktok.com/oembed')?new Response(JSON.stringify({title:'TikTok song',author_name:'Creator'}),{status:200}):new Response(JSON.stringify([{trackName:'TikTok song',artistName:'Creator',syncedLyrics:'[00:01.00]Lyric'}]),{status:200});
 try {
  await send(sockFor(sent), '.tt https://www.tiktok.com/@aria/video/123');
  assert.ok(sent.some(x=>x[1].video)); assert.equal(sent.filter(x=>x[1].video).length,1); assert.equal(sent.some(x=>x[1].audio),false); assert.equal(audioCalls,0);
  assert.ok(sent.some(x=>x[1].document));
 } finally { globalThis.fetch=old; setMediaDownloadersForTest(); }
});

test('play attaches only matching timestamped lyrics as LRC', async () => {
 const sent=[]; const old=globalThis.fetch;
 setMediaDownloadersForTest({ video: async () => ({ buffer: Buffer.from('video'), mime: 'video/mp4', title: 'Song Title', artist: 'Artist Name' }), audio: passAudio });
 globalThis.fetch=async url=>{
  if(String(url).includes('youtube.com/oembed')) return new Response(JSON.stringify({title:'Song Title',author_name:'Artist Name'}),{status:200});
  if(String(url).includes('lrclib.net/api/search')) return new Response(JSON.stringify([{trackName:'Song Title',artistName:'Artist Name',syncedLyrics:'[00:01.00]Hello'}]),{status:200});
  throw new Error('Unexpected network call');
 };
 try {
  await send(sockFor(sent), '.play https://youtu.be/abc');
  assert.ok(sent.some(x=>x[1].video)); assert.equal(sent.some(x=>x[1].audio),false);
  const doc=sent.find(x=>x[1].document); assert.ok(doc); assert.match(doc[1].fileName,/\.lrc$/);
  assert.equal(doc[1].document.toString(),'[00:01.00]Hello');
 } finally { globalThis.fetch=old; setMediaDownloadersForTest(); }
});

test('play reports no lirik when no synchronized match exists', async () => {
 const sent=[]; const old=globalThis.fetch;
 setMediaDownloadersForTest({ video: passVideo, audio: passAudio });
 globalThis.fetch=async()=>new Response('[]',{status:200});
 try {
  await send(sockFor(sent), '.play https://youtu.be/abc');
  assert.ok(sent.some(x=>x[1].video)); assert.equal(sent.some(x=>x[1].document),false);
 } finally { globalThis.fetch=old; setMediaDownloadersForTest(); }
});
