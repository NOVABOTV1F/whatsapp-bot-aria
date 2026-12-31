import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTikTokSearch, youtubeSearch } from './public-search.js';
import { sendSearchResults, sendYouTubeBatch } from './search-results.js';
import sharp from 'sharp';

test('TikTok public search parser extracts up to 20 video links and cover images', () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ itemStruct: { id: String(1000 + i), desc: `Lagu ${i + 1}`, author: { nickname: 'Musisi', uniqueId: 'musisi' }, video: { cover: { url_list: [`https://p16-sign.tiktokcdn.com/cover${i}.jpeg`] } } } }));
  const html = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ props: { pageProps: { items } } })}</script>`;
  const rows = parseTikTokSearch(html, 20);
  assert.equal(rows.length, 20);
  assert.equal(rows[0].title, 'Lagu 1');
  assert.equal(rows[0].url, 'https://www.tiktok.com/@musisi/video/1000');
  assert.equal(rows[0].thumbnail, 'https://p16-sign.tiktokcdn.com/cover0.jpeg');
});

test('YouTube search rows include the matching result thumbnail URL', async () => {
  const old = globalThis.fetch;
  globalThis.fetch = async () => new Response(`<script>var ytInitialData = {"videoRenderer":{"videoId":"abc123","title":{"runs":[{"text":"Music"}]},"ownerText":{"runs":[{"text":"Artist"}]}}};</script>`, { status: 200 });
  try {
    const rows = await youtubeSearch('music', 15);
    assert.equal(rows[0].thumbnail, 'https://i.ytimg.com/vi/abc123/hqdefault.jpg');
    assert.equal(rows[0].url, 'https://www.youtube.com/watch?v=abc123');
  } finally { globalThis.fetch = old; }
});

test('search result sender attaches photos for trusted YouTube thumbnails and omits untrusted URLs', async () => {
  const sent = [];
  const sock = { sendMessage: async (_jid, content) => sent.push(content) };
  const fetcher = async url => {
    assert.equal(url, 'https://i.ytimg.com/vi/abc/hqdefault.jpg');
    return new Response(Buffer.from('image'), { status: 200, headers: { 'content-type': 'image/jpeg' } });
  };
  await sendSearchResults(sock, 'user@s.whatsapp.net', [
    { title: 'With photo', thumbnail: 'https://i.ytimg.com/vi/abc/hqdefault.jpg', url: 'https://youtube.com/watch?v=abc' },
    { title: 'No photo', thumbnail: 'https://example.com/x.png', url: 'https://tiktok.com/@u/video/1' }
  ], { fetcher, delayMs: 0 });
  assert.ok(sent[0].image);
  assert.match(sent[0].caption, /youtube.com\/watch/);
  assert.equal(sent[1].image, undefined);
  assert.match(sent[1].text, /tiktok.com/);
});

test('ytmch batches all result thumbnails and links into exactly one WhatsApp message',async()=>{const sent=[],thumb=await sharp({create:{width:480,height:270,channels:3,background:'#35658a'}}).jpeg().toBuffer();const rows=Array.from({length:20},(_,i)=>({id:`video${String(i).padStart(7,'0')}`,title:`Video lagu favorit nomor ${i+1}`,url:`https://www.youtube.com/watch?v=video${String(i).padStart(7,'0')}`,thumbnail:`https://i.ytimg.com/vi/video${String(i).padStart(7,'0')}/hqdefault.jpg`}));const fetcher=async url=>{assert.match(url,/^https:\/\/i\.ytimg\.com\//);return new Response(thumb,{status:200,headers:{'content-type':'image/jpeg'}});};const sock={sendMessage:async(_jid,content)=>{sent.push(content);}};const count=await sendYouTubeBatch(sock,'user@s.whatsapp.net',rows,{fetcher});assert.equal(count,20);assert.equal(sent.length,1);assert.ok(sent[0].image);assert.match(sent[0].caption,/20 hasil/);assert.match(sent[0].caption,/https:\/\/youtu\.be\//);assert.ok(sent[0].caption.length<=1000);});
