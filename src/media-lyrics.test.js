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
  const oldKey = process.env.DKEY_API_KEY, oldBase = process.env.DKEY_BASE_URL;
  process.env.DKEY_API_KEY = 'test-only-secret'; process.env.DKEY_BASE_URL = 'https://dkey.example/v1';
  let request;
  try {
    const result = await transcribeSyncedLyrics(Buffer.from('fake-mp3'), async (url, options) => {
      request = { url: String(url), options };
      return new Response(JSON.stringify({segments:[{start:1.25,text:' halo dunia '},{start:62.5,text:'musik berjalan'}]}), {status:200,headers:{'content-type':'application/json'}});
    });
    assert.equal(request.url,'https://dkey.example/v1/audio/transcriptions');
    assert.equal(request.options.headers.Authorization,'Bearer test-only-secret');
    assert.match(request.options.body.get('file').name,/\.mp3$/);
    assert.equal(result.source,'transcription');
    assert.equal(result.lyrics,'[00:01.25]halo dunia\n[01:02.50]musik berjalan');
  } finally {
    if(oldKey===undefined)delete process.env.DKEY_API_KEY;else process.env.DKEY_API_KEY=oldKey;
    if(oldBase===undefined)delete process.env.DKEY_BASE_URL;else process.env.DKEY_BASE_URL=oldBase;
  }
});
