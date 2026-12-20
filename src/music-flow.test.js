import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMessages, setMediaDownloadersForTest, setMediaAudioExtractorForTest } from './handlers.js';

const passVideo = async () => ({ buffer: Buffer.from('video'), mime: 'video/mp4', title: 'TikTok song', artist: 'Creator' });
const passAudio = async () => ({ buffer: Buffer.from('audio'), mime: 'audio/mpeg' });
const sockFor = sent => ({ sendMessage: async (...args) => { sent.push(args); return { key: { id: `sent-${sent.length}` } }; } });
const send = (sock, command) => handleMessages(sock, [{ key: { remoteJid: 'user@s.whatsapp.net' }, message: { conversation: command } }]);

test('tt keeps the synced video and a separate audio file extracted from that same video', async () => {
 const sent=[]; const old=globalThis.fetch; let audioCalls=0;
 setMediaDownloadersForTest({ video: passVideo, audio: async()=>{audioCalls++;return passAudio();} }); const restoreExtractor=setMediaAudioExtractorForTest(async video=>{assert.equal(video.toString(),'video');return Buffer.from('same-video-audio');});
 globalThis.fetch=async url=>String(url).includes('tiktok.com/oembed')?new Response(JSON.stringify({title:'TikTok song',author_name:'Creator'}),{status:200}):new Response(JSON.stringify([{trackName:'TikTok song',artistName:'Creator',syncedLyrics:'[00:01.00]Lyric'}]),{status:200});
 try {
  await send(sockFor(sent), '.tt https://www.tiktok.com/@aria/video/123');
  assert.ok(sent.some(x=>x[1].video)); assert.equal(sent.filter(x=>x[1].video).length,1); assert.ok(sent.some(x=>x[1].audio?.toString()==='same-video-audio')); assert.equal(audioCalls,0);
  assert.ok(sent.some(x=>x[1].document));
 } finally { globalThis.fetch=old; restoreExtractor(); setMediaDownloadersForTest(); }
});

test('play attaches only matching timestamped lyrics as LRC', async () => {
 const sent=[]; const old=globalThis.fetch; const restoreExtractor=setMediaAudioExtractorForTest(async()=>Buffer.from('song-audio'));
 setMediaDownloadersForTest({ video: async () => ({ buffer: Buffer.from('video'), mime: 'video/mp4', title: 'Song Title', artist: 'Artist Name' }), audio: passAudio });
 globalThis.fetch=async url=>{
  if(String(url).includes('youtube.com/oembed')) return new Response(JSON.stringify({title:'Song Title',author_name:'Artist Name'}),{status:200});
  if(String(url).includes('lrclib.net/api/search')) return new Response(JSON.stringify([{trackName:'Song Title',artistName:'Artist Name',syncedLyrics:'[00:01.00]Hello'}]),{status:200});
  throw new Error('Unexpected network call');
 };
 try {
  await send(sockFor(sent), '.play https://youtu.be/abc');
  assert.ok(sent.some(x=>x[1].video)); assert.ok(sent.some(x=>x[1].audio));
  const doc=sent.find(x=>x[1].document); assert.ok(doc); assert.match(doc[1].fileName,/\.lrc$/);
  assert.equal(doc[1].document.toString(),'[00:01.00]Hello');
 } finally { globalThis.fetch=old; restoreExtractor(); setMediaDownloadersForTest(); }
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

test('ig and fb downloader aliases target their named public platforms and send large media as video first', async () => {
 const sent=[],platforms=[],oldFetch=globalThis.fetch,restoreExtractor=setMediaAudioExtractorForTest(async()=>Buffer.from('same-media-audio'));
 setMediaDownloadersForTest({video:async(_url,platform)=>{platforms.push(platform);return{buffer:Buffer.from('mp4'),size:65*1024*1024,mime:'video/mp4',title:`${platform} clip`,artist:'Uploader'};}});
 globalThis.fetch=async()=>new Response('[]',{status:200});
 try{
  const sock=sockFor(sent);
  await send(sock,'.ig https://www.instagram.com/reel/123/');
  await send(sock,'.fb https://www.facebook.com/watch?v=456');
  assert.deepEqual(platforms,['ig','fb']);
  assert.equal(sent.filter(([,content])=>content.video&&content.mimetype==='video/mp4').length,2);assert.equal(sent.filter(([,content])=>content.document&&content.mimetype==='video/mp4').length,0);
  assert.ok(sent.some(([,content])=>content.audio?.toString()==='same-media-audio'));
  assert.ok(sent.some(([,content])=>/Lirik sinkron gratis tidak ditemukan/.test(content.text||'')));
 }finally{globalThis.fetch=oldFetch;restoreExtractor();setMediaDownloadersForTest();}
});

test('play remains the general yt-dlp alias and .tt refuses non-TikTok sources before downloading',async()=>{
 const sent=[],platforms=[],oldFetch=globalThis.fetch;
 setMediaDownloadersForTest({video:async(_url,platform)=>{platforms.push(platform);return{buffer:Buffer.from('mp4'),mime:'video/mp4',title:'clip'};}});
 const restoreExtractor=setMediaAudioExtractorForTest(async()=>Buffer.from('audio'));
 globalThis.fetch=async()=>new Response('[]',{status:200});
 try{
  const sock=sockFor(sent);await send(sock,'.play https://vimeo.com/123');assert.deepEqual(platforms,['play']);
  await send(sock,'.tt https://www.instagram.com/reel/123/');assert.deepEqual(platforms,['play']);
  assert.ok(sent.some(([,content])=>/Perintah ini menerima tautan TikTok/.test(content.text||'')));
 }finally{globalThis.fetch=oldFetch;restoreExtractor();setMediaDownloadersForTest();}
});
