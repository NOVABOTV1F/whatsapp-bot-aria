import test from 'node:test';
import assert from 'node:assert/strict';
import { generateImage, downloadNazeVideo, downloadNazeMp3, validSource } from './naze-api.js';

test('NaZe routes send x-api-key and accept binary image/video/audio files', async () => {
  const oldFetch=globalThis.fetch, oldKey=process.env.NAZE_API_KEY;
  process.env.NAZE_API_KEY='unit-test-placeholder';
  const calls=[];
  globalThis.fetch=async(url,init)=>{
    calls.push({url:String(url),init});
    const contentType=String(url).includes('/image?')?'image/png':String(url).includes('/mp3?')?'audio/mpeg':'video/mp4';
    return new Response(new Uint8Array([1,2,3]),{status:200,headers:{'content-type':contentType}});
  };
  try {
    assert.deepEqual((await generateImage('test prompt')).buffer,Buffer.from([1,2,3]));
    assert.deepEqual((await downloadNazeVideo('https://youtu.be/abc')).buffer,Buffer.from([1,2,3]));
    assert.deepEqual((await downloadNazeMp3('https://youtu.be/abc')).buffer,Buffer.from([1,2,3]));
    assert.equal(calls.length,3);
    assert.ok(calls.every(x=>new Headers(x.init.headers).has('x-api-key')));
    assert.match(calls[0].url,/prompt=test\+prompt/);
    assert.match(calls[1].url,/download\/9xbuddy\?url=/);
    assert.match(calls[2].url,/quality=128/);
  } finally {
    globalThis.fetch=oldFetch;
    if(oldKey===undefined) delete process.env.NAZE_API_KEY; else process.env.NAZE_API_KEY=oldKey;
  }
});

test('NaZe source URLs restrict to HTTPS YouTube, TikTok and X/Twitter',()=>{
  assert.equal(validSource('https://youtu.be/abc'),'https://youtu.be/abc');
  assert.equal(validSource('https://www.tiktok.com/@a/video/1'),'https://www.tiktok.com/@a/video/1');
  assert.equal(validSource('https://x.com/user/status/1'),'https://x.com/user/status/1');
  assert.throws(()=>validSource('http://youtube.com/watch?v=1'));
  assert.throws(()=>validSource('https://example.com/a'));
  assert.throws(()=>validSource('https://user:pass@x.com/a'));
});
