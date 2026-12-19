import test from 'node:test';
import assert from 'node:assert/strict';
import { findSyncedLyrics, transcribeSyncedLyrics } from './media-lyrics.js';

test('lyrics lookup attaches only exact synchronized title and artist matches', async () => {
 const fetcher = async url => {
  assert.equal(new URL(url).hostname, 'lrclib.net');
  return new Response(JSON.stringify([
   { trackName: 'Similar Song', artistName: 'Artist', syncedLyrics: '[00:01.00]Wrong' },
   { trackName: 'Song Title', artistName: 'Other Artist', syncedLyrics: '[00:01.00]Wrong artist' },
   { trackName: 'Song Title', artistName: 'Artist Name', syncedLyrics: '[00:01.00]Right' },
   { trackName: 'Song Title', artistName: 'Artist Name', plainLyrics: 'not synchronized' }
  ]), { status: 200 });
 };
 assert.deepEqual(await findSyncedLyrics({ title: 'Song Title', artist: 'Artist Name' }, fetcher),
  { lyrics: '[00:01.00]Right', title: 'Song Title', artist: 'Artist Name' });
});

test('lyrics lookup rejects plain-only, mismatched or unavailable results', async () => {
 assert.equal(await findSyncedLyrics({ title: 'unknown' }, async () => { throw Error('must not fetch'); }), null);
 assert.equal(await findSyncedLyrics({ title: 'A Song', artist: 'A' }, async () => new Response(JSON.stringify([
  { trackName: 'A Song', artistName: 'A', plainLyrics: 'plain text only' },
  { trackName: 'A Song', artistName: 'B', syncedLyrics: '[00:01]wrong artist' }
 ]), { status: 200 })), null);
 assert.equal(await findSyncedLyrics({ title: 'A Song' }, async () => new Response('', { status: 503 })), null);
});

test('speech transcription turns real API segments into timestamped LRC and keeps credentials private', async () => {
  const oldKey = process.env.DKEY_API_KEY, oldBase = process.env.DKEY_BASE_URL, oldOpenRouterModel=process.env.OPENROUTER_AUDIO_TRANSCRIPTION_MODEL;
  process.env.DKEY_API_KEY = 'test-only-secret'; process.env.DKEY_BASE_URL = 'https://dkey.example/v1'; delete process.env.OPENROUTER_AUDIO_TRANSCRIPTION_MODEL;
  let request;
  try {
    const result = await transcribeSyncedLyrics(Buffer.from('fake-mp3'), async (url, options) => {
      request = { url: String(url), options };
      return new Response(JSON.stringify({segments:[{start:1.25,text:' halo dunia '},{start:62.5,text:'musik berjalan'}]}), {status:200,headers:{'content-type':'application/json'}});
    });
    assert.equal(request.url,'https://dkey.example/v1/audio/transcriptions');
    assert.equal(request.options.headers.Authorization,'Bearer test-only-secret');
    assert.equal(request.options.body.get('model'),'whisper-1');
    assert.equal(request.options.body.get('timestamp_granularities[]'),'segment');
    assert.equal(request.options.body.has('language'),false);
    assert.match(request.options.body.get('file').name,/\.mp3$/);
    assert.equal(result.source,'transcription');
    assert.equal(result.lyrics,'[00:01.25]halo dunia\n[01:02.50]musik berjalan');
  } finally {
    if(oldKey===undefined)delete process.env.DKEY_API_KEY;else process.env.DKEY_API_KEY=oldKey;
    if(oldBase===undefined)delete process.env.DKEY_BASE_URL;else process.env.DKEY_BASE_URL=oldBase;
    if(oldOpenRouterModel===undefined)delete process.env.OPENROUTER_AUDIO_TRANSCRIPTION_MODEL;else process.env.OPENROUTER_AUDIO_TRANSCRIPTION_MODEL=oldOpenRouterModel;
  }
});

test('OpenRouter transcription uses its supported model id and segment timestamp mode',async()=>{const oldD=process.env.DKEY_API_KEY,oldO=process.env.OPENROUTER_API_KEY,oldModel=process.env.AUDIO_TRANSCRIPTION_MODEL;delete process.env.DKEY_API_KEY;process.env.OPENROUTER_API_KEY='test-openrouter';process.env.AUDIO_TRANSCRIPTION_MODEL='whisper-1';let body;try{const result=await transcribeSyncedLyrics(Buffer.from('audio'),async(_url,options)=>{body=options.body;return new Response(JSON.stringify({segments:[{start:0.5,text:'test'}]}),{status:200});});assert.equal(body.get('model'),'openai/whisper-large-v3');assert.equal(body.get('timestamp_granularities[]'),'segment');assert.equal(result.lyrics,'[00:00.50]test');}finally{if(oldD===undefined)delete process.env.DKEY_API_KEY;else process.env.DKEY_API_KEY=oldD;if(oldO===undefined)delete process.env.OPENROUTER_API_KEY;else process.env.OPENROUTER_API_KEY=oldO;if(oldModel===undefined)delete process.env.AUDIO_TRANSCRIPTION_MODEL;else process.env.AUDIO_TRANSCRIPTION_MODEL=oldModel;}});
