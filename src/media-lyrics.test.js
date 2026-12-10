import test from 'node:test';
import assert from 'node:assert/strict';
import { findSyncedLyrics } from './media-lyrics.js';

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
